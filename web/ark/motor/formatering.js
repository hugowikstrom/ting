// Visning av värden. Källan är cellens nummerformat i stilregistret.

import {
  arDatumSerie,
  arFel,
  serieTillIso,
} from './varde.js'

const DATUM_MONSTER = /(^|[^\\])[ymdhs]/i

// Citattecken och färg-/villkorsklamrar ska inte tolkas som datumtecken.
// [h], [m] och [s] behålls eftersom de betyder varaktighet.
function rensaFormat(format) {
  return String(format)
    .replace(/"[^"]*"/g, '')
    .replace(/\\[ymdhs]/gi, '')
    .replace(/\[(?![hms]\])[^\]]*\]/gi, '')
}

function arDatumformat(format) {
  const ren = rensaFormat(format)
  return format === 'datum' || DATUM_MONSTER.test(ren) || /^\[?-?[hms]+\]?/i.test(ren)
}

function arVaraktighet(format) {
  return /\[[hms]\]/i.test(format)
}

// Excel-formatkoder kan ha upp till fyra ;-separerade delar: positiva;
// negativa;noll;text. Semikolon inuti citattecken eller efter ett
// bakstreck (\;) är inte en avdelare.
function delaFormatSektioner(format) {
  const delar = []
  let aktuell = ''
  let iCitat = false
  for (let i = 0; i < format.length; i += 1) {
    const tecken = format[i]
    if (tecken === '\\' && i + 1 < format.length) {
      aktuell += tecken + format[i + 1]
      i += 1
      continue
    }
    if (tecken === '"') {
      iCitat = !iCitat
      aktuell += tecken
      continue
    }
    if (tecken === ';' && !iCitat) {
      delar.push(aktuell)
      aktuell = ''
      continue
    }
    aktuell += tecken
  }
  delar.push(aktuell)
  return delar
}

// Väljer den del av en flerdelad formatkod som gäller för värdets tecken,
// enligt Excels/LibreOffice-regler (positiv/negativ/noll/text). Utan flera
// delar används hela koden oförändrad. `egenNegativSektion` anger om en
// riktig negativ-sektion finns — avgör om ett automatiskt minustecken ska
// läggas till efteråt: LibreOffice (se IsFirstSubformatRealNegative /
// IsSecondSubformatRealNegative i zformat.hxx) lägger bara till tecknet
// automatiskt när värdet föll tillbaka på den positiva sektionen i brist på
// en egen negativ sektion — har formatet en riktig negativ sektion litar
// motorn på att DEN sektionens egna tecken (parentes, minus, etc.) räcker.
function valjFormatSektion(format, varde) {
  if (!format.includes(';')) return { sektion: format, egenNegativSektion: false }
  const delar = delaFormatSektioner(format)
  if (delar.length < 2) return { sektion: format, egenNegativSektion: false }
  const egenNegativSektion = delar.length >= 2 && delar[1] !== undefined
  if (typeof varde === 'number') {
    if (varde < 0) return { sektion: delar[1] ?? delar[0], egenNegativSektion }
    if (varde === 0) return { sektion: delar[2] ?? delar[0], egenNegativSektion }
  }
  return { sektion: delar[0], egenNegativSektion }
}

