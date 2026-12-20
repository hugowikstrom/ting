// Provmaterial för urskiljningen: syntetiska videosekvenser med känd sanning.
//
// Rutorna ritas i fyrdubbel upplösning och skalas ned med lådfilter, precis
// som webbläsaren gör när den lägger kamerabilden på en liten duk. Därmed får
// masken samma mjuka kanter att arbeta med som i ett riktigt samtal, och
// sanningen kan jämföras bildpunkt för bildpunkt.
//
// Filen är en hjälpfil, inte ett test. Den används av
// tests/meet/urskiljning.test.mjs och av tests/meet/matning.mjs.

const ÖVER = 3

function slumpa(frö) {
  let a = frö >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function klam(v, låg, hög) {
  return v < låg ? låg : v > hög ? hög : v
}

// En statisk bakgrund: vägg med övertoning, fönster, hylla med ryggar och en
// tavla. Texturen är densamma i varje bildruta, så bara kameraruset ändrar sig.
function ritaBakgrund(bredd, höjd, frö = 7) {
  const rgb = new Float32Array(bredd * höjd * 3)
  const brus = slumpa(frö)
  for (let y = 0; y < höjd; y++) {
    for (let x = 0; x < bredd; x++) {
      const k = (y * bredd + x) * 3
      const lodrät = y / höjd
      let r = 208 - 34 * lodrät
      let g = 202 - 32 * lodrät
      let b = 192 - 28 * lodrät
      // Fönster uppe till vänster.
      if (x > bredd * 0.05 && x < bredd * 0.28 && y > höjd * 0.08 && y < höjd * 0.58) {
        r = 236; g = 240; b = 244
        const ram = x < bredd * 0.07 || x > bredd * 0.26 ||
          y < höjd * 0.10 || y > höjd * 0.56 ||
          Math.abs(x - bredd * 0.165) < bredd * 0.004
        if (ram) { r = 120; g = 116; b = 110 }
      }
      // Bokhylla till höger med ryggar i olika färg.
      if (x > bredd * 0.72 && y > höjd * 0.20 && y < höjd * 0.85) {
        const rygg = Math.floor((x - bredd * 0.72) / (bredd * 0.035))
        const toner = [
          [148, 72, 58], [66, 88, 112], [174, 150, 96],
          [92, 112, 80], [130, 96, 130], [60, 62, 70],
        ]
        const t = toner[rygg % toner.length]
        r = t[0]; g = t[1]; b = t[2]
        if (Math.abs(y - höjd * 0.52) < höjd * 0.02) { r = 110; g = 104; b = 96 }
      }
      // Tavla i mitten, bakom personen.
      if (x > bredd * 0.36 && x < bredd * 0.62 && y > höjd * 0.06 && y < höjd * 0.30) {
        r = 92; g = 110; b = 96
        if (x < bredd * 0.375 || x > bredd * 0.605 ||
            y < höjd * 0.075 || y > höjd * 0.285) { r = 150; g = 132; b = 102 }
      }
      const n = (brus() - 0.5) * 9
      rgb[k] = klam(r + n, 0, 255)
      rgb[k + 1] = klam(g + n, 0, 255)
      rgb[k + 2] = klam(b + n, 0, 255)
    }
  }
  return rgb
}

function inomEllips(x, y, cx, cy, rx, ry) {
  const dx = (x - cx) / rx
  const dy = (y - cy) / ry
  return dx * dx + dy * dy <= 1
}

// En kapsel mellan två punkter - används för armar.
function inomKapsel(x, y, x1, y1, x2, y2, r) {
  const dx = x2 - x1
  const dy = y2 - y1
  const längd = dx * dx + dy * dy
  let t = längd === 0 ? 0 : ((x - x1) * dx + (y - y1) * dy) / längd
  t = klam(t, 0, 1)
  const px = x1 + t * dx - x
  const py = y1 + t * dy - y
  return px * px + py * py <= r * r
}

// En person: huvud med hår, hals, överkropp och eventuellt armar. Allt anges i
// andelar av rutan, så samma gestalt fungerar i alla upplösningar.
function skapaGestalt(bredd, höjd, g) {
  const cx = bredd * g.x
  const huvudCy = höjd * g.huvudY
  const huvudRx = bredd * g.huvudR
  const huvudRy = höjd * g.huvudR * (bredd / höjd) * 1.18
  const kroppCy = höjd * g.kroppY
  const kroppRx = bredd * g.kroppR
  const kroppRy = höjd * g.kroppR * (bredd / höjd) * 1.6
  const lutning = g.lutning ?? 0
  return {
    inne(x, y) {
      const skev = x => x + lutning * (höjd - y) / höjd * bredd * 0.18
      const hx = skev(cx)
      if (inomEllips(x, y, hx, huvudCy, huvudRx, huvudRy)) return 'huvud'
      if (inomEllips(x, y, cx, kroppCy, kroppRx, kroppRy)) return 'kropp'
      if (Math.abs(x - (hx + cx) / 2) < huvudRx * 0.42 &&
          y > huvudCy && y < kroppCy) return 'hals'
      if (g.armar) {
        const ax = bredd * g.x
        const ay = höjd * (g.kroppY - 0.08)
        for (const arm of g.armar) {
          if (inomKapsel(x, y, ax + bredd * arm.fx, ay + höjd * arm.fy,
            ax + bredd * arm.tx, ay + höjd * arm.ty, bredd * (arm.r ?? 0.035))) return 'arm'
        }
      }
      return null
    },
  }
}

const KLÄDER = {
  tydlig: [72, 96, 134],
  likvägg: [196, 190, 182],
  mörk: [44, 46, 52],
}

function ritaRuta(bredd, höjd, bakgrund, gestalter, ljus, frö) {
  const rgba = new Uint8ClampedArray(bredd * höjd * 4)
  const sanning = new Uint8Array(bredd * höjd)
  const brus = slumpa(frö)
  for (let y = 0; y < höjd; y++) {
    for (let x = 0; x < bredd; x++) {
      const i = y * bredd + x
      const k = i * 3
      let r = bakgrund[k]
      let g = bakgrund[k + 1]
      let b = bakgrund[k + 2]
      let träff = null
      for (const gestalt of gestalter) {
        const del = gestalt.form.inne(x, y)
        if (del) { träff = { del, gestalt }; break }
      }
      if (träff) {
        const { del, gestalt } = träff
        if (del === 'huvud') {
          // Hår upptill, hud nedtill.
          const hårgräns = höjd * (gestalt.g.huvudY - gestalt.g.huvudR * 0.25)
          if (y < hårgräns) { r = 62; g = 48; b = 42 } else { r = 214; g = 172; b = 142 }
        } else if (del === 'hals') {
          r = 196; g = 154; b = 126
        } else {
          const färg = KLÄDER[gestalt.g.kläder ?? 'tydlig']
          const skugga = 1 - 0.18 * ((x - bredd * gestalt.g.x) / (bredd * 0.3))
          r = färg[0] * skugga; g = färg[1] * skugga; b = färg[2] * skugga
        }
        sanning[i] = 1
      }
      const n = (brus() - 0.5) * 7
      rgba[i * 4] = klam((r + n) * ljus.förstärkning + ljus.r, 0, 255)
      rgba[i * 4 + 1] = klam((g + n) * ljus.förstärkning + ljus.g, 0, 255)
      rgba[i * 4 + 2] = klam((b + n) * ljus.förstärkning + ljus.b, 0, 255)
      rgba[i * 4 + 3] = 255
    }
  }
  return { rgba, sanning }
}

// Lådnedskalning med faktorn ÖVER. Färgen medelvärdesbildas och sanningen blir
// täckningsgraden, som sedan tröskas vid halva rutan.
function skalaNer(rgba, sanning, bredd, höjd) {
  const b = bredd / ÖVER
  const h = höjd / ÖVER
  const ut = new Uint8ClampedArray(b * h * 4)
  const utSanning = new Uint8Array(b * h)
  const andel = new Float32Array(b * h)
  const rutor = ÖVER * ÖVER
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < b; x++) {
      let sr = 0, sg = 0, sb = 0, ss = 0
      for (let dy = 0; dy < ÖVER; dy++) {
        for (let dx = 0; dx < ÖVER; dx++) {
          const k = ((y * ÖVER + dy) * bredd + x * ÖVER + dx)
          sr += rgba[k * 4]
          sg += rgba[k * 4 + 1]
          sb += rgba[k * 4 + 2]
          ss += sanning[k]
        }
      }
      const i = y * b + x
      ut[i * 4] = sr / rutor
      ut[i * 4 + 1] = sg / rutor
      ut[i * 4 + 2] = sb / rutor
      ut[i * 4 + 3] = 255
      andel[i] = ss / rutor
      utSanning[i] = ss / rutor >= 0.5 ? 1 : 0
    }
  }
  return { rgba: ut, sanning: utSanning, andel, bredd: b, höjd: h }
}

