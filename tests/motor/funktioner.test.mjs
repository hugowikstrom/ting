import { test } from 'node:test'
import assert from 'node:assert/strict'
import { skapaBok } from '../../web/ark/motor/bok.js'
import { kanonisera } from '../../web/ark/motor/oversatt.js'
import {
  allaFunktioner,
  arKandFunktion,
  hamtaFunktion,
  kanonisktFunktionsnamn,
} from '../../web/ark/motor/funktioner/index.js'

// Ett litet men brett registerprov: varje grupp får egna kända värden,
// gränsfall och minst ett svenskt alias.

const celler = {
  A1: { v: 1 },
  A2: { v: 2 },
  A3: { v: 3 },
  A4: { v: 4 },
  B1: { v: 10 },
  B2: { v: 20 },
  B3: { v: 30 },
  B4: { v: 40 },
  C1: { v: 'a' },
  C2: { v: 'b' },
  C3: { v: '' },
  C4: { v: 'c' },
  D1: { v: 3 },
  D2: { v: 5 },
  D3: { v: 1 },
  D4: { v: 5 },
  E1: { v: 2 },
  E2: { v: 4 },
  E3: { v: 6 },
  F1: { v: -100 },
  F2: { v: 50 },
  F3: { v: 60 },
}

function utvardera(formel, extra = {}) {
  const b = skapaBok(
    [{
      namn: 'Blad1',
      celler: { ...celler, Z1: { f: formel } },
      rader: 100,
      kolumner: 30,
    }],
    extra,
  )
  return b.varde('Blad1', 'Z1')
}

function tal(formel, extra) {
  const varde = utvardera(formel, extra)
  assert.equal(typeof varde, 'number', `väntade tal från ${formel}, fick ${JSON.stringify(varde)}`)
  return varde
}

function nara(formel, vantad, tolerans = 1e-9, extra) {
  const varde = tal(formel, extra)
  assert.ok(
    Math.abs(varde - vantad) <= tolerans,
    `${formel} gav ${varde}, väntade ${vantad}`,
  )
  return varde
}

function felKod(formel, extra) {
  const varde = utvardera(formel, extra)
  assert.ok(
    varde && typeof varde === 'object' && typeof varde.e === 'string',
    `${formel} skulle ge fel, fick ${JSON.stringify(varde)}`,
  )
  return varde.e
}

