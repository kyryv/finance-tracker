// Lets the app be installed and open without a connection. Own files: network first, the copy when offline.
// The Firebase SDK: copy first, those files never change. Database and sign-in traffic is never touched.
// Other apps on kyryv.github.io delete every cache that is not theirs, so the page asks for a refill at each start.
// Only caches starting with "ft2-" are deleted here.
const CACHE = 'ft2-1';
const FONTS = ['sofia-sans-latin', 'sofia-sans-latin-ext', 'sofia-sans-extra-condensed-latin', 'commissioner-cyrillic', 'commissioner-cyrillic-ext'].map((f) => `fonts/${f}.woff2`);
const SHELL = ['./', 'index.html', 'css/app.css', 'firebase-config.js', 'manifest.webmanifest', 'icon.svg', 'icons/icon-192.png', ...FONTS,
  ...['alza', 'app', 'bankview', 'boxes', 'boxview', 'charts', 'colors', 'dates', 'daypick', 'demo', 'firebase', 'importer', 'importview', 'memory', 'model', 'moneta', 'money', 'notes', 'order', 'pdf', 'picker', 'prices', 'rates', 'statement', 'store', 'suggest', 'value', 'valueview', 'window', 'xlsx'].map((f) => `js/${f}.js`)];
const SDK = ['app', 'auth', 'firestore'].map((f) => `https://www.gstatic.com/firebasejs/10.14.1/firebase-${f}.js`);
const fill = () => caches.open(CACHE).then((c) => c.addAll(SHELL).then(() => Promise.all(SDK.map((u) => c.add(u).catch(() => {})))));

self.addEventListener('install', (e) => e.waitUntil(fill().then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys()
  .then((keys) => Promise.all(keys.filter((k) => k.startsWith('ft2-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('message', (e) => { if (e.data === 'refill') e.waitUntil(caches.has(CACHE).then((ok) => ok || fill())); });
self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET') return;
  const own = url.href.startsWith(self.registration.scope), sdk = SDK.includes(url.href);
  if (!own && !sdk) return;
  const keep = (res) => { if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(url.origin + url.pathname, copy))); } return res; };
  const saved = () => caches.match(url.origin + url.pathname);
  if (sdk) e.respondWith(saved().then((hit) => hit || fetch(req).then(keep)));
  else e.respondWith(fetch(url.href, { cache: 'no-cache' }).then(keep).catch(() => saved().then((hit) => hit || (req.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