// Den oundvikliga småvaggningen hos en människa som sitter framför en kamera:
// huvudet flyttar sig några bildpunkter hela tiden. Bara frusen-scenen saknar
// den.
function vagga(t, fas = 0) {
  return {
    x: Math.sin(t * 0.08 + fas) * 0.010 + Math.sin(t * 0.031 + fas) * 0.006,
    y: Math.sin(t * 0.11 + fas) * 0.008,
    r: Math.sin(t * 0.047 + fas) * 0.002,
  }
}

// Sekvenserna. Varje scen ger bildrutor i maskupplösning med sanning.
export const SCENER = {
  // "Sitter still" betyder inte frusen: ett huvud vaggar några bildpunkter
  // fram och tillbaka hela tiden. frusen-scenen nedan är den verkligt stilla.
  stilla: {
    beskrivning: 'person som sitter still',
    rutor: 120,
    gestalt: (t) => {
      const v = vagga(t)
      return [{
        x: 0.46 + v.x,
        huvudY: 0.30 + v.y,
        huvudR: 0.105 + v.r,
        kroppY: 0.92,
        kroppR: 0.21,
      }]
    },
  },
  frusen: {
    beskrivning: 'person som inte rör sig alls',
    rutor: 120,
    gestalt: () => [{
      x: 0.46,
      huvudY: 0.30,
      huvudR: 0.105,
      kroppY: 0.92,
      kroppR: 0.21,
    }],
  },
  armar: {
    beskrivning: 'person som rör armarna',
    rutor: 120,
    gestalt: (t) => {
      const v = vagga(t)
      return [{
        x: 0.46 + v.x,
        huvudY: 0.30 + v.y,
        huvudR: 0.105 + v.r,
        kroppY: 0.92,
        kroppR: 0.21,
        armar: [
          { fx: -0.13, fy: 0.02, tx: -0.30 - 0.08 * Math.sin(t * 0.14), ty: 0.22 - 0.26 * Math.sin(t * 0.14) },
          { fx: 0.13, fy: 0.02, tx: 0.30 + 0.08 * Math.sin(t * 0.14 + 1), ty: 0.22 - 0.26 * Math.sin(t * 0.14 + 1) },
        ],
      }]
    },
  },
  lutar: {
    beskrivning: 'person som lutar sig åt sidan',
    rutor: 120,
    gestalt: (t) => {
      const fas = Math.sin(t * 0.045)
      const v = vagga(t)
      return [{
        x: 0.46 + fas * 0.16 + v.x,
        huvudY: 0.30 + Math.abs(fas) * 0.05 + v.y,
        huvudR: 0.105,
        kroppY: 0.92,
        kroppR: 0.21,
        lutning: fas * 0.7,
      }]
    },
  },
  tva: {
    beskrivning: 'två personer i bild',
    rutor: 120,
    gestalt: (t) => {
      const a = vagga(t)
      const b = vagga(t, 2.1)
      return [
        { x: 0.29 + a.x, huvudY: 0.33 + a.y, huvudR: 0.088 + a.r, kroppY: 0.95, kroppR: 0.165 },
        {
          x: 0.68 + b.x, huvudY: 0.31 + b.y, huvudR: 0.092 + b.r, kroppY: 0.94, kroppR: 0.17,
          kläder: 'mörk',
          armar: [{ fx: -0.10, fy: 0.02, tx: -0.20 - 0.05 * Math.sin(t * 0.12), ty: 0.16 - 0.2 * Math.sin(t * 0.12) }],
        },
      ]
    },
  },
  ljus: {
    beskrivning: 'skiftande ljus',
    rutor: 120,
    ljus: (t) => {
      const fas = Math.sin(t * 0.05)
      return { förstärkning: 1 + fas * 0.32, r: fas * 16, g: fas * 4, b: -fas * 14 }
    },
    gestalt: (t) => {
      const v = vagga(t)
      return [{
        x: 0.46 + v.x,
        huvudY: 0.30 + v.y,
        huvudR: 0.105 + v.r,
        kroppY: 0.92,
        kroppR: 0.21,
      }]
    },
  },
  likvagg: {
    beskrivning: 'tröja i nästan samma ton som väggen',
    rutor: 120,
    gestalt: (t) => {
      const v = vagga(t)
      return [{
        x: 0.46 + v.x,
        huvudY: 0.30 + v.y,
        huvudR: 0.105 + v.r,
        kroppY: 0.92,
        kroppR: 0.21,
        kläder: 'likvägg',
      }]
    },
  },
}

