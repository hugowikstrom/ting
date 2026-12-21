import { uppdateraBlad } from './sammanfoga.js'
import { byggPivot } from './pivot.js'
import { skapaBok } from './motor/bok.js'
import {
  flyttaFormel,
  flyttaFormelInom,
  justeraVidBorttagning,
  justeraVidInfogning,
  kanonisera,
  translatera,
} from './motor/oversatt.js'
import { arFel, datumTillSerietal, jamfor } from './motor/varde.js'
import {
  kolTillTal,
  normaliseraOmrade,
  referensText,
  talTillKol,
  tolkaReferens,
} from './motor/referens.js'

const HISTORIK_MAX = 100
// Varje ångringssteg är en kopia av alla blad. Ett stort kalkylark får därför
// färre steg, så att hundra ändringar inte blir hundra kopior av 100 000 celler.
const HISTORIK_CELLTAK = 1_500_000
const HISTORIK_MIN = 5

const MAX_RADER = 1_048_576
const MAX_KOLUMNER = 16_384

// Delar upp inklistrad text i rader och celler. Kalkylprogram omger celler
// som innehåller tabb, radbrytning eller citattecken med citattecken och
// dubblar citattecknen inuti.
export function tolkaTsv(text) {
  const indata = String(text).replace(/\r\n?/g, '\n')
  const rader = []
  let rad = []
  let cell = ''
  let i = 0
  let citerad = false
  let cellstart = true
  while (i < indata.length) {
    const tecken = indata[i]
    if (citerad) {
      if (tecken === '"') {
        if (indata[i + 1] === '"') {
          cell += '"'
          i += 2
          continue
        }
        citerad = false
        i += 1
        continue
      }
      cell += tecken
      i += 1
      continue
    }
    if (tecken === '"' && cellstart) {
      // Bara ett citattecken som faktiskt stängs före nästa cell är en
      // citerad cell; annars är det vanlig text som 3" rör.
      const slut = hittaCitatslut(indata, i + 1)
      if (slut !== -1) {
        citerad = true
        cellstart = false
        i += 1
        continue
      }
    }
    cellstart = false
    if (tecken === '\t') {
      rad.push(cell)
      cell = ''
      cellstart = true
    } else if (tecken === '\n') {
      rad.push(cell)
      rader.push(rad)
      rad = []
      cell = ''
      cellstart = true
    } else {
      cell += tecken
    }
    i += 1
  }
  if (cell !== '' || rad.length) {
    rad.push(cell)
    rader.push(rad)
  }
  return rader
}

function hittaCitatslut(text, fran) {
  let i = fran
  while (i < text.length) {
    if (text[i] === '"') {
      if (text[i + 1] === '"') {
        i += 2
        continue
      }
      const efter = text[i + 1]
      return efter === undefined || efter === '\t' || efter === '\n' ? i : -1
    }
    i += 1
  }
  return -1
}

const MELLANRUM = /[\s\u00a0\u202f\u2009]/g

// Tolkar ett tal så som det visas eller skrivs på svenska: "1 234,50",
// "−12,5", "12 %" eller "1 234,50 kr". Returnerar null för allt annat.
export function tolkaVisatTal(text) {
  let rent = String(text).replace(MELLANRUM, ' ').trim().replace(/\u2212/g, '-')
  if (rent === '') return null
  let procent = false
  let valuta = null
  const enhet = /^(.*\d)\s?(kr|SEK|€)$/i.exec(rent)
  if (enhet) {
    rent = enhet[1]
    valuta = enhet[2].toLowerCase() === '€' ? '€' : 'kr'
  } else if (/%$/.test(rent)) {
    rent = rent.slice(0, -1).trim()
    procent = true
  }
  const traff = /^(-?)(\d{1,3}(?: \d{3})+|\d+)(?:[.,](\d+))?$/.exec(rent)
  if (!traff) return null
  const tal = Number(`${traff[1]}${traff[2].replace(/ /g, '')}${traff[3] ? `.${traff[3]}` : ''}`)
  if (!Number.isFinite(tal)) return null
  return { tal: procent ? tal / 100 : tal, procent, valuta, grupperat: traff[2].includes(' ') }
}

function kopia(varde) {
  return structuredClone(varde)
}

function normaliseraPunkt(punkt, aktivtBlad) {
  if (typeof punkt === 'string') {
    const ref = tolkaReferens(punkt)
    if (!ref) throw new Error(`"${punkt}" är ingen cell`)
    return { blad: aktivtBlad, ...ref }
  }
  if (!punkt || typeof punkt !== 'object') {
    throw new Error('Ogiltig cell')
  }
  if (typeof punkt.ref === 'string') {
    const ref = tolkaReferens(punkt.ref)
    if (!ref) throw new Error(`"${punkt.ref}" är ingen cell`)
    return { blad: punkt.blad ?? aktivtBlad, ...ref }
  }
  return {
    blad: punkt.blad ?? aktivtBlad,
    kol: punkt.kol,
    rad: punkt.rad,
    absKol: punkt.absKol ?? false,
    absRad: punkt.absRad ?? false,
  }
}

function a1(punkt) {
  return referensText({ ...punkt, absKol: false, absRad: false })
}

