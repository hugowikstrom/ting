// ting som installerbar webbapp. Endast statiska skalresurser cachas;
// API-svar och inloggade sidor går alltid över nätet.
const CACHE = 'ting-skal-v7'
const SKAL = [
  '/',
  '/teman.js',
  '/teman.css',
  '/kontor/blommor.svg',
  '/kontor/pixelvik.svg',
  '/stil.css',
  '/granssnitt.css',
  '/kontor/skal.css',
  '/kontor/skal.js',
  '/ikon-192.png',
  '/ikon-512.png',
  '/manifest.webmanifest',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SKAL)).then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((nycklar) => Promise.all(nycklar.filter((nyckel) => nyckel !== CACHE)
        .map((nyckel) => caches.delete(nyckel))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const begäran = event.request
  if (begäran.method !== 'GET') return
  const url = new URL(begäran.url)
  if (url.origin !== location.origin || url.pathname.startsWith('/api/')) return

  if (begäran.mode === 'navigate') {
    event.respondWith(
      fetch(begäran)
        .then((svar) => svar)
        .catch(() => caches.match('/')),
    )
    return
  }

  event.respondWith(
    fetch(begäran)
      .then((svar) => {
        if (svar.ok) {
          const kopia = svar.clone()
          caches.open(CACHE).then((cache) => cache.put(begäran, kopia))
        }
        return svar
      })
      .catch(() => caches.match(begäran)),
  )
})
