import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { skrivZip } from '../../server/ooxml/zip-skriv.mjs'
import { läsOdf } from '../../server/import-odf.mjs'
import { saneraPresentation } from '../../server/presentation.mjs'
import { saneraRitning } from '../../server/rita.mjs'

const bild = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
const namn = ['office','style','drawing','svg-compatible','text','xsl-fo-compatible','presentation'].map(n =>
  `xmlns:${({drawing:'draw','svg-compatible':'svg','xsl-fo-compatible':'fo'})[n] ?? n}="urn:oasis:names:tc:opendocument:xmlns:${n}:1.0"`).join(' ') + ' xmlns:xlink="http://www.w3.org/1999/xlink"'
const stilar = `<office:document-styles ${namn} office:version="1.3">
<office:styles>
<style:style style:name="Rod" style:family="graphic"><style:graphic-properties draw:fill="solid" draw:fill-color="#dd3322" draw:stroke="solid" svg:stroke-width="0.05cm" svg:stroke-color="#112233"/></style:style>
</office:styles>
<office:automatic-styles><style:page-layout style:name="sid"><style:page-layout-properties fo:page-width="24cm" fo:page-height="18cm" style:print-orientation="landscape"/></style:page-layout></office:automatic-styles>
<office:master-styles><style:master-page style:name="M" style:page-layout-name="sid"/></office:master-styles></office:document-styles>`
function paket(typ, extra = '') {
  const mime = 'application/vnd.oasis.opendocument.' + (typ === 'drawing' ? 'graphics' : typ)
  const innehåll = `<office:document-content ${namn} office:version="1.3">
  <office:automatic-styles>
  <style:style style:name="G" style:family="graphic" style:parent-style-name="Rod"><style:graphic-properties draw:textarea-vertical-align="middle"/></style:style>
  <style:style style:name="P" style:family="paragraph"><style:paragraph-properties fo:text-align="center"/><style:text-properties fo:font-size="16pt"/></style:style>
  <style:style style:name="T" style:family="text"><style:text-properties fo:font-weight="bold" fo:color="#112288"/></style:style>
  </office:automatic-styles>
  <office:body><office:${typ}>
  <draw:page draw:name="A" draw:master-page-name="M">
    <draw:rect draw:style-name="G" svg:x="2.54cm" svg:y="1cm" svg:width="10cm" svg:height="3cm">
      <text:p text:style-name="P">Hej <text:span text:style-name="T">Ön</text:span> 🌿</text:p>
    </draw:rect>
    <draw:g><draw:ellipse draw:style-name="G" svg:x="2cm" svg:y="5cm" svg:width="3cm" svg:height="2cm"/>
    <draw:line draw:style-name="G" svg:x1="2cm" svg:x2="6cm" svg:y1="10cm" svg:y2="8cm"/></draw:g>
    <draw:frame svg:x="10cm" svg:y="5cm" svg:width="4cm" svg:height="4cm"><draw:image xlink:href="Pictures/b.png" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/></draw:frame>
    ${extra}
  </draw:page>
  <draw:page draw:name="B" draw:master-page-name="M"><draw:frame svg:x="1cm" svg:y="1cm" svg:width="6cm" svg:height="3cm"><draw:text-box><text:p>Å<text:s text:c="3"/>ä<text:line-break/>ö</text:p></draw:text-box></draw:frame></draw:page>
  </office:${typ}></office:body></office:document-content>`
  const filer = new Map([['mimetype',mime],['content.xml',innehåll],['styles.xml',stilar],['Pictures/b.png',bild]])
  filer.set('META-INF/manifest.xml', `<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3">
    <manifest:file-entry manifest:full-path="/" manifest:media-type="${mime}"/>
    <manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>
    <manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>
    <manifest:file-entry manifest:full-path="Pictures/b.png" manifest:media-type="image/png"/></manifest:manifest>`)
  return skrivZip(filer, { odf: true })
}

