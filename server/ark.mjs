import { tolkaReferens } from '../web/ark/motor/referens.js'
import { filÄndrad } from './soksignal.mjs'
import { readFile, writeFile, readdir, mkdir, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { saneraKommentarer } from './dokument.mjs'

const MAX_TITEL = 200
const MAX_FORMEL = 8192
const MAX_NAMN = 255
const MAX_BLAD = 100

// Ett kalkylark som går att importera ska också gå att spara och exportera.
// Samma celltak gäller därför i alla tre led, och spargränsen är satt så
// att ett ark med så många celler ryms.
export const MAX_CELLER_ARK = 400_000
// Exporten till .xlsx klarar 200 000 celler; en fil som är större än så går
// inte att ladda ner igen och avvisas därför redan vid importen.
export const MAX_CELLER_IMPORT = 200_000
export const MAX_KROPP_ARK_SPARA = 64 * 1024 * 1024

const REF = /^[A-Z]{1,3}[1-9][0-9]{0,6}$/

const JUSTERINGAR = new Set(['vanster', 'center', 'hoger'])
const STILNYCKLAR = new Set([
  'fet', 'kursiv', 'understruken', 'genomstruken', 'justering', 'nummerformat',
  'bakgrund', 'farg', 'ram', 'ramfarg', 'storlek', 'teckensnitt', 'radbrytning',
  'lodratt', 'rotation',
])
const VILLKORSTYPER = new Set([
  'storre', 'mindre', 'lika', 'mellan', 'textInnehaller', 'tom', 'inteTom',
  'storreLika', 'mindreLika', 'inteLika', 'fargskala', 'formel',
])
const DIAGRAMTYPER = new Set(['stapel', 'linje', 'cirkel', 'yta', 'ring'])
const FARG = /^#[0-9a-fA-F]{6}$/

// Spara och radera samma kalkylark serialiseras per id. Utan kön kan två
// samtidiga PUT läsa samma version och båda svara 200, vilket tyst skriver
// över den andra flikens arbete.
const köer = new Map()

function serialisera(id, fn) {
  const föregående = köer.get(id) ?? Promise.resolve()
  const resultat = föregående.then(fn, fn)
  const säkrad = resultat.catch(() => {})
  köer.set(id, säkrad)
  säkrad.finally(() => {
    if (köer.get(id) === säkrad) köer.delete(id)
  })
  return resultat
}

function arHeltal(v, min, max) {
  return Number.isInteger(v) && v >= min && v <= max
}

function arText(v, max = MAX_NAMN) {
  return typeof v === 'string' && v.length <= max
}

function normaliseraTitel(varde) {
  return typeof varde === 'string' ? varde.trim().slice(0, MAX_TITEL) : ''
}

function arFarligNyckel(nyckel) {
  return nyckel === '__proto__' || nyckel === 'constructor' || nyckel === 'prototype'
}

export function arkMapp(dataDir) {
  return join(dataDir, 'ark')
}

function arkVag(dataDir, id) {
  return join(arkMapp(dataDir), `${id}.json`)
}

export function tomArbetsbok(titel = '') {
  const nu = new Date().toISOString()
  return {
    id: randomUUID(),
    typ: 'ark',
    titel: normaliseraTitel(titel),
    version: 1,
    skapad: nu,
    andrad: nu,
    aktivaBlad: 'Blad1',
    datum1904: false,
    blad: [
      {
        namn: 'Blad1',
        celler: {},
        rader: 1000,
        kolumner: 26,
        kolumnbredder: {},
        radhojder: {},
        fruset: { rader: 0, kolumner: 0 },
        sammanfogade: [],
        villkor: [],
        diagram: [],
      },
    ],
    format: {},
    namngivna: {},
  }
}

function rensaVarde(varde) {
  if (varde === null || typeof varde === 'string' || typeof varde === 'boolean') {
    return varde
  }
  if (typeof varde === 'number' && Number.isFinite(varde)) return varde
  if (varde && typeof varde === 'object' && arText(varde.e, 32)) {
    return { e: varde.e }
  }
  return undefined
}

function rensaCell(cell) {
  if (!cell || typeof cell !== 'object' || Array.isArray(cell)) return null
  const ut = {}
  let harNagot = false

  if ('v' in cell) {
    const v = rensaVarde(cell.v)
    if (v !== undefined) {
      ut.v = v
      harNagot = true
    }
  }
  if (typeof cell.f === 'string' && cell.f.trim().length && cell.f.length <= MAX_FORMEL) {
    // Formler lagras alltid med inledande likhetstecken, även när importen
    // lämnar dem utan.
    ut.f = cell.f.trim().startsWith('=') ? cell.f.trim() : `=${cell.f.trim()}`
    harNagot = true
  }
  if (typeof cell.stil === 'string' && cell.stil.length <= 64) {
    ut.stil = cell.stil
    harNagot = true
  }
  if (cell.kommentar && typeof cell.kommentar === 'object' && arText(cell.kommentar.text, 2000)) {
    ut.kommentar = { text: cell.kommentar.text }
    harNagot = true
  }
  if (cell.validering && typeof cell.validering === 'object' && cell.validering.typ === 'lista') {
    const varden = Array.isArray(cell.validering.varden)
      ? cell.validering.varden.filter((v) => arText(v, 200)).slice(0, 200)
      : []
    if (varden.length) {
      ut.validering = { typ: 'lista', varden }
      harNagot = true
    }
  }
  const regel = cell.validering
  if (regel?.typ === 'intervall' && Number.isFinite(regel.min) && Number.isFinite(regel.max) && regel.min <= regel.max) {
    ut.validering = { typ: regel.typ, min: regel.min, max: regel.max }
    harNagot = true
  } else if (regel?.typ === 'formel' && arText(regel.formel, 200) && regel.formel) {
    ut.validering = { typ: regel.typ, formel: regel.formel }
    harNagot = true
  }
  return harNagot ? ut : null
}

function rensaStil(stil) {
  if (!stil || typeof stil !== 'object' || Array.isArray(stil)) return null
  const ut = {}
  for (const [nyckel, varde] of Object.entries(stil)) {
    if (!STILNYCKLAR.has(nyckel) || arFarligNyckel(nyckel)) continue
    if (nyckel === 'justering') {
      if (JUSTERINGAR.has(varde)) ut.justering = varde
    } else if (nyckel === 'nummerformat') {
      if (arText(varde, 120)) ut.nummerformat = varde
    } else if (nyckel === 'bakgrund' || nyckel === 'farg' || nyckel === 'ramfarg') {
      if (typeof varde === 'string' && FARG.test(varde)) ut[nyckel] = varde.toLowerCase()
    } else if (nyckel === 'storlek') {
      const storlek = Number(varde)
      if (Number.isFinite(storlek) && storlek >= 6 && storlek <= 200) {
        ut.storlek = Math.round(storlek * 10) / 10
      }
    } else if (nyckel === 'lodratt') {
      if (['topp', 'mitten', 'botten'].includes(varde)) ut.lodratt = varde
    } else if (nyckel === 'rotation') {
      const rotation = Number(varde)
      if (Number.isFinite(rotation) && rotation >= -90 && rotation <= 90) {
        ut.rotation = Math.round(rotation)
      }
    } else if (nyckel === 'teckensnitt') {
      if (typeof varde === 'string' && /^[A-Za-zÅÄÖåäö0-9 ,._-]{1,80}$/.test(varde.trim())) {
        ut.teckensnitt = varde.trim()
      }
    } else if (nyckel === 'ram') {
      if (varde && typeof varde === 'object' && !Array.isArray(varde)) {
        const sidor = {}
        for (const sida of ['topp', 'hoger', 'botten', 'vanster']) {
          if (varde[sida] === true) sidor[sida] = true
        }
        if (Object.keys(sidor).length) ut.ram = sidor
      }
    } else if (varde === true) {
      ut[nyckel] = true
    }
  }
  return Object.keys(ut).length ? ut : null
}

function rensaBlad(blad, index) {
  if (!blad || typeof blad !== 'object' || Array.isArray(blad)) {
    throw Object.assign(new Error(`Blad ${index + 1} är ogiltigt`), { status: 400 })
  }

  if (typeof blad.namn === 'string' && blad.namn.trim().length > 31) {
    throw Object.assign(
      new Error('Ett bladnamn får vara högst 31 tecken, som i Excel'),
      { status: 400 },
    )
  }
  const namn = arText(blad.namn, MAX_BLAD) && blad.namn.trim()
    ? blad.namn
    : `Blad${index + 1}`

  const celler = Object.create(null)
  if (blad.celler && typeof blad.celler === 'object' && !Array.isArray(blad.celler)) {
    for (const [nyckel, cell] of Object.entries(blad.celler)) {
      if (arFarligNyckel(nyckel)) continue
      const ref = nyckel.toUpperCase()
      if (!REF.test(ref)) continue
      const rensad = rensaCell(cell)
      if (rensad) celler[ref] = rensad
    }
  }

  const kolumnbredder = Object.create(null)
  if (blad.kolumnbredder && typeof blad.kolumnbredder === 'object') {
    for (const [nyckel, bredd] of Object.entries(blad.kolumnbredder)) {
      const kol = nyckel.toUpperCase()
      if (!/^[A-Z]{1,3}$/.test(kol) || !Number.isFinite(bredd)) continue
      kolumnbredder[kol] = Math.max(20, Math.min(2000, Math.round(bredd)))
    }
  }

  const radhojder = Object.create(null)
  if (blad.radhojder && typeof blad.radhojder === 'object') {
    for (const [nyckel, hojd] of Object.entries(blad.radhojder)) {
      const rad = Number(nyckel)
      if (!arHeltal(rad, 1, 1_000_000) || !Number.isFinite(hojd)) continue
      radhojder[rad] = Math.max(10, Math.min(1000, Math.round(hojd)))
    }
  }

  const fruset = blad.fruset && typeof blad.fruset === 'object' ? blad.fruset : {}
  const sammanfogade = []
  if (Array.isArray(blad.sammanfogade)) {
    for (const omrade of blad.sammanfogade.slice(0, 10_000)) {
      const fran = typeof omrade?.fran === 'string' ? omrade.fran.toUpperCase() : ''
      const till = typeof omrade?.till === 'string' ? omrade.till.toUpperCase() : ''
      if (REF.test(fran) && REF.test(till)) sammanfogade.push({ fran, till })
    }
  }

  const villkor = []
  if (Array.isArray(blad.villkor)) {
    for (const regel of blad.villkor.slice(0, 500)) {
      if (!regel || typeof regel !== 'object') continue
      const omrade = typeof regel.omrade === 'string' ? regel.omrade.toUpperCase() : ''
      const omradeDelar = omrade.split(':')
      if (
        omradeDelar.length !== 2 ||
        !REF.test(omradeDelar[0]) ||
        !REF.test(omradeDelar[1]) ||
        !VILLKORSTYPER.has(regel.typ)
      ) {
        continue
      }
      const ut = {
        id: arText(regel.id, 64) ? regel.id : `v${villkor.length + 1}`,
        omrade,
        typ: regel.typ,
      }
      if (typeof regel.varde === 'number' && Number.isFinite(regel.varde)) ut.varde = regel.varde
      else if (arText(regel.varde, 200)) ut.varde = regel.varde
      if (typeof regel.varde2 === 'number' && Number.isFinite(regel.varde2)) ut.varde2 = regel.varde2
      else if (arText(regel.varde2, 200)) ut.varde2 = regel.varde2
      if (typeof regel.bakgrund === 'string' && FARG.test(regel.bakgrund)) {
        ut.bakgrund = regel.bakgrund.toLowerCase()
      }
      if (typeof regel.farg === 'string' && FARG.test(regel.farg)) {
        ut.farg = regel.farg.toLowerCase()
      }
      if (regel.typ === 'fargskala') {
        for (const nyckel of ['fargMin', 'fargMax']) {
          if (typeof regel[nyckel] === 'string' && FARG.test(regel[nyckel])) {
            ut[nyckel] = regel[nyckel].toLowerCase()
          }
        }
      }
      villkor.push(ut)
    }
  }

  const doldaRader = Array.isArray(blad.doldaRader)
    ? [...new Set(blad.doldaRader.filter((r) => arHeltal(r, 1, 1_048_576)))].slice(0, 100_000).sort((a, b) => a - b)
    : []

  const doldaKolumner = Array.isArray(blad.doldaKolumner)
    ? [...new Set(blad.doldaKolumner.filter((k) => arHeltal(k, 1, 16_384)))].slice(0, 16_384).sort((a, b) => a - b)
    : []

  const autofilter = {}
  if (blad.autofilter && typeof blad.autofilter === 'object' && !Array.isArray(blad.autofilter)) {
    for (const [nyckel, rader] of Object.entries(blad.autofilter)) {
      const kol = Number(nyckel)
      if (!arHeltal(kol, 1, 16_384) || !Array.isArray(rader)) continue
      const giltiga = [...new Set(rader.filter((r) => arHeltal(r, 1, 1_048_576)))].slice(0, 100_000)
      if (giltiga.length) autofilter[kol] = giltiga
    }
  }

  let utskriftsomrade = null
  if (blad.utskriftsomrade && typeof blad.utskriftsomrade === 'object') {
    const start = blad.utskriftsomrade.start
    const slut = blad.utskriftsomrade.slut
    if (
      arHeltal(start?.rad, 1, 1_048_576) && arHeltal(start?.kol, 1, 16_384) &&
      arHeltal(slut?.rad, 1, 1_048_576) && arHeltal(slut?.kol, 1, 16_384)
    ) {
      utskriftsomrade = {
        start: { rad: start.rad, kol: start.kol },
        slut: { rad: slut.rad, kol: slut.kol },
      }
    }
  }

  const skyddat = blad.skyddat === true

  const diagram = []
  if (Array.isArray(blad.diagram)) {
    for (const d of blad.diagram.slice(0, 50)) {
      if (!d || typeof d !== 'object' || !DIAGRAMTYPER.has(d.typ)) continue
      const start = d.omrade?.start
      const slut = d.omrade?.slut
      if (
        !arHeltal(start?.rad, 1, 1_048_576) || !arHeltal(start?.kol, 1, 16_384) ||
        !arHeltal(slut?.rad, 1, 1_048_576) || !arHeltal(slut?.kol, 1, 16_384)
      ) {
        continue
      }
      const serier = []
      const fran = Math.min(start.kol, slut.kol)
      const till = Math.max(start.kol, slut.kol)
      if (Array.isArray(d.serier)) {
        for (const serie of d.serier.slice(0, 8)) {
          if (!arHeltal(serie?.kol, fran, till) || serier.some(s => s.kol === serie.kol)) continue
          serier.push({ kol: serie.kol, namn: arText(serie.namn, 80) ? serie.namn : '' })
        }
      }
      diagram.push({
        ...(serier.length ? { serier } : {}),
        id: arText(d.id, 64) ? d.id : `d${diagram.length + 1}`,
        typ: d.typ,
        titel: arText(d.titel, 200) ? d.titel : '',
        omrade: {
          start: { rad: start.rad, kol: start.kol },
          slut: { rad: slut.rad, kol: slut.kol },
        },
      })
    }
  }

  const skift = []
  if (Array.isArray(blad.skift)) {
    for (const steg of blad.skift.slice(-64)) {
      if (!arText(steg?.id, 64) || !steg.id || !['rad', 'kol'].includes(steg.axel) ||
          !arHeltal(steg.vid, 1, steg.axel === 'rad' ? 1048576 : 16384) ||
          typeof steg.bort !== 'boolean' || !arHeltal(steg.antal, 1, steg.bort ? 10000 : 1000)) {
        throw Object.assign(new Error('Ogiltig rad- eller kolumnändring'), { status: 400 })
      }
      const { id, axel, vid, antal, bort } = steg
      skift.push({ id, axel, vid, antal, bort })
    }
  }
  return {
    namn,
    ...(arText(blad.bladId, 120) && blad.bladId ? { bladId: blad.bladId } : {}),
    ...(skift.length ? { skift } : {}),
    celler,
    rader: arHeltal(blad.rader, 1, 1_048_576) ? blad.rader : 1000,
    kolumner: arHeltal(blad.kolumner, 1, 16_384) ? blad.kolumner : 26,
    kolumnbredder,
    radhojder,
    fruset: {
      rader: arHeltal(fruset.rader, 0, 1_048_576) ? fruset.rader : 0,
      kolumner: arHeltal(fruset.kolumner, 0, 16_384) ? fruset.kolumner : 0,
    },
    sammanfogade,
    villkor,
    diagram,
    ...saneraPivot(blad.pivot),
    doldaRader,
    doldaKolumner,
    autofilter,
    utskriftsomrade,
    skyddat,
  }
}

function saneraPivot(val) {
  if (!val || !arText(val.blad, MAX_BLAD)) return {}
  const { blad, start, slut, gruppKol, axelKol, vardeKol, funktion } = val
  if (!arHeltal(start?.rad, 1, 1_048_575) || !arHeltal(slut?.rad, start.rad + 1, 1_048_576) ||
      !arHeltal(start?.kol, 1, 16_384) || !arHeltal(slut?.kol, start.kol, 16_384) ||
      ![gruppKol, axelKol, vardeKol].every((k) => arHeltal(k, start.kol, slut.kol)) ||
      !['antal', 'summa', 'medel', 'minst', 'storst'].includes(funktion)) return {}
  return { pivot: {
    blad, gruppKol, axelKol, vardeKol, funktion,
    start: { rad: start.rad, kol: start.kol }, slut: { rad: slut.rad, kol: slut.kol },
  } }
}

// Tar emot ett dokument från klienten och returnerar en sanerad kopia.
// Servern äger id, version, skapad och andrad — klientens värden ignoreras.
export function saneraArbetsbok(indata, {
  id,
  version,
  skapad,
  andrad,
  författare = null,
  befintligaKommentarer = null,
}) {
  if (!indata || typeof indata !== 'object' || Array.isArray(indata)) {
    throw Object.assign(new Error('Ogiltig arbetsbok'), { status: 400 })
  }
  if (!Array.isArray(indata.blad) || indata.blad.length === 0) {
    throw Object.assign(new Error('Arbetsboken saknar blad'), { status: 400 })
  }
  if (indata.blad.length > 500) {
    throw Object.assign(new Error('För många blad'), { status: 400 })
  }

  const blad = indata.blad.map(rensaBlad)
  let antalCeller = 0
  for (const ettBlad of blad) antalCeller += Object.keys(ettBlad.celler).length
  if (antalCeller > MAX_CELLER_ARK) {
    throw Object.assign(
      new Error(`Kalkylarket har ${antalCeller} celler. ting klarar högst ${MAX_CELLER_ARK}.`),
      { status: 413 },
    )
  }
  const namn = new Set()
  for (const ettBlad of blad) {
    if (namn.has(ettBlad.namn)) {
      throw Object.assign(new Error(`Bladnamnet "${ettBlad.namn}" används två gånger`), {
        status: 400,
      })
    }
    namn.add(ettBlad.namn)
  }

  const format = Object.create(null)
  if (indata.format && typeof indata.format === 'object' && !Array.isArray(indata.format)) {
    for (const [nyckel, stil] of Object.entries(indata.format)) {
      if (!/^s[0-9]{1,9}$/.test(nyckel)) continue
      const rensad = rensaStil(stil)
      if (rensad) format[nyckel] = rensad
    }
  }

  const namngivna = Object.create(null)
  if (indata.namngivna && typeof indata.namngivna === 'object' && !Array.isArray(indata.namngivna)) {
    for (const [nyckel, varde] of Object.entries(indata.namngivna)) {
      if (arFarligNyckel(nyckel) || !arText(nyckel, 255) || !arText(varde, 1024)) continue
      namngivna[nyckel] = varde
    }
  }

  return {
    id,
    typ: 'ark',
    titel: normaliseraTitel(indata.titel),
    version,
    skapad,
    andrad,
    aktivaBlad: namn.has(indata.aktivaBlad) ? indata.aktivaBlad : blad[0].namn,
    datum1904: indata.datum1904 === true,
    blad,
    format,
    namngivna,
    kommentarer: saneraKommentarer(indata.kommentarer, {
      författare,
      befintliga: befintligaKommentarer,
    }),
  }
}

export async function lasArk(dataDir, id) {
  try {
    return JSON.parse(await readFile(arkVag(dataDir, id), 'utf8'))
  } catch (fel) {
    if (fel.code === 'ENOENT') return null
    throw fel
  }
}

// Välkomstversionen får inte passera en pågående skrivning. Efter
// läsningen registreras strömmen synkront innan nästa filbyte kan bli klart.
export function läsFörArkström(dataDir, id) {
  return serialisera(id, () => lasArk(dataDir, id))
}

export async function listaArk(dataDir) {
  let filer = []
  try {
    filer = await readdir(arkMapp(dataDir))
  } catch (fel) {
    if (fel.code !== 'ENOENT') throw fel
  }

  const ark = []
  for (const fil of filer) {
    if (!fil.endsWith('.json')) continue
    const bok = await lasArk(dataDir, fil.slice(0, -5))
    if (bok) {
      ark.push({
        id: bok.id,
        titel: bok.titel,
        version: bok.version,
        skapad: bok.skapad,
        andrad: bok.andrad,
        antalBlad: Array.isArray(bok.blad) ? bok.blad.length : 0,
      })
    }
  }
  return ark.sort((a, b) => String(b.andrad).localeCompare(String(a.andrad)))
}

async function skrivArk(dataDir, bok) {
  await mkdir(arkMapp(dataDir), { recursive: true })
  const fil = arkVag(dataDir, bok.id)
  const tmp = `${fil}.${randomUUID()}.tmp`
  await writeFile(tmp, JSON.stringify(bok, null, 2), 'utf8')
  await rename(tmp, fil)
  filÄndrad(fil)
}

export async function skapaArk(dataDir, indata = {}, { författare = null } = {}) {
  const tom = tomArbetsbok(indata.titel)
  const bok = indata.blad ? saneraArbetsbok(indata, { ...tom, författare }) : tom
  await skrivArk(dataDir, bok)
  return bok
}

// Kör under samma versionslås som helsparningar. Sänd bara sanerade
// celler tillbaka till flikarna, aldrig rådata från begäran.
function bytCeller(bok, byten) {
  const ogiltigt = () => { throw Object.assign(new Error('Ogiltig celländring'), { status: 400 }) }
  if (!Array.isArray(byten) || byten.length > MAX_CELLER_ARK) ogiltigt()
  const blad = new Map(bok.blad.map(b => [b.namn, b.celler]))
  let antal = bok.blad.reduce((n, b) => n + Object.keys(b.celler).length, 0)
  return byten.map(byte => {
    const { blad: namn, ref, cell } = byte ?? {}
    const celler = blad.get(namn)
    if (!celler || typeof ref !== 'string' || !REF.test(ref) || !tolkaReferens(ref)) ogiltigt()
    const ny = cell === null ? null : rensaCell(cell)
    if (cell !== null && (!ny || (cell.f && !ny.f))) ogiltigt()
    antal += Number(!!ny) - Number(Object.hasOwn(celler, ref))
    if (antal > MAX_CELLER_ARK) throw Object.assign(new Error('För många celler'), { status: 413 })
    if (ny) celler[ref] = ny
    else delete celler[ref]
    return { blad: namn, ref, cell: ny }
  })
}

// Sparar en ny version. Klientens version måste matcha den på disk;
// annars returneras { konflikt: true, aktuell } så anroparen kan svara 409.
export async function sparaArk(dataDir, id, indata = {}, { författare = null } = {}) {
  return serialisera(id, async () => {
    const befintlig = await lasArk(dataDir, id)
    if (!befintlig) return { saknas: true }

    if (!Number.isInteger(indata.version)) {
      throw Object.assign(new Error('Fältet version krävs'), { status: 400 })
    }
    if (indata.version !== befintlig.version) {
      return { konflikt: true, aktuell: befintlig }
    }

    const nu = new Date().toISOString()
    if (Object.hasOwn(indata, 'cellbyten')) {
      const cellbyten = bytCeller(befintlig, indata.cellbyten)
      befintlig.version++
      befintlig.andrad = nu
      await skrivArk(dataDir, befintlig)
      return { bok: befintlig, cellbyten }
    }
    const bok = saneraArbetsbok(indata, {
      id: befintlig.id,
      version: befintlig.version + 1,
      skapad: befintlig.skapad,
      andrad: nu,
      författare,
      befintligaKommentarer: befintlig.kommentarer,
    })
    await skrivArk(dataDir, bok)
    return { bok }
  })
}

export function taBortArk(dataDir, id) {
  return serialisera(id, () => raderaArk(dataDir, id))
}

async function raderaArk(dataDir, id) {
  try {
    await rm(arkVag(dataDir, id))
    filÄndrad(arkVag(dataDir, id))
    return true
  } catch (fel) {
    if (fel.code === 'ENOENT') return false
    throw fel
  }
}

export async function importeraArk(dataDir, buffer, { titel = '' } = {}) {
  const { listaZipNamn } = await import('./ooxml/zip.mjs')
  const delar = listaZipNamn(buffer)
  let importerad
  if (delar.includes('content.xml') && !delar.includes('xl/workbook.xml')) {
    const { läsOdf } = await import('./import-odf.mjs')
    importerad = läsOdf(buffer, titel, { kalkylark: true, maxCeller: MAX_CELLER_IMPORT })
  } else {
    const { lasXlsx } = await import('./xlsx/las.mjs')
    importerad = lasXlsx(buffer, { maxCeller: MAX_CELLER_IMPORT })
  }
  for (const ettBlad of importerad.blad ?? []) {
    // Läsaren anger dolda kolumner med bredden 0. Här blir de dolda på
    // riktigt och får tillbaka bredden de hade i filen.
    for (const kol of Object.keys(ettBlad.kolumnbredder ?? {})) {
      if (ettBlad.kolumnbredder[kol] > 0) continue
      const bredd = ettBlad.doldaBredder?.[kol]
      if (bredd > 0) ettBlad.kolumnbredder[kol] = bredd
      else delete ettBlad.kolumnbredder[kol]
    }
  }

  const nu = new Date().toISOString()
  const bok = saneraArbetsbok(
    {
      ...importerad,
      titel: normaliseraTitel(titel) || normaliseraTitel(importerad.titel),
      aktivaBlad: importerad.blad?.[0]?.namn,
    },
    {
      id: randomUUID(),
      version: 1,
      skapad: nu,
      andrad: nu,
    },
  )
  await skrivArk(dataDir, bok)
  return bok
}

// Live-närvaro och sparnings-aviseringar via SSE. Håller bara reda på vilka
// flikar som har ett kalkylark öppet just nu — ingen data sparas här, det är
// redan versionsfältet i sparaArk() som äger konflikthanteringen.
const strömmar = new Map()

function sseSkriv(res, händelse, data) {
  try {
    res.write(`event: ${händelse}\ndata: ${JSON.stringify(data)}\n\n`)
  } catch {
    // Städas via close-händelsen.
  }
}

function visarLista(ark) {
  return [...ark.values()].map((post) => ({
    klientId: post.klientId,
    namn: post.namn,
    initialer: post.initialer,
    farg: post.farg,
    markering: post.markering,
  }))
}

function arkRuntime(id) {
  let ark = strömmar.get(id)
  if (!ark) {
    ark = new Map()
    strömmar.set(id, ark)
  }
  return ark
}

function broadcastaArk(id, händelse, data, { utom = null } = {}) {
  const ark = strömmar.get(id)
  if (!ark) return
  for (const post of ark.values()) {
    if (post.klientId === utom) continue
    sseSkriv(post.svar, händelse, data)
  }
}

// Klient-id:t väljer fliken själv och det skickas ut till alla som tittar på
// samma bok. Bara samma användare får därför ta över ett id som redan
// används — annars kunde vem som helst koppla bort någon annans live-ström.
export function anslutArkStrom(id, { klientId, anvandare, svar, version }) {
  const ark = arkRuntime(id)
  const befintlig = ark.get(klientId)
  if (befintlig && befintlig.person !== (anvandare?.id ?? null)) {
    sseSkriv(svar, 'upptaget', { klientId })
    try {
      svar.end()
    } catch {
      // Redan stängd.
    }
    return null
  }
  if (befintlig) {
    try {
      befintlig.svar.end()
    } catch {
      // Redan stängd.
    }
  }
  const post = {
    klientId,
    person: anvandare?.id,
    namn: anvandare?.namn ?? 'Gäst',
    initialer: anvandare?.initialer ?? '?',
    farg: anvandare?.farg ?? '#1a73e8',
    svar,
  }
  ark.set(klientId, post)
  sseSkriv(svar, 'valkommen', { klientId, version, visare: visarLista(ark) })
  broadcastaArk(id, 'visare', { visare: visarLista(ark) }, { utom: klientId })
  return post
}

export function markeraArk(id, klientId, person, markering) {
  const post = strömmar.get(id)?.get(klientId)
  const giltig = p => arHeltal(p?.rad, 1, 1048576) && arHeltal(p?.kol, 1, 16384)
  const { blad, start, slut } = markering ?? {}
  if (!post || post.person !== person || !arText(blad, MAX_BLAD) || !giltig(start) || !giltig(slut)) return false
  const punkt = ({ rad, kol }) => ({ rad, kol })
  post.markering = { blad, start: punkt(start), slut: punkt(slut) }
  broadcastaArk(id, 'markering', { klientId, markering: post.markering }, { utom: klientId })
  return true
}

export function kopplaBortArkStrom(id, klientId, svar) {
  const ark = strömmar.get(id)
  if (!ark || (svar && ark.get(klientId)?.svar !== svar)) return
  ark.delete(klientId)
  broadcastaArk(id, 'visare', { visare: visarLista(ark) })
  if (!ark.size) strömmar.delete(id)
}

export function aviseraArkSparat(id, { version, ändratAv, andrad, cellbyten }, { utom = null } = {}) {
  broadcastaArk(id, 'sparat', { version, ändratAv, andrad, cellbyten }, { utom })
}

export function skrivArkHeartbeat(res) {
  try {
    res.write(': ping\n\n')
  } catch {
    // Stängs av close-hanteraren.
  }
}
