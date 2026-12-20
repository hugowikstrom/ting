import { matematik } from './matematik.js'
import { logik } from './logik.js'
import { text } from './text.js'
import { statistik } from './statistik.js'
import { datum } from './datum.js'
import { uppslag } from './uppslag.js'
import { information } from './informations.js'
import { teknik } from './teknik.js'
import { statistik2 } from './statistik2.js'
import { text2 } from './text2.js'
import { datum2 } from './datum2.js'
import { uppslag2 } from './uppslag2.js'
import { logik2 } from './logik2.js'
import { ekonomi } from './ekonomi.js'
import { information2 } from './informations2.js'
import { tillagg } from './tillagg.js'

// Svenska formelnamn. Engelska namn är primära; dessa är alias som skrivs
// om redan i tolken så att allt lagras kanoniskt.
export const ALIAS = {
  SUMMA: 'SUM',
  PRODUKT: 'PRODUCT',
  MEDEL: 'AVERAGE',
  ANTAL: 'COUNT',
  ANTALV: 'COUNTA',
  ANTALTOM: 'COUNTBLANK',
  'ANTAL.OM': 'COUNTIF',
  'SUMMA.OM': 'SUMIF',
  'MEDEL.OM': 'AVERAGEIF',
  MIN: 'MIN',
  MAX: 'MAX',
  AVRUNDA: 'ROUND',
  // Felstavat alias som har funnits sedan start; behålls för sparade formler.
  AVUNDA: 'ROUND',
  'AVRUNDA.UPP': 'ROUNDUP',
  'AVRUNDA.NER': 'ROUNDDOWN',
  HELTAL: 'INT',
  REST: 'MOD',
  UPPHÖJT: 'POWER',
  KVADRATROT: 'SQRT',
  ABS: 'ABS',
  SLUMP: 'RAND',
  OM: 'IF',
  OMFEL: 'IFERROR',
  OMNA: 'IFNA',
  OCH: 'AND',
  ELLER: 'OR',
  ICKE: 'NOT',
  XOR: 'XOR',
  SANT: 'TRUE',
  FALSKT: 'FALSE',
  LÄNGD: 'LEN',
  VÄNSTER: 'LEFT',
  HÖGER: 'RIGHT',
  EXTEXT: 'MID',
  HITTA: 'FIND',
  SÖK: 'SEARCH',
  ERSÄTT: 'REPLACE',
  BYTUT: 'SUBSTITUTE',
  'BYT.UT': 'SUBSTITUTE',
  VERSALER: 'UPPER',
  GEMENER: 'LOWER',
  NAMNEN: 'PROPER',
  TRIM: 'TRIM',
  SAMMANFOGA: 'CONCAT',
  TEXTKONKATENERA: 'CONCATENATE',
  EXAKT: 'EXACT',
  VÄRDE: 'VALUE',
  TEXT: 'TEXT',
  REPETITION: 'REPT',
  IDAG: 'TODAY',
  NU: 'NOW',
  DATUM: 'DATE',
  ÅR: 'YEAR',
  MÅNAD: 'MONTH',
  DAG: 'DAY',
  VECKODAG: 'WEEKDAY',
  EDATUM: 'EDATE',
  SLUTMÅNAD: 'EOMONTH',
  KLOCKSLAG: 'TIME',
  TIMME: 'HOUR',
  MINUT: 'MINUTE',
  SEKUND: 'SECOND',
  LETAUPP: 'VLOOKUP',
  LETAFÖR: 'HLOOKUP',
  PASSA: 'MATCH',
  INDEX: 'INDEX',
  VÄLJ: 'CHOOSE',
  MEDIAN: 'MEDIAN',
  KVADRATSUMMA: 'SUMSQ',
  SUMPRODUKT: 'SUMPRODUCT',
  HYPERLÄNK: 'HYPERLINK',
  ÄRLTAL: 'ISNUMBER',
  ÄRTEXT: 'ISTEXT',
  ÄRTOM: 'ISBLANK',
  ÄRFEL: 'ISERROR',
  ÄRLOGISK: 'ISLOGICAL',
  ANTALFEL: 'COUNTA',

  // Teknik och matematik
  KVOT: 'QUOTIENT',
  RADIANER: 'RADIANS',
  GRADER: 'DEGREES',
  FAKULTET: 'FACT',
  KOMBIN: 'COMBIN',
  'SLUMP.MELLAN': 'RANDBETWEEN',
  'DEC.TILL.BIN': 'DEC2BIN',
  'DEC.TILL.HEX': 'DEC2HEX',
  'DEC.TILL.OKT': 'DEC2OCT',
  'BIN.TILL.DEC': 'BIN2DEC',
  'HEX.TILL.DEC': 'HEX2DEC',
  'OKT.TILL.DEC': 'OCT2DEC',
  BAS: 'BASE',

  // Statistik
  STDAV: 'STDEV.S',
  'STDAV.P': 'STDEV.P',
  'STDAV.S': 'STDEV.S',
  VARIANS: 'VAR.S',
  'VARIANS.P': 'VAR.P',
  'VARIANS.S': 'VAR.S',
  STÖRSTA: 'LARGE',
  MINSTA: 'SMALL',
  RANG: 'RANK.EQ',
  'RANG.AV': 'RANK.AVG',
  PERCENTIL: 'PERCENTILE.INC',
  KVARTIL: 'QUARTILE.INC',
  TYP: 'MODE.SNGL',
  'SUMMA.OMF': 'SUMIFS',
  'ANTAL.OMF': 'COUNTIFS',
  'MEDEL.OMF': 'AVERAGEIFS',
  'MIN.OMF': 'MINIFS',
  'MAX.OMF': 'MAXIFS',

  // Text
  TEXTKOPPLA: 'TEXTJOIN',
  STÄDA: 'CLEAN',
  TECKEN: 'CHAR',
  KOD: 'CODE',
  'UNI.TECKEN': 'UNICHAR',
  'UNI.KOD': 'UNICODE',
  FAST: 'FIXED',
  VALUTA: 'DOLLAR',
  TALVÄRDE: 'NUMBERVALUE',
  TEXTEFTER: 'TEXTAFTER',
  TEXTFÖRE: 'TEXTBEFORE',
  VÄRDETILLTEXT: 'VALUETOTEXT',

  // Datum
  NETTOARBETSDAGAR: 'NETWORKDAYS',
  ARBETSDAG: 'WORKDAY',
  VECKONUMMER: 'WEEKNUM',
  ISOVECKONUMMER: 'ISOWEEKNUM',
  DAGAR: 'DAYS',
  DAGAR360: 'DAYS360',
  ÅRSDEL: 'YEARFRAC',
  TIDVÄRDE: 'TIMEVALUE',

  // Uppslag och logik
  XLETAUPP: 'XLOOKUP',
  XPASSA: 'XMATCH',
  OMFLERA: 'IFS',
  'VÄLJ.FLERA': 'SWITCH',

  // Ekonomi
  SLUTVÄRDE: 'FV',
  NUVÄRDE: 'PV',
  BETALNING: 'PMT',
  'RÄNTA.DEL': 'IPMT',
  AMORTERING: 'PPMT',
  PERIODER: 'NPER',
  RÄNTA: 'RATE',
  NETTONUVÄRDE: 'NPV',
  'LIN.AVSKRIVNING': 'SLN',
  ÅRSAVSKRIVNING: 'SYD',
  'DEGR.AVSKRIVNING': 'DDB',

  // Information
  ÄRJÄMN: 'ISEVEN',
  ÄRUDDA: 'ISODD',
  ÄRFORMEL: 'ISFORMULA',
  'FEL.TYP': 'ERROR.TYPE',

  // Äldre engelska namn som Excel och LibreOffice fortfarande skriver i filer.
  STDEV: 'STDEV.S',
  STDEVP: 'STDEV.P',
  VAR: 'VAR.S',
  VARP: 'VAR.P',
  MODE: 'MODE.SNGL',
  RANK: 'RANK.EQ',
  PERCENTILE: 'PERCENTILE.INC',
  QUARTILE: 'QUARTILE.INC',
  COVAR: 'COVARIANCE.P',
  FORECAST: 'FORECAST.LINEAR',
  NORMDIST: 'NORM.DIST',
  NORMINV: 'NORM.INV',
  NORMSDIST: 'NORM.S.DIST',
  NORMSINV: 'NORM.S.INV',

  // Tillägg
  DELSUMMA: 'SUBTOTAL',
  JÄMN: 'EVEN',
  UDDA: 'ODD',
  'RUNDA.UPP.MATEMATISKT': 'CEILING.MATH',
  'RUNDA.NER.MATEMATISKT': 'FLOOR.MATH',
  ANTALUNIKA: 'COUNTUNIQUE',
  AVERAGEA: 'AVERAGEA',
  MAXA: 'MAXA',
  MINA: 'MINA',
}

const register = new Map()

for (const grupp of [
  matematik,
  logik,
  text,
  statistik,
  datum,
  uppslag,
  information,
  teknik,
  statistik2,
  text2,
  datum2,
  uppslag2,
  logik2,
  ekonomi,
  information2,
  tillagg,
]) {
  for (const [namn, post] of Object.entries(grupp)) {
    register.set(namn, { min: 0, max: Infinity, ...post, namn })
  }
}

export function kanonisktFunktionsnamn(namn) {
  const stort = String(namn).toUpperCase()
  // hasOwn: namn som CONSTRUCTOR och TOSTRING finns på alla objekt.
  return Object.hasOwn(ALIAS, stort) ? ALIAS[stort] : stort
}

export function hamtaFunktion(namn) {
  return register.get(namn) ?? null
}

export function arKandFunktion(namn) {
  return register.has(namn)
}

export function allaFunktioner() {
  return [...register.keys()].sort((a, b) => a.localeCompare(b, 'sv'))
}
