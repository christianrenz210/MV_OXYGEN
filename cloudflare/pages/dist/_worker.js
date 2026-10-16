// Cloudflare Pages entry for mv-oxygen-trading.pages.dev. Every request is
// handed to the mv-oxygen-trading Worker (../../src/index.js), so both
// Cloudflare addresses share one proxy and one set of flood rules. The Worker
// rewrites links to whichever hostname the request came in on.
export default {
	fetch(request, env) {
		return env.PROXY.fetch(request);
	},
};
