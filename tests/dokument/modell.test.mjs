import { test } from 'node:test'
import assert from 'node:assert/strict'
import { skapaModell } from '../../web/dokument/modell.js'

function dok(block, extra = {}) {
  return {
    titel: 'Test',
    version: 1,
    sida: { bredd: 595, hojd: 842, marginal: { topp: 96, botten: 96, vanster: 96, hoger: 96 } },
    stilar: {},
    block,
    sidhuvud: [],
    sidfot: [],
    ...extra,
  }
}

function stycke(text) {
  return { typ: 'stycke', stil: 'Normal', justering: 'vanster', runs: [{ text }] }
}

function lista(...texter) {
  return {
    typ: 'lista',
    ordnad: false,
    punkter: texter.map((text) => ({ niva: 0, runs: [{ text }] })),
  }
}

function textAv(block) {
  if (block.typ === 'lista') {
    return block.punkter.map((punkt) => punkt.runs.map((run) => run.text).join('')).join('|')
  }
  return (block.runs ?? []).map((run) => run.text).join('')
}

test('Backspace i en listpunkt slår ihop texten med föregående punkt', () => {
  const m = skapaModell(dok([lista('Första', 'Andra')]))
  const fokus = m.slåIHopFöregående(0, 1, 0)

  assert.equal(m.data().block[0].punkter.length, 1)
  assert.equal(textAv(m.data().block[0]), 'FörstaAndra')
  assert.deepEqual(fokus, { blockIndex: 0, punktIndex: 0, offset: 6 })
})

test('Backspace i första listpunkten behåller texten i föregående stycke', () => {
  const m = skapaModell(dok([stycke('Inledning'), lista('Första', 'Andra')]))
  const fokus = m.slåIHopFöregående(1, 0, 0)

  assert.equal(m.data().block.length, 2)
  assert.equal(textAv(m.data().block[0]), 'InledningFörsta')
  assert.equal(textAv(m.data().block[1]), 'Andra')
  assert.deepEqual(fokus, { blockIndex: 0, punktIndex: null, offset: 9 })
})

test('raderaUrval över två stycken behåller text före och efter', () => {
  const m = skapaModell(dok([stycke('Första'), stycke('Mitten'), stycke('Tredje')]))
  const fokus = m.raderaUrval([
    { blockIndex: 0, punktIndex: null, start: 3, slut: 6 },
    { blockIndex: 2, punktIndex: null, start: 0, slut: 3 },
  ])

  assert.equal(m.data().block.length, 1)
  assert.equal(textAv(m.data().block[0]), 'Fördje')
  assert.deepEqual(fokus, { blockIndex: 0, punktIndex: null, offset: 3 })
})

test('raderaUrval över flera punkter i samma lista', () => {
  const m = skapaModell(dok([lista('AAA', 'BBB', 'CCC')]))
  const fokus = m.raderaUrval([
    { blockIndex: 0, punktIndex: 0, start: 2, slut: 3 },
    { blockIndex: 0, punktIndex: 2, start: 0, slut: 1 },
  ])

  assert.equal(m.data().block[0].punkter.length, 1)
  assert.equal(textAv(m.data().block[0]), 'AACC')
  assert.deepEqual(fokus, { blockIndex: 0, punktIndex: 0, offset: 2 })
})

test('tabellrader, kolumner, bredd och cellfärg', () => {
  const m = skapaModell(dok([{
    typ: 'tabell',
    rader: [
      [{ block: [stycke('A')] }, { block: [stycke('B')] }],
      [{ block: [stycke('C')] }, { block: [stycke('D')] }],
    ],
  }]))
  m.infogaTabellRad(0, 1, false)
  assert.equal(m.data().block[0].rader.length, 3)
  m.infogaTabellKolumn(0, 0, true)
  assert.equal(m.data().block[0].rader[0].length, 3)
  m.sattTabellkolumnbredd(0, 1, 200)
  assert.equal(m.data().block[0].kolumnbredder[1], 200)
  m.sattCellbakgrund(0, 0, 0, '#fff2cc')
  assert.equal(m.data().block[0].rader[0][0].bakgrund, '#fff2cc')
  m.taBortTabellKolumn(0, 1)
  assert.equal(m.data().block[0].rader[0].length, 2)
  m.taBortTabellRad(0, 0)
  assert.equal(m.data().block[0].rader.length, 2)
})

