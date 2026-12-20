import { deflateSync, inflateSync } from 'fflate'

// Endast den del av Nodes gränssnitt som används av de lokala apparna.
// Mappar härleds ur filnamnen. Själva kodningen görs i webbläsaren,
// så stora binärfiler slipper gå via JSON in och ut ur QuickJS.
export const filer = Object.create(null)
export const sep = '/'
export function join(...delar) {
  return '/' + delar.join('/').split('/').filter(Boolean).join('/')
}
export const resolve = join
export const dirname = stig => stig.slice(0, stig.lastIndexOf('/')) || '/'
export const extname = stig => stig.match(/\.[^./]+$/)?.[0] ?? ''
export const randomUUID = () => crypto.randomUUID()
export async function mkdir() {}
export async function chmod() {}

function innehåll(stig) {
  if (filer[stig] === undefined) {
    throw Object.assign(new Error('Filen finns inte'), { code: 'ENOENT' })
  }
  return filer[stig]
}

export async function readdir(mapp) {
  return Object.keys(filer)
    .filter(stig => dirname(stig) === mapp)
    .map(stig => stig.slice(stig.lastIndexOf('/') + 1))
}

export async function readFile(stig, kodning) {
  const data = Buffer.from(avkoda(innehåll(stig)))
  return kodning ? data.toString(kodning) : data
}

export async function writeFile(stig, data) {
  const bytes = Buffer.isBuffer(data) ? data : Buffer.from(data)
  filer[stig] = koda(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  globalThis.ändrat = true
}

export async function rename(från, till) {
  filer[till] = innehåll(från)
  globalThis.ändrat = true
  if (från !== till) delete filer[från]
}

export async function rm(stig, val) {
  if (!val?.force) innehåll(stig)
  delete filer[stig]
  globalThis.ändrat = true
}

export async function stat(stig) {
  // Buffer-polyfillen avkodar annars hela filen för att få längden.
  const text = innehåll(stig)
  const utfyllnad = text.endsWith('==') ? 2 : text.endsWith('=') ? 1 : 0
  return { isFile: () => true, size: text.length / 4 * 3 - utfyllnad }
}

export function createReadStream(stig, { start = 0, end } = {}) {
  const data = Buffer.from(avkoda(innehåll(stig)))
  return {
    on() {},
    pipe(res) {
      res.end(data.subarray(start, end === undefined ? data.length : end + 1))
    },
  }
}

export const createServer = hantera => hantera

export async function kör(hantera, { url, method, headers = {}, body }) {
  const req = {
    url, method, headers,
    async *[Symbol.asyncIterator]() {
      if (body.byteLength) yield Buffer.from(body)
    },
  }
  const svar = { status: 200, headers: {} }
  await hantera(req, {
    writeHead(status, huvuden) {
      this.headersSent = true
      svar.status = status
      svar.headers = huvuden
    },
    end(data) {
      if (data == null) return
      const bytes = Buffer.isBuffer(data) ? data : Buffer.from(data)
      skickaSvar(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    },
  })
  return svar
}

export function deflateRawSync(data, val) {
  return Buffer.from(deflateSync(data, val))
}

export function inflateRawSync(data, { maxOutputLength }) {
  // Anroparen reserverar en byte extra för att upptäcka överskridanden.
  const ut = new Uint8Array(maxOutputLength)
  const innehåll = inflateSync(data, { out: ut })
  if (innehåll.length === maxOutputLength) {
    throw Object.assign(new Error('För stor zip-post'), { code: 'ERR_BUFFER_TOO_LARGE' })
  }
  return Buffer.from(innehåll)
}

// Servermoduler som också importeras av ting, men inte körs lokalt.
function kräverServer() {
  throw Object.assign(new Error('Funktionen finns i webbvarianten av ting'), { status: 501 })
}
export const homedir = () => '/'
export const hostname = () => 'localhost'
export const existsSync = () => false
export {
  kräverServer as connect, kräverServer as createConnection, kräverServer as createSign,
  kräverServer as randomBytes, kräverServer as timingSafeEqual,
  kräverServer as readFileSync, kräverServer as writeFileSync, kräverServer as mkdirSync,
  kräverServer as chmodSync, kräverServer as fileURLToPath, kräverServer as relative,
}

// Lokala anrop är redan köade i en separat webbarbetare. QuickJS har
// varken Nodes arbetstrådar eller dess hashfunktion för bekräftelselistor.
export const Worker = null
export const createHash = null