test('registret har alla nya funktioner och rimlig aritet', () => {
  const namn = allaFunktioner()
  assert.ok(namn.length >= 190, `registret har bara ${namn.length} funktioner`)

  const nya = [
    'TRUNC', 'MROUND', 'QUOTIENT', 'GCD', 'LCM', 'RADIANS', 'DEGREES',
    'SIN', 'COS', 'TAN', 'ASIN', 'ACOS', 'ATAN', 'ATAN2', 'SINH', 'COSH',
    'TANH', 'FACT', 'COMBIN', 'PERMUT', 'RAND', 'RANDBETWEEN', 'DEC2BIN',
    'DEC2HEX', 'DEC2OCT', 'BIN2DEC', 'HEX2DEC', 'OCT2DEC', 'BITAND',
    'BITOR', 'BITXOR', 'BASE', 'DECIMAL',
    'STDEV.S', 'STDEV.P', 'VAR.S', 'VAR.P', 'LARGE', 'SMALL', 'RANK.EQ',
    'RANK.AVG', 'PERCENTILE.INC', 'PERCENTILE.EXC', 'QUARTILE.INC',
    'QUARTILE.EXC', 'MODE.SNGL', 'GEOMEAN', 'HARMEAN', 'CORREL',
    'COVARIANCE.P', 'COVARIANCE.S', 'SLOPE', 'INTERCEPT', 'FORECAST.LINEAR',
    'NORM.DIST', 'NORM.INV', 'NORM.S.DIST', 'NORM.S.INV',
    'TEXTJOIN', 'CLEAN', 'CHAR', 'CODE', 'UNICHAR', 'UNICODE', 'FIXED',
    'DOLLAR', 'NUMBERVALUE', 'TEXTAFTER', 'TEXTBEFORE', 'VALUETOTEXT',
    'NETWORKDAYS', 'WORKDAY', 'WEEKNUM', 'ISOWEEKNUM', 'DAYS', 'DAYS360',
    'YEARFRAC', 'TIMEVALUE',
    'XLOOKUP', 'XMATCH', 'LOOKUP', 'IFS', 'SWITCH',
    'FV', 'PV', 'PMT', 'IPMT', 'PPMT', 'NPER', 'RATE', 'NPV', 'IRR',
    'SLN', 'SYD', 'DDB',
    'ISEVEN', 'ISODD', 'ISFORMULA', 'ERROR.TYPE',
    'SUMIFS', 'COUNTIFS', 'AVERAGEIFS', 'MINIFS', 'MAXIFS',
  ]
  for (const funktion of nya) {
    assert.ok(arKandFunktion(funktion), `${funktion} saknas i registret`)
    const post = hamtaFunktion(funktion)
    assert.equal(typeof post.min, 'number', `${funktion} saknar min`)
    assert.ok(
      post.max === Infinity || typeof post.max === 'number',
      `${funktion} saknar max`,
    )
    assert.equal(typeof post.fn, 'function', `${funktion} saknar fn`)
  }

  assert.equal(hamtaFunktion('TRUNC').min, 1)
  assert.equal(hamtaFunktion('TRUNC').max, 2)
  assert.equal(hamtaFunktion('SIN').min, 1)
  assert.equal(hamtaFunktion('SIN').max, 1)
  assert.equal(hamtaFunktion('TEXTJOIN').min, 3)
  assert.equal(hamtaFunktion('TEXTJOIN').max, Infinity)
  assert.equal(hamtaFunktion('XLOOKUP').min, 3)
  assert.equal(hamtaFunktion('XLOOKUP').max, 6)
  assert.equal(hamtaFunktion('FV').min, 3)
  assert.equal(hamtaFunktion('FV').max, 5)

  assert.equal(felKod('TRUNC()'), '#VALUE!')
  assert.equal(felKod('TRUNC(1,2,3)'), '#VALUE!')
  assert.equal(felKod('SIN()'), '#VALUE!')
})

test('svenska alias pekar på rätt kanoniskt namn', () => {
  assert.equal(kanonisktFunktionsnamn('summa.omf'), 'SUMIFS')
  assert.equal(kanonisktFunktionsnamn('antal.omf'), 'COUNTIFS')
  assert.equal(kanonisktFunktionsnamn('textkoppla'), 'TEXTJOIN')
  assert.equal(kanonisktFunktionsnamn('xletaupp'), 'XLOOKUP')
  assert.equal(kanonisktFunktionsnamn('omflera'), 'IFS')
  assert.equal(kanonisktFunktionsnamn('nettoarbetsdagar'), 'NETWORKDAYS')
  assert.equal(kanonisktFunktionsnamn('betalning'), 'PMT')
  assert.equal(kanonisktFunktionsnamn('största'), 'LARGE')
  assert.equal(kanonisktFunktionsnamn('slump'), 'RAND')
  assert.equal(kanonisktFunktionsnamn('slump.mellan'), 'RANDBETWEEN')
})

test('teknik: trunkering, kvot, delbarhet och trigonometri', () => {
  assert.equal(tal('TRUNC(8.9)'), 8)
  assert.equal(tal('TRUNC(-8.9)'), -8)
  assert.equal(tal('TRUNC(1234.567,-2)'), 1200)
  assert.equal(tal('MROUND(10,3)'), 9)
  assert.equal(tal('MROUND(-10,-3)'), -9)
  assert.equal(felKod('MROUND(10,-3)'), '#NUM!')
  assert.equal(tal('QUOTIENT(-10,3)'), -3)
  assert.equal(felKod('QUOTIENT(1,0)'), '#DIV/0!')
  assert.equal(tal('GCD(24,36,60)'), 12)
  assert.equal(tal('LCM(4,6,12)'), 12)
  assert.equal(felKod('GCD(-4,6)'), '#NUM!')
  nara('RADIANS(180)', Math.PI)
  nara('DEGREES(PI())', 180)
  nara('SIN(PI()/2)', 1)
  nara('COS(0)', 1)
  nara('TAN(0)', 0)
  nara('ASIN(1)', Math.PI / 2)
  nara('ACOS(1)', 0)
  nara('ATAN(1)', Math.PI / 4)
  nara('ATAN2(1,1)', Math.PI / 4)
  assert.equal(felKod('ASIN(2)'), '#NUM!')
  nara('SINH(0)', 0)
  nara('COSH(0)', 1)
  nara('TANH(0)', 0)
  assert.equal(tal('FACT(5)'), 120)
  assert.equal(felKod('FACT(-1)'), '#NUM!')
  assert.equal(tal('COMBIN(10,3)'), 120)
  assert.equal(tal('PERMUT(10,3)'), 720)
})

