import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  escapaText,
  escapaAttribut,
  kontrolleraNamn,
  element,
  sjalvstangande,
  deklaration,
  dokument,
} from '../../server/ooxml/skriv-xml.mjs'

test('text escapas och behåller unicode', () => {
  assert.equal(escapaText('Hej & <värld>'), 'Hej &amp; &lt;värld&gt;')
  assert.equal(escapaText('ÅÄÖ åäö'), 'ÅÄÖ åäö')
  assert.equal(escapaText(42), '42')
})

test('ogiltiga XML-tecken tas bort men tab och radbrytning finns kvar', () => {
  const inmatning = `a\u0000b\u0001c\t\n\r`
  assert.equal(escapaText(inmatning), 'abc\t\n\r')
})

test('enstaka surrogattecken tas bort', () => {
  assert.equal(escapaText('a\uD800b'), 'ab')
  assert.equal(escapaText('a\uDC00b'), 'ab')
})

test('attribut escapas med citattecken och teckenreferenser', () => {
  assert.equal(
    escapaAttribut('a"b&c<d>e\tf\ng\rh'),
    'a&quot;b&amp;c&lt;d&gt;e&#9;f&#10;g&#13;h',
  )
})

test('ogiltiga elementnamn avvisas', () => {
  for (const namn of ['', ' ', 'w p', '1abc', 'a:b:c', 'a<', 'a"b', '<w:p']) {
    assert.throws(() => kontrolleraNamn(namn), TypeError, namn)
  }
  assert.equal(kontrolleraNamn('w:p'), 'w:p')
  assert.equal(kontrolleraNamn('xmlns:r'), 'xmlns:r')
  assert.equal(kontrolleraNamn('_x'), '_x')
})

test('element byggs med attribut och innehåll', () => {
  assert.equal(
    element('w:p', { 'w:val': 'x&y' }, escapaText('Hej')),
    '<w:p w:val="x&amp;y">Hej</w:p>',
  )
  assert.equal(element('w:r', null, [element('w:t', {}, 'a'), element('w:t', {}, 'b')]),
    '<w:r><w:t>a</w:t><w:t>b</w:t></w:r>')
  assert.equal(element('w:p'), '<w:p></w:p>')
})

test('null-attribut hoppas över', () => {
  assert.equal(element('a', { x: 1, y: null, z: undefined }), '<a x="1"></a>')
})

test('felaktiga attributvärden avvisas', () => {
  assert.throws(() => element('a', { x: true }), TypeError)
  assert.throws(() => element('a', { x: {} }), TypeError)
  assert.throws(() => element('a', ['x']), TypeError)
})

test('självstängande element och deklaration', () => {
  assert.equal(sjalvstangande('w:br'), '<w:br/>')
  assert.equal(sjalvstangande('w:br', { 'w:type': 'page' }), '<w:br w:type="page"/>')
  assert.match(deklaration(), /^<\?xml version="1\.0" encoding="UTF-8"/)
})

test('dokument kräver rotnod', () => {
  assert.throws(() => dokument(''), TypeError)
  assert.equal(dokument('<a/>'), `${deklaration()}\r\n<a/>`)
})