// Scenerna ritas en gång per storlek och återanvänds. Att rita om dem för
// varje test skulle ta längre tid än urskiljningen de ska pröva.
const scener = new Map()

export function skapaScen(namn, { bredd = 160, höjd = 90 } = {}) {
  const nyckel = `${namn} ${bredd}×${höjd}`
  const fanns = scener.get(nyckel)
  if (fanns) return fanns
  const scen = byggScen(namn, bredd, höjd)
  scener.set(nyckel, scen)
  return scen
}

function byggScen(namn, bredd, höjd) {
  const def = SCENER[namn]
  if (!def) throw new Error(`Okänd scen: ${namn}`)
  const storBredd = bredd * ÖVER
  const storHöjd = höjd * ÖVER
  const bakgrund = ritaBakgrund(storBredd, storHöjd)
  // Rutorna sparas, så att samma sekvens kan köras genom flera urskiljningar
  // utan att ritas om.
  const sparade = new Map()
  return {
    namn,
    beskrivning: def.beskrivning,
    bredd,
    höjd,
    rutor: def.rutor,
    // Rummet utan människor i: det kameran ser när man kliver ur bilden.
    tomRuta() {
      const ljus = def.ljus ? def.ljus(0) : { förstärkning: 1, r: 0, g: 0, b: 0 }
      const stor = ritaRuta(storBredd, storHöjd, bakgrund, [], ljus, 500)
      return skalaNer(stor.rgba, stor.sanning, storBredd, storHöjd)
    },
    ruta(t) {
      const fanns = sparade.get(t)
      if (fanns) return fanns
      const gestalter = def.gestalt(t).map((g) => ({ g, form: skapaGestalt(storBredd, storHöjd, g) }))
      const ljus = def.ljus ? def.ljus(t) : { förstärkning: 1, r: 0, g: 0, b: 0 }
      const stor = ritaRuta(storBredd, storHöjd, bakgrund, gestalter, ljus, 1000 + t)
      const liten = skalaNer(stor.rgba, stor.sanning, storBredd, storHöjd)
      sparade.set(t, liten)
      return liten
    },
  }
}