test('teknik: talsystem och bitoperationer', () => {
  assert.equal(utvardera('DEC2BIN(9)'), '1001')
  assert.equal(utvardera('DEC2BIN(-1)'), '1111111111')
  assert.equal(tal('BIN2DEC("1111111111")'), -1)
  assert.equal(utvardera('DEC2BIN(5,8)'), '00000101')
  assert.equal(felKod('DEC2BIN(512)'), '#NUM!')
  assert.equal(utvardera('DEC2HEX(-1)'), 'FFFFFFFFFF')
  assert.equal(tal('HEX2DEC("FFFFFFFFFF")'), -1)
  assert.equal(utvardera('DEC2OCT(-1)'), '7777777777')
  assert.equal(tal('OCT2DEC("7777777777")'), -1)
  assert.equal(felKod('BIN2DEC("2")'), '#NUM!')
  assert.equal(tal('BITAND(13,25)'), 9)
  assert.equal(tal('BITOR(13,25)'), 29)
  assert.equal(tal('BITXOR(13,25)'), 20)
  assert.equal(felKod('BITAND(-1,3)'), '#NUM!')
  assert.equal(utvardera('BASE(255,16)'), 'FF')
  assert.equal(utvardera('BASE(5,2,4)'), '0101')
  assert.equal(tal('DECIMAL("FF",16)'), 255)
  assert.equal(felKod('DECIMAL("G",16)'), '#NUM!')
})

test('slumptalen håller sig inom sina gränser', () => {
  const slump = tal('RAND()')
  assert.ok(slump >= 0 && slump < 1)
  assert.equal(tal('RANDBETWEEN(7,7)'), 7)
  const heltal = tal('RANDBETWEEN(1,5)')
  assert.ok(Number.isInteger(heltal) && heltal >= 1 && heltal <= 5)
  assert.equal(felKod('RANDBETWEEN(5,1)'), '#NUM!')
})

test('statistik: spridning och rang', () => {
  nara('STDEV.S(A1:A4)', 1.2909944487358056)
  nara('STDEV.P(A1:A4)', 1.118033988749895)
  nara('VAR.S(A1:A4)', 5 / 3)
  nara('VAR.P(A1:A4)', 1.25)
  nara('STDAV(A1:A4)', 1.2909944487358056)
  nara('VARIANS(A1:A4)', 5 / 3)
  assert.equal(felKod('STDEV.S(A1:A1)'), '#DIV/0!')
  assert.equal(tal('LARGE(D1:D4,2)'), 5)
  assert.equal(tal('SMALL(D1:D4,2)'), 3)
  assert.equal(tal('STÖRSTA(D1:D4,1)'), 5)
  assert.equal(tal('MINSTA(D1:D4,1)'), 1)
  assert.equal(felKod('LARGE(D1:D4,0)'), '#NUM!')
  assert.equal(tal('RANK.EQ(5,D1:D4)'), 1)
  assert.equal(tal('RANK.AVG(5,D1:D4)'), 1.5)
  assert.equal(tal('RANG(5,D1:D4)'), 1)
  assert.equal(felKod('RANK.EQ(9,D1:D4)'), '#N/A')
})

