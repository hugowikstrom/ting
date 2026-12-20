import { test } from 'node:test'
import assert from 'node:assert/strict'
import { skapaModell } from '../../web/ark/modell.js'

function bok(celler = {}, fler = []) {
  return {
    id: 'test',
    typ: 'ark',
    titel: 'Test',
    version: 1,
    aktivaBlad: 'Data',
    datum1904: false,
    blad: [
      {
        namn: 'Data',
        celler,
        rader: 100,
        kolumner: 10,
        kolumnbredder: {},
        radhojder: {},
        fruset: { rader: 0, kolumner: 0 },
        sammanfogade: [],
      },
      ...fler,
    ],
    format: {},
    namngivna: {},
  }
}

function forsaljning() {
  return {
    A1: { v: 'Region' }, B1: { v: 'Säljare' }, C1: { v: 'Belopp' },
    A2: { v: 'Norr' }, B2: { v: 'Åsa' }, C2: { v: 100 },
    A3: { v: 'Syd' }, B3: { v: 'Örjan' }, C3: { v: 250 },
    A4: { v: 'norr' }, B4: { v: 'Åsa' }, C4: { v: 50 },
    A5: { v: 'Öst' }, B5: { v: 'Ärla' }, C5: { v: 75 },
    A6: { v: 'Syd' }, B6: { v: 'Örjan' }, C6: { v: 25 },
  }
}

test('sammanställning skapar ett nytt blad med en rad per grupp och levande formler', () => {
  const modell = skapaModell(bok(forsaljning()))
  modell.angeUrval('A1')
  const val = modell.sammanstallningsval()
  assert.deepEqual(val.kolumner.map((k) => k.rubrik), ['Region', 'Säljare', 'Belopp'])
  assert.deepEqual(val.omrade.slut, { rad: 6, kol: 3 })

  const resultat = modell.sammanstall({ gruppKol: 1, vardeKol: 3, funktion: 'summa' })
  assert.deepEqual(resultat, { blad: 'Sammanställning', grupper: 3 })
  assert.equal(modell.data.aktivaBlad, 'Sammanställning')
  const v = (ref) => modell.hamtaCell(ref)?.v
  assert.deepEqual(['A1', 'B1'].map(v), ['Region', 'Summa av Belopp'])
  assert.deepEqual(['A2', 'A3', 'A4', 'A5'].map(v), ['Norr', 'Syd', 'Öst', 'Totalt'])
  assert.deepEqual(['B2', 'B3', 'B4', 'B5'].map(v), [150, 275, 75, 500])
  assert.equal(modell.hamtaCell('B2').f, "=SUMIFS('Data'!$C$2:$C$6,'Data'!$A$2:$A$6,A2)")

  // Källan ändras: sammanställningen följer med utan att skapas om.
  modell.bytBlad('Data')
  modell.skriv('C3', '1000')
  modell.bytBlad('Sammanställning')
  assert.deepEqual(['B3', 'B5'].map(v), [1025, 1250])

  // Hela sammanställningen är ett enda ångringssteg.
  assert.equal(modell.angra(), true)
  assert.equal(modell.angra(), true)
  assert.equal(modell.data.blad.length, 1)
})

test('sammanställning räknar antal, medel, störst och minst och ger unika bladnamn', () => {
  const modell = skapaModell(bok(forsaljning()))
  const v = (ref) => modell.hamtaCell(ref)?.v
  const kor = (funktion) => {
    modell.bytBlad('Data')
    modell.angeUrval('A1', 'C6')
    return modell.sammanstall({ gruppKol: 2, vardeKol: 3, funktion })
  }
  assert.equal(kor('antal').blad, 'Sammanställning')
  assert.deepEqual(['A2', 'A3', 'A4'].map(v), ['Åsa', 'Ärla', 'Örjan'], 'svensk bokstavsordning')
  assert.deepEqual(['B1', 'B2', 'B3', 'B4', 'B5'].map(v), ['Antal Säljare', 2, 1, 2, 5])
  assert.equal(kor('medel').blad, 'Sammanställning 2')
  assert.deepEqual(['B2', 'B3', 'B4', 'B5'].map(v), [75, 75, 137.5, 100])
  kor('storst')
  assert.deepEqual(['B2', 'B4', 'B5'].map(v), [100, 250, 250])
  kor('minst')
  assert.deepEqual(['B2', 'B4', 'B5'].map(v), [50, 25, 25])
})