// Den gamla lösningen: en fast ellips mitt i rutan. Används som jämförelse.
export function ellipsmask(bredd, höjd) {
  const mask = new Uint8ClampedArray(bredd * höjd)
  const cx = bredd / 2
  const cy = höjd * 0.56
  const rx = bredd * 0.30
  const ry = höjd * 0.46
  for (let y = 0; y < höjd; y++) {
    for (let x = 0; x < bredd; x++) {
      mask[y * bredd + x] = inomEllips(x + 0.5, y + 0.5, cx, cy, rx, ry) ? 255 : 0
    }
  }
  return mask
}

// Jämför en mask med sanningen. Returnerar snitt över union, andel rätt
// bildpunkter, och hur stor del av personen respektive bakgrunden som hamnade
// fel.
export function jämför(mask, sanning, tröskel = 128) {
  let snitt = 0
  let union = 0
  let rätt = 0
  let personFel = 0
  let personAntal = 0
  let bakgrundFel = 0
  let bakgrundAntal = 0
  for (let i = 0; i < sanning.length; i++) {
    const gissning = mask[i] >= tröskel ? 1 : 0
    const sant = sanning[i]
    if (gissning && sant) snitt++
    if (gissning || sant) union++
    if (gissning === sant) rätt++
    if (sant) { personAntal++; if (!gissning) personFel++ } else { bakgrundAntal++; if (gissning) bakgrundFel++ }
  }
  return {
    iou: union ? snitt / union : 1,
    rätt: rätt / sanning.length,
    missadPerson: personAntal ? personFel / personAntal : 0,
    läcktBakgrund: bakgrundAntal ? bakgrundFel / bakgrundAntal : 0,
  }
}