test('sidhuvud med flera stycken bevaras i modellen', () => {
  const m = skapaModell(dok([stycke('Brödtext')]))
  m.sättHuvudBlock('sidhuvud', [stycke('Första raden'), stycke('Andra raden')])

  const json = m.tillJson()
  assert.equal(json.sidhuvud.length, 2)
  assert.equal(textAv(json.sidhuvud[0]), 'Första raden')
  assert.equal(textAv(json.sidhuvud[1]), 'Andra raden')
})

test('Ersätt alla hittar ord över formatgränser och behåller format utanför träffen', () => {
  const runs = [{ text: 'En blå', fet: true }, { text: 'bärs' }, { text: 'paj 🫐', kursiv: true }]
  const m = skapaModell(dok([{ ...stycke(''), runs }]))
  assert.equal(m.ersättAlla('blåbärspaj', 'tårta'), 1)
  assert.deepEqual(m.data().block[0].runs, [
    { text: 'En tårta', fet: true }, { text: ' 🫐', kursiv: true },
  ])
  m.ångra()
  assert.deepEqual(m.data().block[0].runs, runs)
})

test('Ersätt utan träff förstör inte Gör om och två ersättningar kan ångras var för sig', () => {
  const m = skapaModell(dok([stycke('a')]))
  m.ersättAlla('a', 'b')
  m.ersättAlla('b', 'c')
  m.ångra()
  assert.equal(textAv(m.data().block[0]), 'b')
  assert.equal(m.ersättAlla('x', 'y'), 0)
  assert.equal(m.görOm(), true)
  assert.equal(textAv(m.data().block[0]), 'c')
})

test('Ersättning med valbar skiftlägeskänslighet hanterar specialtecken bokstavligt', () => {
  const m = skapaModell(dok([lista('Å.å.å+', 'Å', '.')], { sidfot: [stycke('Å.')] }))
  assert.equal(m.ersättAlla('å.', '$&', true), 1)
  assert.equal(m.ersättAlla('å.', '$&', false), 2)
  assert.equal(textAv(m.data().block[0]), '$&$&å+|Å|.')
  assert.equal(textAv(m.data().sidfot[0]), '$&')
})

// --- Varv claude-2 ---------------------------------------------------

test('text som klistras över en markering behåller formatering och länkar i resten av stycket', () => {
  const runs = [
    { text: 'Hej ' }, { text: 'fet text', fet: true }, { text: ' och ' },
    { text: 'länk', lank: { href: 'https://example.org/' } }, { text: ' slut.' },
  ]
  const m = skapaModell(dok([{ ...stycke(''), runs }]))
  const fokus = m.infogaText(0, null, 0, 'Tjena', 3)
  assert.deepEqual(fokus, { blockIndex: 0, punktIndex: null, offset: 5 })
  assert.deepEqual(m.data().block[0].runs, [
    { text: 'Tjena ' }, { text: 'fet text', fet: true }, { text: ' och ' },
    { text: 'länk', lank: { href: 'https://example.org/' } }, { text: ' slut.' },
  ])
  m.ångra()
  assert.deepEqual(m.data().block[0].runs, runs)
})

test('flera rader som klistras över en markering i en lista ersätter bara markeringen', () => {
  const m = skapaModell(dok([lista('abcdef', 'sist')]))
  m.infogaText(0, 0, 2, 'X\nY', 4)
  assert.equal(textAv(m.data().block[0]), 'abX|Yef|sist')
})

test('Ångra tar tillbaka en kommentar i stället för att förbruka ett steg utan verkan', () => {
  const m = skapaModell(dok([stycke('a')]))
  m.infogaText(0, null, 1, 'b')
  m.läggTillKommentar('Stämmer det här?')
  assert.equal(m.data().kommentarer.length, 1)
  assert.equal(m.ångra(), true)
  assert.equal((m.data().kommentarer ?? []).length, 0)
  assert.equal(textAv(m.data().block[0]), 'ab')
  assert.equal(m.görOm(), true)
  assert.equal(m.data().kommentarer.length, 1)
})

