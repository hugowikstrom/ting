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

test('ODG visar roterade linjer och fästpunkter på rätt plats även utan Ritas metadata', async () => {
  const ritning = saneraRitning({ sidor:[{ element:[
    { typ:'form', form:'linje', x:50, y:20, bredd:100, hojd:40, rotation:90, fastpunkt:'hoger' },
    { typ:'form', x:200, y:20, bredd:100, hojd:40, fastpunkt:'topp-vanster' },
  ] }] })
  const sida = ritning.sidor[0]
  sida.kopplingar = [sida.element.map(el => el.id)]
  const xml = lasZip(await skrivOdg(ritning)).get('content.xml').toString()
  assert.match(xml, /<draw:line [^>]+svg:x1="2.64583cm" svg:y1="-0.26458cm" svg:x2="2.64583cm" svg:y2="2.38125cm"/)
  assert.match(xml, /<draw:connector [^>]+svg:x1="2.64583cm" svg:y1="2.38125cm" svg:x2="5.29167cm" svg:y2="0.52917cm"/)
})

test('ODG med externa ändringar bevarar lager, färgövergång, skugga, text och pilspetsar', async () => {
  const fyllning = { typ:'gradient', from:'#ff0000', to:'#0000ff', vinkel:245 }
  const ritning = saneraRitning({ sidor:[{ mellan1:'dolt', mellan2:'last', element:[
    { typ:'form', form:'rektangel', fyllning, skugga:true, lager:'mellan2',
      linje:{ stil:'streckad', pilSlut:true }, runs:[{ text:'Åäö', understruken:true, genomstruken:true }] },
    { typ:'form', lager:'mellan1', fastpunkt:'botten-hoger' },
  ] }] })
  const data = await skrivOdg(ritning)
  assert.deepEqual(läsOdf(data,'Prov').sidor, ritning.sidor)
  assert.equal(ritning.sidor[0].mellan1,'dolt')
  assert.equal(ritning.sidor[0].element[1].fastpunkt,'botten-hoger')
  const filer = lasZip(data)
  assert.match(filer.get('styles.xml').toString(), /draw:angle="295deg"/)
  filer.delete('Rita.json')
  const [bakre, främre] = läsOdf(skrivZip(filer,{ odf:true }), 'Prov').sidor[0].element
  assert.equal(bakre.lager,'mellan1')
  assert.equal(bakre.fastpunkt,'botten-hoger')
  assert.equal(främre.lager,'mellan2')
  assert.deepEqual(främre.fyllning, fyllning)
  assert.equal(främre.skugga, true)
  assert.equal(främre.linje.stil, 'streckad')
  assert.equal(främre.linje.pilSlut, true)
  assert.equal(främre.runs[0].understruken, true)
  assert.equal(främre.runs[0].genomstruken, true)
})
