/* Athar News service worker */
const V = 'athar-v10';
const CORE = ['./', 'index.html', 'assets/css/style.css', 'assets/js/app.js', 'assets/js/assistant.js', 'assets/img/logo.svg', 'assets/img/icon-192.png', 'manifest.json', 'data/site.json', 'data/news.json'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.includes('admin')) return;
  const networkFirst = req.mode === 'navigate' || /\.(html|json)$/.test(url.pathname) || url.pathname.endsWith('/');
  if (networkFirst) {
    e.respondWith(fetch(req).then(r => { const cp = r.clone(); caches.open(V).then(c => c.put(req.url.split('?')[0], cp)); return r; })
      .catch(() => caches.match(req.url.split('?')[0]).then(r => r || caches.match('index.html'))));
  } else {
    e.respondWith(caches.match(req).then(r => r || fetch(req).then(res => { if (res.ok && !/\.(mp4|webm|mov)$/i.test(url.pathname)) { const cp = res.clone(); caches.open(V).then(c => c.put(req, cp)); } return res; })));
  }
});

/* breaking-news notifications: the push carries no data; fetch the newest breaking story and show it */
self.addEventListener('push', e => {
  e.waitUntil((async () => {
    let n = null;
    try { const list = await fetch('data/news.json?v=' + Date.now(), { cache: 'no-store' }).then(r => r.json()); list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)); n = list.find(x => x.breaking) || list[0]; } catch (err) {}
    const title = n ? (n.breaking ? 'عاجل | ' : '') + n.title : 'أثر نيوز';
    return self.registration.showNotification(title, { body: n ? (n.summary || n.category) : 'خبر جديد', icon: 'assets/img/icon-192.png', badge: 'assets/img/icon-192.png', tag: 'athar-breaking', renotify: true, dir: 'rtl', lang: 'ar', data: { url: n ? `n/${n.id}.html` : './' } });
  })());
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || './', self.registration.scope).href;
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(ws => { for (const w of ws) if ('focus' in w) { w.navigate(url); return w.focus(); } return clients.openWindow(url); }));
});
