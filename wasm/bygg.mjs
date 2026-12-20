import { createHash } from 'node:crypto'
import { build } from 'esbuild'
import { cp, readFile, writeFile, readdir, rm } from 'node:fs/promises'
import { resolve } from 'node:path'

const ut = 'dist/wasm'
await rm(ut, { recursive: true, force: true })
await cp('web', ut, { recursive: true })
for (const fil of (await readdir(ut)).filter(f => f.endsWith('.html'))) {
  const html = (await readFile(ut + '/' + fil, 'utf8'))
    .replace('<head>', '<head>\n    <script src="/lokal.js"></script>\n    <script src="/granssnitt.js"></script>')
    .replaceAll(/<script type="module" src="([^"]+)"><\/script>/g,
      (_, src) => '<script type="module">await lokalStart; await import("' + src + '")</script>')
  await writeFile(ut + '/' + fil, html)
  if (fil !== 'index.html') await writeFile(ut + '/' + fil.slice(0,-5) + '/index.html', html)
}
for (const namn of ['lokal.js','granssnitt.js']) await cp('wasm/'+namn, ut+'/'+namn)
const paket = 'wasm/node_modules/@jitl/quickjs-wasmfile-release-sync/dist'
await cp(paket+'/emscripten-module.wasm', ut+'/quickjs.wasm')
const licenser = ['@jitl/quickjs-wasmfile-release-sync', 'quickjs-emscripten-core',
  'buffer', 'base64-js', 'ieee754', 'fflate']
for (const namn of licenser) {
  await cp('wasm/node_modules/' + namn + '/LICENSE', ut + '/licenser/' + namn + '.txt')
}

// En ny version av statiska filer ger en ny cache, även vid enbart CSS-ändringar.
const resurser = (await readdir(ut, { recursive:true }))
  .filter(fil => /\.(html|css|js|wasm|webmanifest|svg|png|jpg|json)$/.test(fil) && fil !== 'service-worker.js')
  .sort()
const summa = createHash('sha256')
for (const fil of resurser) summa.update(fil).update(await readFile(ut + '/' + fil))
const kärna = await build({
  entryPoints: ['wasm/karna.js'], bundle: true, write: false, minify: true,
  define: { global:'globalThis', 'import.meta.url':'"file:///server/ting.mjs"' },
  plugins: [{ name:'node', setup(b) {
    b.onResolve({filter:/^node:/}, () => ({path: resolve('wasm/node.js')}))
  }}],
})
await build({
  entryPoints: ['wasm/worker.js'], bundle:true, outfile:ut+'/service-worker.js',
  define: {
    'import.meta.url':'self.location.href',
    KÄRNA: JSON.stringify(kärna.outputFiles[0].text),
    RESURSER: JSON.stringify(resurser),
    CACHE: JSON.stringify('ting-wasm-' + summa.digest('hex')),
  },
})
