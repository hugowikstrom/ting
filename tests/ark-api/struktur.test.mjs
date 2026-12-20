import test from 'node:test'
import assert from 'node:assert/strict'
import { tomArbetsbok, saneraArbetsbok } from '../../server/ark.mjs'
import { skapaModell } from '../../web/ark/modell.js'
import { förenaBöcker } from '../../web/ark/struktur.js'

function böcker() {
  const bas = tomArbetsbok()
  bas.blad[0].celler = { A2: { v: 10 }, B2: { f: '=A2*2', v: 20 } }
  return [bas, skapaModell(bas), skapaModell(bas)]
}

test('infogning på två axlar flyttar även formler och nya celler', () => {
  const [bas, a, b] = böcker()
  a.infogaRader(2)
  a.skriv('A2', 'ny')
  b.infogaKolumner(1)
  b.skriv('B2', '25')
  const annan = saneraArbetsbok(b.data, bas)
  const { bok } = förenaBöcker(bas, a.data, annan)
  const { celler } = bok.blad[0]
  assert.equal(celler.B2.v, 'ny')
  assert.equal(celler.B3.v, 25)
  assert.equal(celler.C3.f, '=B3*2')
  assert.equal(celler.C3.v, 50)
  assert.equal(bok.blad[0].skift.length, 2)
  assert.equal(annan.blad[0].skift.length, 1)
})

test('båda nya raderna bevaras vid infogning på samma rad', () => {
  const [bas, a, b] = böcker()
  for (const [m, text] of [[a, 'lokal'], [b, 'annan']]) {
    m.infogaRader(2)
    m.skriv('A2', text)
  }
  const { bok } = förenaBöcker(bas, a.data, b.data)
  assert.deepEqual(['A2', 'A3', 'A4'].map(k => bok.blad[0].celler[k].v), ['annan', 'lokal', 10])
})

test('radering kolliderar med ändrat värde men kan kombineras med infogning utanför', () => {
  const [bas, a, b] = böcker()
  a.taBortRader(2)
  b.infogaRader(1)
  assert.deepEqual(förenaBöcker(bas, a.data, b.data).bok.blad[0].celler, {})
  b.skriv('A3', 'ändrat')
  for (const [x, y] of [[a,b], [b,a]]) assert.match(förenaBöcker(bas, x.data, y.data).konflikt, /A3/)
  assert.equal(b.data.blad[0].celler.A3.v, 'ändrat')
})

test('byte av namn och nytt blad bevarar ändringar och lokalt bladval', () => {
  const [bas, a, b] = böcker()
  a.skriv('A2', '23')
  a.nyttBlad('Lokal')
  b.dopOmBlad('Blad1', 'Vår 🌿')
  const { bok } = förenaBöcker(bas, a.data, saneraArbetsbok(b.data, bas))
  assert.equal(bok.aktivaBlad, 'Lokal')
  assert.equal(bok.blad[0].namn, 'Vår 🌿')
  assert.equal(bok.blad[0].celler.B2.v, 46)
})

test('referenser i ett nytt blad följer infogningar även när det nya bladet kommer från servern', () => {
  const [bas, a, b] = böcker()
  a.infogaRader(1)
  b.nyttBlad('Kostnad')
  b.skriv('A1', '=Blad1!A2')
  for (const [x, y] of [[a,b], [b,a]]) {
    const { bok } = förenaBöcker(bas, x.data, y.data)
    assert.equal(bok.blad[1].celler.A1.f, '=Blad1!A3')
    assert.equal(bok.blad[1].celler.A1.v, 10)
  }
})

test('ett accepterat nätanrop med förlorat svar ger inte dubbla rader vid försök två', () => {
  const [bas, a] = böcker()
  a.infogaRader(2)
  a.skriv('A2', 'ny rad')
  const annan = saneraArbetsbok(a.data, bas)
  a.skriv('A1', 'senare')
  const { bok } = förenaBöcker(bas, a.data, annan)
  assert.equal(bok.blad[0].skift.length, 1)
  assert.equal(bok.blad[0].celler.A1.v, 'senare')
  assert.equal(bok.blad[0].celler.A3.v, 10)
})

test('eget bladval följer en annan fliks namnbyte på det valda bladet', () => {
  const [, a] = böcker()
  a.nyttBlad('Nästa')
  const b = skapaModell(a.data)
  b.dopOmBlad('Nästa', 'Senare')
  b.bytBlad('Blad1')
  a.taEmotBok(b.data)
  assert.equal(a.data.aktivaBlad, 'Senare')
})
