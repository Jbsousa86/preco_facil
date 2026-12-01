const CACHE_NAME = 'mercado-local-v122';
const FILES_TO_CACHE = [
    '/', '/index.html', '/assets/style.css', '/assets/app.js',
    '/manifest.json', '/assets/pwa-icon.svg', '/assets/push-icon.svg', '/assets/push-banner.svg'
];

self.addEventListener('install', event => {
    event.waitUntil((async () => {
        const cache = await caches.open(CACHE_NAME);
        await Promise.allSettled(FILES_TO_CACHE.map(path => cache.add(path)));
        await self.skipWaiting();
    })());
});

self.addEventListener('activate', event => {
    event.waitUntil((async () => {
        const keys = await caches.keys();
        await Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key)));
        await self.clients.claim();
    })());
});

self.addEventListener('fetch', event => {
    const request = event.request;
    const url = new URL(request.url);
    if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
    const cacheable = url.pathname === '/' || url.pathname === '/index.html' ||
        url.pathname.startsWith('/assets/') || url.pathname === '/manifest.json';
    if (!cacheable) return;

    event.respondWith((async () => {
        try {
            const response = await fetch(request);
            if (response.ok) {
                const cache = await caches.open(CACHE_NAME);
                cache.put(request, response.clone()).catch(() => {});
            }
            return response;
        } catch (error) {
            const cached = await caches.match(request, { ignoreSearch: true });
            if (cached) return cached;
            if (request.mode === 'navigate') return caches.match('/index.html');
            throw error;
        }
    })());
});

self.addEventListener('push', event => {
    let payload = {};
    try { payload = event.data ? event.data.json() : {}; } catch (error) {}
    const title = payload.title || 'Mercado Local';
    const icon = payload.icon ? new URL(payload.icon, self.location.origin).href : '/assets/push-icon.svg';
    const badge = payload.badge ? new URL(payload.badge, self.location.origin).href : '/assets/push-icon.svg';
    const image = payload.image ? new URL(payload.image, self.location.origin).href : '/assets/push-banner.svg';
    const options = {
        body: payload.body || 'Conectando você ao que é nosso. Há uma novidade na sua cidade.',
        icon,
        badge,
        image,
        lang: 'pt-BR',
        tag: payload.tag || 'mercado-local-notification',
        renotify: Boolean(payload.renotify),
        vibrate: [200, 100, 200],
        sound: '/assets/notification.mp3',
        data: { url: payload.url || '/' }
    };
    event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', event => {
    event.notification.close();
    let target;
    try {
        target = new URL(event.notification.data?.url || '/', self.location.origin);
    } catch (error) {
        target = new URL('/', self.location.origin);
    }
    if (target.protocol !== 'http:' && target.protocol !== 'https:') return;
    event.waitUntil((async () => {
        if (target.origin !== self.location.origin) {
            return self.clients.openWindow(target.href);
        }
        const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        for (const client of windows) {
            if (new URL(client.url).origin === target.origin) {
                await client.navigate(target.href);
                return client.focus();
            }
        }
        return self.clients.openWindow(target.href);
    })());
});