test('sökningen hittar träffar i tabellceller, sidhuvud och över emoji utan att dela tecken', () => {
  const tabell = { typ: 'tabell', rader: [[{ block: [stycke('cell 🎉 ord')] }, { block: [stycke('ORD')] }]] }
  const m = skapaModell(dok([stycke('ord, Ord och ordning'), tabell], { sidhuvud: [stycke('ord')] }))
  assert.equal([...m.sökträffar('ord', true)].length, 4)
  assert.equal([...m.sökträffar('ord', false)].length, 6)
  assert.equal([...m.sökträffar('🎉', true)].length, 1)
  assert.equal([...m.sökträffar('', true)].length, 0)
  assert.equal(m.ersättAlla('🎉 ', '', true), 1)
  assert.equal(textAv(m.data().block[1].rader[0][0].block[0]), 'cell ord')
})

test('Ersätt alla ger samma text som en vanlig strängersättning, även för överlappande träffar', () => {
  const fall = [
    ['aaaa', 'aa', 'b'], ['aaa', 'aa', ''], ['abcabc', 'bc', 'bcbc'], ['Straße STRASSE', 'ss', 'z'],
    ['é e\u0301 é', 'é', 'e'], ['x.y.z', '.', '..'], ['radbryt\nning', 't\nn', '-'],
  ]
  for (const [text, sök, med] of fall) {
    // Dela texten i tre olika formaterade runs så att träffar korsar gränserna.
    const a = Math.floor(text.length / 3)
    const b = Math.floor((2 * text.length) / 3)
    const runs = [{ text: text.slice(0, a), fet: true }, { text: text.slice(a, b) }, { text: text.slice(b), kursiv: true }]
      .filter((run) => run.text)
    const m = skapaModell(dok([{ ...stycke(''), runs }]))
    m.ersättAlla(sök, med, true)
    assert.equal(textAv(m.data().block[0]), text.replaceAll(sök, med), JSON.stringify([text, sök, med]))
  }
})

test('en enda träff kan ersättas och nästa sökning fortsätter efter den', () => {
  const m = skapaModell(dok([{ ...stycke(''), runs: [{ text: 'ett två ' }, { text: 'ett', fet: true }, { text: ' tre ett' }] }]))
  assert.equal(m.antalTräffar('ett', true), 3)
  const träffar = [...m.sökträffar('ett', true)]
  assert.equal(m.ersättTräff(träffar[1], 'EN LÅNG'), true)
  assert.deepEqual(m.data().block[0].runs, [
    { text: 'ett två ' }, { text: 'EN LÅNG', fet: true }, { text: ' tre ett' },
  ])
  assert.equal(m.antalTräffar('ett', true), 2)
  m.ångra()
  assert.equal(m.antalTräffar('ett', true), 3)
  // En träff som inte längre stämmer med texten ersätts inte.
  m.infogaText(0, null, 0, 'X')
  assert.equal(m.ersättTräff(träffar[1], 'fel'), false)
})

test('statistiken räknar ord, tecken, stycken och lästid för dokument och markering', () => {
  const tabell = { typ: 'tabell', rader: [[{ block: [stycke('fyra fem')] }, { block: [stycke('sex')] }]] }
  const m = skapaModell(dok([
    { typ: 'rubrik', niva: 1, runs: [{ text: 'En rubrik' }] },
    stycke('tre  ord här'),
    stycke(''),
    lista('punkt ett', 'punkt två'),
    tabell,
  ]))
  const allt = m.statistik()
  assert.equal(allt.ord, 12)
  assert.equal(allt.stycken, 6)
  assert.equal(allt.tecken, 'En rubrik'.length + 'tre  ord här'.length + 'punkt ett'.length + 'punkt två'.length + 'fyra fem'.length + 'sex'.length)
  assert.equal(allt.teckenUtanBlanksteg, allt.tecken - 7)
  assert.equal(allt.lästidMinuter, 1)
  const del = m.statistik([{ blockIndex: 1, punktIndex: null, cell: null, start: 0, slut: 8 }])
  assert.deepEqual([del.ord, del.tecken, del.teckenUtanBlanksteg], [2, 8, 6])
  assert.equal(m.ordräkning(), allt.ord)
})