// TING_TEST_LO=1 node --test tests/import/odf-grafik.test.mjs gör om
// samma kontroller efter att Impress respektive Draw har sparat om filen.
for (const [ändelse,typ] of [['odp','presentation'],['odg','drawing']]) {
  for (const lo of process.env.TING_TEST_LO ? [false,true] : [false]) {
    test(ändelse + ' bevarar sidor, mått, stil, grupp och inbäddad bild' + (lo ? ' från LibreOffice' : ''), t => {
      let data = paket(typ)
      if (lo) {
        const dir = mkdtempSync('tests/import/lo-')
        t.after(() => rmSync(dir, { recursive:true, force:true }))
        writeFileSync(dir+'/prov.'+ändelse, data)
        execFileSync('libreoffice', ['-env:UserInstallation='+pathToFileURL(dir+'/profil'), '--headless','--convert-to',ändelse,'--outdir',dir+'/ut',dir+'/prov.'+ändelse])
        data = readFileSync(dir+'/ut/prov.'+ändelse)
      }
      const fil = läsOdf(data, 'Ö')
      assert.equal(fil.typ, typ === 'drawing' ? 'ritning' : 'presentation')
      assert.equal(fil.bilder.length, 1)
      assert.ok(fil.bilder[0].data.equals(bild))
      const ren = typ === 'drawing' ? saneraRitning(fil) : saneraPresentation(fil)
      const sidor = ren.sidor ?? ren.slides
      assert.equal(sidor.length, 2)
      assert.ok(Math.abs(ren.storlek.bredd/ren.storlek.hojd - 4/3) < 0.001)
      const [ruta, grupp] = sidor[0].element
      assert.ok(Math.abs(ruta.x - 96) < 0.1)
      assert.equal(ruta.fyllning, '#dd3322')
      assert.equal(ruta.linje.farg, '#112233')
      assert.equal(ruta.runs.map(r => r.text).join(''), 'Hej Ön 🌿')
      assert.equal(ruta.runs[1].fet, true)
      assert.equal(ruta.runs[1].farg, '#112288')
      assert.equal(ruta.runs[1].storlek, 16)
      assert.equal(ruta.justering, 'center')
      assert.equal(grupp.barn[0].form, 'ellips')
      assert.ok(grupp.barn[1].linje.fran.y > grupp.barn[1].linje.till.y)
      assert.equal(sidor[1].element[0].runs.map(r => r.text).join(''), 'Å   ä\nö')
    })
  }
}

test('Draws relativa Bézierkurva följer rutan och behåller båda ändarna', () => {
  const kurva = '<draw:path draw:style-name="G" svg:x="1cm" svg:y="2cm" svg:width="4cm" svg:height="3cm" svg:viewBox="0 0 400 300" svg:d="m0 300c0-300 400-300 400 0"/>'
  const fil = läsOdf(paket('drawing', kurva), 'Kurva')
  const streck = saneraRitning(fil).sidor[0].element.at(-1)
  assert.equal(streck.typ, 'frihand')
  assert.deepEqual(streck.punkter[0], { x: 0, y: 1 })
  assert.deepEqual(streck.punkter.at(-1), { x: 1, y: 1 })
  assert.ok(streck.punkter.some(p => p.x === 0.5 && p.y === 0.25))
})

test('Anteckningar, listor och roterad text skiljs från bilder och externa länkar', () => {
  const extra = `<draw:frame svg:width="1in" svg:height="0.5in" draw:transform="rotate (-1.570796327) translate (1in 1in)">
    <draw:text-box><text:list><text:list-item><text:p>Åland</text:p></text:list-item></text:list></draw:text-box>
  </draw:frame>
  <draw:frame><draw:image xlink:href="https://example.org/b.png"/></draw:frame>
  <presentation:notes><draw:frame presentation:class="notes"><draw:text-box><text:p>Bara talaren</text:p></draw:text-box></draw:frame></presentation:notes>`
  const fil = läsOdf(paket('presentation', extra), 'Ö')
  assert.equal(fil.bilder.length, 1)
  const sida = saneraPresentation(fil).slides[0]
  assert.equal(sida.anteckningar, 'Bara talaren')
  const ruta = sida.element.at(-1)
  assert.equal(ruta.runs[0].text, 'Åland')
  assert.equal(ruta.stycken[0].punkt, '•')
  assert.equal(ruta.rotation, 90)
  assert.equal(ruta.x, 24)
  assert.equal(ruta.y, 120)
})
