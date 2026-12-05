// ============================================================
// GIVORA — ZERO-STALE-CACHE PWA SERVICE WORKER
// Satisfies native Android/Chrome/Edge PWA installability while
// ALWAYS fetching live pages & APIs from the network (zero stale cache!).
// ============================================================

const SW_VERSION = 'givora-pwa-v1';

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // Clear any old caches so users never see stale content
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  // Always go straight to network for live data — only show luxury offline fallback on navigation failure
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