test('statistik: percentiler, kvartiler och lägesmått', () => {
  nara('PERCENTILE.INC(A1:A4,0.5)', 2.5)
  nara('PERCENTILE.EXC(A1:A4,0.5)', 2.5)
  nara('QUARTILE.INC(A1:A4,1)', 1.75)
  nara('QUARTILE.EXC(A1:A4,1)', 1.25)
  nara('PERCENTIL(A1:A4,0.5)', 2.5)
  nara('KVARTIL(A1:A4,2)', 2.5)
  assert.equal(felKod('PERCENTILE.INC(A1:A4,1.5)'), '#NUM!')
  assert.equal(felKod('QUARTILE.EXC(A1:A4,0)'), '#NUM!')
  assert.equal(tal('MODE.SNGL(D1:D4)'), 5)
  assert.equal(felKod('MODE.SNGL(A1:A4)'), '#N/A')
  nara('GEOMEAN(A1:A4)', (1 * 2 * 3 * 4) ** 0.25)
  nara('HARMEAN(A1:A4)', 4 / (1 + 1 / 2 + 1 / 3 + 1 / 4))
  assert.equal(felKod('GEOMEAN(0,1)'), '#NUM!')
})

test('statistik: korrelation och linjär regression', () => {
  nara('CORREL(A1:A3,E1:E3)', 1)
  nara('COVARIANCE.P(A1:A3,E1:E3)', 4 / 3)
  nara('COVARIANCE.S(A1:A3,E1:E3)', 2)
  nara('SLOPE(E1:E3,A1:A3)', 2)
  nara('INTERCEPT(E1:E3,A1:A3)', 0)
  nara('FORECAST.LINEAR(4,E1:E3,A1:A3)', 8)
  assert.equal(felKod('CORREL(A1:A4,E1:E3)'), '#N/A')
})

test('statistik: normalfördelningen', () => {
  nara('NORM.DIST(0,0,1,TRUE)', 0.5)
  nara('NORM.DIST(0,0,1,FALSE)', 1 / Math.sqrt(2 * Math.PI))
  nara('NORM.S.DIST(0,TRUE)', 0.5)
  nara('NORM.S.DIST(1.96,TRUE)', 0.9750021048517795, 1e-6)
  nara('NORM.INV(0.5,10,2)', 10)
  nara('NORM.S.INV(0.975)', 1.959963984540054, 1e-6)
  assert.equal(felKod('NORM.DIST(0,0,0,TRUE)'), '#NUM!')
  assert.equal(felKod('NORM.S.INV(1.5)'), '#NUM!')
})

test('villkorade statistikfunktioner kräver samma form', () => {
  assert.equal(tal('SUMIFS(B1:B4,A1:A4,">2")'), 70)
  assert.equal(tal('SUMMA.OMF(B1:B4,A1:A4,">2")'), 70)
  assert.equal(tal('COUNTIFS(A1:A4,">2")'), 2)
  assert.equal(tal('ANTAL.OMF(A1:A4,">2")'), 2)
  assert.equal(tal('AVERAGEIFS(B1:B4,A1:A4,">2")'), 35)
  assert.equal(tal('MEDEL.OMF(B1:B4,A1:A4,">2")'), 35)
  assert.equal(tal('MINIFS(B1:B4,A1:A4,">1")'), 20)
  assert.equal(tal('MAXIFS(B1:B4,A1:A4,"<4")'), 30)
  assert.equal(tal('MIN.OMF(B1:B4,A1:A4,">1")'), 20)
  assert.equal(tal('MAX.OMF(B1:B4,A1:A4,"<4")'), 30)
  assert.equal(felKod('SUMIFS(B1:B4,A1:A3,">2")'), '#VALUE!')
  assert.equal(felKod('COUNTIFS(A1:A4,B1:B3,">2")'), '#VALUE!')
  assert.equal(felKod('AVERAGEIFS(B1:B4,A1:A4,">99")'), '#DIV/0!')
})

test('text: sammanfogning, rensning och teckenkoder', () => {
  assert.equal(utvardera('TEXTJOIN(", ",TRUE,C1:C4)'), 'a, b, c')
  assert.equal(utvardera('TEXTJOIN("-",FALSE,C1:C4)'), 'a-b--c')
  assert.equal(utvardera('TEXTKOPPLA("-",TRUE,C1:C4)'), 'a-b-c')
  assert.equal(utvardera('CLEAN(CHAR(7)&"rad")'), 'rad')
  assert.equal(utvardera('STÄDA(CHAR(9)&"rad")'), 'rad')
  assert.equal(utvardera('CHAR(65)'), 'A')
  assert.equal(tal('CODE("A")'), 65)
  assert.equal(utvardera('TECKEN(65)'), 'A')
  assert.equal(tal('KOD("A")'), 65)
  assert.equal(utvardera('UNICHAR(8364)'), '€')
  assert.equal(tal('UNICODE("€")'), 8364)
  assert.equal(felKod('CHAR(0)'), '#VALUE!')
  assert.equal(felKod('CODE("")'), '#VALUE!')
})

