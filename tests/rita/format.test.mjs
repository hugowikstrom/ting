import { fästpunkt } from '../../web/rita/lager.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { saneraRitning } from '../../server/rita.mjs'
import { skrivOdg } from '../../server/rita-odg.mjs'
import { läsRitningSvg } from '../../server/rita-format.mjs'
import { läsOdf } from '../../server/import-odf.mjs'
import { lasZip } from '../../server/ooxml/zip.mjs'
import { skrivZip } from '../../server/ooxml/zip-skriv.mjs'

test('ODG behåller redigeringsdata men respekterar externa ändringar av figurerna', async () => {
  const ritning = saneraRitning({ sidor:[{ element:[
    { typ:'form', form:'romb', underlag:true, runs:[{ text:'Åäö & 🎨' }] },
    { typ:'form', form:'ellips', x:400 },
  ] }, {}] })
  const sida = ritning.sidor[0]
  sida.kopplingar = [sida.element.map(el => el.id)]
  const data = await skrivOdg(ritning)
  assert.deepEqual(läsOdf(data,'Prov').sidor, ritning.sidor)
  const filer = lasZip(data)
  filer.set('content.xml', filer.get('content.xml').toString().replace('Åäö','Ändrad'))
  const efter = läsOdf(skrivZip(filer,{ odf:true }), 'Prov').sidor[0]
  assert.equal(efter.element[0].form, 'romb')
  assert.equal(efter.element[0].underlag, true)
  assert.equal(efter.element[0].runs[0].text, 'Ändrad & 🎨')
  assert.deepEqual(efter.kopplingar, [efter.element.map(el => el.id)])
})

test('SVG läser enkla figurer och avvisar aktiva element', () => {
  const läs = s => läsRitningSvg(Buffer.from('<svg viewBox="1 2 300 200">'+s+'</svg>'),'Prov')
  const sida = läs('<rect x="11" y="12" width="50" height="40" style="fill:#ff0000"/>').sidor[0]
  assert.equal(sida.element[0].x, 10)
  assert.equal(sida.element[0].fyllning, '#ff0000')
  assert.throws(() => läs('<script/>'), /enkla figurer/)
})

test('Fästpunkten följer rotationen och okända val ersätts av mitten', () => {
  const form = { typ:'form', x:50, y:20, bredd:100, hojd:40, rotation:90 }
  const [höger, mitten] = saneraRitning({ sidor:[{ element:[
    { ...form, fastpunkt:'hoger' }, { ...form, fastpunkt:'okänd' },
  ] }] }).sidor[0].element
  assert.deepEqual(fästpunkt(höger), { x:100, y:90 })
  assert.deepEqual(fästpunkt(mitten), { x:100, y:40 })
})
