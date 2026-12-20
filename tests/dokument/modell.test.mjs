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
