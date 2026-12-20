import { createHash } from 'node:crypto'
import { build } from 'esbuild'
import { cp, readFile, writeFile, readdir, rm, mkdir, mkdtemp, rename } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'

const kärna = await build({
  // Flytt av det gemensamma kontoret kräver serverns filsystem och zip-kö.
  external: ['./import.mjs', './export.mjs'],
  entryPoints: ['wasm/karna.js'], bundle: true, write: false, minify: true,
  define: { global:'globalThis', 'import.meta.url':'"file:///server/ting.mjs"' },
  plugins: [{ name:'node', setup(b) {
    b.onResolve({filter:/^node:/}, () => ({path: resolve('wasm/node.js')}))
  }}],
})

if (import.meta.main) {
  await bygg('/', 'dist/wasm')
  await bygg('/lokalt/', 'dist/lokalt')
}

// Publicera först när hela utgåvan är klar. Under bygget innehåller
// arbetskopian fortfarande webbvariantens API-adresser och worker.
export async function bygg(bas, mål, webb = 'web') {
  await mkdir(dirname(mål), { recursive:true })
  const temp = await mkdtemp(dirname(mål) + '/.bygg-')
  const ut = temp + '/ny'
  const äldre = temp + '/gammal'
  try {
    await paketera(bas, ut, webb)
    try { await rename(mål, äldre) } catch (fel) {
      if (fel.code !== 'ENOENT') throw fel
    }
    try { await rename(ut, mål) } catch (fel) {
      await rename(äldre, mål).catch(() => {})
      throw fel
    }
  } finally {
    await rm(temp, { recursive:true, force:true })
  }
}

async function paketera(bas, ut, webb) {
  const prefix = 'ting-wasm:' + bas + ':'
  await cp(webb, ut, { recursive: true })
  for (const namn of ['lokal.js', 'lokal.css', 'granssnitt.js', 'nedladdning.js', 'start.js']) {
    await cp('wasm/' + namn, ut + '/' + namn)
  }
  // Avgränsa till kända resurser och appvägar. Ett ensamt "/" i JS kan
  // t.ex. vara division i Kalkylark eller ett kortkommando i Uppgifter.
  const namn = (await readdir(ut)).map(f => RegExp.escape(f))
  const väg = new RegExp('(["\x27`])/(?=(?:api|' + namn.join('|') + ')(?=[/?#"`\x27]))', 'g')
  for (const fil of await readdir(ut, { recursive:true })) {
    if (!/\.(html|js|css|webmanifest)$/.test(fil) || fil === 'service-worker.js') continue
    // Djuplänkar till serverappar ska aldrig starta deras inloggning
    // eller nätkod. Visa den lokala startsidan med en väg till webben.
    const endastWebb = ['flytta.html', 'inloggning.html', 'mail.html', 'meet.html', 'dela.html'].includes(fil)
    let text = await readFile(endastWebb ? webb + '/index.html' : ut + '/' + fil, 'utf8')
    if (fil.endsWith('.html')) {
      text = text.replace('<head>', `<head>
    <script src="/lokal.js"></script>
    <script src="/granssnitt.js"></script>
    <script src="/nedladdning.js"></script>
    <link rel="stylesheet" href="/lokal.css">
    <script type="module" src="/start.js"></script>`)
        .replaceAll(/<script type="module" src="(?!\/start\.js)([^"]+)"><\/script>/g,
          '<script type="application/json" data-modul="$1"></script>')
        .replaceAll('href="/"', 'href="' + bas + '"')
    } else if (fil === 'manifest.webmanifest') {
      const manifest = JSON.parse(text)
      Object.assign(manifest, { id:bas, scope:bas, start_url:bas, name:'ting lokalt',
        short_name:'ting lokalt', description:'Ditt kontor i den här webbläsaren.' })
      text = JSON.stringify(manifest)
    } else if (fil.endsWith('.js')) {
      text = text.replaceAll(/(location\.href = |location\.assign\(|return )'\/'/g, "$1'" + bas + "'")
      if (bas !== '/' && fil !== 'lokal.js') {
        text = text.replaceAll(/(localStorage\.\w+\(')ting-/g, '$1' + bas + 'ting-')
      }
    }
    text = text.replaceAll(väg, '$1' + bas)
      .replaceAll('${location.origin}/api/', '${location.origin}' + bas + 'api/')
      .replaceAll('${window.location.origin}/dela/', '${window.location.origin}' + bas + 'dela/')
    await writeFile(ut + '/' + fil, text)
    if (fil.endsWith('.html') && fil !== 'index.html') {
      await writeFile(ut + '/' + fil.slice(0,-5) + '/index.html', text)
    }
  }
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
  const summa = createHash('sha256').update(kärna.outputFiles[0].text).update(await readFile('wasm/worker.js'))
  for (const fil of resurser) summa.update(fil).update(await readFile(ut + '/' + fil))
  await build({
    entryPoints: ['wasm/worker.js'], bundle:true, outfile:ut+'/service-worker.js',
    define: {
      'import.meta.url':'self.location.href',
      KÄRNA: JSON.stringify(kärna.outputFiles[0].text),
      RESURSER: JSON.stringify(resurser),
      BAS: JSON.stringify(bas),
      PREFIX: JSON.stringify(prefix),
      CACHE: JSON.stringify(prefix + summa.digest('hex')),
    },
  })
}