// Sant om sektionen refererar till värdet alls — siffer-/datum-/
// textplatshållare (0 # ? y m d h s @) utanför citat och bakstrecksescape.
// En sektion utan någon sådan ignorerar värdet helt och visar bara sin
// bokstavliga text (vanligt för explicita noll-/textsektioner som "-"
// eller "saknas"). rensaFormat tar även bort färg-/villkorsklamrar som
// annars kunde innehålla bokstäver av misstag (t.ex. [Red]).
function harVardereferens(sektion) {
  const ren = rensaFormat(sektion)
  return /[0#?ymdhs@]/i.test(ren)
}

// Plockar ut den bokstavliga texten ur citattecken och bakstrecksescape i
// en sektion, för sektioner utan siffer-platshållare. Tecken utanför citat
// som inte är escapade är formatsyntax (t.ex. @) och hoppas över.
function literalTextAv(sektion) {
  let ut = ''
  let i = 0
  while (i < sektion.length) {
    const tecken = sektion[i]
    if (tecken === '\\' && i + 1 < sektion.length) {
      ut += sektion[i + 1]
      i += 2
      continue
    }
    if (tecken === '"') {
      const slut = sektion.indexOf('"', i + 1)
      if (slut === -1) { i += 1; continue }
      ut += sektion.slice(i + 1, slut)
      i = slut + 1
      continue
    }
    i += 1
  }
  return ut
}

// Plockar ut valutaenheten/suffixet ur en talsektion: citerad och
// bakstrecksescapad text bevaras ordagrant (så t.ex. en punkt i " kr."
// inte tappas), medan bara formatsyntaxtecken utanför citat (#, 0, ., etc)
// hoppas över.
function valutaSuffixAv(karna) {
  let ut = ''
  let i = 0
  while (i < karna.length) {
    const tecken = karna[i]
    if (tecken === '\\' && i + 1 < karna.length) {
      ut += karna[i + 1]
      i += 2
      continue
    }
    if (tecken === '"') {
      const slut = karna.indexOf('"', i + 1)
      if (slut === -1) { i += 1; continue }
      ut += karna.slice(i + 1, slut)
      i = slut + 1
      continue
    }
    if (/[#0?.,\s;\-[\]]/.test(tecken)) { i += 1; continue }
    ut += tecken
    i += 1
  }
  return ut.trim()
}

// Samma talformat används ofta för hela kolumner, även vid sökning.
const talformat = new Map()

function svensktTal(varde, minDecimaler, maxDecimaler, gruppering) {
  const nyckel = `${minDecimaler}/${maxDecimaler}/${gruppering}`
  let format = talformat.get(nyckel)
  if (!format) {
    format = new Intl.NumberFormat('sv-SE', {
      minimumFractionDigits: minDecimaler,
      maximumFractionDigits: maxDecimaler,
      useGrouping: gruppering,
    })
    if (talformat.size >= 64) talformat.delete(talformat.keys().next().value)
    talformat.set(nyckel, format)
  }
  return format.format(varde)
}

function formateraVaraktighet(serie, format) {
  const totala = Math.round(serie * 86_400)
  const tecken = totala < 0 ? '-' : ''
  const absolut = Math.abs(totala)
  const timmar = Math.floor(absolut / 3600)
  const minuter = Math.floor((absolut % 3600) / 60)
  const sekunder = absolut % 60
  if (/\[h\]/i.test(format)) {
    let text = `${tecken}${timmar}`
    if (/mm/i.test(format)) text += `:${String(minuter).padStart(2, '0')}`
    if (/ss/i.test(format)) text += `:${String(sekunder).padStart(2, '0')}`
    return text
  }
  if (/\[m\]/i.test(format)) {
    const totalMinuter = Math.floor(absolut / 60)
    let text = `${tecken}${totalMinuter}`
    if (/ss/i.test(format)) text += `:${String(sekunder).padStart(2, '0')}`
    return text
  }
  return `${tecken}${sekunder}`
}

const VECKODAGAR_LANGA = ['söndag', 'måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag']
const VECKODAGAR_KORTA = ['sön', 'mån', 'tis', 'ons', 'tor', 'fre', 'lör']
const MANADER_LANGA = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december']
const MANADER_KORTA = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec']

const DATUM_TOKEN = /^(am\/pm|a\/p|yyyy|yy|dddd|ddd|dd|d|mmmm|mmm|mm|m|hh|h|ss|s)/i

// Delar upp en rensad formatkod i datum-/tidstoken och bokstavlig text.
function tokeniseraDatum(ren) {
  const token = []
  let i = 0
  while (i < ren.length) {
    const match = DATUM_TOKEN.exec(ren.slice(i))
    if (match) {
      token.push({ typ: match[1].toLowerCase(), text: match[1] })
      i += match[1].length
    } else {
      token.push({ typ: 'lit', text: ren[i] })
      i += 1
    }
  }
  return token
}

// "m"/"mm" betyder minuter bara direkt intill ett timme- eller
// sekundtoken (Excels egen regel) — annars betyder det månad.
// Skiljetecken (":" etc.) mellan token räknas inte som "emellan".
function markeraMinuttoken(token) {
  for (let i = 0; i < token.length; i += 1) {
    if (token[i].typ !== 'm' && token[i].typ !== 'mm') continue
    let föregående = null
    for (let j = i - 1; j >= 0 && föregående === null; j -= 1) {
      if (token[j].typ !== 'lit') föregående = token[j].typ
    }
    let följande = null
    for (let j = i + 1; j < token.length && följande === null; j += 1) {
      if (token[j].typ !== 'lit') följande = token[j].typ
    }
    if (föregående === 'h' || föregående === 'hh' || följande === 's' || följande === 'ss') {
      token[i].minut = true
    }
  }
}

function formateraDatum(serie, format, datum1904) {
  if (!arDatumSerie(serie, datum1904)) return String(serie)
  if (arVaraktighet(format)) return formateraVaraktighet(serie, format)
  const iso = serieTillIso(serie, datum1904)
  const [ar, manadStr, dagStr] = iso.split('-')
  const manadNr = Number(manadStr)
  const dagNr = Number(dagStr)
  const heltal = Math.floor(serie)
  const sekunder = Math.round((serie - heltal) * 86_400)
  const timme24 = Math.floor(sekunder / 3600)
  const minut = Math.floor((sekunder % 3600) / 60)
  const sek = sekunder % 60
  const eftermiddag = timme24 >= 12
  const timme12 = ((timme24 + 11) % 12) + 1
  const veckodag = new Date(Date.UTC(Number(ar), manadNr - 1, dagNr)).getUTCDay()

  if (!arDatumformat(format) || format === 'datum') return iso
  const ren = rensaFormat(format)
  if (!ren.trim()) return iso

  const token = tokeniseraDatum(ren)
  markeraMinuttoken(token)
  const har12Timmar = token.some((t) => t.typ === 'am/pm' || t.typ === 'a/p')

  return token.map((t) => {
    switch (t.typ) {
      case 'yyyy': return ar
      case 'yy': return ar.slice(-2)
      case 'dddd': return VECKODAGAR_LANGA[veckodag]
      case 'ddd': return VECKODAGAR_KORTA[veckodag]
      case 'dd': return dagStr
      case 'd': return String(dagNr)
      case 'mmmm': return MANADER_LANGA[manadNr - 1]
      case 'mmm': return MANADER_KORTA[manadNr - 1]
      case 'mm': return t.minut ? String(minut).padStart(2, '0') : manadStr
      case 'm': return t.minut ? String(minut) : String(manadNr)
      case 'hh': return String(har12Timmar ? timme12 : timme24).padStart(2, '0')
      case 'h': return String(har12Timmar ? timme12 : timme24)
      case 'ss': return String(sek).padStart(2, '0')
      case 's': return String(sek)
      case 'am/pm': return eftermiddag ? 'PM' : 'AM'
      case 'a/p': return eftermiddag ? 'P' : 'A'
      default: return t.text
    }
  }).join('')
}

export function formateraVarde(varde, format = '', { datum1904 = false } = {}) {
  if (arFel(varde)) return varde.e
  if (varde === null || varde === undefined) return ''
  if (typeof varde === 'string') return varde
  if (typeof varde === 'boolean') return varde ? 'SANT' : 'FALSKT'
  if (typeof varde !== 'number') return String(varde)

  if (!format || format === 'Allmän' || format === 'General') {
    if (!Number.isFinite(varde)) return String(varde)
    const avrundat = Number(varde.toPrecision(12))
    return svensktTal(avrundat, 0, 10, false)
  }

  // Excel skriver valuta och språk som [$kr-41D] eller [$-41D]: symbolen
  // ska visas, språkkoden inte.
  if (format.includes('[$')) {
    format = format.replace(/\[\$([^\]-]*)(?:-[0-9A-Fa-f]+)?\]/g, (_, symbol) => (symbol ? `"${symbol}"` : ''))
  }

  const { sektion, egenNegativSektion } = valjFormatSektion(format, varde)

  // En sektion utan någon värdereferens struntar helt i värdet och visar
  // bara sin bokstavliga text — t.ex. en explicit nollsektion "-" eller
  // en textsektion "saknas" i en flerdelad formatkod.
  if (!harVardereferens(sektion)) return literalTextAv(sektion)

  // Redovisningsformat skriver ofta negativa tal inom bokstavliga
  // parenteser, \(#,##0\), eller med ett eget ledande minustecken,
  // -#,##0 (vanligt ihop med [Röd] i en negativ sektion) — avkoda
  // bakstrecken och känn igen bägge separat så att de inte tolkas som en
  // valutaenhet. Detta gäller både vanliga tal och procentformat
  // ("0%;(0%)").
  const avkodad = sektion.replace(/\\(.)/g, '$1')
  const trimmad = avkodad.trim()
  const omsluts = /^\(.*\)$/.test(trimmad)
  const egetMinus = !omsluts && trimmad.startsWith('-')
  const karna = omsluts ? trimmad.slice(1, -1) : egetMinus ? trimmad.slice(1) : avkodad

  let text
  if (karna === '0%' || karna === '0.0%' || karna === '0.00%' || /%/.test(karna)) {
    const decimaler = (karna.match(/\.(0+)/)?.[1] ?? '').length
    text = svensktTal(Math.abs(varde) * 100, decimaler, decimaler, false) + ' %'
  } else if (arDatumformat(karna)) {
    const resultat = formateraDatum(varde, karna, datum1904)
    return omsluts ? `(${resultat})` : resultat
  } else if (/E[+-]0+/i.test(karna)) {
    // Vetenskaplig notation, t.ex. "0.00E+00" — mantissa med angivet antal
    // decimaler, följt av E och exponenten (alltid med tecken om formatet
    // skriver "E+", annars bara för negativ exponent).
    const exponentTecken = /E\+/i.test(karna)
    const decimaler = (karna.match(/\.(0+)/)?.[1] ?? '').length
    const [mantissa, exponent] = Math.abs(varde).toExponential(decimaler).split('e')
    const expVarde = Number(exponent)
    const expTecken = expVarde < 0 ? '-' : (exponentTecken ? '+' : '')
    text = `${svensktTal(Number(mantissa), decimaler, decimaler, false)}E${expTecken}${String(Math.abs(expVarde)).padStart(2, '0')}`
  } else {
    const decimaler = (karna.match(/\.(0+)/)?.[1] ?? '').length
    const gruppering = karna.includes('#,##')
    text = svensktTal(Math.abs(varde), decimaler, decimaler, gruppering)
    const valuta = valutaSuffixAv(karna)
    if (valuta) text += ` ${valuta}`
  }

  if (omsluts) return `(${text})`
  if (egetMinus) return `-${text}`
  // Automatiskt minustecken läggs bara till om formatet INTE har en egen
  // negativ sektion (dvs. värdet föll tillbaka på den positiva sektionen) —
  // har formatet en riktig negativ sektion litar vi på att den sektionens
  // egna tecken räcker, precis som LibreOffice/Excel gör.
  if (varde < 0 && !egenNegativSektion) text = `-${text}`
  return text
}

// Används av UI:t för att avgöra om ett värde ska högerställas.
export function arTalformat(format) {
  return Boolean(format) && format !== 'Allmän' && format !== 'General'
}
