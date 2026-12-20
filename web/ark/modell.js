import { skapaBok } from './motor/bok.js'
import {
  flyttaFormel,
  flyttaFormelInom,
  justeraVidBorttagning,
  justeraVidInfogning,
  kanonisera,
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

export function skapaModell(indata, { sprak = 'en', klocka = new Date() } = {}) {
  const data = kopia(indata)

  // Äldre importer kunde sakna likhetstecken framför formeln.
  for (const ettBlad of data.blad) {
    for (const cell of Object.values(ettBlad.celler)) {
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

  function meddela(handelse = 'andring') {
    for (const fn of lyssnare) fn(handelse, api)
  }

  function taOgonblicksbild() {
    return {
      blad: kopia(data.blad),
      format: kopia(data.format),
      namngivna: kopia(data.namngivna),
      aktivaBlad: data.aktivaBlad,
    }
  }

  function aterstall(bild) {
    data.blad = kopia(bild.blad)
    data.format = kopia(bild.format)
    data.namngivna = kopia(bild.namngivna)
    data.aktivaBlad = bild.aktivaBlad
    val.ankare.blad = data.aktivaBlad
    val.fokus.blad = data.aktivaBlad
    omrakna()
  }

  function borja() {
    if (iTransaktion === 0) {
      historik.push(taOgonblicksbild())
      if (historik.length > HISTORIK_MAX) historik.shift()
      framtid.length = 0
    }
    iTransaktion += 1
  }

  function slut() {
    iTransaktion -= 1
    if (iTransaktion > 0) return
    omrakna()
    meddela('andring')
  }

  function transaktion(fn) {
    borja()
    try {
      return fn()
    } finally {
      slut()
    }
  }

  function motor() {
    return skapaBok(data.blad, {
      datum1904: data.datum1904,
      klocka,
      namngivna: data.namngivna,
    })
  }

  function omrakna() {
    if (!data.blad.length) return senasteOmrakning
    const b = motor()
    const resultat = b.omrakna()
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
    const markör = ny.procent ? '0%' : ny.datum ? 'datum' : null
    delete cell.procent
    delete cell.datum
    if (markör) {
      const nyckel = internaStil({ ...stilFor(gammal), nummerformat: markör })
      if (nyckel) cell.stil = nyckel
    } else if (gammal?.stil) {
      cell.stil = gammal.stil
    }
    return cell
  }

  function skriv(punkt, råtext, { typ = 'auto' } = {}) {
    if (aktuelltBlad()?.skyddat) return
    const p = normaliseraPunkt(punkt, data.aktivaBlad)
    const gammal = hamtaCell(p)
    const ny = tolkaInmatning(råtext, typ)
    if (ny === null) {
      if (!gammal) return
      transaktion(() => sattCell(p, null))
      return
    }
    const cell = medTypstil(ny, gammal)
    if (ny.f) cell.v = gammal?.v
    transaktion(() => sattCell(p, cell))
  }

  // Klistrar in TSV. Formler behåller sina referenser — kopiering mellan
  // celler går genom fyll() som flyttar dem.
  function klistraIn(punkt, tsv) {
    if (aktuelltBlad()?.skyddat) return
    const p = normaliseraPunkt(punkt, data.aktivaBlad)
    const rader = String(tsv).replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n')
    transaktion(() => {
      rader.forEach((rad, radIndex) => {
        const kolumner = rad.split('\t')
        kolumner.forEach((text, kolIndex) => {
          const mål = { ...p, rad: p.rad + radIndex, kol: p.kol + kolIndex }
          const ny = tolkaInmatning(text, 'auto')
          if (ny === null) {
            sattCell(mål, null)
          } else {
            sattCell(mål, medTypstil(ny, hamtaCell(mål)))
          }
        })
      })
    })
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
    const p = normaliseraPunkt(malPunkt, data.aktivaBlad)
    transaktion(() => {
      urklipp.rader.forEach((radData, radIndex) => {
        radData.forEach((kallCell, kolIndex) => {
          const mål = { blad: p.blad, rad: p.rad + radIndex, kol: p.kol + kolIndex }
          const befintlig = hamtaCell(mål)
          if (typ === 'varden') {
            if (!kallCell) {
              if (befintlig) sattCell(mål, befintlig.stil ? { stil: befintlig.stil } : null)
              return
            }
            const värde = kallCell.f && (kallCell.v === null || kallCell.v === undefined) ? 0 : kallCell.v
            const cell = { v: värde }
            if (befintlig?.stil) cell.stil = befintlig.stil
            sattCell(mål, cell)
          } else {
            const cell = befintlig ? { ...befintlig } : {}
            if (kallCell?.stil) cell.stil = kallCell.stil
            else delete cell.stil
            if (Object.keys(cell).length) sattCell(mål, cell)
            else sattCell(mål, null)
          }
        })
      })
    })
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

    transaktion(() => {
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
              sattCell(målRef, ny)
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
              sattCell(målRef, ny)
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
          sattCell(målRef, ny)
        }
      }
    })
  }

  function taBort(punkt) {
    if (aktuelltBlad()?.skyddat) return
    const p = normaliseraPunkt(punkt, data.aktivaBlad)
    if (!hamtaCell(p)) return
    transaktion(() => sattCell(p, null))
  }

  function taBortOmrade(start, slut) {
    if (aktuelltBlad()?.skyddat) return
    const a = normaliseraPunkt(start, data.aktivaBlad)
    const b = normaliseraPunkt(slut, data.aktivaBlad)
    const omrade = normaliseraOmrade(a, b)
    transaktion(() => {
      for (let rad = omrade.start.rad; rad <= omrade.slut.rad; rad += 1) {
        for (let kol = omrade.start.kol; kol <= omrade.slut.kol; kol += 1) {
          sattCell({ blad: a.blad, rad, kol }, null)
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
    framtid.push(taOgonblicksbild())
    aterstall(historik.pop())
    meddela('andring')
    return true
  }

  function gorOm() {
    if (!framtid.length) return false
    historik.push(taOgonblicksbild())
    aterstall(framtid.pop())
    meddela('andring')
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
      }
      for (const [namn, varde] of Object.entries(data.namngivna ?? {})) {
        data.namngivna[namn] = bytBladnamnIFormel(varde, gammalt, nytt)
      }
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

  function sortera({ stigande = true, kol = null } = {}) {
    const ettBlad = aktuelltBlad()
    if (!ettBlad) return false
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
      diagram.push({ ...d, omrade: { start, slut } })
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
    void malBlad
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

  function infoga(axel, vid, antal = 1) {
    const ettBlad = aktuelltBlad()
    if (!ettBlad) return
    const n = Math.max(1, Math.min(1000, Math.trunc(antal)))
    transaktion(() => {
      skiftaCeller(ettBlad, axel, vid, n, false)
      justeraAllaFormler(ettBlad.namn, (f, eget) =>
        justeraVidInfogning(f, {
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
    if (tolkaReferens(namnText)) return false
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

  function taBortNamn(namn) {
    if (!Object.hasOwn(data.namngivna, namn)) return false
    transaktion(() => {
      delete data.namngivna[namn]
    })
    return true
  }

  function sattVillkor(regel) {
    const ettBlad = aktuelltBlad()
    if (!ettBlad) return false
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
    const ettBlad = aktuelltBlad()
    if (!ettBlad) return false
    const u = urval()
    transaktion(() => {
      for (let rad = u.omrade.start.rad; rad <= u.omrade.slut.rad; rad += 1) {
        for (let kol = u.omrade.start.kol; kol <= u.omrade.slut.kol; kol += 1) {
          const ref = a1({ rad, kol, absRad: false, absKol: false })
          ettBlad.celler[ref] ??= {}
          if (varden?.length) ettBlad.celler[ref].validering = { typ: 'lista', varden }
          else delete ettBlad.celler[ref].validering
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
    if (!ettBlad) return false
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
    if (!ettBlad) return false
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

  function laggTillDiagram({ typ = 'stapel', titel = '' } = {}) {
    const ettBlad = aktuelltBlad()
    if (!ettBlad) return null
    const u = urval()
    const id = globalThis.crypto?.randomUUID?.() ?? `d${Date.now()}`
    transaktion(() => {
      ettBlad.diagram = ettBlad.diagram ?? []
      ettBlad.diagram.push({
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

  function taBortDiagram(id) {
    const ettBlad = aktuelltBlad()
    if (!ettBlad) return false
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

  function läggTillKommentar(text, mal = null) {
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
      const kommentar = (data.kommentarer ?? []).find((post) => post.id === id)
      if (kommentar) kommentar.lost = lost === true
    })
    meddela('andring')
  }

  function taBortKommentar(id) {
    transaktion(() => {
      data.kommentarer = (data.kommentarer ?? []).filter((post) => post.id !== id)
    })
    meddela('andring')
  }

  const api = {
    data,
    läggTillKommentar,
    sättKommentarLöst,
    taBortKommentar,
    skriv,
    klistraIn,
    kopieraOmradeData,
    klistraOmradeData,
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