test('sammanställning klarar bladnamn med apostrof och säger ifrån utan tabell', () => {
  const data = bok(forsaljning())
  data.blad[0].namn = "Hugos 'data'"
  data.aktivaBlad = "Hugos 'data'"
  const modell = skapaModell(data)
  modell.angeUrval('B2')
  modell.sammanstall({ gruppKol: 1, vardeKol: 3 })
  assert.equal(modell.hamtaCell('B3').v, 275)

  const tom = skapaModell(bok({ A1: { v: 'Ensam' } }))
  tom.angeUrval('A1')
  assert.equal(tom.sammanstallningsval(), null)
  assert.throws(() => tom.sammanstall({ gruppKol: 1, vardeKol: 1 }), /rubrikrad/)
  const fel = skapaModell(bok(forsaljning()))
  fel.angeUrval('A1')
  assert.throws(() => fel.sammanstall({ gruppKol: 9, vardeKol: 3 }), /Välj kolumner/)
  assert.throws(() => fel.sammanstall({ gruppKol: 1, vardeKol: 3, funktion: 'constructor' }), /Välj kolumner/)
  assert.equal(fel.data.blad.length, 1)
})

test('ta bort dubbletter behåller första förekomsten och flyttar upp raderna', () => {
  const celler = forsaljning()
  celler.A7 = { v: 'NORR' }
  celler.B7 = { v: 'åsa' }
  celler.C7 = { v: 100 }
  celler.A8 = { v: 'Syd' }
  celler.B8 = { v: 'Örjan' }
  celler.C8 = { f: '=C2*2.5', v: 250 }
  celler.E2 = { v: 'utanför' }
  const modell = skapaModell(bok(celler))
  modell.angeUrval('A1', 'C8')
  const resultat = modell.taBortDubbletter({ rubrikrad: true })
  assert.deepEqual(resultat, { borttagna: 2, kvar: 5 })
  const v = (ref) => modell.hamtaCell(ref)?.v
  assert.deepEqual(['A2', 'A3', 'A4', 'A5', 'A6'].map(v), ['Norr', 'Syd', 'norr', 'Öst', 'Syd'])
  assert.deepEqual(['C2', 'C3', 'C4', 'C5', 'C6'].map(v), [100, 250, 50, 75, 25])
  assert.equal(modell.hamtaCell('A7'), null)
  assert.equal(modell.hamtaCell('C8'), null)
  assert.equal(v('E2'), 'utanför', 'celler utanför området rörs inte')
  assert.equal(v('A1'), 'Region')

  assert.deepEqual(modell.taBortDubbletter({ rubrikrad: true }), { borttagna: 0, kvar: 5 })
  assert.equal(modell.angra(), true)
  assert.equal(v('A7'), 'NORR')
  assert.equal(modell.hamtaCell('C8').f, '=C2*2.5')
})

test('ta bort dubbletter flyttar formler rätt och gäller bara markerade kolumner', () => {
  const modell = skapaModell(bok({
    A1: { v: 'a' }, B1: { v: 1 },
    A2: { v: 'a' }, B2: { v: 2 },
    A3: { v: 'b' }, B3: { f: '=B1+10' },
    D1: { v: 5 },
  }))
  modell.angeUrval('A1', 'A3')
  assert.deepEqual(modell.taBortDubbletter(), { borttagna: 1, kvar: 2 })
  assert.equal(modell.hamtaCell('A2').v, 'b')
  assert.equal(modell.hamtaCell('A3'), null)
  assert.equal(modell.hamtaCell('B2').v, 2, 'grannkolumnen står kvar')

  const hel = skapaModell(bok({
    A1: { v: 'x' }, B1: { v: 1 },
    A2: { v: 'x' }, B2: { v: 1 },
    A3: { v: 'y' }, B3: { f: '=B2+10' },
  }))
  hel.angeUrval('A1')
  assert.deepEqual(hel.taBortDubbletter(), { borttagna: 1, kvar: 2 })
  assert.equal(hel.hamtaCell('B2').f, '=B1+10', 'relativa referenser följer med raden')
  assert.equal(hel.hamtaCell('B2').v, 11)
})

test('ta bort dubbletter stoppas av skydd och sammanfogade celler', () => {
  const skyddad = skapaModell(bok({ A1: { v: 1 }, A2: { v: 1 } }))
  skyddad.sattSkydd(true)
  skyddad.angeUrval('A1', 'A2')
  assert.throws(() => skyddad.taBortDubbletter(), /skyddat/)
  assert.equal(skyddad.hamtaCell('A2').v, 1)

  const data = bok({ A1: { v: 1 }, A2: { v: 1 } })
  data.blad[0].sammanfogade = [{ fran: 'A1', till: 'B1' }]
  const sammanfogad = skapaModell(data)
  sammanfogad.angeUrval('A1', 'A2')
  assert.throws(() => sammanfogad.taBortDubbletter(), /sammanfogade/)
})

