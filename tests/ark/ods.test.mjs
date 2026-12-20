import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { odf } from '../../server/export-format.mjs'
import { skrivZip } from '../../server/ooxml/zip-skriv.mjs'
import { importeraArk, lasArk, listaArk } from '../../server/ark.mjs'

async function katalog(t) {
  const rot = await mkdtemp('var/ods-')
  t.after(() => rm(rot, { recursive: true, force: true }))
  return rot
}

function ods(rad) {
  return skrivZip(new Map([['content.xml', `<document-content><body><spreadsheet>
    <table table:name="Belopp">${rad}</table></spreadsheet></body></document-content>`]]))
}

test('ODS från ting bevarar blad, luckor, datatyper och lokala formler efter omladdning', async t => {
  const rot = await katalog(t)
  const blad = [
    { namn: 'År', celler: { A1: { v: 12 }, B1: { f: '=A1*2', v: 24 }, C9: { v: false } } },
    { namn: 'Åäö 🚀', celler: { D5: { v: 'A  & B\nÅäö 🚀' }, F5: { f: '=SUM(A1:D4)' } } },
  ]
  const bok = await importeraArk(rot, odf({ typ: 'ark', blad }), { titel: 'Mått' })
  const läst = await lasArk(rot, bok.id)
  assert.equal(läst.titel, 'Mått')
  assert.deepEqual(läst.blad.map(({ namn, celler }) => ({ namn, celler })), blad)
})

test('ODS med upprepningar, datum och okänd funktion läser sparat värde', async t => {
  const rot = await katalog(t)
  const fil = ods(`<table-row table:number-rows-repeated="2">
    <table-cell table:number-columns-repeated="2" office:value="0"/>
    <table-cell table:formula="of:=EXEMPEL()" office:value="42"/>
    <table-cell office:date-value="2026-12-20"/>
  </table-row>`)
  const bok = await importeraArk(rot, fil)
  assert.equal(bok.blad[0].celler.B2.v, 0)
  assert.deepEqual(bok.blad[0].celler.C2, { v: 42 })
  assert.equal(bok.blad[0].celler.D1.v, '2026-12-20')
})

test('ODS med för många celler, fel dokumenttyp eller oläsbar formel utan resultat stoppas före lagring', async t => {
  const rot = await katalog(t)
  await assert.rejects(importeraArk(rot, ods('<table-row number-rows-repeated="100000"><table-cell number-columns-repeated="3" value="1"/></table-row>')), /För stort/)
  await assert.rejects(importeraArk(rot, odf({ typ: 'dokument', block: [] })), /kalkylark/)
  await assert.rejects(importeraArk(rot, ods('<table-row><table-cell formula="of:=OKÄND()"/></table-row>')), /formel/)
  assert.equal((await listaArk(rot)).length, 0)
})

test('långt mellanrum klarar tur och retur och för lång text stoppas före lagring', async t => {
  const rot = await katalog(t)
  const text = 'A' + ' '.repeat(257) + 'B'
  const fil = odf({ typ: 'ark', blad: [{ namn: 'Blad', celler: { A1: { v: text } } }] })
  assert.equal((await importeraArk(rot, fil)).blad[0].celler.A1.v, text)
  await assert.rejects(importeraArk(rot, ods('<table-row><table-cell><p>' + 'x'.repeat(32768) +
    '</p></table-cell></table-row>')), /32 767/)
})
