/* Service Worker for News & Weather App */
// CacheStorage is origin-wide, unlike service-worker registration scope.
const SCOPE_PATH = new URL(self.registration.scope).pathname;
const CACHE_PREFIX = 'news-weather-app-scope-' + encodeURIComponent(SCOPE_PATH) + '-';
const CACHE_NAME = CACHE_PREFIX + 'v1-independent-release';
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
            if (cacheName.startsWith(CACHE_PREFIX) && cacheName !== CACHE_NAME) {
                return caches.delete(cacheName);
            }
            return Promise.resolve();
        }));
        await self.clients.claim();
    })());
});

self.addEventListener('fetch', (event) => {
    const request = event.request;
    const url = new URL(request.url);

    if (request.method !== 'GET') return;
    if (/(?:^|\/)(?:\.netlify|api|\.git|\.env)(?:\/|$)/i.test(url.pathname)) return;

    // Dataset freshness belongs to the dataset authority, never the app-shell cache.
    if (isRuntimeDataRequest(url)) return;

    // Do not proxy or cache third-party requests.
    if (url.origin !== self.location.origin || !url.pathname.startsWith(SCOPE_PATH)) return;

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
