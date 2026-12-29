// 화면 파일을 고치면 VERSION을 올린다. 그래야 휴대폰이 새 파일을 받는다.
const VERSION = 'v29';
const CACHE = `birthday-clock-${VERSION}`;
const FILES = [
  './', 'style.css', 'app.js', 'calc.js', 'items.js', 'extras.js', 'log.js', 'pages.js', 'records.js', 'update.js', 'manifest.webmanifest',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE)
    .then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then(async (keys) => {
      const old = keys.filter((k) => k.startsWith('birthday-clock-') && k !== CACHE);
      await Promise.all(old.map((k) => caches.delete(k)));
      await self.clients.claim();
      // v23까지의 화면은 스스로 바뀌지 못하므로 여기서 한 번 다시 연다. 이 작업을 기다리면 서로 멈춘다.
      if (old.some((k) => Number(k.split('-v')[1]) < 24)) reopen();
    }));
});

async function reopen() {
  for (const page of await self.clients.matchAll({ type: 'window' })) page.navigate(page.url.split('#')[0]).catch(() => {});
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  const key = request.mode === 'navigate' ? './' : request;
  event.respondWith(caches.open(CACHE)
    .then((cache) => cache.match(key))
    .then((hit) => hit || fetch(request)));
});
