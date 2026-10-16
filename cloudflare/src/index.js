/**
 * MV Oxygen on Cloudflare: a reverse proxy in front of the Vercel app.
 *
 * The Laravel app itself still runs on Vercel (Workers cannot run PHP). This
 * Worker serves it under its own Cloudflare address, so visitors get
 * Cloudflare's edge and DDoS protection in front of Vercel.
 *
 * The app builds absolute links, CSP entries and redirects from the Vercel
 * hostname, so text responses and those headers are rewritten to point back
 * at this Worker's hostname; otherwise the first click would leave Cloudflare.
 *
 * The visitor's IP goes to the app in CF-Connecting-IP, which
 * App\Support\ClientIp trusts because the hop to Vercel is a Cloudflare address.
 *
 * Floods are stopped here, before they cost Vercel anything: scripts and
 * load-testing tools, and any IP over 100 requests a minute, get the same fake
 * "deployment paused" 503 that vercel.json and App\Support\PausedDecoy serve.
 */

import pausedHtml from '../../public/paused.html';
import pausedText from '../../public/paused.txt';

// Same list as the "Deny scripts" route in vercel.json.
const SCRIPT_AGENTS = /python|aiohttp|httpx|go-http-client|curl\/|wget\/|apachebench|wrk\/|hey\/|k6\/|locust|jmeter|siege|autocannon|artillery|node-fetch|axios\/|undici|libwww-perl|scrapy|okhttp|bombardier|vegeta|oha\/|dart\/|java\/|powershell|termux/i;

// Payment webhooks must always get through; build assets and uploads are
// fetched many at a time by every page load, so they do not count.
const UNLIMITED = /^\/(webhooks|build|storage)\//;

function paused(request) {
	const html = (request.headers.get('accept') || '').includes('text/html');
	return new Response(html ? pausedHtml : pausedText, {
		status: 503,
		headers: {
			'content-type': html ? 'text/html; charset=utf-8' : 'text/plain; charset=utf-8',
			'cache-control': 'public, max-age=0, must-revalidate',
			'x-vercel-error': 'DEPLOYMENT_PAUSED',
		},
	});
}

const REWRITE_TYPES = /^(text\/|application\/(json|javascript|xml|manifest\+json))/i;

// Request headers that describe the hop to this Worker, not the visitor's request.
const DROP_REQUEST = ['host', 'cf-connecting-ip', 'x-real-ip', 'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'cdn-loop', 'cf-ray', 'cf-visitor', 'cf-ipcountry', 'cf-worker', 'cf-ew-via'];

export default {
	async fetch(request, env) {
		const origin = env.ORIGIN_HOST;
		const url = new URL(request.url);
		const self = url.host;
		const ip = request.headers.get('cf-connecting-ip');

		if (!url.pathname.startsWith('/webhooks/')) {
			if (SCRIPT_AGENTS.test(request.headers.get('user-agent') || '')) {
				return paused(request);
			}
			if (ip && !UNLIMITED.test(url.pathname)) {
				const { success } = await env.FLOOD_LIMIT.limit({ key: ip });
				if (!success) {
					return paused(request);
				}
			}
		}

		const upstream = new URL(url.pathname + url.search, `https://${origin}`);

		const headers = new Headers(request.headers);
		for (const name of DROP_REQUEST) {
			headers.delete(name);
		}
		if (ip) {
			headers.set('cf-connecting-ip', ip);
			headers.set('x-real-ip', ip);
		}
		const country = request.headers.get('cf-ipcountry');
		if (country) {
			headers.set('cf-ipcountry', country);
		}
		// App\Http\Middleware\UseProxyHost builds the app's links (and Google's
		// sign-in callback) for this hostname.
		headers.set('x-mv-proxy-host', self);
		// Point Origin/Referer at Vercel so Laravel's same-origin checks pass.
		for (const name of ['origin', 'referer']) {
			const value = headers.get(name);
			if (value) {
				headers.set(name, value.split(self).join(origin));
			}
		}

		const response = await fetch(upstream, {
			method: request.method,
			headers,
			body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body,
			redirect: 'manual',
		});

		const out = new Headers(response.headers);
		for (const name of ['location', 'content-security-policy', 'content-security-policy-report-only', 'link', 'refresh', 'x-inertia-location']) {
			const value = out.get(name);
			if (value) {
				out.set(name, value.split(origin).join(self));
			}
		}
		// Cookies must belong to this hostname, not Vercel's.
		const cookies = response.headers.getSetCookie();
		if (cookies.length) {
			out.delete('set-cookie');
			for (const cookie of cookies) {
				out.append('set-cookie', cookie.replace(/;\s*domain=[^;]*/i, ''));
			}
		}
		out.delete('strict-transport-security');

		const type = out.get('content-type') || '';
		if (request.method === 'HEAD' || !response.body || !REWRITE_TYPES.test(type)) {
			return new Response(response.body, { status: response.status, statusText: response.statusText, headers: out });
		}

		const text = (await response.text()).split(origin).join(self);
		out.delete('content-length');
		out.delete('content-encoding');
		out.delete('etag');

		return new Response(text, { status: response.status, statusText: response.statusText, headers: out });
	},
};
