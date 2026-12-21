// Provar nätets WebGL2-sida mot processorversionen i en riktig webbläsare.
//
//   node scripts/e2e-natverk.mjs
//
// Shaders går inte att stega igenom, och ett fel i en shader ser ut som ett
// fel i vikterna. Därför körs varje op två gånger med samma handgjorda
// vikter - en gång på processorn, en gång på grafikkortet - och svaren jämförs
// bildpunkt för bildpunkt. Glider de isär är det shadern som har fel, för
// processorversionen är i sin tur provad mot handräknade tal i
// tests/meet/natverk.test.mjs.

import { skapaDataKatalog, skapaE2E, skapaWebbläsare, startaServer } from './e2e/hjalp.mjs'
import { rm } from 'node:fs/promises'

const e2e = skapaE2E({ skarmbilder: false })

const dataDir = await skapaDataKatalog('ting-e2e-natverk-')
const browser = await skapaWebbläsare()
const server = await startaServer(dataDir, { inloggning: 'test' })
try {
  const kontext = await browser.newContext()
  const sida = await kontext.newPage()
  const sidfel = []
  sida.on('pageerror', (f) => sidfel.push(f.message))
  sida.on('console', (m) => { if (m.type() === 'error') sidfel.push(m.text()) })
  // Vilken sida som helst från ting:s egen server duger: modulerna hämtas
  // därifrån, inte från någon CDN.
  await sida.goto(`${server.bas}/meet`, { waitUntil: 'domcontentloaded' })

  const stöd = await sida.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2')
    return {
      webgl2: Boolean(gl),
      flyttalsmål: Boolean(gl?.getExtension('EXT_color_buffer_float')),
      renderare: gl?.getParameter(gl.RENDERER) ?? null,
    }
  })
  e2e.kolla('webbläsaren har WebGL2 med flyttalsmål', stöd.webgl2 && stöd.flyttalsmål,
    JSON.stringify(stöd))

  const resultat = await sida.evaluate(async () => {
    const cpu = await import('/meet/natverk-cpu.js')
    const gl2 = await import('/meet/natverk-gl.js')
    const { läsVikter, skrivVikter } = await import('/meet/vikter.js')

    const gl = document.createElement('canvas').getContext('webgl2')
    const nät = gl2.skapaGLNät(gl)
    const svar = []

    // Upprepbart brus: samma tal varje körning, så att ett fel går att leta
    // reda på i efterhand.
    function brus(antal, frö) {
      let a = frö >>> 0
      const ut = new Float32Array(antal)
      for (let i = 0; i < antal; i++) {
        a = (a * 1664525 + 1013904223) >>> 0
        ut[i] = (a / 4294967296) * 2 - 1
      }
      return ut
    }

    function jämför(namn, a, b) {
      if (a.length !== b.length) {
        svar.push({ namn, ok: false, detalj: `olika längd ${a.length} mot ${b.length}` })
        return
      }
      let värst = 0
      let var_ = -1
      for (let i = 0; i < a.length; i++) {
        const d = Math.abs(a[i] - b[i])
        if (d > värst) { värst = d; var_ = i }
      }
      // Grafikkortet räknar i enkel precision och i annan ordning än
      // processorn, så exakt likhet går inte att kräva.
      svar.push({
        namn,
        ok: värst < 2e-4,
        detalj: `största skillnad ${värst.toExponential(2)} vid index ${var_}`,
      })
    }

    function tensor(h, b, c, data) {
      const t = cpu.skapaTensor(h, b, c)
      t.data.set(data)
      return t
    }

    // --- 1. Packning fram och tillbaka ---
    {
      const data = brus(5 * 7 * 6, 1)
      const packad = gl2.tillTextur(data, 5, 7, 6)
      const tillbaka = gl2.frånTextur(packad.data, 5, 7, 6)
      jämför('packningen till textur och tillbaka', data, tillbaka)
    }

    // --- 2. Faltning, flera kanaler, med och utan steg ---
    for (const [kärna, steg, kIn, kUt, h, b] of [
      [1, 1, 4, 4, 5, 5], [3, 1, 3, 8, 7, 9], [3, 2, 8, 4, 8, 8],
      [3, 2, 6, 10, 9, 7], [5, 1, 4, 4, 6, 6],
    ]) {
      const indata = tensor(h, b, kIn, brus(h * b * kIn, kärna * 100 + steg * 10 + kIn))
      const vikt = brus(kUt * kärna * kärna * kIn, 7777 + kUt)
      const bias = brus(kUt, 31 + kUt)
      for (const aktivering of ['linjär', 'relu', 'relu6', 'hardswish', 'sigmoid']) {
        const lager = { typ: 'konv', kärna, steg, in: kIn, ut: kUt, aktivering, vikt: 0, bias: 1 }
        const modell = läsVikter(skrivVikter({
          in: { höjd: h, bredd: b, kanaler: kIn },
          ut: { höjd: 1, bredd: 1, kanaler: kUt },
          lager: [lager],
          block: [
            { värden: vikt, form: [kUt, kärna, kärna, kIn] },
            { värden: bias, form: [kUt] },
          ],
        }))
        const väntat = cpu.kör(modell, indata)
        const fått = nät.kör(modell, indata)
        jämför(`konv ${kärna}×${kärna} steg ${steg} ${kIn}→${kUt} ${aktivering}`,
          väntat.data, fått.data)
      }
    }

    // --- 3. Djupvis faltning ---
    for (const [kärna, steg, kanaler, h, b] of [[3, 1, 4, 6, 6], [3, 2, 7, 9, 5], [5, 1, 8, 7, 7]]) {
      const indata = tensor(h, b, kanaler, brus(h * b * kanaler, 55 + kanaler))
      const vikt = brus(kärna * kärna * kanaler, 909 + kanaler)
      const bias = brus(kanaler, 4 + kanaler)
      const modell = läsVikter(skrivVikter({
        in: { höjd: h, bredd: b, kanaler },
        ut: { höjd: 1, bredd: 1, kanaler },
        lager: [{ typ: 'djupkonv', kärna, steg, in: kanaler, ut: kanaler, aktivering: 'relu6', vikt: 0, bias: 1 }],
        block: [
          { värden: vikt, form: [kärna, kärna, kanaler] },
          { värden: bias, form: [kanaler] },
        ],
      }))
      jämför(`djupkonv ${kärna}×${kärna} steg ${steg} ${kanaler} kanaler`,
        cpu.kör(modell, indata).data, nät.kör(modell, indata).data)
    }

    // --- 4. Transponerad faltning, modellens sista lager ---
    for (const [kärna, steg, kIn, kUt, h, b] of [[2, 2, 1, 1, 3, 4], [2, 2, 16, 1, 5, 6], [3, 2, 4, 2, 4, 4]]) {
      const indata = tensor(h, b, kIn, brus(h * b * kIn, 17 + kIn))
      const vikt = brus(kUt * kärna * kärna * kIn, 2024 + kUt)
      const bias = brus(kUt, 8 + kUt)
      const modell = läsVikter(skrivVikter({
        in: { höjd: h, bredd: b, kanaler: kIn },
        ut: { höjd: 1, bredd: 1, kanaler: kUt },
        lager: [{ typ: 'konvtranspose', kärna, steg, in: kIn, ut: kUt, aktivering: 'sigmoid', vikt: 0, bias: 1 }],
        block: [
          { värden: vikt, form: [kUt, kärna, kärna, kIn] },
          { värden: bias, form: [kUt] },
        ],
      }))
      jämför(`konvtranspose ${kärna}×${kärna} steg ${steg} ${kIn}→${kUt}`,
        cpu.kör(modell, indata).data, nät.kör(modell, indata).data)
    }

    // --- 5. Uppskalning, båda tolkningarna ---
    for (const hörnJusterad of [false, true]) {
      const indata = tensor(4, 5, 6, brus(4 * 5 * 6, hörnJusterad ? 3 : 4))
      const modell = läsVikter(skrivVikter({
        in: { höjd: 4, bredd: 5, kanaler: 6 },
        ut: { höjd: 9, bredd: 13, kanaler: 6 },
        lager: [{ typ: 'uppskala', höjd: 9, bredd: 13, hörnJusterad }],
        block: [],
      }))
      jämför(`uppskala ${hörnJusterad ? 'hörnjusterad' : 'halvpunkt'}`,
        cpu.kör(modell, indata).data, nät.kör(modell, indata).data)
    }

    // --- 6. En kedja med genväg, som ett riktigt nät ---
    {
      const h = 8
      const b = 8
      const kanaler = 4
      const indata = tensor(h, b, kanaler, brus(h * b * kanaler, 99))
      const modell = läsVikter(skrivVikter({
        in: { höjd: h, bredd: b, kanaler },
        ut: { höjd: h, bredd: b, kanaler: 1 },
        lager: [
          { typ: 'konv', kärna: 3, steg: 1, in: 4, ut: 4, aktivering: 'hardswish', vikt: 0, bias: 1 },
          { typ: 'djupkonv', kärna: 3, steg: 1, in: 4, ut: 4, aktivering: 'relu6', vikt: 2, bias: 3 },
          { typ: 'addera', från: 0, aktivering: 'linjär' },
          { typ: 'konv', kärna: 1, steg: 1, in: 4, ut: 1, aktivering: 'sigmoid', vikt: 4, bias: 5 },
        ],
        block: [
          { värden: brus(4 * 3 * 3 * 4, 11), form: [4, 3, 3, 4] },
          { värden: brus(4, 12), form: [4] },
          { värden: brus(3 * 3 * 4, 13), form: [3, 3, 4] },
          { värden: brus(4, 14), form: [4] },
          { värden: brus(1 * 1 * 1 * 4, 15), form: [1, 1, 1, 4] },
          { värden: brus(1, 16), form: [1] },
        ],
      }))
      jämför('kedja med genväg och sigmoid på slutet',
        cpu.kör(modell, indata).data, nät.kör(modell, indata).data)
    }

    // --- 7. Modellens egna mått, så att storleken går att lita på ---
    {
      // Första lagret i selfie-modellen: 144×256×3 → 72×128×16, 3×3 steg 2,
      // hardswish. Det är den enda delen vi känner måtten på utan filen.
      const indata = tensor(144, 256, 3, brus(144 * 256 * 3, 2021))
      const modell = läsVikter(skrivVikter({
        in: { höjd: 144, bredd: 256, kanaler: 3 },
        ut: { höjd: 72, bredd: 128, kanaler: 16 },
        lager: [{ typ: 'konv', kärna: 3, steg: 2, in: 3, ut: 16, aktivering: 'hardswish', vikt: 0, bias: 1 }],
        block: [
          { värden: brus(16 * 3 * 3 * 3, 5), form: [16, 3, 3, 3] },
          { värden: brus(16, 6), form: [16] },
        ],
      }))
      const t0 = performance.now()
      const fått = nät.kör(modell, indata)
      const gpuMs = performance.now() - t0
      const t1 = performance.now()
      const väntat = cpu.kör(modell, indata)
      const cpuMs = performance.now() - t1
      jämför('selfie-modellens första lager, 144×256×3 → 72×128×16', väntat.data, fått.data)
      svar.push({
        namn: 'tid för första lagret', ok: true,
        detalj: `grafikkort ${gpuMs.toFixed(1)} ms, processor ${cpuMs.toFixed(1)} ms`,
      })
    }

    nät.frigör()
    return { svar, renderare: gl.getParameter(gl.RENDERER) }
  })

  for (const { namn, ok, detalj } of resultat.svar) {
    e2e.kolla(namn, ok, detalj)
    if (ok && detalj && namn.startsWith('tid')) console.log(`    ${detalj}`)
  }
  e2e.kolla('inga oväntade sidfel', sidfel.length === 0, sidfel.join(' | '))
  console.log(`\nrenderare: ${resultat.renderare}`)
} finally {
  await browser.close().catch(() => {})
  server.barn?.kill('SIGTERM')
  await rm(dataDir, { recursive: true, force: true })
}
e2e.sammanfatta()
