// ============================================================
// GIVORA — ZERO-STALE-CACHE PWA SERVICE WORKER + WEB PUSH
// SW_VERSION: 2026-12-08-v4 (forces immediate cache purge for returning visitors)
// 1. Always fetches live pages/APIs from network (zero stale cache!)
// 2. Receives & displays rich luxury GIVORA push notifications even when closed!
// ============================================================

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
      await self.clients.claim();
    })()
  );
});

// Rich Luxury Push Notifications Handler (works even when app & browser are closed)
self.addEventListener('push', (event) => {
  let payload = {
    campaignId: '',
    title: 'GIVORA — جيفورا',
    body: 'اكتشف أحدث العروض والمنتجات المميزة في جيفورا الآن.',
    url: '/ar',
    image: '',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: 'givora-notification',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  const options = {
    body: payload.body,
    icon: payload.icon || '/icon-192.png',
    badge: payload.badge || '/icon-192.png',
    ...(payload.image ? { image: payload.image } : {}),
    tag: payload.tag || 'givora-notification',
    renotify: true,
    dir: 'rtl',
    lang: 'ar',
    vibrate: [120, 60, 120],
    data: {
      url: payload.url || '/ar',
      campaignId: payload.campaignId || '',
    },
  };

  event.waitUntil(self.registration.showNotification(payload.title, options));
});

// Track click + open the exact product / offer / order page when customer taps notification
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const notifData = event.notification.data || {};
  const targetUrl = notifData.url || '/ar';
  const campaignId = notifData.campaignId || '';

  const trackPromise = campaignId
    ? fetch('/api/push/track-click', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ campaignId }),
        keepalive: true,
      }).catch(() => {})
    : Promise.resolve();

  event.waitUntil(
    Promise.all([
      trackPromise,
      (async () => {
        const allClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        for (const client of allClients) {
          if ('focus' in client) {
            await client.focus();
            if ('navigate' in client) {
              await client.navigate(targetUrl).catch(() => {});
            }
            return;
          }
        }
        if (self.clients.openWindow) {
          await self.clients.openWindow(targetUrl);
        }
      })(),
    ])
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(
        () =>
          new Response(
            `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>GIVORA — لا يوجد اتصال بالإنترنت</title>
  <style>
    body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#09090B;color:#fff;font-family:system-ui,-apple-system,sans-serif;text-align:center;padding:24px;}
    .box{max-width:360px}
    .logo{font-size:24px;font-weight:900;letter-spacing:0.28em;margin-bottom:14px}
    .bar{width:44px;height:2px;background:#D4AF37;margin:0 auto 20px}
    h1{font-size:18px;margin:0 0 8px}
    p{font-size:13px;color:#a1a1aa;line-height:1.7;margin:0 0 20px}
    button{background:#fff;color:#09090B;border:none;padding:12px 24px;border-radius:8px;font-weight:700;font-size:13px;cursor:pointer}
  </style>
</head>
<body>
  <div class="box">
    <div class="logo">GIVORA</div>
    <div class="bar"></div>
    <h1>انقطع الاتصال بالإنترنت</h1>
    <p>تأكد من اتصالك بالإنترنت ثم اضغط إعادة المحاولة للمتابعة في تطبيق جيفورا.</p>
    <button onclick="location.reload()">إعادة المحاولة</button>
  </div>
</body>
</html>`,
            {
              status: 503,
              headers: { 'Content-Type': 'text/html; charset=utf-8' },
            }
          )
      )
    );
  }
});
