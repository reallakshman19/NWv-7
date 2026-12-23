/* Service Worker for News & Weather App */
// CacheStorage is origin-wide, unlike service-worker registration scope.
const SCOPE_PATH = new URL(self.registration.scope).pathname;
const CACHE_PREFIX = 'news-weather-app-scope-' + encodeURIComponent(SCOPE_PATH) + '-';
const CACHE_NAME = CACHE_PREFIX + 'v2-independent-release';
// Program files carry a hash of their content in their name, so a kept copy can never be out of date.
const PROGRAM_CACHE = CACHE_PREFIX + 'program-v1';
const PROGRAM_FILE = /\/assets\/[^/]+-[\w-]{8}\.(?:js|css|woff2?)$/;
const PROGRAM_TYPE = /javascript|text\/css|font/i;
const PROGRAM_FILES_KEPT = 300;
const BASE_PATH = './';

const PRECACHE_URLS = [
    BASE_PATH,
    `${BASE_PATH}index.html`,
    `${BASE_PATH}app-icon.svg`,
    `${BASE_PATH}manifest.json`
];

function isRuntimeDataRequest(url) {
    return url.pathname.includes('/newsdata/') ||
        // Quote publication validity belongs to the Market v4 source-clock layer.
        // Never serve it from the app-shell service-worker fallback cache.
        [
            '/data/market_snapshot.json',
            '/data/mutual_fund_snapshot.json',
            '/data/market_source_health.json',
            '/data/market_metrics.json',
        ].some(path => url.pathname.endsWith(path)) ||
        url.pathname.includes('/api/datasets/') ||
        url.pathname.includes('/preview/sections/') ||
        url.pathname.includes('/v1/sections/');
}

self.addEventListener('install', (event) => {
    self.skipWaiting();
    event.waitUntil((async () => {
        const cache = await caches.open(CACHE_NAME);
        await Promise.all(PRECACHE_URLS.map(async (url) => {
            const response = await fetch(url, { cache: 'reload' });
            if (response.ok) await cache.put(url, response.clone());
        }));
    })());
});

self.addEventListener('activate', (event) => {
    event.waitUntil((async () => {
        const cacheNames = await caches.keys();
        await Promise.all(cacheNames.map((cacheName) => {
            if (cacheName.startsWith(CACHE_PREFIX) && cacheName !== CACHE_NAME && cacheName !== PROGRAM_CACHE) {
                return caches.delete(cacheName);
            }
            return Promise.resolve();
        }));
        await self.clients.claim();
    })());
});

async function keepProgramFile(cache, request, response) {
    try {
        await cache.put(request, response);
        // Files of older releases stay until there are too many. The cache lists the oldest first.
        const kept = await cache.keys();
        await Promise.all(kept.slice(0, Math.max(0, kept.length - PROGRAM_FILES_KEPT)).map((old) => cache.delete(old)));
    } catch {
        // No room on the device: the page still has its file from the network.
    }
}

/** From the device when it is there, otherwise from the network once. */
async function programFile(event) {
    const cache = await caches.open(PROGRAM_CACHE);
    const kept = await cache.match(event.request, { ignoreVary: true });
    if (kept) return kept;
    const response = await fetch(event.request);
    // A host can answer a missing file with its start page. Never keep that under a program file's name.
    if (response.ok && PROGRAM_TYPE.test(response.headers.get('Content-Type') || '')) {
        event.waitUntil(keepProgramFile(cache, event.request, response.clone()));
    }
    return response;
}

self.addEventListener('fetch', (event) => {
    const request = event.request;
    const url = new URL(request.url);

    if (request.method !== 'GET') return;
    if (/(?:^|\/)(?:\.netlify|api|\.git|\.env)(?:\/|$)/i.test(url.pathname)) return;

    // Dataset freshness belongs to the dataset authority, never the app-shell cache.
    if (isRuntimeDataRequest(url)) return;

    // Do not proxy or cache third-party requests.
    if (url.origin !== self.location.origin || !url.pathname.startsWith(SCOPE_PATH)) return;

    if (PROGRAM_FILE.test(url.pathname)) {
        event.respondWith(programFile(event));
        return;
    }

    const staticAsset = /\.(?:js|css|svg|png|webp|ico|woff2?|html|json)$/i.test(url.pathname);
    if (request.mode !== 'navigate' && !staticAsset) return;
    if (url.pathname.includes('/data/')) return;
    event.respondWith((async () => {
        const cache = await caches.open(CACHE_NAME);

        try {
            const response = await fetch(request, { cache: 'no-store' });
            if (response && response.ok && !/no-store|private/i.test(response.headers.get('Cache-Control') || '')) {
                await cache.put(request, response.clone());
            }
            return response;
        } catch {
            const cached = await cache.match(request);
            if (cached) return cached;

            if (request.mode === 'navigate') {
                const fallback = await cache.match(`${BASE_PATH}index.html`);
                if (fallback) return fallback;
            }

            return new Response('Offline', {
                status: 503,
                statusText: 'Offline'
            });
        }
    })());
});

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const following = event.notification.data?.newsnweatherFollowing === true;
    const target = following ? new URL('#/following', self.registration.scope).href : BASE_PATH;

    event.waitUntil(
        self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
            for (let i = 0; i < windowClients.length; i++) {
                const client = windowClients[i];
                if (client.url.startsWith(self.registration.scope) && 'focus' in client) {
                    if (following) {
                        return typeof client.navigate === 'function'
                            ? client.navigate(target).then(next => (next || client).focus(), () => client.focus())
                            : self.clients.openWindow(target);
                    }
                    client.postMessage({ type: 'NOTIFICATION_CLICK', action: event.action });
                    return client.focus();
                }
            }
            if (self.clients.openWindow) {
                return self.clients.openWindow(target);
            }
            return null;
        })
    );
});
