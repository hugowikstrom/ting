import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { resolve, extname } from 'node:path'

const rot = resolve('dist/wasm')
const typer = { '.js':'text/javascript', '.css':'text/css', '.html':'text/html',
  '.svg':'image/svg+xml', '.png':'image/png', '.wasm':'application/wasm',
  '.webmanifest':'application/manifest+json', '.json':'application/json',
  '.mp4':'video/mp4', '.webm':'video/webm' }

export function skapaServer() {
  return createServer(async (req, res) => {
    try {
      const stig = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
      let fil = resolve(rot, '.' + stig)
      if (fil !== rot && !fil.startsWith(rot + '/')) throw Error()
      if (!extname(fil)) fil += '/index.html'
      const innehåll = await readFile(fil)
      res.writeHead(200, { 'Content-Type': typer[extname(fil)] || 'application/octet-stream' })
      res.end(innehåll)
    } catch {
      res.writeHead(404).end()
    }
  })
}
if (import.meta.main) {
  const server = skapaServer()
  server.listen(Number(process.env.TING_PORT ?? 8299), '127.0.0.1', () =>
    console.log('http://127.0.0.1:' + server.address().port))
}