test('emoji och sammansatta tecken räknas som ett tecken var', () => {
  const m = skapaModell(dok([stycke('👨‍👩‍👧 é 🎉')]))
  assert.equal(m.statistik().tecken, 5)
})

// Långa kedjor: vad som än görs ska Ångra leda hela vägen tillbaka och Gör om
// hela vägen fram, utan undantag på vägen.
test('ångra och gör om håller genom långa slumpade kedjor av ändringar', () => {
  for (let frö = 1; frö <= 40; frö++) {
    let tillstånd = frö * 2654435761 % 2 ** 32
    const slump = (max) => {
      tillstånd = (tillstånd * 1664525 + 1013904223) % 2 ** 32
      return Math.floor((tillstånd / 2 ** 32) * max)
    }
    const m = skapaModell(dok([
      { typ: 'rubrik', niva: 1, stil: 'Rubrik 1', justering: 'vanster', runs: [{ text: 'Rubrik' }] },
      { ...stycke(''), runs: [{ text: 'Första ' }, { text: 'feta', fet: true }, { text: ' stycket' }] },
      lista('ett', 'två', 'tre'),
      stycke('Sista stycket'),
    ]))
    const start = JSON.stringify(m.tillJson())
    const längd = (block, punkt) => (m.hämtaRuns(block, punkt, null) ?? []).reduce((n, run) => n + run.text.length, 0)

    for (let steg = 0; steg < 80; steg++) {
      const block = slump(m.data().block.length)
      const typ = m.data().block[block].typ
      const punkt = typ === 'lista' ? slump(m.data().block[block].punkter.length) : null
      const n = längd(block, punkt)
      const a = slump(n + 1)
      const b = a + slump(n - a + 1)
      const val = slump(12)
      if (val === 0) m.infogaText(block, punkt, a, ['x', 'två ord', 'rad\nbryt', '🎉'][slump(4)], b)
      else if (val === 1) m.delaVid(block, punkt, a)
      else if (val === 2) m.slåIHopFöregående(block, punkt, 0)
      else if (val === 3 && b > a) m.formateraUrval([{ blockIndex: block, punktIndex: punkt, cell: null, start: a, slut: b }], { [['fet', 'kursiv', 'understruken'][slump(3)]]: slump(2) === 0 })
      else if (val === 4) m.sättLista(block, ['punkt', 'nummer', 'check', 'ingen'][slump(4)])
      else if (val === 5) m.bytStil(block, ['Normal', 'Rubrik 1', 'Rubrik 2'][slump(3)], punkt)
      else if (val === 6) m.flyttaBlock(block, slump(2) ? 1 : -1)
      else if (val === 7 && m.data().block.length > 2) m.taBortBlock(block)
      else if (val === 8) m.läggTillBlockEfter(block, stycke(`nytt ${steg}`))
      else if (val === 9) m.ersättAlla(['e', 'tt', 'x'][slump(3)], ['E', '', 'yy'][slump(3)])
      else if (val === 10) m.sättJustering(block, ['vanster', 'center', 'hoger'][slump(3)])
      else if (val === 11 && b > a) m.raderaUrval([{ blockIndex: block, punktIndex: punkt, cell: null, start: a, slut: b }])
      assert.ok(m.data().block.length >= 1, `frö ${frö}, steg ${steg}: dokumentet blev tomt`)
      for (const del of m.data().block) {
        if (del.typ === 'lista') assert.ok(del.punkter.length >= 1, `frö ${frö}, steg ${steg}: tom lista`)
      }
    }

    const slut = JSON.stringify(m.tillJson())
    let antal = 0
    while (m.ångra()) antal += 1
    assert.ok(antal <= 100)
    if (antal < 100) assert.equal(JSON.stringify(m.tillJson()), start, `frö ${frö}: ångra når inte början`)
    while (m.görOm()) antal -= 1
    assert.equal(antal, 0, `frö ${frö}: gör om har lika många steg som ångra`)
    assert.equal(JSON.stringify(m.tillJson()), slut, `frö ${frö}: gör om når inte slutet`)
  }
})
