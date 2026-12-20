import { test } from 'node:test'
import assert from 'node:assert/strict'
import { csvFält, byggCsv } from '../../web/projekt/csv.js'

test('fält med citattecken, komma eller radbrytning citeras', () => {
  assert.equal(csvFält('a,b'), '"a,b"')
  assert.equal(csvFält('säg "hej"'), '"säg ""hej"""')
  assert.equal(csvFält('rad1\r\nrad2'), '"rad1\r\nrad2"')
  assert.equal(csvFält('a;b'), '"a;b"')
})

test('text som ett kalkylprogram skulle tolka som formel oskadliggörs', () => {
  for (const farlig of ['=1+1', '+46 70', '-2', '@SUM(A1)', '\t=1', '\r=1']) {
    assert.equal(csvFält(farlig).replace(/^"/, '').startsWith("'"), true, farlig)
  }
  assert.equal(csvFält('Vanlig titel'), 'Vanlig titel')
  assert.equal(csvFält('2026-12-20'), '2026-12-20')
})

test('exporten har rubrikrad, BOM och en rad per uppgift', () => {
  const a = { id: 'a', titel: '=HYPERLINK("x")', typ: 'uppgift', start: '2026-12-01', slut: '2026-12-02', framsteg: 50, status: 'pagar', fas: 'f', tilldelad: [{ namn: 'Åsa Öst' }], beroenden: [] }
  const b = { id: 'b', titel: 'Lansering 🚀', typ: 'milstolpe', start: '2026-12-03', slut: '2026-12-03', framsteg: 0, status: 'ej-paborjad', fas: null, tilldelad: [], beroenden: ['a', 'saknas'] }
  const csv = byggCsv({ faser: [{ id: 'f', namn: 'Planering' }], uppgifter: [a, b] })
  const rader = csv.split('\r\n')
  assert.equal(csv.charCodeAt(0), 0xfeff)
  assert.equal(rader.length, 3)
  assert.match(rader[1], /^"'=HYPERLINK\(""x""\)",Uppgift,Planering,Åsa Öst,2026-12-01,2026-12-02,50%,Pågår,$/)
  assert.match(rader[2], /^Lansering 🚀,Milstolpe,,,2026-12-03,2026-12-03,0%,Ej påbörjad,"'=HYPERLINK/)
})
