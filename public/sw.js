/*
 * MV Oxygen service worker — makes the site installable and lets it open
 * offline showing pages that were already visited online.
 *
 * Design goals, in order:
 *  1. Never hurt the online experience. Pages use network-first, so an online
 *     visitor always gets the live, fresh response; the cache is only a
 *     fallback used when the network is unreachable.
 *  2. Content-hashed build assets (/build/*) are immutable, so they are
 *     cache-first and stay available offline.
 *  3. Only successful (200), basic same-origin responses are cached, so the
 *     Turnstile "verify you are human" page (403) is never stored.
 *
 * Offline CANNOT run the server: creating a rental, confirming a payment, or
 * loading data never seen before needs a connection. This only replays what
 * was already fetched, for demonstrating the UI.
 */
const VERSION = 'v1';
const PAGE_CACHE = `mv-pages-${VERSION}`;
const ASSET_CACHE = `mv-assets-${VERSION}`;
const PRECACHE = `mv-precache-${VERSION}`;

// The shell shown when offline with nothing cached for the requested page.
const OFFLINE_URL = '/offline.html';
const PRECACHE_URLS = [OFFLINE_URL, '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png', '/images/mv-oxygen-logo.png'];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(PRECACHE).then((cache) => cache.addAll(PRECACHE_URLS)).then(() => self.skipWaiting()),
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(
                keys.filter((k) => ![PAGE_CACHE, ASSET_CACHE, PRECACHE].includes(k)).map((k) => caches.delete(k)),
            ),
        ).then(() => self.clients.claim()),
    );
});

// Let the page tell a waiting worker to take over immediately.
self.addEventListener('message', (event) => {
    if (event.data === 'skipWaiting') self.skipWaiting();
});

function isBuildAsset(url) {
    return url.pathname.startsWith('/build/') || url.pathname.startsWith('/icons/') || url.pathname === '/images/mv-oxygen-logo.png';
}

function isFontAsset(url) {
    return url.hostname === 'fonts.bunny.net';
}

async function cacheFirst(request, cacheName) {
    const cache = await caches.open(cacheName);
    const hit = await cache.match(request);
    if (hit) return hit;
    const response = await fetch(request);
    if (response && (response.status === 200 || response.type === 'opaque')) {
        cache.put(request, response.clone());
    }
    return response;
}

async function networkFirstPage(request) {
    const cache = await caches.open(PAGE_CACHE);
    try {
        const response = await fetch(request);
        // Only store a real, same-origin page — not the 403 human-check page.
        if (response && response.status === 200 && response.type === 'basic') {
            cache.put(request, response.clone());
        }
        return response;
    } catch {
        const hit = (await cache.match(request)) || (await cache.match(request, { ignoreSearch: true }));
        if (hit) return hit;
        const offline = await caches.match(OFFLINE_URL);
        return offline || new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } });
    }
}

self.addEventListener('fetch', (event) => {
    const { request } = event;
    if (request.method !== 'GET') return;

    let url;
    try {
        url = new URL(request.url);
    } catch {
        return;
    }

    // Never touch Turnstile, analytics, or other third parties except fonts.
    if (url.origin !== self.location.origin && !isFontAsset(url)) return;

    if (isBuildAsset(url) || isFontAsset(url)) {
        event.respondWith(cacheFirst(request, ASSET_CACHE));
        return;
    }

    // Page navigations (and Inertia's XHR page fetches) use network-first.
    const accept = request.headers.get('accept') || '';
    if (request.mode === 'navigate' || accept.includes('text/html') || request.headers.get('x-inertia')) {
        event.respondWith(networkFirstPage(request));
    }
});
