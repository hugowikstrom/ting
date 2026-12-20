import variant from '@jitl/quickjs-wasmfile-release-sync'
import { newQuickJSWASMModuleFromVariant, newVariant } from 'quickjs-emscripten-core'
import { Buffer } from 'buffer'

self.addEventListener('install', e => e.waitUntil((async () => {
  const cache = await caches.open(CACHE)
  await cache.addAll(RESURSER.map(fil => new Request('/' + fil, {cache:'reload'})))
  await self.skipWaiting()
})()))

self.addEventListener('activate', e => e.waitUntil((async () => {
  await self.clients.claim()
  for (const namn of await caches.keys()) {
    if (namn.startsWith('ting-wasm-') && namn !== CACHE) await caches.delete(namn)
  }
})()))

async function statisk(stig) {
  const cache = await caches.open(CACHE)
  return await cache.match(stig) ?? fetch(stig)
}

// En kö per ursprung, även när flera flikar är öppna. Svara först
// när IndexedDB har bekräftat hela ändringen inklusive Drive-index.
let kö = Promise.resolve()
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url)
  if (url.origin !== location.origin) return
  if (!url.pathname.startsWith('/api/')) {
    let stig = url.pathname.slice(1).replace(/\/$/, '')
    if (!stig) stig = 'index.html'
    else if (!stig.includes('.')) stig += '/index.html'
    if (RESURSER.includes(stig)) e.respondWith(statisk('/' + stig))
    return
  }
  kö = kö.then(() => hantera(e.request, url)).catch(fel => {
    återställ()
    console.error(fel)
    return Response.json({ fel:'Kunde inte läsa eller spara lokala data' }, {status:500})
  })
  e.respondWith(kö)
})

const databas = new Promise((klar, fel) => {
  const öppna = indexedDB.open('ting-lokalt', 1)
  öppna.onupgradeneeded = () => öppna.result.createObjectStore('ting')
  öppna.onsuccess = () => klar(öppna.result)
  öppna.onerror = () => fel(öppna.error)
})

async function lagra(värde) {
  const db = await databas
  return new Promise((klar, fel) => {
    const tx = db.transaction('ting', värde ? 'readwrite' : 'readonly')
    const tabell = tx.objectStore('ting')
    const fråga = värde ? tabell.put(värde, 'filer') : tabell.get('filer')
    tx.oncomplete = () => klar(fråga.result ?? '{}')
    tx.onabort = () => fel(tx.error)
  })
}

let motor, vm, sparat
function återställ() {
  vm?.dispose()
  vm = null
}

function kör(kod) {
  const värde = vm.unwrapResult(vm.evalCode(kod))
  try { return vm.dump(värde) } finally { värde.dispose() }
}

async function starta() {
  motor ??= await newQuickJSWASMModuleFromVariant(newVariant(variant, {
    wasmBinary: await (await statisk('/quickjs.wasm')).arrayBuffer(),
  }))
  vm = motor.newContext()
  function bind(namn, funktion) {
    const fn = vm.newFunction(namn, (...args) =>
      vm.newString(funktion(...args.map(arg => vm.dump(arg))) ?? ''))
    vm.setProp(vm.global, namn, fn)
    fn.dispose()
  }
  bind('nyttId', () => crypto.randomUUID())
  bind('logga', (...args) => console.error(...args))
  bind('tolkaUrl', (stig, bas) => {
    const url = new URL(stig, bas)
    return JSON.stringify({ pathname:url.pathname, parametrar:[...url.searchParams] })
  })
  kör(KÄRNA)
  sparat = await lagra()
  kör('Object.assign(filer, JSON.parse(' + JSON.stringify(sparat) + ')); void 0')
}

function giltigFil([stig, text]) {
  if (!stig.startsWith('/lokalt/') || stig.includes('..') || typeof text !== 'string') return false
  try {
    const innehåll = Buffer.from(text, 'base64')
    if (innehåll.toString('base64') !== text) return false
    if (stig.endsWith('.json')) JSON.parse(new TextDecoder('utf-8', { fatal:true }).decode(innehåll))
    return true
  } catch {
    return false
  }
}

async function kopia(req) {
  if (req.method === 'GET') return Response.json({ ting:1, filer:JSON.parse(await lagra()) })
  const data = await req.json().catch(() => null)
  if (req.method !== 'PUT' || data?.ting !== 1 || !data.filer ||
      typeof data.filer !== 'object' || Array.isArray(data.filer) ||
      !Object.entries(data.filer).every(giltigFil)) {
    return new Response(null, {status:400})
  }
  await lagra(JSON.stringify(data.filer))
  återställ()
  return new Response(null, {status:204})
}

async function hantera(req, url) {
  const stig = url.pathname
  if (stig === '/api/lokal') return kopia(req)
  if (stig === '/api/autentisering/jag') return Response.json({
    anvandare:{ id:'system', namn:'Lokal användare', initialer:'LU', roll:'admin' },
  })
  if (stig.endsWith('/strom')) return new Response(null, {status:204})
  if (/^\/api\/(ai|mail|moten|kanaler)\b|\/dela\b/.test(stig)) {
    return Response.json({fel:'Funktionen finns i webbvarianten av ting'}, {status:501})
  }
  if (!vm) await starta()
  const fråga = {
    url:stig + url.search, method:req.method, headers:Object.fromEntries(req.headers),
    body:Buffer.from(await req.arrayBuffer()).toString('base64'),
  }
  kör('globalThis.resultat = null; anropa(JSON.parse(' + JSON.stringify(JSON.stringify(fråga)) + ')); void 0')
  vm.unwrapResult(vm.runtime.executePendingJobs())
  const svar = JSON.parse(kör('resultat'))
  if (!svar) throw Error('Inget svar från Wasm')
  const filer = kör('JSON.stringify(filer)')
  if (sparat !== filer) {
    await lagra(filer)
    sparat = filer
  }
  return new Response(svar.body ? Buffer.from(svar.body, 'base64') : null, {
    status:svar.status, headers:svar.headers,
  })
}
