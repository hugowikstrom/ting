// ting som installerbar webbapp. Statisk cache och valbart lokalt arbete.
// Bara uttryckligen valda appar och anrop får använda lokala kopior.
const CACHE = 'ting-skal-v55'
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
  '/meet/bakgrunder/kontor.svg',
  '/meet/bakgrunder/himmel.svg',
  '/meet/bakgrunder/skog.svg',
  '/nytt/nytt.css',
  '/nytt/app.js',
  '/nytt/marke.js',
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
async function offline(visaFiler = false) {
  const länkar = []
  const id = visaFiler && await läsKonto()
  if (id) {
    const { kopior, kö } = await lager(id)
    const vägar = new Set((await kopior.keys()).map(k => new URL(k.url).pathname))
    for (const [stig, namn] of [['uppgifter', 'Uppgifter'], ['kalender', 'Kalender']]) {
      if (vägar.has('/api/' + stig)) länkar.push('<p><a href="/' + stig + '">' + namn + '</a></p>')
    }
    for (const stig of vägar) {
      const match = /^\/api\/(dokument|ark)\/([a-f0-9-]+)$/.exec(stig)
      if (!match) continue
      const fil = (await läsJson(kö, stig))?.lokal ?? await läsJson(kopior, stig)
      if (!fil) continue
      const namn = String(fil.titel || 'Namnlös').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
      const app = match[1] === 'ark' ? 'Kalkylark' : 'Skrivaren'
      länkar.push('<p><a href="/' + match[1] + '?id=' + match[2] + '">' + app + ' · ' + namn + '</a></p>')
    }
  }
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
        ${länkar.length ? '<nav aria-label="Tillgängligt utan nät"><h2>På enheten</h2>' + länkar.join('') + '</nav>' : ''}
        <a href="" class="knapp offline-lank">Försök igen</a>
      </main>
    </body></html>`, {
    status: 503,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Referrer-Policy': 'same-origin',
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Content-Security-Policy': "default-src 'self'; base-uri 'none'; frame-ancestors 'self'",
    },
  })
}

self.addEventListener('fetch', (event) => {
  const begäran = event.request
  const url = new URL(begäran.url)
  if (url.origin !== location.origin) return
  const stig = url.pathname
  if (['/api/autentisering/logga-ut', '/api/autentisering/logga-in'].includes(stig) && begäran.method === 'POST') {
    event.respondWith(stängLokalt().catch(() => {}).then(() => fetch(begäran)))
    return
  }
  if (begäran.method !== 'GET') return
  if (stig === JAG || (läsbar.test(stig) && begäran.headers.has('x-ting-lokalt'))) {
    event.respondWith(läs(begäran))
    return
  }
  if (stig.startsWith('/api/')) return
  if (/^\/(dokument|ark|uppgifter|kalender)$/.test(stig) ||
      /^\/(kontor|nytt|uppgifter|kalender|ark|dokument)\/[^?]+\.(js|css|svg)$/.test(stig) ||
      ['/ark.css', '/film.js', '/film.css'].includes(stig)) {
    event.respondWith(statiskt(begäran))
    return
  }

  if (url.pathname === '/lokalt' || url.pathname.startsWith('/lokalt/')) return

  if (begäran.mode === 'navigate') {
    event.respondWith(fetch(begäran).catch(() => offline(stig === '/' || stig === '/skrivbord')))
  } else if (SKAL.includes(url.pathname) || VALFRIA.includes(url.pathname)) {
    event.respondWith(fetch(begäran).catch(() => caches.match(url.pathname, { cacheName: CACHE })))
  }
})

// När fliken försvinner kan även fetch med keepalive avbrytas. Låt
// tjänstearbetaren äga sista sparningen tills servern har svarat.
// Bara den flik som påbörjat en skrivning får fortsätta på dess svar.
// Spara endast id och version tills fliken kvitterar mottagandet.
const sparningar = new Map()

async function skriv(url, method, body, föregående) {
  if (föregående) {
    const sparad = await föregående
    if (!sparad || !Number.isInteger(sparad.version)) throw Error('Saknar bekräftad version')
    if (method === 'POST') {
      if (!/^[\w-]+$/.test(sparad.id)) throw Error('Saknar utkast')
      url.pathname += '/' + sparad.id
      method = 'PUT'
    }
    body = JSON.stringify({ ...JSON.parse(body), version: sparad.version })
  }
  const svar = await skrivMedKö(url, {
    method, body, headers: { 'content-type': 'application/json' }, redirect: 'error',
  })
  return { status: svar.status, text: await svar.text() }
}

self.addEventListener('message', event => {
  const { typ, stig, body, method, id, efter } = event.data ?? {}
  if (!event.source?.id) return
  const nyckel = event.source.id + ':' + id
  if (typ === 'kvittera-sparning') {
    sparningar.delete(nyckel)
    return
  }
  const port = event.ports[0]
  if (!port || !['slutspara', 'fortsätt-sparning'].includes(typ)) return
  const url = new URL(stig, self.location.origin)
  const tillåten = method === 'POST'
    ? ['/api/kalender', '/api/uppgifter/uppgifter', '/api/mail/meddelanden'].includes(url.pathname)
    : method === 'PUT' && /^\/api\/(dokument|presentationer|ritningar|projekt|ark|kalender|uppgifter\/uppgifter|mail\/meddelanden|drive\/objekt)\/[\w-]+$/.test(url.pathname)
  if (url.origin !== self.location.origin || !tillåten) return port.postMessage(null)
  const tidigare = sparningar.get(event.source.id + ':' + efter)
  if (typ === 'fortsätt-sparning' && tidigare?.stig !== stig) return port.postMessage(null)
  const svar = skriv(url, method, body, tidigare?.resultat)
  if (id) {
    const resultat = svar.then(({ status, text }) => {
      if (status < 200 || status >= 300) return null
      const data = JSON.parse(text)
      const sparad = data.meddelande ?? data.uppgift ?? data
      return { id: sparad.id, version: sparad.version }
    }).catch(() => null)
    sparningar.set(nyckel, { stig, resultat })
    setTimeout(() => sparningar.delete(nyckel), 30000)
  }
  event.waitUntil(svar.then(data => port.postMessage(data), () => port.postMessage(null)))
})

// Cacha endast apparnas statiska filer, aldrig en omdirigering till inloggning.
async function statiskt(begäran) {
  const cache = await caches.open(CACHE)
  const stig = new URL(begäran.url).pathname
  try {
    const svar = await fetch(begäran)
    if (svar.ok && !svar.redirected) await cache.put(stig, svar.clone()).catch(() => {})
    return svar
  } catch {
    if (begäran.mode === 'navigate' && !await läsKonto()) return offline()
    return await cache.match(stig) ?? offline()
  }
}

const JAG = '/api/autentisering/jag'
const läsbar = /^\/api\/(?:dokument|ark|uppgifter|kalender)(?:\/[\w-]+)?$/
const skrivbar = /^\/api\/(?:dokument|ark|uppgifter\/uppgifter|kalender)(?:\/[\w-]+)?$/
const aktiv = 'ting-lokal-anvandare'
const lås = jobb => navigator.locks.request('ting-lokal-skrivning', jobb)
const läsJson = async (cache, stig) => (await cache.match(stig))?.json()
const läsKonto = async () => (await läsJson(await caches.open(aktiv), JAG))?.anvandare?.id

async function stängLokalt() {
  const id = await läsKonto()
  await caches.delete(aktiv)
  if (id) await caches.delete('ting-läs-' + id)
  // Oskickade ändringar ska finnas kvar när samma person slår på läget igen.
}

async function lager(id) {
  return {
    id,
    kopior: await caches.open('ting-läs-' + id),
    kö: await caches.open('ting-kö-' + id),
  }
}

async function alla(kö) {
  return (await Promise.all((await kö.keys()).map(k => läsJson(kö, k)))).filter(Boolean)
}

function applicera(data, post, url) {
  const { stig, lokal } = post
  if (url.pathname === stig) return lokal
  const fält = stig.startsWith('/api/uppgifter/') ? 'uppgifter' : 'handelser'
  if (!data[fält] || !stig.startsWith(url.pathname + '/')) return data
  data[fält] = data[fält].filter(rad => rad.id !== lokal.id)
  const q = url.searchParams
  if (fält === 'uppgifter') {
    if (q.has('lista') && lokal.listaId !== q.get('lista')) return data
    if (q.get('status') === 'oppna' && lokal.klar) return data
    if (q.has('fran') && !(lokal.forfaller >= q.get('fran') && lokal.forfaller <= q.get('till'))) return data
  } else if (lokal.slutDatum < q.get('fran') || lokal.startDatum > q.get('till')) return data
  data[fält].push(lokal)
  return data
}

async function läs(begäran) {
  const id = await läsKonto()
  if (!id) return fetch(begäran)
  const url = new URL(begäran.url)
  const { kopior, kö } = await lager(id)
  let svar
  try {
    svar = await fetch(begäran)
    if (svar.status === 401) await stängLokalt()
    if (!svar.ok || svar.redirected) return svar
    if (url.pathname === JAG) {
      if ((await svar.clone().json()).anvandare?.id !== id) await stängLokalt()
      return svar
    }
    await kopior.put(begäran, svar.clone()).catch(() => {})
    if (url.pathname === '/api/uppgifter' && url.search === '?status=oppna') {
      await kopior.add('/api/uppgifter?status=alla').catch(() => {})
    }
  } catch {
    if (url.pathname === JAG) return (await caches.open(aktiv)).match(JAG)
    svar = await kopior.match(begäran)
    if (!svar) return Response.json({ fel: 'Öppna först vyn med nätanslutning.' }, { status: 503 })
  }
  const poster = await alla(kö)
  if (!poster.length) return svar
  return Response.json(poster.reduce((data, post) => applicera(data, post, url), await svar.json()))
}

async function hitta(kopior, stig) {
  const enkel = await läsJson(kopior, stig)
  if (enkel) return enkel
  const lista = stig.startsWith('/api/kalender/') ? '/api/kalender' : '/api/uppgifter'
  for (const nyckel of await kopior.keys()) {
    if (new URL(nyckel.url).pathname !== lista) continue
    const data = await läsJson(kopior, nyckel)
    const rad = (data?.uppgifter ?? data?.handelser ?? []).find(r => stig.endsWith('/' + r.id))
    if (rad) return rad
  }
}

function omslut(stig, rad) {
  if (stig.startsWith('/api/uppgifter/')) return { uppgift: rad }
  if (stig.startsWith('/api/kalender/')) return { handelse: rad }
  return rad
}

async function skrivMedKö(url, val) {
  if (!skrivbar.test(url.pathname)) return fetch(url, val)
  const id = await läsKonto()
  if (!id) return fetch(url, val)
  return lås(async () => {
    const { kö, kopior } = await lager(id)
    let stig = url.pathname
    const kropp = JSON.parse(val.body)
    const tidigare = await läsJson(kö, stig)
    if (!tidigare) {
      const kvitto = await läsJson(kopior, '/kvitto' + stig)
      if (kvitto && !kvitto.sammanslagen && kropp.version === kvitto.lokalVersion) {
        kropp.version = kvitto.version
        stig = url.pathname = kvitto.stig
        val.body = JSON.stringify(kropp)
      }
      try {
        const svar = await fetch(url, val)
        if (svar.ok) {
          const data = await svar.clone().json()
          const rad = data.uppgift ?? data.handelse ?? data
          const plats = val.method === 'POST' ? stig + '/' + rad.id : stig
          await uppdatera(kopior, plats, rad).catch(() => {})
        }
        return svar
      } catch {
        if (val.method === 'POST' && navigator.onLine) throw Error('Okänt resultat')
      }
    }
    const ny = val.method === 'POST'
    const bas = tidigare?.lokal ?? (ny ? {} : await hitta(kopior, stig))
    if (!bas || kropp.omfattning || kropp.upprepning || bas.upprepning || kropp.aterstallId || kropp.skapaMeet) {
      return Response.json({ fel: 'Den här ändringen kräver nätanslutning.' }, { status: 503 })
    }
    if (!ny && bas.version !== kropp.version) {
      return Response.json({ fel: 'En annan flik har ändrat posten.', aktuell: bas }, { status: 409 })
    }
    const radId = ny ? 'lokal-' + crypto.randomUUID() : bas.id
    const sökväg = ny ? stig + '/' + radId : stig
    const lokal = {
      ...bas, ...kropp, id: radId, version: -Math.floor(Math.random() * 2 ** 48) - 1,
      andrad: new Date().toISOString(),
    }
    if (kropp.deltagare) lokal.deltagare = kropp.deltagare.map(id => bas.deltagare?.find(d => d.id === id) ?? { id })
    const ändring = { ...tidigare?.ändring, ...kropp, version: tidigare ? tidigare.ändring.version : kropp.version }
    const post = { ...tidigare, stig: sökväg, mål: tidigare?.mål ?? url.href, metod: tidigare?.metod ?? val.method, lokal, ändring }
    if (!tidigare && stig.startsWith('/api/ark/')) post.bas = bas
    await kö.put(sökväg, Response.json(post))
    await meddela(id)
    return Response.json(omslut(sökväg, lokal))
  })
}

async function uppdatera(kopior, stig, lokal) {
  if (!lokal?.id) return
  if (/^\/api\/(ark|dokument)\//.test(stig)) return kopior.put(stig, Response.json(lokal))
  for (const nyckel of await kopior.keys()) {
    const url = new URL(nyckel.url)
    if (!['/api/uppgifter', '/api/kalender'].includes(url.pathname) || !stig.startsWith(url.pathname + '/')) continue
    const data = await läsJson(kopior, nyckel)
    await kopior.put(nyckel, Response.json(applicera(data, { stig, lokal }, url)))
  }
}

async function meddela(id) {
  const poster = await alla((await lager(id)).kö)
  const fel = poster.find(p => p.fel)
  for (const flik of await self.clients.matchAll()) {
    flik.postMessage({ typ: 'lokalt-läge', id, antal: poster.length, fel: fel?.fel, stig: fel?.stig, version: fel?.lokal.version })
  }
}

// En öppen arkflik har hela formelmotorn. Låt fliken räkna på fristående
// kopior medan skrivlåset fortfarande skyddar köposten.
async function förenaArk(post, annan) {
  const flik = (await self.clients.matchAll()).find(f => new URL(f.url).pathname === '/ark')
  if (!flik) return null
  const { port1, port2 } = new MessageChannel()
  const svar = new Promise(klar => {
    const timer = setTimeout(() => klar(null), 8000)
    port1.onmessage = ({ data }) => {
      clearTimeout(timer)
      klar(data)
    }
  })
  flik.postMessage({ typ: 'ark-förena', bas: post.bas, lokal: post.lokal, annan }, [port2])
  return svar.finally(() => port1.close())
}

async function synka(id) {
  const { kö, kopior } = await lager(id)
  for (const post of await alla(kö)) {
    if (post.fel) continue
    const kontroll = await fetch(JAG)
    if (!kontroll.ok || (await kontroll.json()).anvandare.id !== id || await läsKonto() !== id) return
    // Ett POST med förlorat svar får inte skickas automatiskt två gånger.
    if (post.metod === 'POST') {
      post.fel = 'Kontrollera om posten redan skapats'
      await kö.put(post.stig, Response.json(post))
    }
    const skicka = kropp => fetch(post.mål, {
      method: post.metod, redirect: 'error',
      headers: { 'content-type': 'application/json' }, body: JSON.stringify(kropp),
    })
    let svar = await skicka(post.ändring)
    let sammanslagen = false
    if (svar.status === 409 && post.bas && post.stig.startsWith('/api/ark/')) {
      const { aktuell } = await svar.json()
      const resultat = aktuell && await förenaArk(post, aktuell)
      if (!resultat) continue
      if (resultat.bok) {
        svar = await skicka(resultat.bok)
        sammanslagen = true
      } else post.fel = resultat.konflikt
    }
    if (!svar.ok) {
      post.fel ||= svar.status === 409 ? 'Konflikt med servern' : 'Kunde inte spara (' + svar.status + ')'
      await kö.put(post.stig, Response.json(post))
      continue
    }
    const data = await svar.json()
    const rad = data.uppgift ?? data.handelse ?? data
    const stig = post.stig.replace(/[^/]+$/, rad.id)
    await uppdatera(kopior, stig, rad)
    await kopior.put('/kvitto' + post.stig, Response.json({ stig, sammanslagen, version: rad.version, lokalVersion: post.lokal.version }))
    await kö.delete(post.stig)
    for (const flik of await self.clients.matchAll()) {
      flik.postMessage({
        typ: 'lokalt-sparad', id, stig, sammanslagen: sammanslagen ? rad : null, lokaltId: post.lokal.id,
        lokalVersion: post.lokal.version, serverId: rad.id, version: rad.version,
      })
    }
  }
}

self.addEventListener('message', event => {
  const { typ, id, stig } = event.data ?? {}
  if (!typ?.startsWith?.('lokalt-') || !id) return
  event.waitUntil(lås(async () => {
    if (typ === 'lokalt-start') {
      const svar = await fetch(JAG)
      if (svar.ok && (await svar.clone().json()).anvandare.id === id) {
        await (await caches.open(aktiv)).put(JAG, svar)
        event.source.postMessage({ typ: 'lokalt-klart', id })
      }
      return
    }
    if (id !== await läsKonto()) return
    const { kö } = await lager(id)
    if (typ === 'lokalt-stopp' && !(await kö.keys()).length) {
      await stängLokalt()
      event.source.postMessage({ typ: 'lokalt-klart', id })
      return
    }
    if (typ === 'lokalt-kopia') {
      const post = await läsJson(kö, stig)
      if (post?.fel) event.source.postMessage({ typ: 'lokalt-fil', id, post })
    }
    if (typ === 'lokalt-radera') {
      const post = await läsJson(kö, stig)
      if (post?.fel && post.lokal.version === event.data.version) await kö.delete(stig)
    }
    if (typ === 'lokalt-synka') await synka(id).catch(() => {})
    await meddela(id)
  }))
})

// ——— Webbpush: frågan "Logga in på ting nu?" ————————————————————
//
// ting på telefonen är andra faktor för en inloggning någon annanstans.
// Nyttolasten är krypterad hela vägen hit — pushtjänsten kan inte läsa den.
// Att neka går direkt från aviseringen, eftersom ett nekande alltid är
// ofarligt. Att godkänna kräver att man öppnar sidan och ser var ifrån
// frågan kom: ingen ska kunna råka släppa in någon annan med ett tryck.

const GODKÄNN_SIDA = '/sakerhet.html'

self.addEventListener('push', (event) => {
  let data = null
  try {
    data = event.data?.json()
  } catch {
    data = null
  }
  if (data?.typ !== 'godkannande' || !data.fraga) return
  const rader = [data.plats, data.webblasare].filter(Boolean).join(' · ')
  event.waitUntil(self.registration.showNotification('Logga in på ting nu?', {
    body: `${rader}\nSiffrorna ska vara ${data.kontrollkod}`,
    tag: 'ting-godkannande-' + data.fraga,
    renotify: true,
    requireInteraction: true,
    icon: '/ikon-192.png',
    badge: '/ikon-192.png',
    data: { fraga: data.fraga },
    actions: [{ action: 'neka', title: 'Neka' }, { action: 'visa', title: 'Visa' }],
  }))
})

self.addEventListener('notificationclick', (event) => {
  const fraga = event.notification.data?.fraga
  event.notification.close()
  if (!fraga) return
  if (event.action === 'neka') {
    event.waitUntil(fetch('/api/autentisering/godkannande/svara', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ fraga, svar: 'neka' }),
    }).catch(() => {}))
    return
  }
  const mål = GODKÄNN_SIDA + '?godkann=' + encodeURIComponent(fraga)
  event.waitUntil((async () => {
    for (const flik of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) {
      if (new URL(flik.url).pathname !== GODKÄNN_SIDA || !('focus' in flik)) continue
      flik.postMessage({ typ: 'godkannande', fraga })
      return flik.focus()
    }
    return self.clients.openWindow(mål)
  })())
})
