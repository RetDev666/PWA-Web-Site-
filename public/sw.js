// ─── Service Worker — Лапа Допомоги ──────────────────────────────────────────
const CACHE_NAME = 'lapa-v2';
const OFFLINE_URL = '/offline.html';

// Static assets to cache on install
const PRECACHE_ASSETS = [
    '/',
    '/index.html',
    '/animals.html',
    '/map.html',
    '/sos.html',
    '/login.html',
    '/register.html',
    '/offline.html',
    '/css/style.css',
    '/js/auth.js',
    '/js/paw-trail.js',
    '/js/pwa.js',
    '/js/theme-toggle.js',
    '/js/lightbox.js',
    '/js/realtime.js',
    '/manifest.json',
    '/icons/icon.svg',
    '/icons/icon-512.png',
];

// ─── Install ──────────────────────────────────────────────────────────────────
self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            return cache.addAll(PRECACHE_ASSETS.map(url => new Request(url, { cache: 'reload' })));
        }).then(() => self.skipWaiting())
    );
});

// ─── Activate ─────────────────────────────────────────────────────────────────
self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(
                keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))
            )
        ).then(() => self.clients.claim())
    );
});

// ─── Fetch ────────────────────────────────────────────────────────────────────
self.addEventListener('fetch', (event) => {
    const { request } = event;
    const url = new URL(request.url);

    // Skip non-GET and cross-origin
    if (request.method !== 'GET' || url.origin !== location.origin) return;

    // API calls — Network first, then fail silently
    if (url.pathname.startsWith('/api/')) {
        event.respondWith(
            fetch(request).catch(() => new Response(
                JSON.stringify({ error: 'Відсутнє з\'єднання з інтернетом' }),
                { status: 503, headers: { 'Content-Type': 'application/json' } }
            ))
        );
        return;
    }

    // Navigation (HTML pages) — Network first, fallback to cached, then offline page
    if (request.mode === 'navigate') {
        event.respondWith(
            fetch(request)
                .then(response => {
                    const clone = response.clone();
                    caches.open(CACHE_NAME).then(cache => cache.put(request, clone));
                    return response;
                })
                .catch(async () => {
                    const cached = await caches.match(request);
                    return cached || caches.match(OFFLINE_URL);
                })
        );
        return;
    }

    // Static assets — Cache first, then network
    event.respondWith(
        caches.match(request).then(cached => {
            if (cached) return cached;
            return fetch(request).then(response => {
                if (response.ok) {
                    const clone = response.clone();
                    caches.open(CACHE_NAME).then(cache => cache.put(request, clone));
                }
                return response;
            }).catch(() => new Response('', { status: 408 }));
        })
    );
});

// ─── Push Notifications ──────────────────────────────────────────────────────
self.addEventListener('push', (event) => {
    if (!event.data) return;
    let data;
    try { data = event.data.json(); } catch { data = { title: 'Лапа Допомоги', body: event.data.text() }; }

    const options = {
        body: data.body || '',
        icon: '/icons/icon-512.png',
        badge: '/icons/icon-512.png',
        data: { url: data.url || '/' },
        vibrate: [200, 100, 200],
        tag: data.tag || 'lapa-notification',
        renotify: true,
        requireInteraction: data.requireInteraction || false,
        actions: [
            { action: 'open', title: '🐾 Відкрити' },
            { action: 'close', title: 'Закрити' }
        ]
    };

    event.waitUntil(
        self.registration.showNotification(data.title || 'Лапа Допомоги', options)
    );
});

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const url = event.notification.data?.url || '/';

    if (event.action === 'close') return;

    event.waitUntil(
        clients.matchAll({ type: 'window', includeUncontrolled: true }).then(windowClients => {
            // Focus existing window if available
            for (const client of windowClients) {
                if (client.url.includes(self.location.origin) && 'focus' in client) {
                    client.navigate(url);
                    return client.focus();
                }
            }
            // Otherwise open a new one
            return clients.openWindow(url);
        })
    );
});