test('text: talformatering och textdelning', () => {
  assert.equal(utvardera('FIXED(1234.567,1)'), '1,234.6')
  assert.equal(utvardera('FIXED(1234.567,-2)'), '1,200')
  assert.equal(utvardera('FIXED(1234.567,1,TRUE)'), '1234.6')
  assert.equal(utvardera('DOLLAR(1234.567,2)'), '$1,234.57')
  assert.equal(utvardera('DOLLAR(-1234.567,2)'), '($1,234.57)')
  assert.equal(tal('NUMBERVALUE("1.234,56",",",".")'), 1234.56)
  assert.equal(tal('TALVÄRDE("12,5",","," ")'), 12.5)
  assert.equal(utvardera('TEXTAFTER("a-b-c","-",2)'), 'c')
  assert.equal(utvardera('TEXTBEFORE("a-b-c","-",-1)'), 'a-b')
  assert.equal(utvardera('TEXTEFTER("a-b-c","-",2)'), 'c')
  assert.equal(utvardera('TEXTFÖRE("a-b-c","-",2)'), 'a-b')
  assert.equal(felKod('TEXTAFTER("a-b","x")'), '#N/A')
  assert.equal(utvardera('TEXTAFTER("a-b","x",1,0,0,"saknas")'), 'saknas')
  assert.equal(utvardera('VALUETOTEXT(TRUE)'), 'SANT')
  assert.equal(utvardera('VALUETOTEXT("x",1)'), '"x"')
  assert.equal(utvardera('VÄRDETILLTEXT(42)'), '42')
})

test('datum: arbetsdagar, veckor och längder', () => {
  assert.equal(tal('NETWORKDAYS(DATE(2026,11,2),DATE(2026,11,6))'), 5)
  assert.equal(tal('NETTOARBETSDAGAR(DATE(2026,11,2),DATE(2026,11,6))'), 5)
  assert.equal(
    tal('NETWORKDAYS(DATE(2026,11,2),DATE(2026,11,6),DATE(2026,11,4))'),
    4,
  )
  assert.equal(tal('WORKDAY(DATE(2026,11,6),1)-DATE(2026,11,9)'), 0)
  assert.equal(tal('ARBETSDAG(DATE(2026,11,6),1)-DATE(2026,11,9)'), 0)
  assert.equal(tal('WEEKNUM(DATE(2026,1,4),1)'), 2)
  assert.equal(tal('VECKONUMMER(DATE(2026,1,4),1)'), 2)
  assert.equal(tal('ISOWEEKNUM(DATE(2026,1,1))'), 1)
  assert.equal(tal('DAYS(DATE(2026,11,6),DATE(2026,11,2))'), 4)
  assert.equal(tal('DAGAR(DATE(2026,11,6),DATE(2026,11,2))'), 4)
  assert.equal(tal('DAYS360(DATE(2026,1,1),DATE(2026,12,31))'), 360)
  assert.equal(tal('DAGAR360(DATE(2026,1,1),DATE(2026,12,31),SANT)'), 359)
  nara('YEARFRAC(DATE(2026,1,1),DATE(2026,7,1),0)', 0.5)
  nara('ÅRSDEL(DATE(2026,1,1),DATE(2026,7,1),0)', 0.5)
  assert.equal(tal('TIMEVALUE("12:00")'), 0.5)
  nara('TIDVÄRDE("06:30:00")', 6.5 / 24)
  assert.equal(felKod('TIMEVALUE("25:00")'), '#VALUE!')
})

