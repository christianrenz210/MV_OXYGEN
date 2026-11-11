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
 *
 * Opening a page without the "passed" cookie shows "Verifying you are human"
 * (Cloudflare Turnstile) here, before Vercel. The page and the cookie are the
 * app's own (resources/human-check.html, App\Support\HumanCheck), signed with
 * the same HUMAN_CHECK_KEY, so a pass here also counts with the app.
 */

import pausedHtml from '../../public/paused.html';
import pausedText from '../../public/paused.txt';
import humanCheckHtml from '../../resources/human-check.html';

const HUMAN_PATH = '/__human-check';
const HUMAN_COOKIE = 'mv_human';
const HUMAN_LIFETIME = 86400;

// Claimed crawlers go on to the app, which checks them by reverse DNS.
const SEARCH_BOTS = /googlebot|google-inspectiontool|bingbot/i;

function humanCheckOn(env) {
	return Boolean(env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY && env.HUMAN_CHECK_KEY);
}

function base64url(bytes) {
	let text = '';
	for (const byte of new Uint8Array(bytes)) {
		text += String.fromCharCode(byte);
	}
	return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Same signature as App\Support\HumanCheck::sign(). */
async function humanSignature(env, expires, userAgent) {
	const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.HUMAN_CHECK_KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
	return base64url(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${expires}|${userAgent}`)));
}

async function humanPassed(request, env) {
	const value = (request.headers.get('cookie') || '').match(/(?:^|;\s*)mv_human=(\d{10})\.([A-Za-z0-9_-]{43})(?:;|$)/);
	if (!value || Number(value[1]) <= Date.now() / 1000) {
		return false;
	}
	return (await humanSignature(env, value[1], request.headers.get('user-agent') || '')) === value[2];
}

/** Only a path on this site, like RequireHumanCheck::safeReturn(). */
function safeReturn(path) {
	return path.startsWith('/') && !path.startsWith('//') && !path.includes('\\') && !path.startsWith(HUMAN_PATH) ? path : '/';
}

function escapeHtml(text) {
	return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' })[c]);
}

function humanCheckPage(env, returnPath, error) {
	const nonce = base64url(crypto.getRandomValues(new Uint8Array(16)));
	// Replacer functions, so a "$&" in the address is not read as a pattern.
	const html = humanCheckHtml
		.replace('{{SITE_KEY}}', () => escapeHtml(env.TURNSTILE_SITE_KEY))
		.replace('{{RETURN}}', () => escapeHtml(safeReturn(returnPath)))
		.replace('{{NONCE}}', () => nonce)
		.replace('{{ERROR}}', () => (error ? `<p class="error">${escapeHtml(error)}</p>` : ''));

	return new Response(html, {
		status: 403,
		headers: {
			'content-type': 'text/html; charset=utf-8',
			'cache-control': 'no-store',
			'content-security-policy': `default-src 'self'; script-src 'nonce-${nonce}' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; style-src 'unsafe-inline'; img-src 'self'; form-action 'self'; frame-ancestors 'self'; base-uri 'self'; object-src 'none'`,
			'x-frame-options': 'SAMEORIGIN',
			'x-content-type-options': 'nosniff',
		},
	});
}

async function verifyHuman(request, env) {
	const form = await request.formData();
	const returnPath = safeReturn(String(form.get('return') || '/'));

	const body = new FormData();
	body.append('secret', env.TURNSTILE_SECRET_KEY);
	body.append('response', String(form.get('cf-turnstile-response') || ''));
	const ip = request.headers.get('cf-connecting-ip');
	if (ip) {
		body.append('remoteip', ip);
	}
	const answer = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body })
		.then((response) => response.json())
		.catch(() => null);

	if (!answer || !answer.success) {
		return humanCheckPage(env, returnPath, 'The check did not go through. Please try again.');
	}

	const expires = String(Math.floor(Date.now() / 1000) + HUMAN_LIFETIME);
	const signature = await humanSignature(env, expires, request.headers.get('user-agent') || '');
	return new Response(null, {
		status: 303,
		headers: {
			location: returnPath,
			'set-cookie': `${HUMAN_COOKIE}=${expires}.${signature}; Path=/; Max-Age=${HUMAN_LIFETIME}; Secure; HttpOnly; SameSite=Lax`,
			'cache-control': 'no-store',
		},
	});
}

/** A page opened in the browser (not a file, an Inertia visit or a background call). */
function isPageVisit(request, url) {
	return ['GET', 'HEAD'].includes(request.method)
		&& (request.headers.get('accept') || '').includes('text/html')
		&& !request.headers.has('x-inertia')
		&& !UNLIMITED.test(url.pathname);
}

// Same list as the "Deny scripts" route in vercel.json.
const SCRIPT_AGENTS = /python|aiohttp|httpx|go-http-client|curl\/|wget\/|apachebench|wrk\/|hey\/|k6\/|locust|jmeter|siege|autocannon|artillery|node-fetch|axios\/|undici|libwww-perl|scrapy|okhttp|bombardier|vegeta|oha\/|dart\/|java\/|powershell|termux/i;

// Payment webhooks must always get through; build assets and uploads are
// fetched many at a time by every page load, so they do not count. A database
// restore is uploaded in many small chunks one after another, so it is exempt
// from the flood limit too.
const UNLIMITED = /^\/(webhooks|build|storage|admin\/restore)\//;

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

			if (humanCheckOn(env)) {
				if (url.pathname === HUMAN_PATH && request.method === 'POST') {
					return verifyHuman(request, env);
				}
				if (isPageVisit(request, url) && !SEARCH_BOTS.test(request.headers.get('user-agent') || '') && !(await humanPassed(request, env))) {
					return humanCheckPage(env, url.pathname + url.search);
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
