import variant from '@jitl/quickjs-wasmfile-release-sync'
import { newQuickJSWASMModuleFromVariant, newVariant } from 'quickjs-emscripten-core'
import { Buffer } from 'buffer'

self.addEventListener('install', e => e.waitUntil((async () => {
  const cache = await caches.open(CACHE)
  await cache.addAll(RESURSER.map(fil => new Request(BAS + fil, {cache:'reload'})))
  await self.skipWaiting()
})()))

self.addEventListener('activate', e => e.waitUntil((async () => {
  await self.clients.claim()
  for (const namn of await caches.keys()) {
    if (namn.startsWith(PREFIX) && namn !== CACHE) await caches.delete(namn)
  }
})()))

async function statisk(stig) {
  const cache = await caches.open(CACHE)
  return await cache.match(stig) ?? fetch(stig)
}

// En kö per lokal utgåva, även när flera flikar är öppna. Svara först
// när IndexedDB har bekräftat hela ändringen inklusive Drive-index.
let kö = Promise.resolve()
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url)
  if (url.origin !== location.origin || !url.pathname.startsWith(BAS)) return
  url.pathname = '/' + url.pathname.slice(BAS.length)
  if (!url.pathname.startsWith('/api/')) {
    let stig = url.pathname.slice(1).replace(/\/$/, '')
    if (!stig || stig === 'skrivbord') stig = 'index.html'
    else if (!stig.includes('.')) stig += '/index.html'
    if (RESURSER.includes(stig)) e.respondWith(statisk(BAS + stig))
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
  const öppna = indexedDB.open(BAS === '/' ? 'ting-lokalt' : 'ting-lokalt:' + BAS, 1)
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

let motor, vm, svarskropp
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
    wasmBinary: await (await statisk(BAS + 'quickjs.wasm')).arrayBuffer(),
  }))
  vm = motor.newContext()
  function koppla(namn, funktion) {
    const fn = vm.newFunction(namn, funktion)
    vm.setProp(vm.global, namn, fn)
    fn.dispose()
  }
  function bind(namn, funktion) {
    koppla(namn, (...args) =>
      vm.newString(funktion(...args.map(arg => vm.dump(arg))) ?? ''))
  }

  // Ett lånat minnesområde i Wasm får bara användas under anropet.
  function läsBytes(fn) {
    return (data, start, längd) => {
      const från = vm.getNumber(start)
      const till = från + vm.getNumber(längd)
      return vm.getArrayBuffer(data).consume(buf => fn(buf.value.subarray(från, till)))
    }
  }
  koppla('skickaSvar', läsBytes(bytes => { svarskropp = bytes.slice() }))
  koppla('koda', läsBytes(bytes => vm.newString(bytes.toBase64?.() ?? Buffer.from(bytes).toString('base64'))))
  koppla('avkoda', data => {
    const text = vm.getString(data)
    const bytes = Uint8Array.fromBase64?.(text) ?? Buffer.from(text, 'base64')
    return vm.newArrayBuffer(bytes.buffer)
  })
  const filnamn = new Intl.Collator('sv', { numeric: true, sensitivity: 'base' })
  koppla('jämförFilnamn', (a, b) => vm.newNumber(filnamn.compare(vm.getString(a), vm.getString(b))))
  bind('zontid', (timeZone, ms) => {
    try {
      return new Intl.DateTimeFormat('sv-SE', {
        timeZone, dateStyle: 'short', timeStyle: 'medium',
      }).format(ms)
    } catch { return '' }
  })
  bind('nyttId', () => crypto.randomUUID())
  bind('logga', (...args) => console.error(...args))
  bind('tolkaUrl', (stig, bas) => {
    const url = new URL(stig, bas)
    return JSON.stringify({ pathname:url.pathname, parametrar:[...url.searchParams] })
  })
  kör(KÄRNA)
  const sparat = vm.newString(await lagra())
  vm.setProp(vm.global, 'sparat', sparat)
  sparat.dispose()
  kör('Object.assign(filer, JSON.parse(sparat)); sparat = null; void 0')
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
  }
  const kropp = vm.newArrayBuffer(await req.arrayBuffer())
  vm.setProp(vm.global, 'kropp', kropp)
  kropp.dispose()
  svarskropp = null
  kör('globalThis.resultat = null; anropa({ ...JSON.parse(' + JSON.stringify(JSON.stringify(fråga)) + '), body:kropp }); kropp = null; void 0')
  vm.unwrapResult(vm.runtime.executePendingJobs())
  const svar = JSON.parse(kör('resultat'))
  if (!svar) throw Error('Inget svar från Wasm')
  if (kör('globalThis.ändrat')) {
    await lagra(kör('JSON.stringify(filer)'))
    kör('globalThis.ändrat = false')
  }
  const kroppUt = svarskropp
  svarskropp = null
  return new Response(kroppUt, {
    status:svar.status, headers:svar.headers,
  })
}