test('urklipp bär formler och format mellan arbetsböcker och flyttar relativa referenser', () => {
  const kalla = skapaModell(bok({ A1: { v: 2 }, A2: { v: 3 }, B1: { f: '=A1*10' }, B2: { f: '=$A$1+A2' } }))
  kalla.sattStil('A1', { fet: true, bakgrund: '#ffee00', nummerformat: '#,##0.00 kr' })
  kalla.angeUrval('A1', 'B2')
  const urklipp = JSON.parse(JSON.stringify(kalla.kopieraUrklipp('A1', 'B2')))
  assert.deepEqual(urklipp.fran, { rad: 1, kol: 1 })

  const mal = skapaModell(bok({ C3: { v: 'gammalt' } }))
  mal.sattStil('C3', { kursiv: true })
  const matt = mal.klistraUrklipp('C3', urklipp)
  assert.deepEqual(matt, { rader: 2, kolumner: 2 })
  assert.equal(mal.hamtaCell('C3').v, 2)
  assert.deepEqual(mal.data.format[mal.hamtaCell('C3').stil], { fet: true, bakgrund: '#ffee00', nummerformat: '#,##0.00 kr' })
  assert.equal(mal.hamtaCell('D3').f, '=C3*10')
  assert.equal(mal.hamtaCell('D3').v, 20)
  assert.equal(mal.hamtaCell('D4').f, '=$A$1+C4')
  assert.equal(mal.angra(), true)
  assert.equal(mal.hamtaCell('C3').v, 'gammalt')
})

test('urklipp från okänd källa rensas: bara kända fält och rimliga värden klistras in', () => {
  const mal = skapaModell(bok())
  const matt = mal.klistraUrklipp('A1', {
    blad: 'Finns inte',
    fran: { rad: 'x', kol: null },
    stilar: {
      s1: { fet: true, bakgrund: 'url(javascript:1)', farg: '#123456', nummerformat: '0.00', okant: 1, storlek: 9999 },
      __proto__: { fet: true },
    },
    rader: [
      [{ v: 1, stil: 's1', validering: { typ: 'lista', varden: ['x'] }, kommentar: { text: 'hej' } }, { f: 'inte en formel', v: 'text' }],
      [{ v: { e: '#REF!' } }, { v: { hemligt: 1 } }],
      'skräp',
      [null, { v: Number.NaN }],
    ],
  })
  assert.deepEqual(matt, { rader: 4, kolumner: 2 })
  assert.deepEqual(Object.keys(mal.hamtaCell('A1')).sort(), ['stil', 'v'])
  assert.deepEqual(mal.data.format[mal.hamtaCell('A1').stil], { fet: true, farg: '#123456', nummerformat: '0.00' })
  assert.deepEqual(mal.hamtaCell('B1'), { v: 'text' })
  assert.deepEqual(mal.hamtaCell('A2').v, { e: '#REF!' })
  assert.equal(mal.hamtaCell('B2'), null)
  assert.equal(mal.hamtaCell('B4'), null)
  assert.equal(mal.klistraUrklipp('A1', { rader: [] }), null)
  assert.equal(mal.klistraUrklipp('A1', null), null)
  assert.throws(() => mal.klistraUrklipp({ blad: 'Data', rad: 1_048_576, kol: 1 }, { rader: [[{ v: 1 }], [{ v: 2 }]] }), /ryms inte/)
})

test('dataområdet runt en ensam cell är tabellen den står i, inte hela bladet', () => {
  const celler = forsaljning()
  celler.C8 = { f: '=SUM(C2:C6)' }
  celler.G1 = { v: 'annat' }
  const modell = skapaModell(bok(celler))
  modell.angeUrval('B3')
  assert.deepEqual(modell.dataomrade(), { blad: 'Data', start: { rad: 1, kol: 1 }, slut: { rad: 6, kol: 3 } })
  modell.angeUrval('C8')
  assert.deepEqual(modell.dataomrade().start, { rad: 8, kol: 3 })
  modell.angeUrval('E20')
  assert.equal(modell.dataomrade(), null)
  // En markerad hel kolumn krymper till de rader som har innehåll.
  modell.angeUrval('A1', { blad: 'Data', rad: 100, kol: 3 })
  assert.deepEqual(modell.dataomrade().slut, { rad: 8, kol: 3 })
})