test('uppslag: XLOOKUP, XMATCH och LOOKUP', () => {
  assert.equal(tal('XLOOKUP(2,A1:A4,B1:B4)'), 20)
  assert.equal(tal('XLETAUPP(3,A1:A4,B1:B4)'), 30)
  assert.equal(utvardera('XLOOKUP(9,A1:A4,B1:B4,"nej")'), 'nej')
  assert.equal(felKod('XLOOKUP(9,A1:A4,B1:B4)'), '#N/A')
  assert.equal(tal('XLOOKUP("b*",C1:C4,B1:B4,0,2)'), 20)
  assert.equal(tal('XMATCH(3,A1:A4)'), 3)
  assert.equal(tal('XMATCH(2.5,A1:A4,-1)'), 2)
  assert.equal(tal('XMATCH(2.5,A1:A4,1)'), 3)
  assert.equal(tal('XPASSA(3,A1:A4)'), 3)
  assert.equal(felKod('XMATCH(9,A1:A4)'), '#N/A')
  assert.equal(tal('LOOKUP(2.5,A1:A4,B1:B4)'), 20)
  assert.equal(tal('LOOKUP(9,A1:A4,B1:B4)'), 40)
  assert.equal(felKod('LOOKUP(0,A1:A4,B1:B4)'), '#N/A')
})

test('logik: IFS och SWITCH', () => {
  assert.equal(tal('IFS(FALSE,1,TRUE,2)'), 2)
  assert.equal(tal('OMFLERA(FALSE,1,TRUE,2)'), 2)
  assert.equal(felKod('IFS(FALSE,1)'), '#N/A')
  assert.equal(felKod('IFS(TRUE,1,FALSE)'), '#VALUE!')
  assert.equal(tal('SWITCH("b","a",1,"b",2)'), 2)
  assert.equal(tal('VÄLJ.FLERA("b","a",1,"b",2)'), 2)
  assert.equal(tal('SWITCH("z","a",1,99)'), 99)
  assert.equal(felKod('SWITCH("z","a",1)'), '#N/A')
})

test('ekonomi: nuvärde, betalning och amortering', () => {
  nara('FV(0.05,10,-100)', 1257.789253554884, 1e-6)
  nara('SLUTVÄRDE(0.05,10,-100)', 1257.789253554884, 1e-6)
  nara('PV(0.05,10,-100)', 772.1734929184817, 1e-6)
  nara('NUVÄRDE(0.05,10,-100)', 772.1734929184817, 1e-6)
  nara('PMT(0.05/12,360,200000)', -1073.6432460242795, 1e-6)
  nara('BETALNING(0.05/12,360,200000)', -1073.6432460242795, 1e-6)
  nara('IPMT(0.1/12,1,36,10000)', -83.33333333333334, 1e-9)
  nara('PPMT(0.1/12,1,36,10000)', -239.33853860504246, 1e-9)
  nara('IPMT(0.1/12,1,36,10000)+PPMT(0.1/12,1,36,10000)',
    -322.6718719383758, 1e-6)
  assert.equal(felKod('IPMT(0.1/12,0,36,10000)'), '#NUM!')
  nara('NPER(0.05,-100,1000)', 14.206699082890461, 1e-6)
  nara('PERIODER(0.05,-100,1000)', 14.206699082890461, 1e-6)
  nara('RATE(12,-100,1000)', 0.02922854076913341, 1e-6)
  nara('RÄNTA(12,-100,1000)', 0.02922854076913341, 1e-6)
  assert.equal(felKod('RATE(0,100,100)'), '#NUM!')
})

test('ekonomi: kassaflöde och avskrivning', () => {
  nara('NPV(0.1,100,100,100)', 248.68519909842223, 1e-6)
  nara('NETTONUVÄRDE(0.1,100,100,100)', 248.68519909842223, 1e-6)
  nara('IRR(F1:F3)', 0.06394102980498532, 1e-6)
  assert.equal(felKod('IRR(A1:A4)'), '#NUM!')
  assert.equal(tal('SLN(10000,1000,5)'), 1800)
  assert.equal(tal('LIN.AVSKRIVNING(10000,1000,5)'), 1800)
  assert.equal(tal('SYD(10000,1000,5,1)'), 3000)
  assert.equal(tal('ÅRSAVSKRIVNING(10000,1000,5,1)'), 3000)
  assert.equal(tal('DDB(10000,1000,5,1)'), 4000)
  assert.equal(tal('DEGR.AVSKRIVNING(10000,1000,5,1)'), 4000)
  assert.equal(felKod('SYD(10000,1000,5,6)'), '#NUM!')
  assert.equal(felKod('SLN(10000,1000,0)'), '#DIV/0!')
})