export function skapaModell(indata, {
  sprak = 'en',
  klocka = new Date(),
  historikCelltak = HISTORIK_CELLTAK,
} = {}) {
  const data = kopia(indata)
  data.namngivna ??= {}

  // Äldre importer kunde sakna likhetstecken framför formeln.
  for (const ettBlad of data.blad) {
    for (const ref in ettBlad.celler) {
      if (!Object.hasOwn(ettBlad.celler, ref)) continue
      const cell = ettBlad.celler[ref]
      if (typeof cell.f === 'string' && cell.f.trim() && !cell.f.trim().startsWith('=')) {
        cell.f = `=${cell.f.trim()}`
      }
    }
    ettBlad.sammanfogade ??= []
    ettBlad.villkor ??= []
    ettBlad.diagram ??= []
    ettBlad.fruset ??= { rader: 0, kolumner: 0 }
    ettBlad.doldaRader ??= []
    ettBlad.doldaKolumner ??= []
    ettBlad.utskriftsomrade ??= null
    ettBlad.skyddat ??= false
  }

  const lyssnare = new Set()
  const historik = []
  const framtid = []
  let iTransaktion = 0
  let bok
  let cellantal = 0
  let senasteOmrakning = { andrade: [], cirklar: [], okandaFunktioner: [] }
  let sprakLage = sprak

  const val = {
    ankare: { blad: data.aktivaBlad, rad: 1, kol: 1, absKol: false, absRad: false },
    fokus: { blad: data.aktivaBlad, rad: 1, kol: 1, absKol: false, absRad: false },
  }

  function blad(namn = data.aktivaBlad) {
    return data.blad.find((b) => b.namn === namn) ?? null
  }

  function aktuelltBlad() {
    return blad(data.aktivaBlad)
  }

  function meddela(handelse = 'andring', punkt) {
    for (const fn of lyssnare) fn(handelse, api, punkt, senasteOmrakning.andrade)
  }

  // En enskild inmatning ändrar bara en källcell. Följdcellerna får
  // sina värden ur samma beroendediagram även när man ångrar.
  function taOgonblicksbild(punkt) {
    if (punkt) return { punkt, cell: kopia(hamtaCell(punkt)), aktivaBlad: data.aktivaBlad }
    return {
      blad: kopia(data.blad),
      format: kopia(data.format),
      namngivna: kopia(data.namngivna),
      aktivaBlad: data.aktivaBlad,
    }
  }

  function aterstall(bild) {
    if (bild.punkt) {
      sattCell(bild.punkt, bild.cell)
    } else {
      data.blad = kopia(bild.blad)
      data.format = kopia(bild.format)
      data.namngivna = kopia(bild.namngivna)
    }
    data.aktivaBlad = bild.aktivaBlad
    val.ankare.blad = data.aktivaBlad
    val.fokus.blad = data.aktivaBlad
    raknaEfterAndring(bild.punkt)
  }

  function antalCeller() {
    let antal = 0
    for (const ettBlad of data.blad) antal += Object.keys(ettBlad.celler).length
    return antal
  }

  function historiktak() {
    const celler = Math.max(1, cellantal)
    return Math.max(HISTORIK_MIN, Math.min(HISTORIK_MAX, Math.floor(historikCelltak / celler)))
  }

  function borja(punkt) {
    if (iTransaktion === 0) {
      historik.push(taOgonblicksbild(punkt))
      const tak = historiktak()
      while (historik.length > tak) historik.shift()
      framtid.length = 0
    }
    iTransaktion += 1
  }

  function slut() {
    iTransaktion -= 1
    if (iTransaktion > 0) return
    const { punkt } = historik.at(-1)
    raknaEfterAndring(punkt)
    meddela('andring', punkt)
  }

  function transaktion(fn, punkt) {
    borja(punkt)
    let lyckades = false
    try {
      const resultat = fn()
      lyckades = true
      return resultat
    } finally {
      if (lyckades || iTransaktion > 1) {
        slut()
      } else {
        // Ett fel mitt i en ändring får inte lämna halva ändringen kvar
        // eller ett ångringssteg som inte motsvarar något.
        iTransaktion = 0
        const fore = historik.pop()
        if (fore) aterstall(fore)
        meddela('andring')
      }
    }
  }

  function raknaEfterAndring(punkt) {
    if (!punkt || !bok) return omrakna()
    const cell = hamtaCell(punkt)
    const ref = a1(punkt)
    const ark = bok.blad(punkt.blad)
    if (!ark) return omrakna()
    cellantal += Number(Boolean(cell)) - Number(Boolean(ark.celler[ref]))
    if (cell) bok.satt(punkt.blad, ref, cell)
    else bok.taBort(punkt.blad, ref)
    return tillampaOmrakning()
  }

  // Strukturändringar, filter och sammansatta transaktioner kan ändra
  // hur referenser pekar. Bygg då om grafen från arbetsboken.
  function omrakna() {
    if (!data.blad.length) return senasteOmrakning
    cellantal = antalCeller()
    bok = skapaBok(data.blad, {
      datum1904: data.datum1904,
      klocka,
      namngivna: data.namngivna,
    })
    return tillampaOmrakning()
  }

  function tillampaOmrakning() {
    const resultat = bok.omrakna()
    for (const andring of resultat.andrade) {
      const ettBlad = blad(andring.namn)
      const cell = ettBlad?.celler[andring.a1]
      if (cell) cell.v = andring.v
    }
    senasteOmrakning = resultat

    if (resultat.cirklar.length) {
      for (const cirkel of resultat.cirklar) {
        const ettBlad = blad(cirkel.namn)
        const cell = ettBlad?.celler[cirkel.a1]
        if (cell && cell.v === undefined) cell.v = { e: '#REF!' }
      }
    }
    return resultat
  }

  function hamtaCell(punkt) {
    const p = normaliseraPunkt(punkt, data.aktivaBlad)
    const ettBlad = blad(p.blad)
    return ettBlad?.celler[a1(p)] ?? null
  }

  function sattCell(punkt, cell) {
    const p = normaliseraPunkt(punkt, data.aktivaBlad)
    const ettBlad = blad(p.blad)
    if (!ettBlad) return
    const ref = a1(p)
    if (!cell) {
      delete ettBlad.celler[ref]
      return
    }
    ettBlad.celler[ref] = cell
  }

  // Standardstil för en cell, används när ny stil ska internas.
  function stilFor(cell) {
    return cell?.stil ? data.format[cell.stil] ?? {} : {}
  }

  function internaStil(stil) {
    if (!stil || !Object.keys(stil).length) return null
    for (const [nyckel, befintlig] of Object.entries(data.format)) {
      if (sammaStil(befintlig, stil)) return nyckel
    }
    let n = 1
    while (data.format[`s${n}`]) n += 1
    const nyckel = `s${n}`
    data.format[nyckel] = { ...stil }
    return nyckel
  }

  function sammaStil(a, b) {
    return JSON.stringify(a) === JSON.stringify(b)
  }

  const VECKODAGAR = ['söndag', 'måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag']
  const VECKODAGAR_KORT = ['sön', 'mån', 'tis', 'ons', 'tor', 'fre', 'lör']
  const MÅNADER = [
    'januari', 'februari', 'mars', 'april', 'maj', 'juni',
    'juli', 'augusti', 'september', 'oktober', 'november', 'december',
  ]
  const MÅNADER_KORT = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec']

  function medSkiftläge(förlaga, nyttOrd) {
    if (förlaga === förlaga.toUpperCase()) return nyttOrd.toUpperCase()
    if (förlaga[0] === förlaga[0]?.toUpperCase()) return nyttOrd[0].toUpperCase() + nyttOrd.slice(1)
    return nyttOrd
  }

  function listserieSteg(text, lista) {
    const index = lista.findIndex((namn) => namn.toLowerCase() === text.toLowerCase())
    if (index === -1) return null
    return (steg) => medSkiftläge(text, lista[((index + steg) % lista.length + lista.length) % lista.length])
  }

  // Enstaka-cell-mönster för autofyll: datum (+1 dag), veckodagar, månader,
  // och "ord N" (t.ex. "Kvartal 1" → "Kvartal 2").
  function ensamCellMönster(cell) {
    if (!cell) return null
    if (stilFor(cell).nummerformat === 'datum' && typeof cell.v === 'number') {
      return (steg) => ({ v: cell.v + steg })
    }
    if (typeof cell.v !== 'string' || !cell.v.trim()) return null
    const text = cell.v.trim()
    for (const lista of [VECKODAGAR, VECKODAGAR_KORT, MÅNADER, MÅNADER_KORT]) {
      const fn = listserieSteg(text, lista)
      if (fn) return (steg) => ({ v: fn(steg) })
    }
    const ordMatch = /^(.*?)(\d+)$/.exec(text)
    if (ordMatch) {
      const [, bas, siffror] = ordMatch
      const num = Number(siffror)
      return (steg) => ({ v: `${bas}${num + steg}` })
    }
    return null
  }

  function tolkaInmatning(text, typ) {
    if (typ === 'text') return { v: String(text) }
    if (typ === 'tal') {
      const tal = Number(String(text).replace(/\s/g, '').replace(',', '.'))
      return Number.isFinite(tal) ? { v: tal } : { v: String(text) }
    }
    if (typ === 'formel' || String(text).startsWith('=')) {
      const kanonisk = kanonisera(text, { sprak: sprakLage })
      return { f: `=${kanonisk}` }
    }

    const rå = String(text)
    if (rå === '') return null
    if (/^\s*-?[0-9]+([.,][0-9]+)?\s*$/.test(rå)) {
      return { v: Number(rå.replace(/\s/g, '').replace(',', '.')) }
    }
    // Tal så som andra kalkylprogram lägger dem på urklipp: "1 234,50" och
    // "1 234,50 kr". Utan det blir en inklistrad kolumn text som inte summeras.
    const visat = tolkaVisatTal(rå)
    if (visat && (visat.grupperat || visat.valuta)) {
      if (visat.valuta) return { v: visat.tal, format: `#,##0.00 ${visat.valuta}` }
      if (visat.procent) return { v: visat.tal, procent: true }
      return { v: visat.tal }
    }
    const klockslag = /^\s*(\d{1,2}):([0-5]\d)(?::([0-5]\d))?\s*$/.exec(rå)
    if (klockslag && Number(klockslag[1]) < 24) {
      const sekunder = Number(klockslag[1]) * 3600 + Number(klockslag[2]) * 60 + Number(klockslag[3] ?? 0)
      return { v: sekunder / 86_400, format: klockslag[3] === undefined ? 'hh:mm' : 'hh:mm:ss' }
    }
    if (/^\s*-?[0-9]+([.,][0-9]+)?\s*%\s*$/.test(rå)) {
      const tal = Number(rå.replace(/[%\s]/g, '').replace(',', '.'))
      if (Number.isFinite(tal)) return { v: tal / 100, procent: true }
    }
    if (/^\s*-?[0-9]+([.,][0-9]+)?[eE][+-]?[0-9]+\s*$/.test(rå)) {
      const tal = Number(rå.replace(/\s/g, '').replace(',', '.'))
      if (Number.isFinite(tal)) return { v: tal }
    }
    const datum = /^(\d{4})-(\d{2})-(\d{2})$/.exec(rå.trim())
    if (datum) {
      const d = new Date(Date.UTC(Number(datum[1]), Number(datum[2]) - 1, Number(datum[3])))
      return { v: datumTillSerietal(d, data.datum1904), datum: true }
    }
    const stort = rå.trim().toUpperCase()
    if (stort === 'SANT' || stort === 'TRUE') return { v: true }
    if (stort === 'FALSKT' || stort === 'FALSE') return { v: false }
    return { v: rå }
  }

  function medTypstil(ny, gammal) {
    const cell = { ...ny }
    if (gammal?.validering) cell.validering = gammal.validering
    let markör = ny.procent ? '0%' : ny.datum ? 'datum' : ny.format ?? null
    delete cell.procent
    delete cell.datum
    delete cell.format
    // En cell som redan har ett format av samma slag behåller det.
    const befintligt = stilFor(gammal).nummerformat
    if (befintligt && (ny.format || ny.procent)) {
      const sammaSlag = ny.procent
        ? befintligt.includes('%')
        : ny.format.includes('h') ? /[hms]/.test(befintligt) : /[#0]/.test(befintligt) && !befintligt.includes('%')
      if (sammaSlag) markör = null
    }
    if (markör) {
      const nyckel = internaStil({ ...stilFor(gammal), nummerformat: markör })
      if (nyckel) cell.stil = nyckel
    } else if (gammal?.stil) {
      cell.stil = gammal.stil
    }
    return cell
  }

  function provaRegel(regel, rad, kol) {
    try {
      const formel = flyttaFormel(regel.varde, rad - regel.start.rad, kol - regel.start.kol)
      return bok.provar(formel, data.aktivaBlad, a1({ rad, kol }))
    } catch {
      return false
    }
  }

  // Ett prov får varken skicka ändringar till andra flikar eller påverka ångra.
  function provbok() {
    return skapaBok(data.blad, { datum1904: data.datum1904, namngivna: data.namngivna, klocka })
  }

  function malsok(mal, varde, variabel) {
    const ark = aktuelltBlad()
    if (ark.skyddat || !Number.isFinite(varde) || !ark.celler[mal]?.f ||
        !tolkaReferens(variabel) || !Number.isFinite(ark.celler[variabel]?.v) || ark.celler[variabel]?.f) {
      throw new Error('Välj en formel och en ändringscell med ett tal på ett oskyddat blad.')
    }
    const prov = provbok()
    let x = ark.celler[variabel].v
    let forraX, forraFel
    // Sekantmetoden. Avbryt vid konstant resultat, felvärde eller utebliven konvergens.
    for (let i = 0; i < 40 && Number.isFinite(x); i++) {
      prov.satt(ark.namn, variabel, { v: x })
      const y = prov.varde(ark.namn, mal)
      if (!Number.isFinite(y)) break
      const fel = y - varde
      if (Math.abs(fel) <= 1e-10 * Math.max(1, Math.abs(varde))) {
        sattVarde(variabel, x)
        return x
      }
      if (fel === forraFel) break
      const nytt = i === 0 ? x + 1 : x - fel * (x - forraX) / (fel - forraFel)
      forraX = x
      forraFel = fel
      x = nytt
    }
    throw new Error('Ingen lösning hittades. Prova ett annat startvärde.')
  }

  function validera(p, ny, regel, prov = null) {
    if (!regel || !ny) return
    if (!prov && (ny.f || regel.typ === 'formel')) {
      prov = provbok()
      prov.satt(p.blad, a1(p), ny)
    }
    const v = ny.f ? prov.varde(p.blad, a1(p)) : ny.v
    let fel
    if (regel.typ === 'lista' && !regel.varden.includes(String(v))) {
      fel = 'Välj ett av följande värden: ' + regel.varden.join(', ')
    } else if (regel.typ === 'intervall' && !(Number.isFinite(v) && v >= regel.min && v <= regel.max)) {
      fel = 'Ange ett tal mellan ' + regel.min + ' och ' + regel.max
    } else if (regel.typ === 'formel' && !prov.provar(regel.formel, p.blad, a1(p))) {
      fel = 'Värdet måste uppfylla ' + regel.formel
    }
    if (fel) throw new RangeError(a1(p) + ' – ' + fel)
  }

  function tomCell(p) {
    const regel = hamtaCell(p)?.validering
    return regel ? { validering: regel } : null
  }

  function skriv(punkt, råtext, { typ = 'auto' } = {}) {
    if (aktuelltBlad()?.skyddat) return
    const p = normaliseraPunkt(punkt, data.aktivaBlad)
    const gammal = hamtaCell(p)
    const ny = tolkaInmatning(råtext, typ)
    if (ny === null) {
      if (!gammal) return
      transaktion(() => sattCell(p, tomCell(p)), p)
      return
    }
    validera(p, ny, gammal?.validering)
    const cell = medTypstil(ny, gammal)
    if (ny.f) cell.v = gammal?.v
    transaktion(() => sattCell(p, cell), p)
  }

  // Prova hela resultatet på en gång. En regel kan hänvisa till en annan
  // inklistrad cell. Om något värde avvisas backas hela åtgärden.
  function skrivOmrade(fn) {
    transaktion(() => {
      const kontroller = []
      fn((p, cell) => {
        const regel = hamtaCell(p)?.validering
        if (regel) {
          cell = { ...cell, validering: regel }
          if (cell.f || cell.v != null) kontroller.push(p)
        }
        sattCell(p, cell)
      })
      if (kontroller.length) {
        const prov = provbok()
        for (const p of kontroller) validera(p, hamtaCell(p), hamtaCell(p).validering, prov)
      }
    })
  }

  // Klistrar in TSV. Formler behåller sina referenser — kopiering mellan
  // celler går genom fyll() som flyttar dem.
  function klistraIn(punkt, tsv) {
    const ettBlad = aktuelltBlad()
    if (!ettBlad || ettBlad.skyddat) return null
    const p = normaliseraPunkt(punkt, data.aktivaBlad)
    const rader = Array.isArray(tsv) ? tsv : tolkaTsv(tsv)
    if (!rader.length) return null
    const bredd = Math.max(...rader.map((rad) => rad.length))
    if (p.rad + rader.length - 1 > MAX_RADER || p.kol + bredd - 1 > MAX_KOLUMNER) {
      throw new Error('Det inklistrade ryms inte på bladet.')
    }
    skrivOmrade(sattMal => {
      // Bladet växer med innehållet; annars hamnar raderna utanför rutnätet.
      vaxBlad(ettBlad, p.rad + rader.length - 1, p.kol + bredd - 1)
      rader.forEach((rad, radIndex) => {
        rad.forEach((text, kolIndex) => {
          const mål = { ...p, rad: p.rad + radIndex, kol: p.kol + kolIndex }
          const ny = tolkaInmatning(text, 'auto')
          if (ny === null) {
            sattMal(mål, null)
          } else {
            sattMal(mål, medTypstil(ny, hamtaCell(mål)))
          }
        })
      })
    })
    return { rader: rader.length, kolumner: bredd }
  }

  function vaxBlad(ettBlad, rad, kol) {
    if (rad > ettBlad.rader) ettBlad.rader = Math.min(MAX_RADER, rad)
    if (kol > ettBlad.kolumner) ettBlad.kolumner = Math.min(MAX_KOLUMNER, kol)
  }

  // Sätter ett färdigt värde utan att tolka text, med cellens format kvar.
  function sattVarde(punkt, varde) {
    if (aktuelltBlad()?.skyddat) return false
    const p = normaliseraPunkt(punkt, data.aktivaBlad)
    const gammal = hamtaCell(p)
    const cell = { ...(gammal ?? {}), v: varde }
    delete cell.f
    validera(p, cell, cell.validering)
    transaktion(() => sattCell(p, cell), p)
    return true
  }

  // Läser av ett område som en ren ögonblicksbild (inget cellobjekt delas
  // med modellen), för internt urklipp vid "Klistra in special".
  function kopieraOmradeData(start, slut) {
    const a = normaliseraPunkt(start, data.aktivaBlad)
    const b = normaliseraPunkt(slut, data.aktivaBlad)
    const omrade = normaliseraOmrade(a, b)
    const rader = []
    for (let rad = omrade.start.rad; rad <= omrade.slut.rad; rad += 1) {
      const radData = []
      for (let kol = omrade.start.kol; kol <= omrade.slut.kol; kol += 1) {
        const cell = hamtaCell({ blad: a.blad, rad, kol })
        radData.push(cell ? { ...cell } : null)
      }
      rader.push(radData)
    }
    return { rader, blad: a.blad }
  }

  // Klistrar in en tidigare avläst ögonblicksbild. typ 'varden' skriver bara
  // det beräknade värdet (ingen formel, befintlig formatering orörd); typ
  // 'format' ändrar bara formateringen, inte innehållet.
  function klistraOmradeData(malPunkt, urklipp, typ) {
    const malBlad = aktuelltBlad()
    if (!malBlad || malBlad.skyddat) return false
    const p = normaliseraPunkt(malPunkt, data.aktivaBlad)
    skrivOmrade(sattMal => {
      vaxBlad(
        malBlad,
        p.rad + urklipp.rader.length - 1,
        p.kol + Math.max(1, ...urklipp.rader.map((rad) => rad.length)) - 1,
      )
      urklipp.rader.forEach((radData, radIndex) => {
        radData.forEach((kallCell, kolIndex) => {
          const mål = { blad: p.blad, rad: p.rad + radIndex, kol: p.kol + kolIndex }
          const befintlig = hamtaCell(mål)
          if (typ === 'varden') {
            if (!kallCell) {
              if (befintlig) sattMal(mål, befintlig.stil ? { stil: befintlig.stil } : null)
              return
            }
            const värde = kallCell.f && (kallCell.v === null || kallCell.v === undefined) ? 0 : kallCell.v
            const cell = { v: värde }
            if (befintlig?.stil) cell.stil = befintlig.stil
            sattMal(mål, cell)
          } else {
            const cell = befintlig ? { ...befintlig } : {}
            if (kallCell?.stil) cell.stil = kallCell.stil
            else delete cell.stil
            if (Object.keys(cell).length) sattMal(mål, cell)
            else sattMal(mål, null)
          }
        })
      })
    })
    return true
  }

  // Urklipp mellan celler, blad och flikar: värden, formler och format.
  // Stilarna följer med som objekt eftersom stilnycklarna bara gäller i
  // den arbetsbok de kommer från.
  function kopieraUrklipp(start, slut) {
    const bild = kopieraOmradeData(start, slut)
    const omrade = normaliseraOmrade(
      normaliseraPunkt(start, data.aktivaBlad),
      normaliseraPunkt(slut, data.aktivaBlad),
    )
    const stilar = {}
    for (const rad of bild.rader) {
      for (const cell of rad) {
        if (cell?.stil && data.format[cell.stil]) stilar[cell.stil] = { ...data.format[cell.stil] }
      }
    }
    return { ...bild, fran: { rad: omrade.start.rad, kol: omrade.start.kol }, stilar }
  }

  const STILFALT = {
    fet: 'boolean', kursiv: 'boolean', understruken: 'boolean', genomstruken: 'boolean',
    radbrytning: 'boolean', storlek: 'number', farg: 'farg', bakgrund: 'farg', ramfarg: 'farg',
    justering: 'text', nummerformat: 'text', teckensnitt: 'text',
  }

  // Urklippet kan komma från en annan flik eller ett annat program och
  // behandlas därför som okänd indata: bara kända fält med rimliga värden.
  function renStil(stil) {
    if (!stil || typeof stil !== 'object') return null
    const ut = {}
    for (const [falt, typ] of Object.entries(STILFALT)) {
      const varde = stil[falt]
      if (typ === 'boolean' && varde === true) ut[falt] = true
      else if (typ === 'number' && Number.isFinite(varde) && varde > 0 && varde <= 400) ut[falt] = varde
      else if (typ === 'farg' && typeof varde === 'string' && /^#[0-9a-fA-F]{6}$/.test(varde)) ut[falt] = varde
      else if (typ === 'text' && typeof varde === 'string' && varde.length <= 100 && !/[<>{};]/.test(varde)) ut[falt] = varde
    }
    if (stil.ram && typeof stil.ram === 'object') {
      const ram = {}
      for (const sida of ['vanster', 'hoger', 'topp', 'botten']) if (stil.ram[sida] === true) ram[sida] = true
      if (Object.keys(ram).length) ut.ram = ram
    }
    return Object.keys(ut).length ? ut : null
  }

  function renUrklippscell(kalla) {
    if (!kalla || typeof kalla !== 'object') return null
    const cell = {}
    if (typeof kalla.f === 'string' && kalla.f.startsWith('=') && kalla.f.length <= 8192) cell.f = kalla.f
    const v = kalla.v
    if (typeof v === 'number' ? Number.isFinite(v) : typeof v === 'boolean') cell.v = v
    else if (typeof v === 'string') cell.v = v.slice(0, 32_767)
    else if (v && typeof v === 'object' && typeof v.e === 'string') cell.v = { e: v.e.slice(0, 20) }
    return cell
  }

  function klistraUrklipp(malPunkt, urklipp) {
    const malBlad = aktuelltBlad()
    if (!malBlad || malBlad.skyddat) return null
    if (!Array.isArray(urklipp?.rader) || !urklipp.rader.length) return null
    const p = normaliseraPunkt(malPunkt, data.aktivaBlad)
    const bredd = Math.max(1, ...urklipp.rader.map((rad) => (Array.isArray(rad) ? rad.length : 0)))
    if (p.rad + urklipp.rader.length - 1 > MAX_RADER || p.kol + bredd - 1 > MAX_KOLUMNER) {
      throw new Error('Det inklistrade ryms inte på bladet.')
    }
    const fran = {
      rad: Number.isInteger(urklipp.fran?.rad) ? urklipp.fran.rad : 1,
      kol: Number.isInteger(urklipp.fran?.kol) ? urklipp.fran.kol : 1,
    }
    const kallblad = typeof urklipp.blad === 'string' && blad(urklipp.blad) ? urklipp.blad : p.blad
    const stilnycklar = new Map()
    skrivOmrade(sattMal => {
      vaxBlad(malBlad, p.rad + urklipp.rader.length - 1, p.kol + bredd - 1)
      urklipp.rader.forEach((radData, radIndex) => {
        if (!Array.isArray(radData)) return
        radData.forEach((kalla, kolIndex) => {
          const mål = { blad: p.blad, rad: p.rad + radIndex, kol: p.kol + kolIndex }
          const cell = renUrklippscell(kalla)
          if (!cell) {
            sattMal(mål, null)
            return
          }
          if (cell.f) {
            try {
              cell.f = `=${translatera(
                cell.f,
                { blad: kallblad, rad: fran.rad + radIndex, kol: fran.kol + kolIndex },
                mål,
              )}`
            } catch {
              // En formel som inte går att flytta klistras in som den är.
            }
          }
          if (typeof kalla.stil === 'string') {
            if (!stilnycklar.has(kalla.stil)) {
              const stil = renStil(urklipp.stilar?.[kalla.stil])
              stilnycklar.set(kalla.stil, stil ? internaStil(stil) : null)
            }
            const nyckel = stilnycklar.get(kalla.stil)
            if (nyckel) cell.stil = nyckel
          }
          sattMal(mål, Object.keys(cell).length ? cell : null)
        })
      })
    })
    return { rader: urklipp.rader.length, kolumner: bredd }
  }

  // Autofyll: källområdet upprepas och relativa referenser flyttas.
  function fyll(fran, till) {
    if (aktuelltBlad()?.skyddat) return
    const start = normaliseraPunkt(fran, data.aktivaBlad)
    const slut = normaliseraPunkt(till, data.aktivaBlad)
    const omrade = normaliseraOmrade(start, slut)
    const kallaStart = val.ankare
    const kallaSlut = val.fokus
    const kalla = normaliseraOmrade(kallaStart, kallaSlut)
    const kallRader = kalla.slut.rad - kalla.start.rad + 1
    const kallKolumner = kalla.slut.kol - kalla.start.kol + 1

    skrivOmrade(sattMal => {
      for (let rad = omrade.start.rad; rad <= omrade.slut.rad; rad += 1) {
        for (let kol = omrade.start.kol; kol <= omrade.slut.kol; kol += 1) {
          if (rad >= kalla.start.rad && rad <= kalla.slut.rad &&
              kol >= kalla.start.kol && kol <= kalla.slut.kol) {
            continue
          }
          const kallaRad = kalla.start.rad + ((rad - kalla.start.rad) % kallRader + kallRader) % kallRader
          const kallaKol = kalla.start.kol + ((kol - kalla.start.kol) % kallKolumner + kallKolumner) % kallKolumner
          const målRef = { blad: start.blad, rad, kol }

          // Numeriska serier extrapolerar när fyllningen går utanför källan;
          // en ensam siffra upprepas som förut.
          const vertikalSerie =
            rad > kalla.slut.rad &&
            kalla.slut.rad > kalla.start.rad &&
            kol >= kalla.start.kol && kol <= kalla.slut.kol
          const horisontellSerie =
            kol > kalla.slut.kol &&
            kalla.slut.kol > kalla.start.kol &&
            rad >= kalla.start.rad && rad <= kalla.slut.rad
          if (vertikalSerie || horisontellSerie) {
            const sista = hamtaCell({
              blad: start.blad,
              rad: horisontellSerie ? rad : kalla.slut.rad,
              kol: horisontellSerie ? kalla.slut.kol : kol,
            })
            const nästSista = hamtaCell({
              blad: start.blad,
              rad: horisontellSerie ? rad : kalla.slut.rad - 1,
              kol: horisontellSerie ? kalla.slut.kol - 1 : kol,
            })
            if (typeof sista?.v === 'number' && typeof nästSista?.v === 'number') {
              const steg = sista.v - nästSista.v
              const ny = {
                v: sista.v + steg * (horisontellSerie ? kol - kalla.slut.kol : rad - kalla.slut.rad),
              }
              if (sista.stil) ny.stil = sista.stil
              sattMal(målRef, ny)
              continue
            }
          }

          const ensamKälla = kallRader === 1 && kallKolumner === 1
          const ensamVertikal =
            ensamKälla && rad !== kalla.start.rad &&
            kol >= kalla.start.kol && kol <= kalla.slut.kol
          const ensamHorisontell =
            ensamKälla && kol !== kalla.start.kol &&
            rad >= kalla.start.rad && rad <= kalla.slut.rad
          if (ensamVertikal || ensamHorisontell) {
            const källCell = hamtaCell({ blad: start.blad, rad: kalla.start.rad, kol: kalla.start.kol })
            const mönster = ensamCellMönster(källCell)
            if (mönster) {
              const steg = ensamVertikal ? rad - kalla.start.rad : kol - kalla.start.kol
              const ny = { ...mönster(steg) }
              if (källCell.stil) ny.stil = källCell.stil
              sattMal(målRef, ny)
              continue
            }
          }

          const kallaRef = { blad: start.blad, rad: kallaRad, kol: kallaKol }
          const kallaCell = hamtaCell(kallaRef)
          if (!kallaCell) continue
          const gammal = hamtaCell(målRef)
          const ny = { ...kallaCell }
          if (ny.f) {
            ny.f = `=${flyttaFormel(ny.f, rad - kallaRad, kol - kallaKol)}`
            delete ny.v
          }
          if (gammal?.stil) ny.stil = gammal.stil
          sattMal(målRef, ny)
        }
      }
    })
  }

  function taBort(punkt) {
    if (aktuelltBlad()?.skyddat) return
    const p = normaliseraPunkt(punkt, data.aktivaBlad)
    if (!hamtaCell(p)) return
    transaktion(() => sattCell(p, tomCell(p)), p)
  }

  function taBortOmrade(start, slut) {
    if (aktuelltBlad()?.skyddat) return
    const a = normaliseraPunkt(start, data.aktivaBlad)
    const b = normaliseraPunkt(slut, data.aktivaBlad)
    const omrade = normaliseraOmrade(a, b)
    transaktion(() => {
      for (let rad = omrade.start.rad; rad <= omrade.slut.rad; rad += 1) {
        for (let kol = omrade.start.kol; kol <= omrade.slut.kol; kol += 1) {
          const p = { blad: a.blad, rad, kol }
          sattCell(p, tomCell(p))
        }
      }
    })
  }

  // Stiländringar: { fet: true, kursiv: false, nummerformat: '0.00' }.
  // null tar bort egenskapen. Basen är den aktiva cellens stil.
  function sattStil(punkt, andringar, { omrade = false } = {}) {
    if (aktuelltBlad()?.skyddat) return
    const p = normaliseraPunkt(punkt, data.aktivaBlad)
    let start = p
    let slut = p
    if (omrade) {
      start = normaliseraPunkt(val.ankare, data.aktivaBlad)
      slut = normaliseraPunkt(val.fokus, data.aktivaBlad)
    }
    const omradeRef = normaliseraOmrade(start, slut)
    const bas = stilFor(hamtaCell(p))

    transaktion(() => {
      for (let rad = omradeRef.start.rad; rad <= omradeRef.slut.rad; rad += 1) {
        for (let kol = omradeRef.start.kol; kol <= omradeRef.slut.kol; kol += 1) {
          const ref = { blad: p.blad, rad, kol }
          const gammal = hamtaCell(ref)
          if (!gammal) {
            if (!Object.keys(andringar).some((nyckel) => andringar[nyckel] !== null)) continue
          }
          const stil = { ...bas }
          for (const [nyckel, varde] of Object.entries(andringar)) {
            if (varde === null || varde === false) delete stil[nyckel]
            else stil[nyckel] = varde
          }
          const nyckel = internaStil(stil)
          const cell = gammal ? { ...gammal } : {}
          if (nyckel) cell.stil = nyckel
          else delete cell.stil
          if (Object.keys(cell).length) sattCell(ref, cell)
          else sattCell(ref, null)
        }
      }
    })
  }

  function sattRam(start, slut, typ = 'alla', farg = '#5f6368') {
    const ettBlad = aktuelltBlad()
    if (!ettBlad || ettBlad.skyddat) return
    const a = normaliseraPunkt(start, ettBlad.namn)
    const b = normaliseraPunkt(slut, ettBlad.namn)
    const o = normaliseraOmrade(a, b)

    transaktion(() => {
      for (let rad = o.start.rad; rad <= o.slut.rad; rad += 1) {
        for (let kol = o.start.kol; kol <= o.slut.kol; kol += 1) {
          const ref = { blad: ettBlad.namn, rad, kol }
          const gammal = hamtaCell(ref)
          const stil = { ...stilFor(gammal) }
          if (typ === 'ingen') {
            delete stil.ram
            delete stil.ramfarg
          } else {
            const sidor = {}
            if (typ === 'alla' || typ === 'yttre') {
              if (typ === 'alla' || rad === o.start.rad) sidor.topp = true
              if (typ === 'alla' || rad === o.slut.rad) sidor.botten = true
              if (typ === 'alla' || kol === o.start.kol) sidor.vanster = true
              if (typ === 'alla' || kol === o.slut.kol) sidor.hoger = true
            } else {
              sidor[typ] = true
            }
            stil.ram = sidor
            stil.ramfarg = farg
          }
          const nyckel = internaStil(stil)
          const cell = gammal ? { ...gammal } : {}
          if (nyckel) cell.stil = nyckel
          else delete cell.stil
          if (Object.keys(cell).length) sattCell(ref, cell)
          else sattCell(ref, null)
        }
      }
    })
  }

  function angeUrval(ref1, ref2 = ref1) {
    const a = normaliseraPunkt(ref1, data.aktivaBlad)
    const b = normaliseraPunkt(ref2, data.aktivaBlad)
    val.ankare = { ...a, blad: a.blad }
    val.fokus = { ...b, blad: b.blad }
    meddela('urval')
  }

  function utvidga(dRad, dKol) {
    const fokus = {
      ...val.fokus,
      rad: Math.max(1, Math.min(aktuelltBlad()?.rader ?? 1000, val.fokus.rad + dRad)),
      kol: Math.max(1, Math.min(aktuelltBlad()?.kolumner ?? 26, val.fokus.kol + dKol)),
    }
    val.fokus = fokus
    meddela('urval')
  }

  function urval() {
    const omrade = normaliseraOmrade(val.ankare, val.fokus)
    return {
      ankare: val.ankare,
      fokus: val.fokus,
      aktiv: val.ankare,
      omrade,
      enskild: val.ankare.rad === val.fokus.rad && val.ankare.kol === val.fokus.kol,
    }
  }

  function angra() {
    if (!historik.length) return false
    framtid.push(taOgonblicksbild(historik.at(-1).punkt))
    const bild = historik.pop()
    aterstall(bild)
    meddela('andring', bild.punkt)
    return true
  }

  function gorOm() {
    if (!framtid.length) return false
    historik.push(taOgonblicksbild(framtid.at(-1).punkt))
    const bild = framtid.pop()
    aterstall(bild)
    meddela('andring', bild.punkt)
    return true
  }

  function bytBlad(namn) {
    if (!blad(namn)) return
    data.aktivaBlad = namn
    val.ankare = { blad: namn, rad: 1, kol: 1, absKol: false, absRad: false }
    val.fokus = { ...val.ankare }
    meddela('blad')
  }

  function nyttBlad(namn) {
    let nyttNamn = namn
    let n = 1
    while (blad(nyttNamn)) {
      n += 1
      nyttNamn = `${namn} ${n}`
    }
    transaktion(() => {
      data.blad.push({
        namn: nyttNamn,
        bladId: crypto.randomUUID(),
        celler: {},
        rader: 1000,
        kolumner: 26,
        kolumnbredder: {},
        radhojder: {},
        fruset: { rader: 0, kolumner: 0 },
        sammanfogade: [],
      })
    })
    bytBlad(nyttNamn)
    return nyttNamn
  }

  function bytBladnamnIFormel(text, gammalt, nytt) {
    if (typeof text !== 'string' || !text.includes(gammalt)) return text
    const citat = /^[A-Za-zÅÄÖåäö0-9_]+$/.test(nytt)
      ? nytt
      : `'${nytt.replace(/'/g, "''")}'`
    const gammaltCitat = `'${gammalt.replace(/'/g, "''")}'`
    let ut = text.split(`${gammaltCitat}!`).join(`${citat}!`)
    const esc = gammalt.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    ut = ut.replace(new RegExp(`(?<![A-Za-z0-9_'])${esc}!`, 'g'), `${citat}!`)
    return ut
  }

  function dopOmBlad(gammalt, nytt) {
    const ettBlad = blad(gammalt)
    if (!ettBlad || !nytt || blad(nytt)) return false
    transaktion(() => {
      for (const b of data.blad) {
        for (const cell of Object.values(b.celler ?? {})) {
          if (cell?.f) cell.f = bytBladnamnIFormel(cell.f, gammalt, nytt)
        }
        if (b.pivot?.blad === gammalt) b.pivot.blad = nytt
      }
      for (const [namn, varde] of Object.entries(data.namngivna ?? {})) {
        data.namngivna[namn] = bytBladnamnIFormel(varde, gammalt, nytt)
      }
      ettBlad.bladId ??= 'namn:' + gammalt
      ettBlad.namn = nytt
      if (data.aktivaBlad === gammalt) data.aktivaBlad = nytt
      if (val.ankare.blad === gammalt) val.ankare.blad = nytt
      if (val.fokus.blad === gammalt) val.fokus.blad = nytt
    })
    meddela('blad')
    return true
  }

  function taBortBlad(namn) {
    if (data.blad.length <= 1) return false
    const index = data.blad.findIndex((b) => b.namn === namn)
    if (index === -1) return false
    transaktion(() => {
      data.blad.splice(index, 1)
      for (const b of data.blad) if (b.pivot?.blad === namn) delete b.pivot
      if (data.aktivaBlad === namn) data.aktivaBlad = data.blad[Math.max(0, index - 1)].namn
      if (val.ankare.blad === namn) val.ankare.blad = data.aktivaBlad
      if (val.fokus.blad === namn) val.fokus.blad = data.aktivaBlad
    })
    meddela('blad')
    return true
  }

  function sattKolumBredd(kol, bredd) {
    const ettBlad = aktuelltBlad()
    if (!ettBlad) return
    transaktion(() => {
      ettBlad.kolumnbredder[talTillKol(kol)] = Math.max(20, Math.min(2000, Math.round(bredd)))
    })
  }

  function sattRadHojd(rad, hojd) {
    const ettBlad = aktuelltBlad()
    if (!ettBlad) return
    transaktion(() => {
      ettBlad.radhojder[rad] = Math.max(10, Math.min(1000, Math.round(hojd)))
    })
  }

  // --- Områden, sammanfogning, frysning -----------------------------

  function punktAvRef(ref, bladNamn) {
    const r = tolkaReferens(String(ref))
    return r ? { blad: bladNamn, ...r } : null
  }

  function omradeText(start, slut) {
    return `${a1(start)}:${a1(slut)}`
  }

  function krockar(a, b) {
    const x = normaliseraOmrade(a.start, a.slut)
    const y = normaliseraOmrade(b.start, b.slut)
    return !(
      x.slut.rad < y.start.rad ||
      x.start.rad > y.slut.rad ||
      x.slut.kol < y.start.kol ||
      x.start.kol > y.slut.kol
    )
  }

  function sammanfoga(start, slut) {
    const ettBlad = aktuelltBlad()
    if (!ettBlad || ettBlad.skyddat) return false
    const a = normaliseraPunkt(start, ettBlad.namn)
    const b = normaliseraPunkt(slut, ettBlad.namn)
    const o = normaliseraOmrade(a, b)
    if (o.start.rad === o.slut.rad && o.start.kol === o.slut.kol) return false

    transaktion(() => {
      const kvar = []
      for (const m of ettBlad.sammanfogade ?? []) {
        const ms = punktAvRef(m.fran, ettBlad.namn)
        const mt = punktAvRef(m.till, ettBlad.namn)
        if (!ms || !mt || !krockar(o, { start: ms, slut: mt })) kvar.push(m)
      }
      ettBlad.sammanfogade = kvar
      for (let rad = o.start.rad; rad <= o.slut.rad; rad += 1) {
        for (let kol = o.start.kol; kol <= o.slut.kol; kol += 1) {
          if (rad === o.start.rad && kol === o.start.kol) continue
          delete ettBlad.celler[`${talTillKol(kol)}${rad}`]
        }
      }
      ettBlad.sammanfogade.push({
        fran: a1(o.start),
        till: a1(o.slut),
      })
    })
    return true
  }

  function delaUpp(punkt) {
    const ettBlad = aktuelltBlad()
    if (!ettBlad || ettBlad.skyddat) return false
    const p = normaliseraPunkt(punkt, ettBlad.namn)
    let ändrad = false
    transaktion(() => {
      ettBlad.sammanfogade = (ettBlad.sammanfogade ?? []).filter((m) => {
        const ms = punktAvRef(m.fran, ettBlad.namn)
        const mt = punktAvRef(m.till, ettBlad.namn)
        if (!ms || !mt) return false
        const träffar = p.rad >= Math.min(ms.rad, mt.rad) &&
          p.rad <= Math.max(ms.rad, mt.rad) &&
          p.kol >= Math.min(ms.kol, mt.kol) &&
          p.kol <= Math.max(ms.kol, mt.kol)
        if (träffar) ändrad = true
        return !träffar
      })
    })
    return ändrad
  }

  function sattFrys(rader, kolumner) {
    const ettBlad = aktuelltBlad()
    if (!ettBlad) return
    transaktion(() => {
      ettBlad.fruset = {
        rader: Math.max(0, Math.min(ettBlad.rader - 1, Math.trunc(rader))),
        kolumner: Math.max(0, Math.min(ettBlad.kolumner - 1, Math.trunc(kolumner))),
      }
    })
  }

  // --- Sortering ------------------------------------------------------

  // Området ett datakommando gäller: markeringen, eller hela den använda
  // delen av bladet när bara en cell är markerad. Tomma rader och kolumner
  // i utkanten skalas bort så att en markerad hel kolumn inte blir en
  // miljon rader.
  function dataomrade() {
    const ettBlad = aktuelltBlad()
    if (!ettBlad) return null
    const u = urval()
    const o = normaliseraOmrade(u.ankare, u.fokus)
    const harInnehall = (rad, kol) => {
      const cell = ettBlad.celler[`${talTillKol(kol)}${rad}`]
      if (!cell) return false
      return Boolean(cell.f) || !(cell.v === null || cell.v === undefined || cell.v === '')
    }

    if (o.start.rad === o.slut.rad && o.start.kol === o.slut.kol) {
      // En enda cell: tabellen runt den, alltså allt som hänger ihop med
      // cellen utan en helt tom rad eller kolumn emellan.
      const ruta = { r1: o.start.rad, r2: o.start.rad, k1: o.start.kol, k2: o.start.kol }
      const radHar = (rad) => {
        for (let kol = Math.max(1, ruta.k1 - 1); kol <= Math.min(ettBlad.kolumner, ruta.k2 + 1); kol += 1) {
          if (harInnehall(rad, kol)) return true
        }
        return false
      }
      const kolHar = (kol) => {
        for (let rad = Math.max(1, ruta.r1 - 1); rad <= Math.min(ettBlad.rader, ruta.r2 + 1); rad += 1) {
          if (harInnehall(rad, kol)) return true
        }
        return false
      }
      let vaxte = true
      while (vaxte) {
        vaxte = false
        if (ruta.r1 > 1 && radHar(ruta.r1 - 1)) { ruta.r1 -= 1; vaxte = true }
        if (ruta.r2 < ettBlad.rader && radHar(ruta.r2 + 1)) { ruta.r2 += 1; vaxte = true }
        if (ruta.k1 > 1 && kolHar(ruta.k1 - 1)) { ruta.k1 -= 1; vaxte = true }
        if (ruta.k2 < ettBlad.kolumner && kolHar(ruta.k2 + 1)) { ruta.k2 += 1; vaxte = true }
      }
      if (ruta.r1 === ruta.r2 && ruta.k1 === ruta.k2 && !harInnehall(ruta.r1, ruta.k1)) return null
      return {
        blad: ettBlad.namn,
        start: { rad: ruta.r1, kol: ruta.k1 },
        slut: { rad: ruta.r2, kol: ruta.k2 },
      }
    }

    let minRad = Infinity
    let maxRad = 0
    for (const ref of Object.keys(ettBlad.celler)) {
      const p = punktAvRef(ref, ettBlad.namn)
      if (!p || p.rad < o.start.rad || p.rad > o.slut.rad || p.kol < o.start.kol || p.kol > o.slut.kol) continue
      if (!harInnehall(p.rad, p.kol)) continue
      if (p.rad < minRad) minRad = p.rad
      if (p.rad > maxRad) maxRad = p.rad
    }
    if (!maxRad) return null
    return {
      blad: ettBlad.namn,
      start: { rad: minRad, kol: o.start.kol },
      slut: { rad: maxRad, kol: o.slut.kol },
    }
  }

  function jamforelsenyckel(cell) {
    const v = cell?.v
    if (v === null || v === undefined || v === '') return ''
    if (typeof v === 'string') return `t:${v.toLocaleLowerCase('sv')}`
    if (typeof v === 'object') return `e:${v.e}`
    return `${typeof v === 'number' ? 'n' : 'b'}:${v}`
  }

  // Tar bort rader i området som är lika en tidigare rad i alla områdets
  // kolumner. Första förekomsten står kvar och raderna under flyttas upp.
  function taBortDubbletter({ rubrikrad = false } = {}) {
    const ettBlad = aktuelltBlad()
    if (!ettBlad) return null
    if (ettBlad.skyddat) throw new Error('Bladet är skyddat. Ta bort skyddet för att ta bort dubbletter.')
    const o = dataomrade()
    if (!o) return { borttagna: 0, kvar: 0 }
    for (const m of ettBlad.sammanfogade ?? []) {
      const ms = punktAvRef(m.fran, ettBlad.namn)
      const mt = punktAvRef(m.till, ettBlad.namn)
      if (ms && mt && krockar(o, { start: ms, slut: mt })) {
        throw new Error('Dubbletter går inte att ta bort över sammanfogade celler')
      }
    }
    const forstaRad = o.start.rad + (rubrikrad ? 1 : 0)
    const sedda = new Set()
    const behall = []
    let borttagna = 0
    for (let rad = forstaRad; rad <= o.slut.rad; rad += 1) {
      const celler = []
      for (let kol = o.start.kol; kol <= o.slut.kol; kol += 1) {
        celler.push(ettBlad.celler[`${talTillKol(kol)}${rad}`] ?? null)
      }
      const nyckel = JSON.stringify(celler.map(jamforelsenyckel))
      if (sedda.has(nyckel)) {
        borttagna += 1
        continue
      }
      sedda.add(nyckel)
      behall.push({ rad, celler })
    }
    if (!borttagna) return { borttagna: 0, kvar: behall.length }

    transaktion(() => {
      for (let rad = forstaRad; rad <= o.slut.rad; rad += 1) {
        for (let kol = o.start.kol; kol <= o.slut.kol; kol += 1) {
          sattCell({ blad: o.blad, rad, kol }, null)
        }
      }
      behall.forEach((post, index) => {
        const malRad = forstaRad + index
        post.celler.forEach((cell, kolIndex) => {
          if (!cell) return
          const kol = o.start.kol + kolIndex
          const ny = kopia(cell)
          if (ny.f && malRad !== post.rad) {
            try {
              ny.f = `=${translatera(ny.f, { blad: o.blad, rad: post.rad, kol }, { blad: o.blad, rad: malRad, kol })}`
            } catch {
              // Formeln står kvar som den var.
            }
          }
          sattCell({ blad: o.blad, rad: malRad, kol }, ny)
        })
      })
    })
    return { borttagna, kvar: behall.length }
  }

  function bladIFormel(namn) {
    return `'${namn.replace(/'/g, "''")}'`
  }

  const SAMMANSTALLNINGAR = {
    summa: { rubrik: 'Summa av', per: 'SUMIFS', totalt: 'SUM' },
    antal: { rubrik: 'Antal', per: 'COUNTIFS', totalt: 'SUM' },
    medel: { rubrik: 'Medel av', per: 'AVERAGEIFS', totalt: null },
    storst: { rubrik: 'Största', per: 'MAXIFS', totalt: 'MAX' },
    minst: { rubrik: 'Minsta', per: 'MINIFS', totalt: 'MIN' },
  }

  // Kolumnerna i dataområdet med rubriken i första raden, för dialogen.
  function sammanstallningsval(pivot = false) {
    const sparad = pivot && aktuelltBlad().pivot
    const o = sparad || dataomrade()
    if (!o || o.slut.rad <= o.start.rad) return null
    const ettBlad = sparad ? blad(o.blad) : aktuelltBlad()
    if (!ettBlad) throw new Error('Källbladet saknas. Skapa en ny pivottabell.')
    const kolumner = []
    for (let kol = o.start.kol; kol <= o.slut.kol; kol += 1) {
      const rubrik = ettBlad.celler[`${talTillKol(kol)}${o.start.rad}`]?.v
      const text = rubrik === null || rubrik === undefined || rubrik === '' || typeof rubrik === 'object'
        ? `Kolumn ${talTillKol(kol)}`
        : String(rubrik)
      kolumner.push({ kol, rubrik: text })
    }
    return { omrade: o, kolumner }
  }

  function pivot({ gruppKol, axelKol, vardeKol, funktion }) {
    const tabell = sammanstallningsval(true)
    const mal = aktuelltBlad().pivot ? aktuelltBlad() : null
    if (mal?.skyddat) throw new Error('Pivottabellens blad är skyddat.')
    if (!tabell || !Object.hasOwn(SAMMANSTALLNINGAR, funktion) ||
        ![gruppKol, axelKol, vardeKol].every((kol) => tabell.kolumner.some((k) => k.kol === kol))) {
      throw new Error('Välj kolumner i den markerade tabellen.')
    }
    if (gruppKol === axelKol) throw new Error('Välj olika fält för rader och kolumner.')
    const { blad: kallnamn, start, slut } = tabell.omrade
    const val = { blad: kallnamn, start, slut, gruppKol, axelKol, vardeKol, funktion }
    let namn = mal?.namn ?? 'Pivottabell'
    for (let i = 2; !mal && blad(namn); i++) namn = 'Pivottabell ' + i
    transaktion(() => {
      const resultat = byggPivot(blad(kallnamn), val, jamforelsenyckel, internaStil({ fet: true }))
      const nytt = {
        namn, ...resultat, pivot: val, kolumnbredder: { A: 180 }, radhojder: {},
        fruset: { rader: 1, kolumner: 1 }, sammanfogade: [], diagram: [], villkor: [],
      }
      if (mal) data.blad[data.blad.indexOf(mal)] = nytt
      else data.blad.push(nytt)
    })
    bytBlad(namn)
    return { blad: namn }
  }

  // Sammanställning: ett nytt blad med en rad per grupp och formler som
  // räknar i källdatan. Värdena följer därför med när källan ändras.
  function sammanstall({ gruppKol, vardeKol, funktion = 'summa' } = {}) {
    const tabell = sammanstallningsval()
    if (!tabell) throw new Error('Markera en tabell med rubrikrad och minst en rad data.')
    const slag = Object.hasOwn(SAMMANSTALLNINGAR, funktion) ? SAMMANSTALLNINGAR[funktion] : null
    const grupp = tabell.kolumner.find((k) => k.kol === gruppKol)
    const varde = tabell.kolumner.find((k) => k.kol === vardeKol)
    if (!slag || !grupp || !varde) throw new Error('Välj kolumner i den markerade tabellen.')

    const kalla = aktuelltBlad()
    const o = tabell.omrade
    const forsta = o.start.rad + 1
    const grupper = new Map()
    for (let rad = forsta; rad <= o.slut.rad; rad += 1) {
      const cell = kalla.celler[`${talTillKol(gruppKol)}${rad}`]
      const nyckel = jamforelsenyckel(cell)
      if (nyckel === '' || nyckel.startsWith('e:')) continue
      if (!grupper.has(nyckel)) grupper.set(nyckel, cell)
      if (grupper.size > 2000) throw new Error('Kolumnen har fler än 2 000 olika värden att gruppera efter.')
    }
    if (!grupper.size) throw new Error('Kolumnen att gruppera efter är tom.')

    const sorterade = [...grupper.values()].sort((a, b) => {
      const j = jamfor(a.v, b.v)
      return arFel(j) ? 0 : j
    })
    const omradeAv = (kol) =>
      `${bladIFormel(kalla.namn)}!$${talTillKol(kol)}$${forsta}:$${talTillKol(kol)}$${o.slut.rad}`
    const gruppomrade = omradeAv(gruppKol)
    const vardeomrade = omradeAv(vardeKol)
    const vardestil = kalla.celler[`${talTillKol(vardeKol)}${forsta}`]?.stil
    const rubrikstil = internaStil({ fet: true })

    let namn = null
    transaktion(() => {
      const celler = {
        A1: { v: grupp.rubrik, stil: rubrikstil },
        B1: {
          v: funktion === 'antal' ? `Antal ${grupp.rubrik}` : `${slag.rubrik} ${varde.rubrik}`,
          stil: rubrikstil,
        },
      }
      sorterade.forEach((cell, index) => {
        const rad = index + 2
        celler[`A${rad}`] = cell.stil ? { v: cell.v, stil: cell.stil } : { v: cell.v }
        const formel = funktion === 'antal'
          ? `=COUNTIFS(${gruppomrade},A${rad})`
          : `=${slag.per}(${vardeomrade},${gruppomrade},A${rad})`
        celler[`B${rad}`] = { f: formel }
        if (vardestil && funktion !== 'antal') celler[`B${rad}`].stil = vardestil
      })
      const sista = sorterade.length + 1
      const totalrad = sista + 1
      celler[`A${totalrad}`] = { v: 'Totalt', stil: rubrikstil }
      const totalstil = funktion === 'antal'
        ? { fet: true }
        : { ...(vardestil ? data.format[vardestil] : {}), fet: true }
      celler[`B${totalrad}`] = {
        f: slag.totalt ? `=${slag.totalt}(B2:B${sista})` : `=AVERAGE(${vardeomrade})`,
        stil: internaStil(totalstil),
      }

      let n = 1
      namn = 'Sammanställning'
      while (blad(namn)) {
        n += 1
        namn = `Sammanställning ${n}`
      }
      data.blad.push({
        namn,
        celler,
        rader: Math.max(100, totalrad + 20),
        kolumner: 26,
        kolumnbredder: { A: 180, B: 160 },
        radhojder: {},
        fruset: { rader: 1, kolumner: 0 },
        sammanfogade: [],
      })
    })
    bytBlad(namn)
    return { blad: namn, grupper: sorterade.length }
  }

  function sortera({ stigande = true, kol = null } = {}) {
    const ettBlad = aktuelltBlad()
    if (!ettBlad) return false
    if (ettBlad.skyddat) throw new Error('Bladet är skyddat. Ta bort skyddet för att sortera.')
    const u = urval()
    const o = normaliseraOmrade(u.ankare, u.fokus)
    if (o.start.rad === o.slut.rad) return false

    for (const m of ettBlad.sammanfogade ?? []) {
      const ms = punktAvRef(m.fran, ettBlad.namn)
      const mt = punktAvRef(m.till, ettBlad.namn)
      if (ms && mt && krockar(o, { start: ms, slut: mt })) {
        throw new Error('Sortering går inte över sammanfogade celler')
      }
    }

    const nyckelKol = Math.max(
      o.start.kol,
      Math.min(o.slut.kol, kol ?? u.aktiv.kol),
    )

    const poster = []
    for (let rad = o.start.rad; rad <= o.slut.rad; rad += 1) {
      const cell = ettBlad.celler[`${talTillKol(nyckelKol)}${rad}`]
      poster.push({ rad, nyckel: cell?.v ?? null })
    }

    const tom = (v) => v === null || v === undefined || v === ''
    const rank = (v) => (arFel(v) ? 2 : 0)
    const ordning = poster
      .map((post, index) => ({ ...post, index }))
      .sort((a, b) => {
        if (tom(a.nyckel) && tom(b.nyckel)) return a.index - b.index
        if (tom(a.nyckel)) return 1
        if (tom(b.nyckel)) return -1
        if (rank(a.nyckel) !== rank(b.nyckel)) return rank(a.nyckel) - rank(b.nyckel)
        const jämför = jamfor(a.nyckel, b.nyckel)
        if (arFel(jämför)) return a.index - b.index
        if (jämför === 0) return a.index - b.index
        return stigande ? jämför : -jämför
      })

    const bredd = o.slut.kol - o.start.kol + 1
    const källa = poster.map((post) => {
      const rad = []
      for (let kol = o.start.kol; kol <= o.slut.kol; kol += 1) {
        const cell = ettBlad.celler[`${talTillKol(kol)}${post.rad}`]
        rad.push(cell ? kopia(cell) : null)
      }
      return rad
    })

    transaktion(() => {
      for (let rad = o.start.rad; rad <= o.slut.rad; rad += 1) {
        for (let kol = o.start.kol; kol <= o.slut.kol; kol += 1) {
          delete ettBlad.celler[`${talTillKol(kol)}${rad}`]
        }
      }

      for (let i = 0; i < ordning.length; i += 1) {
        const målRad = o.start.rad + i
        const källaRad = ordning[i].rad
        const källaIndex = ordning[i].index
        for (let j = 0; j < bredd; j += 1) {
          const cell = källa[källaIndex][j]
          if (!cell) continue
          const ny = kopia(cell)
          if (ny.f) {
            ny.f = `=${flyttaFormelInom(ny.f, målRad - källaRad, 0, {
              start: o.start,
              slut: o.slut,
              blad: ettBlad.namn,
            })}`
          }
          ettBlad.celler[`${talTillKol(o.start.kol + j)}${målRad}`] = ny
        }
      }
    })
    return true
  }

  // --- Infoga och ta bort rader/kolumner ----------------------------

  function skiftaCeller(ettBlad, axel, vid, antal, bort) {
    const celler = {}
    for (const [ref, cell] of Object.entries(ettBlad.celler)) {
      const r = tolkaReferens(ref)
      if (!r) continue
      let varde = axel === 'rad' ? r.rad : r.kol
      if (bort) {
        if (varde >= vid && varde < vid + antal) continue
        if (varde >= vid + antal) varde -= antal
      } else if (varde >= vid) {
        varde += antal
      }
      const rad = axel === 'rad' ? varde : r.rad
      const kol = axel === 'kol' ? varde : r.kol
      celler[`${talTillKol(kol)}${rad}`] = cell
    }
    ettBlad.celler = celler

    if (axel === 'rad') {
      const hojder = {}
      for (const [nyckel, höjd] of Object.entries(ettBlad.radhojder ?? {})) {
        let rad = Number(nyckel)
        if (bort) {
          if (rad >= vid && rad < vid + antal) continue
          if (rad >= vid + antal) rad -= antal
        } else if (rad >= vid) {
          rad += antal
        }
        hojder[rad] = höjd
      }
      ettBlad.radhojder = hojder
    } else {
      const bredder = {}
      for (const [nyckel, bredd] of Object.entries(ettBlad.kolumnbredder ?? {})) {
        let kol = kolTillTal(nyckel)
        if (!kol) continue
        if (bort) {
          if (kol >= vid && kol < vid + antal) continue
          if (kol >= vid + antal) kol -= antal
        } else if (kol >= vid) {
          kol += antal
        }
        bredder[talTillKol(kol)] = bredd
      }
      ettBlad.kolumnbredder = bredder
    }
  }

  function skiftaOmraden(ettBlad, axel, vid, antal, bort) {
    const k = axel === 'rad' ? 'rad' : 'kol'

    const justera = (start, slut) => {
      let s = start
      let t = slut
      if (bort) {
        if (s >= vid && t < vid + antal) return null
        if (s >= vid && s < vid + antal) s = vid
        else if (s >= vid + antal) s -= antal
        if (t >= vid && t < vid + antal) t = vid - 1
        else if (t >= vid + antal) t -= antal
      } else {
        if (s >= vid) s += antal
        if (t >= vid) t += antal
      }
      if (t < s) return null
      return { start: s, slut: t }
    }

    for (const b of data.blad) {
      const p = b.pivot
      if (p?.blad !== ettBlad.namn) continue
      const spann = justera(p.start[k], p.slut[k])
      const falt = ['gruppKol', 'axelKol', 'vardeKol']
      if (!spann || (k === 'rad' && (spann.start === spann.slut ||
          (bort && vid <= p.start.rad && vid + antal > p.start.rad))) ||
          (k === 'kol' && falt.some((f) => !justera(p[f], p[f])))) {
        // Källfält saknas. Behåll de senast beräknade värdena som vanligt blad.
        delete b.pivot
        continue
      }
      p.start[k] = spann.start
      p.slut[k] = spann.slut
      if (k === 'kol') for (const f of falt) p[f] = justera(p[f], p[f]).start
    }

    const sammanfogade = []
    for (const m of ettBlad.sammanfogade ?? []) {
      const ms = punktAvRef(m.fran, ettBlad.namn)
      const mt = punktAvRef(m.till, ettBlad.namn)
      if (!ms || !mt) continue
      const just = justera(Math.min(ms[k], mt[k]), Math.max(ms[k], mt[k]))
      if (!just) continue
      const fran = { ...ms, [k]: just.start }
      const till = { ...mt, [k]: just.slut }
      sammanfogade.push({ fran: a1(fran), till: a1(till) })
    }
    ettBlad.sammanfogade = sammanfogade

    const villkor = []
    for (const regel of ettBlad.villkor ?? []) {
      const delar = String(regel.omrade).split(':')
      if (delar.length !== 2) continue
      const s = punktAvRef(delar[0], ettBlad.namn)
      const t = punktAvRef(delar[1], ettBlad.namn)
      if (!s || !t) continue
      const just = justera(Math.min(s[k], t[k]), Math.max(s[k], t[k]))
      if (!just) continue
      villkor.push({ ...regel, omrade: `${a1({ ...s, [k]: just.start })}:${a1({ ...t, [k]: just.slut })}` })
    }
    ettBlad.villkor = villkor

    const diagram = []
    for (const d of ettBlad.diagram ?? []) {
      const start = { ...d.omrade.start }
      const slut = { ...d.omrade.slut }
      const just = justera(
        Math.min(start[k], slut[k]),
        Math.max(start[k], slut[k]),
      )
      if (!just) continue
      start[k] = just.start
      slut[k] = just.slut
      const nytt = { ...d, omrade: { start, slut } }
      if (k === 'kol' && d.serier) {
        nytt.serier = d.serier.flatMap(serie => {
          const flytt = justera(serie.kol, serie.kol)
          return flytt ? [{ ...serie, kol: flytt.start }] : []
        })
        if (!nytt.serier.length) continue
      }
      diagram.push(nytt)
    }
    ettBlad.diagram = diagram
  }

  function justeraAllaFormler(malBlad, fn) {
    for (const ettBlad of data.blad) {
      for (const cell of Object.values(ettBlad.celler)) {
        if (typeof cell.f !== 'string' || !cell.f.startsWith('=')) continue
        cell.f = fn(cell.f, ettBlad.namn)
      }
    }
    for (const [namn, adress] of Object.entries(data.namngivna)) {
      data.namngivna[namn] = fn(adress, malBlad).replace(/^=/, '')
    }
  }

  function skiftaMarkering(axel, vid, antal, bort) {
    const k = axel === 'rad' ? 'rad' : 'kol'
    for (const punkt of [val.ankare, val.fokus]) {
      const v = punkt[k]
      if (bort) {
        if (v >= vid && v < vid + antal) punkt[k] = vid
        else if (v >= vid + antal) punkt[k] -= antal
      } else if (v >= vid) {
        punkt[k] += antal
      }
      punkt[k] = Math.max(1, punkt[k])
    }
  }

  // Även borttagning i en tom del av bladet flyttar adresser. Begränsa
  // historiken och låt äldre grenar kräva ett uttryckligt val.
  function noteraSkift(blad, axel, vid, antal, bort) {
    blad.skift = [...(blad.skift ?? []).slice(-63), { id: crypto.randomUUID(), axel, vid, antal, bort }]
  }

  function infoga(axel, vid, antal = 1) {
    const ettBlad = aktuelltBlad()
    if (!ettBlad) return
    const n = Math.max(1, Math.min(1000, Math.trunc(antal)))
    transaktion(() => {
      noteraSkift(ettBlad, axel, vid, n, false)
      skiftaCeller(ettBlad, axel, vid, n, false)
      justeraAllaFormler(ettBlad.namn, (f, eget) =>
        justeraVidInfogning(f, {
          namngivna: data.namngivna,
          axel,
          vid,
          antal: n,
          malBlad: ettBlad.namn,
          egetBlad: eget,
        }),
      )
      skiftaOmraden(ettBlad, axel, vid, n, false)
      skiftaMarkering(axel, vid, n, false)
      if (axel === 'rad') ettBlad.rader += n
      else ettBlad.kolumner += n
    })
  }

  function taBortAxel(axel, fran, antal = 1) {
    const ettBlad = aktuelltBlad()
    if (!ettBlad) return
    const n = Math.max(1, Math.min(10000, Math.trunc(antal)))
    transaktion(() => {
      noteraSkift(ettBlad, axel, fran, n, true)
      skiftaCeller(ettBlad, axel, fran, n, true)
      justeraAllaFormler(ettBlad.namn, (f, eget) =>
        justeraVidBorttagning(f, {
          axel,
          fran,
          antal: n,
          malBlad: ettBlad.namn,
          egetBlad: eget,
        }),
      )
      skiftaOmraden(ettBlad, axel, fran, n, true)
      skiftaMarkering(axel, fran, n, true)
    })
  }

  function infogaRader(före = null, antal = 1) {
    const ettBlad = aktuelltBlad()
    if (!ettBlad || ettBlad.skyddat) return
    const rad = före ?? urval().omrade.start.rad
    infoga('rad', Math.max(1, rad), antal)
  }

  function taBortRader(första = null, antal = null) {
    const u = urval()
    const ettBlad = aktuelltBlad()
    if (!ettBlad || ettBlad.skyddat) return
    const start = första ?? u.omrade.start.rad
    const n = antal ?? u.omrade.slut.rad - u.omrade.start.rad + 1
    taBortAxel('rad', start, n)
  }

  function infogaKolumner(före = null, antal = 1) {
    const ettBlad = aktuelltBlad()
    if (!ettBlad || ettBlad.skyddat) return
    const kol = före ?? urval().omrade.start.kol
    infoga('kol', Math.max(1, kol), antal)
  }

  function taBortKolumner(första = null, antal = null) {
    const u = urval()
    const ettBlad = aktuelltBlad()
    if (!ettBlad || ettBlad.skyddat) return
    const start = första ?? u.omrade.start.kol
    const n = antal ?? u.omrade.slut.kol - u.omrade.start.kol + 1
    taBortAxel('kol', start, n)
  }

  // --- Namn, villkor och diagram ------------------------------------

  function namnge(namn, start = null, slut = null) {
    const namnText = String(namn).trim()
    if (!/^[A-Za-zÅÄÖåäö_][A-Za-zÅÄÖåäö0-9_.]*$/.test(namnText)) return false
    if (tolkaReferens(namnText) || namnText.length > 255 ||
        /^(sant|true|falskt|false|__proto__|constructor|prototype)$/i.test(namnText) ||
        Object.keys(data.namngivna).some((n) => n.toUpperCase() === namnText.toUpperCase())) return false
    if ([start, slut].some((p) => typeof p === 'string' && !tolkaReferens(p))) return false
    const ettBlad = aktuelltBlad()
    if (!ettBlad) return false
    const u = urval()
    const a = normaliseraPunkt(start ?? u.omrade.start, ettBlad.namn)
    const b = normaliseraPunkt(slut ?? u.omrade.slut, ettBlad.namn)
    const o = normaliseraOmrade(a, b)
    const bladText = /^[A-Za-zÅÄÖåäö_][A-Za-zÅÄÖåäö0-9_.]*$/.test(ettBlad.namn) &&
      !tolkaReferens(ettBlad.namn)
      ? ettBlad.namn
      : `'${ettBlad.namn.replace(/'/g, "''")}'`
    transaktion(() => {
      data.namngivna[namnText] = `${bladText}!$${talTillKol(o.start.kol)}$${o.start.rad}:$${talTillKol(o.slut.kol)}$${o.slut.rad}`
    })
    return true
  }

  function namnomrade(namn) {
    const post = Object.entries(data.namngivna).find(([n]) => n.toUpperCase() === namn.toUpperCase())
    if (!post) return null
    const traff = /^'?(.*?)'?!(\$?[A-Z]+\$?\d+(?::\$?[A-Z]+\$?\d+)?)$/i.exec(post[1])
    if (!traff) return null
    const bladnamn = traff[1].replace(/''/g, "'")
    if (!blad(bladnamn) || !traff[2].split(':').every(tolkaReferens)) return null
    return { blad: bladnamn, adress: traff[2].replace(/\$/g, '') }
  }

  function taBortNamn(namn) {
    if (!Object.hasOwn(data.namngivna, namn)) return false
    transaktion(() => {
      delete data.namngivna[namn]
    })
    return true
  }

  function sattVillkor(regel) {
    const ettBlad = aktuelltBlad()
    if (!ettBlad || ettBlad.skyddat) return false
    const u = urval()
    const text = omradeText(u.omrade.start, u.omrade.slut)
    transaktion(() => {
      ettBlad.villkor = (ettBlad.villkor ?? []).filter((r) => r.omrade !== text)
      ettBlad.villkor.push({
        id: globalThis.crypto?.randomUUID?.() ?? `v${Date.now()}`,
        omrade: text,
        ...regel,
      })
    })
    return true
  }

  function rad_kolListaFrånUrval(dimension) {
    const u = urval()
    const start = dimension === 'rad' ? u.omrade.start.rad : u.omrade.start.kol
    const slut = dimension === 'rad' ? u.omrade.slut.rad : u.omrade.slut.kol
    const lista = []
    for (let i = Math.min(start, slut); i <= Math.max(start, slut); i += 1) lista.push(i)
    return lista
  }

  function doljRader(rader = rad_kolListaFrånUrval('rad')) {
    const ettBlad = aktuelltBlad()
    if (!ettBlad || !rader.length) return false
    transaktion(() => {
      const nu = new Set(ettBlad.doldaRader ?? [])
      for (const rad of rader) nu.add(rad)
      ettBlad.doldaRader = [...nu].sort((a, b) => a - b)
    })
    return true
  }

  function visaRader(rader = rad_kolListaFrånUrval('rad')) {
    const ettBlad = aktuelltBlad()
    if (!ettBlad) return false
    transaktion(() => {
      const bort = new Set(rader)
      ettBlad.doldaRader = (ettBlad.doldaRader ?? []).filter((rad) => !bort.has(rad))
    })
    return true
  }

  function visaAllaRader() {
    const ettBlad = aktuelltBlad()
    if (!ettBlad) return false
    transaktion(() => {
      ettBlad.doldaRader = []
    })
    return true
  }

  function doljKolumner(kolumner = rad_kolListaFrånUrval('kol')) {
    const ettBlad = aktuelltBlad()
    if (!ettBlad || !kolumner.length) return false
    transaktion(() => {
      const nu = new Set(ettBlad.doldaKolumner ?? [])
      for (const kol of kolumner) nu.add(kol)
      ettBlad.doldaKolumner = [...nu].sort((a, b) => a - b)
    })
    return true
  }

  function visaKolumner(kolumner = rad_kolListaFrånUrval('kol')) {
    const ettBlad = aktuelltBlad()
    if (!ettBlad) return false
    transaktion(() => {
      const bort = new Set(kolumner)
      ettBlad.doldaKolumner = (ettBlad.doldaKolumner ?? []).filter((kol) => !bort.has(kol))
    })
    return true
  }

  function visaAllaKolumner() {
    const ettBlad = aktuelltBlad()
    if (!ettBlad) return false
    transaktion(() => {
      ettBlad.doldaKolumner = []
    })
    return true
  }

  function sattAutofilter(kol, dolda) {
    const ettBlad = aktuelltBlad()
    if (!ettBlad) return false
    transaktion(() => {
      ettBlad.autofilter ??= {}
      ettBlad.autofilter[kol] = [...new Set(dolda)]
      const alltDolt = new Set()
      for (const rader of Object.values(ettBlad.autofilter)) for (const r of rader) alltDolt.add(r)
      ettBlad.doldaRader = [...alltDolt].sort((a, b) => a - b)
    })
    return true
  }

  function taBortAutofilter() {
    const ettBlad = aktuelltBlad()
    if (!ettBlad) return false
    transaktion(() => {
      ettBlad.autofilter = {}
      ettBlad.doldaRader = []
    })
    return true
  }

  function sattValidering(varden) {
    const regel = Array.isArray(varden) ? (varden.length ? { typ: 'lista', varden } : null) : varden
    const { start, slut } = urval().omrade
    if ((slut.rad - start.rad + 1) * (slut.kol - start.kol + 1) > 50000) {
      throw new Error('Markera högst 50 000 celler.')
    }
    const ettBlad = aktuelltBlad()
    if (!ettBlad || ettBlad.skyddat) return false
    const u = urval()
    transaktion(() => {
      for (let rad = u.omrade.start.rad; rad <= u.omrade.slut.rad; rad += 1) {
        for (let kol = u.omrade.start.kol; kol <= u.omrade.slut.kol; kol += 1) {
          const ref = a1({ rad, kol, absRad: false, absKol: false })
          if (regel) {
            ettBlad.celler[ref] ??= {}
            ettBlad.celler[ref].validering = regel.typ === 'formel'
              ? { ...regel, formel: flyttaFormel(regel.formel, rad - start.rad, kol - start.kol) }
              : regel
          } else if (ettBlad.celler[ref]) {
            delete ettBlad.celler[ref].validering
            if (!Object.keys(ettBlad.celler[ref]).length) delete ettBlad.celler[ref]
          }
        }
      }
    })
    return true
  }

  function sattUtskriftsomrade(omrade = null) {
    const ettBlad = aktuelltBlad()
    if (!ettBlad) return false
    transaktion(() => {
      ettBlad.utskriftsomrade = omrade
        ? {
          start: { rad: omrade.start.rad, kol: omrade.start.kol },
          slut: { rad: omrade.slut.rad, kol: omrade.slut.kol },
        }
        : null
    })
    return true
  }

  function sattCellkommentar(text) {
    const ettBlad = aktuelltBlad()
    if (!ettBlad || ettBlad.skyddat) return false
    const ref = a1(val.ankare)
    transaktion(() => {
      ettBlad.celler[ref] ??= {}
      if (text && text.trim()) ettBlad.celler[ref].kommentar = { text: text.trim() }
      else delete ettBlad.celler[ref].kommentar
    })
    return true
  }

  function sattSkydd(skyddat) {
    const ettBlad = aktuelltBlad()
    if (!ettBlad) return false
    transaktion(() => {
      ettBlad.skyddat = Boolean(skyddat)
    })
    return true
  }

  function taBortVillkor() {
    const ettBlad = aktuelltBlad()
    if (!ettBlad || ettBlad.skyddat) return false
    const u = urval()
    const träff = normaliseraOmrade(u.ankare, u.fokus)
    transaktion(() => {
      ettBlad.villkor = (ettBlad.villkor ?? []).filter((regel) => {
        const delar = String(regel.omrade).split(':')
        const s = punktAvRef(delar[0], ettBlad.namn)
        const t = punktAvRef(delar[1], ettBlad.namn)
        if (!s || !t) return false
        return !krockar(träff, { start: s, slut: t })
      })
    })
    return true
  }

  function laggTillDiagram({ typ = 'stapel', titel = '', serier } = {}) {
    const ettBlad = aktuelltBlad()
    if (!ettBlad || ettBlad.skyddat || ettBlad.diagram.length >= 50) return null
    const u = urval()
    const id = globalThis.crypto?.randomUUID?.() ?? `d${Date.now()}`
    transaktion(() => {
      ettBlad.diagram = ettBlad.diagram ?? []
      ettBlad.diagram.push({
        ...(serier ? { serier } : {}),
        id,
        typ,
        titel,
        omrade: {
          start: { rad: u.omrade.start.rad, kol: u.omrade.start.kol },
          slut: { rad: u.omrade.slut.rad, kol: u.omrade.slut.kol },
        },
      })
    })
    return id
  }

  function andraDiagram(id, { typ, titel, serier }) {
    const diagram = aktuelltBlad()?.diagram.find(d => d.id === id)
    if (!diagram || aktuelltBlad().skyddat) return false
    transaktion(() => Object.assign(diagram, { typ, titel, serier }))
    return true
  }

  function taBortDiagram(id) {
    const ettBlad = aktuelltBlad()
    if (!ettBlad || ettBlad.skyddat) return false
    transaktion(() => {
      ettBlad.diagram = (ettBlad.diagram ?? []).filter((d) => d.id !== id)
    })
    return true
  }

  function senasteFel() {
    return senasteOmrakning
  }

  function tillJson() {
    return kopia(data)
  }

  function sprak() {
    return sprakLage
  }

  function sattSprak(nytt) {
    sprakLage = nytt === 'sv' ? 'sv' : 'en'
  }

  function läggTillKommentar(text, mal = null, { forfattare, svarPa } = {}) {
    const rensad = String(text ?? '').trim().slice(0, 2000)
    if (!rensad) return null
    const id = crypto.randomUUID()
    transaktion(() => {
      data.kommentarer = [
        ...(data.kommentarer ?? []),
        {
          id,
          text: rensad,
          skapad: new Date().toISOString(),
          ...(forfattare ? { forfattare } : {}),
          ...(svarPa ? { svarPa } : {}),
          lost: false,
          ...(mal ? { mal } : {}),
        },
      ]
    })
    meddela('andring')
    return id
  }

  function sättKommentarLöst(id, lost = true) {
    transaktion(() => {
      for (const post of data.kommentarer ?? []) {
        if (post.id === id || post.svarPa === id) post.lost = lost === true
      }
    })
    meddela('andring')
  }

  function taBortKommentar(id) {
    transaktion(() => {
      data.kommentarer = (data.kommentarer ?? []).filter((post) => post.id !== id && post.svarPa !== id)
    })
    meddela('andring')
  }

  const api = {
    data,
    läggTillKommentar,
    sättKommentarLöst,
    taBortKommentar,
    skriv,
    provaRegel,
    malsok,
    regelFormel: text => kanonisera(text, { sprak: sprakLage }),
    klistraIn,
    kopieraOmradeData,
    klistraOmradeData,
    kopieraUrklipp,
    klistraUrklipp,
    dataomrade,
    taBortDubbletter,
    sammanstallningsval,
    pivot,
    sammanstall,
    sattVarde,
    taEmotCeller(byten) {
      if (!byten.length) return
      // Skydda andras värden även när en äldre inklistring ångras.
      // Gå aldrig bakåt över ett steg som flyttade koordinaterna.
      const adresser = new Set(byten.map(b => b.blad + '!' + b.ref))
      for (const steg of [historik, framtid]) {
        for (let i = steg.length - 1; i >= 0; i--) {
          const bild = steg[i]
          if (bild.punkt) {
            if (adresser.has(bild.punkt.blad + '!' + a1(bild.punkt))) steg.splice(i, 1)
          } else if (bild.blad.length !== data.blad.length || bild.blad.some((b, n) =>
              JSON.stringify(b.skift) !== JSON.stringify(data.blad[n].skift) ||
              b.namn !== data.blad[n].namn || b.rader !== data.blad[n].rader || b.kolumner !== data.blad[n].kolumner)) {
            steg.splice(0, i + 1)
            break
          } else {
            uppdateraBlad(bild.blad, byten)
            for (const { cell } of byten) {
              if (cell?.stil && Object.hasOwn(data.format, cell.stil)) {
                bild.format[cell.stil] = kopia(data.format[cell.stil])
              }
            }
          }
        }
      }
      uppdateraBlad(data.blad, byten)
      const första = byten[0]
      const punkt = byten.length === 1 && tolkaReferens(första.ref)
      raknaEfterAndring(punkt ? { ...punkt, blad: första.blad } : null)
      meddela('fjarr')
    },
    taEmotBok(ny) {
      historik.length = framtid.length = 0
      const identitet = b => b.bladId ?? 'namn:' + b.namn
      const aktivt = identitet(aktuelltBlad())
      Object.assign(data, kopia(ny))
      data.kommentarer ??= []
      const valt = data.blad.find(b => identitet(b) === aktivt)
      if (valt) data.aktivaBlad = valt.namn
      val.ankare.blad = val.fokus.blad = data.aktivaBlad
      omrakna()
      meddela('fjarr')
    },
    antalAngringssteg: () => historik.length,
    fyll,
    taBort,
    taBortOmrade,
    sattStil,
    sattRam,
    angeUrval,
    utvidga,
    urval,
    angra,
    gorOm,
    bytBlad,
    nyttBlad,
    dopOmBlad,
    taBortBlad,
    sattKolumBredd,
    sattRadHojd,
    sammanfoga,
    delaUpp,
    sattFrys,
    sortera,
    infogaRader,
    taBortRader,
    infogaKolumner,
    taBortKolumner,
    namnge,
    namnomrade,
    taBortNamn,
    sattVillkor,
    taBortVillkor,
    doljRader,
    visaRader,
    visaAllaRader,
    doljKolumner,
    visaKolumner,
    visaAllaKolumner,
    sattAutofilter,
    taBortAutofilter,
    sattValidering,
    sattUtskriftsomrade,
    sattCellkommentar,
    sattSkydd,
    laggTillDiagram,
    andraDiagram,
    taBortDiagram,
    omrakna,
    senasteFel,
    tillJson,
    hamtaCell,
    blad,
    aktuelltBlad,
    sprak,
    sattSprak,
    transaktion,
    paAndring(fn) {
      lyssnare.add(fn)
      return () => lyssnare.delete(fn)
    },
    meddela,
  }

  omrakna()
  return api
}

export { a1 as referensTillText }
