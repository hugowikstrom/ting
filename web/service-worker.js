// ting som installerbar webbapp. Endast statiska skalresurser cachas;
// API-svar och inloggade sidor går alltid över nätet.
const CACHE = 'ting-skal-v14'
const SKAL = [
  '/teman.js',
  '/teman.css',
  '/kontor/blommor.svg',
  '/kontor/pixelvik.svg',
  '/stil.css',
  '/granssnitt.css',
  '/inloggning/inloggning.css',
  '/ikon-192.png',
  '/ikon-512.png',
  '/manifest.webmanifest',
]
// Kräver inloggning och får därför saknas utan att installationen faller.
const VALFRIA = [
  '/nytt/nytt.css',
  '/nytt/app.js',
  '/nytt/nytt.json',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(SKAL)
        .then(() => Promise.all(VALFRIA.map((stig) => cache.add(stig).catch(() => {})))))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((nycklar) => Promise.all(nycklar.filter((nyckel) => nyckel.startsWith('ting-skal-') && nyckel !== CACHE)
        .map((nyckel) => caches.delete(nyckel))))
      .then(() => self.clients.claim()),
  )
})

// Behåll adressen så att även djuplänkar kan öppnas igen efter avbrottet.
function offline() {
  return new Response(`<!doctype html>
    <html lang="sv">
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="theme-color" content="#fffefa">
    <title>Ingen anslutning · ting</title>
    <script src="/teman.js"></script>
    <link rel="stylesheet" href="/teman.css">
    <link rel="stylesheet" href="/stil.css">
    <link rel="stylesheet" href="/granssnitt.css">
    <link rel="stylesheet" href="/inloggning/inloggning.css">
    <body class="inloggning-sida">
      <main class="inloggningskort">
        <header class="inloggning-topp">
          <p class="inloggning-loga logga">t<span class="logga-i">i</span>ng</p>
          <h1>Ingen anslutning</h1>
          <p>Det går inte att nå ting. Kontrollera din internetanslutning och försök igen.</p>
        </header>
        <a href="" class="knapp offline-lank">Försök igen</a>
      </main>
    </body></html>`, {
    status: 503,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': "default-src 'self'; base-uri 'none'; frame-ancestors 'self'",
    },
  })
}

self.addEventListener('fetch', (event) => {
  const begäran = event.request
  if (begäran.method !== 'GET') return
  const url = new URL(begäran.url)
  if (url.origin !== location.origin || url.pathname.startsWith('/api/')) return

  if (url.pathname === '/lokalt' || url.pathname.startsWith('/lokalt/')) return

  if (begäran.mode === 'navigate') {
    event.respondWith(fetch(begäran).catch(offline))
  } else if (SKAL.includes(url.pathname) || VALFRIA.includes(url.pathname)) {
    event.respondWith(fetch(begäran).catch(() => caches.match(url.pathname, { cacheName: CACHE })))
  }
})

// När fliken försvinner kan även fetch med keepalive avbrytas. Låt
// tjänstearbetaren äga sista sparningen tills servern har svarat.
self.addEventListener('message', event => {
  if (event.data?.typ !== 'slutspara' || !event.ports[0]) return
  const { stig, body, method } = event.data
  const url = new URL(stig, self.location.origin)
  const tillåten = method === 'POST'
    ? url.pathname === '/api/mail/meddelanden'
    : method === 'PUT' && /^\/api\/(dokument|presentationer|ritningar|ark|uppgifter\/uppgifter|mail\/meddelanden|drive\/objekt)\/[\w-]+$/.test(url.pathname)
  const port = event.ports[0]
  if (url.origin !== self.location.origin || !tillåten) return port.postMessage(null)
  event.waitUntil(fetch(url, {
    method, body, headers: { 'content-type': 'application/json' }, redirect: 'error',
  }).then(async svar => {
    port.postMessage({ status: svar.status, text: await svar.text() })
  }).catch(() => port.postMessage(null)))
})