test('information och felkoder', () => {
  assert.equal(utvardera('ISEVEN(4)'), true)
  assert.equal(utvardera('ISODD(3)'), true)
  assert.equal(utvardera('ÄRJÄMN(3)'), false)
  assert.equal(utvardera('ÄRUDDA(4)'), false)
  assert.equal(tal('ERROR.TYPE(1/0)'), 2)
  assert.equal(tal('FEL.TYP(NA())'), 7)
  assert.equal(tal('ERROR.TYPE("x"+1)'), 3)
  assert.equal(felKod('ERROR.TYPE(1)'), '#N/A')
  assert.equal(felKod('ISFORMULA(A1)'), '#N/A')
  assert.equal(felKod('ÄRFORMEL(A1)'), '#N/A')
})

test('fel fortplantas och domängränser hålls', () => {
  assert.equal(felKod('SIN("abc")'), '#VALUE!')
  assert.equal(felKod('GCD(1,2,3,4,"x")'), '#VALUE!')
  assert.equal(felKod('PERCENTILE.EXC(A1:A4,0)'), '#NUM!')
  assert.equal(felKod('BASE(10,37)'), '#NUM!')
  assert.equal(felKod('NORM.INV(0.5,0,0)'), '#NUM!')
})

test('deterministisk klocka påverkar inte de nya funktionerna', () => {
  const klocka = new Date(Date.UTC(2026, 10, 4, 12, 0, 0))
  assert.equal(tal('NETWORKDAYS(DATE(2026,11,2),TODAY())', { klocka }), 3)
})

test('äldre funktionsnamn från Excel- och LibreOffice-filer räknas', () => {
  const celler = { A1: { v: 2 }, A2: { v: 4 }, A3: { v: 4 }, A4: { v: 9 } }
  const b = skapaBok([{ namn: 'B', celler: {
    ...celler,
    B1: { f: '=STDEV(A1:A4)' },
    B2: { f: '=STDEV.S(A1:A4)' },
    B3: { f: '=VAR(A1:A4)-VAR.S(A1:A4)' },
    B4: { f: '=MODE(A1:A4)' },
    B5: { f: '=RANK(9,A1:A4)' },
    B6: { f: '=PERCENTILE(A1:A4,0.5)-QUARTILE(A1:A4,2)' },
    B7: { f: '=STDEVP(A1:A4)-STDEV.P(A1:A4)' },
  }, rader: 10, kolumner: 3 }])
  const resultat = b.omrakna()
  assert.deepEqual(resultat.okandaFunktioner, [])
  assert.equal(b.varde('B', 'B1'), b.varde('B', 'B2'))
  assert.equal(b.varde('B', 'B3'), 0)
  assert.equal(b.varde('B', 'B4'), 4)
  assert.equal(b.varde('B', 'B5'), 1)
  assert.equal(b.varde('B', 'B6'), 0)
  assert.equal(b.varde('B', 'B7'), 0)
})

test('AVRUNDA finns på svenska', () => {
  assert.equal(kanonisera('=AVRUNDA(1,5;0)', { sprak: 'sv' }), 'ROUND(1.5,0)')
  assert.equal(kanonisera('=DELSUMMA(9;A1:A3)', { sprak: 'sv' }), 'SUBTOTAL(9,A1:A3)')
})