// Kör en hel scen genom en urskiljning och sammanfatta resultatet. Rutor före
// `uppvärmning` räknas inte, men körs, så att modellen hinner komma igång.
export function kör(skapa, scen, { uppvärmning = 24, läsRum = false } = {}) {
  const urskiljning = skapa({ bredd: scen.bredd, höjd: scen.höjd })
  if (läsRum && urskiljning.lärRum) {
    for (let i = 0; i < 3; i++) urskiljning.lärRum(scen.tomRuta().rgba)
  }
  const värden = []
  let sistaMask = null
  let sistaSanning = null
  let flimmer = 0
  let förraMask = null
  for (let t = 0; t < scen.rutor; t++) {
    const { rgba, sanning } = scen.ruta(t)
    const mask = urskiljning.mata ? urskiljning.mata(rgba) : urskiljning
    if (t >= uppvärmning) {
      värden.push(jämför(mask, sanning))
      if (förraMask) {
        let summa = 0
        for (let i = 0; i < mask.length; i++) summa += Math.abs(mask[i] - förraMask[i])
        flimmer += summa / mask.length / 255
      }
      förraMask = Uint8ClampedArray.from(mask)
    }
    sistaMask = Uint8ClampedArray.from(mask)
    sistaSanning = sanning
  }
  const medel = (nyckel) => värden.reduce((s, v) => s + v[nyckel], 0) / värden.length
  const lägsta = (nyckel) => värden.reduce((s, v) => Math.min(s, v[nyckel]), 1)
  return {
    scen: scen.namn,
    beskrivning: scen.beskrivning,
    rutor: värden.length,
    iou: medel('iou'),
    iouLägst: lägsta('iou'),
    rätt: medel('rätt'),
    missadPerson: medel('missadPerson'),
    läcktBakgrund: medel('läcktBakgrund'),
    flimmer: värden.length > 1 ? flimmer / (värden.length - 1) : 0,
    tillstånd: urskiljning.tillstånd,
    sistaMask,
    sistaSanning,
  }
}