test('EVEN, ODD, CEILING.MATH, FLOOR.MATH, DATEDIF och COUNTUNIQUE', () => {
  const f = (formel) => skapaBok([{ namn: 'B', celler: {
    A1: { f: formel }, C1: { v: 'a' }, C2: { v: 'A' }, C3: { v: 'b' }, C4: { v: 1 }, C5: { v: 1 },
  }, rader: 10, kolumner: 5 }]).varde('B', 'A1')
  assert.equal(f('=EVEN(3)+ODD(2)'), 7)
  assert.equal(f('=EVEN(-1)'), -2)
  assert.equal(f('=ODD(-2)'), -3)
  assert.equal(f('=ODD(0)'), 1)
  assert.equal(f('=EVEN(2)+ODD(3)'), 5)
  assert.equal(f('=CEILING.MATH(2.1,1)+FLOOR.MATH(2.9,1)'), 5)
  assert.equal(f('=CEILING.MATH(-2.5)'), -2)
  assert.equal(f('=CEILING.MATH(-2.5,1,1)'), -3)
  assert.equal(f('=FLOOR.MATH(-2.5)'), -3)
  assert.equal(f('=CEILING.MATH(12,5)'), 15)
  assert.equal(f('=DATEDIF(DATE(2020,1,15),DATE(2026,12,20),"y")'), 6)
  assert.equal(f('=DATEDIF(DATE(2020,1,15),DATE(2026,12,20),"m")'), 83)
  assert.equal(f('=DATEDIF(DATE(2020,1,15),DATE(2026,12,20),"d")'), 2531)
  assert.equal(f('=DATEDIF(DATE(2020,1,15),DATE(2026,12,20),"ym")'), 11)
  assert.equal(f('=DATEDIF(DATE(2020,1,15),DATE(2026,12,20),"md")'), 5)
  assert.equal(f('=DATEDIF(DATE(2026,1,31),DATE(2026,3,1),"m")'), 1)
  assert.equal(f('=DATEDIF(DATE(2026,2,1),DATE(2026,1,1),"d")').e, '#NUM!')
  assert.equal(f('=COUNTUNIQUE(C1:C6)'), 3)
  assert.equal(f('=AVERAGEA(C1:C5)'), 0.4)
  assert.equal(f('=MAXA(C1:C5)-MINA(C1:C5)'), 1)
})

test('SUBTOTAL hoppar över filtrerade rader och andra delsummor', () => {
  const blad = {
    namn: 'B',
    celler: {
      A1: { v: 10 }, A2: { v: 20 }, A3: { v: 30 }, A4: { v: 40 },
      A5: { f: '=SUBTOTAL(9,A1:A4)' },
      B1: { f: '=SUBTOTAL(9,A1:A5)' },
      B2: { f: '=SUBTOTAL(109,A1:A4)' },
      B3: { f: '=SUBTOTAL(1,A1:A4)' },
      B4: { f: '=SUBTOTAL(3,A1:A4)' },
      B5: { f: '=SUBTOTAL(4,A1:A4)-SUBTOTAL(5,A1:A4)' },
      B6: { f: '=SUBTOTAL(99,A1:A4)' },
    },
    rader: 10,
    kolumner: 3,
  }
  let b = skapaBok([blad])
  assert.equal(b.varde('B', 'A5'), 100)
  assert.equal(b.varde('B', 'B1'), 100)
  assert.equal(b.varde('B', 'B6').e, '#VALUE!')

  b = skapaBok([{ ...blad, autofilter: { 1: [2] }, doldaRader: [2, 4] }])
  assert.equal(b.varde('B', 'A5'), 80, 'filtrerad rad räknas inte, handdold räknas')
  assert.equal(b.varde('B', 'B2'), 40, '109 hoppar även över handdolda rader')
  assert.equal(b.varde('B', 'B3'), 80 / 3)
  assert.equal(b.varde('B', 'B4'), 3)
  assert.equal(b.varde('B', 'B5'), 30)
})

test('namn som finns på alla objekt blir okända namn, inte kast', () => {
  for (const formel of ['=constructor+1', '=__proto__', '=toString', '=CONSTRUCTOR(1)', '=HASOWNPROPERTY(1)']) {
    const b = skapaBok([{ namn: 'B', celler: { A1: { f: formel } }, rader: 5, kolumner: 2 }])
    b.omrakna()
    assert.equal(b.varde('B', 'A1').e, '#NAME?', formel)
  }
})

test('procent med mellanrum visas som procent, även när mellanrummet är skyddat med bakstreck', async () => {
  const { formateraVarde } = await import('../../web/ark/motor/formatering.js')
  assert.equal(formateraVarde(0.125, '0.00 %', {}).replace(/\s/g, ' '), '12,50 %')
  assert.equal(formateraVarde(0.125, '0.00\\ %', {}).replace(/\s/g, ' '), '12,50 %')
  assert.equal(formateraVarde(1234.5, '#,##0.00 [$kr-41D]', {}).replace(/\s/g, ' '), '1 234,50 kr')
})
