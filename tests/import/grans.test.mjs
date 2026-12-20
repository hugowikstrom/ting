// Gränser som håller en liten men fientlig fil från att låsa eller svälta
// servern. ting är entrådigt: en inläsning som snurrar eller äter minne
// stoppar alla andra samtidigt. Varje prov här bygger en pytteliten fil som
// före rättningen hängde, tog minuter eller tog slut på minnet.
import test from 'node:test'
import assert from 'node:assert/strict'
import { skrivZip } from '../../server/ooxml/zip-skriv.mjs'
import { tolkaXml } from '../../server/ooxml/xml.mjs'
import { lasDocx } from '../../server/docx/las.mjs'
import { lasXlsx } from '../../server/xlsx/las.mjs'
import { lasPptx } from '../../server/pptx/las.mjs'
import { läsOdf } from '../../server/import-odf.mjs'

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'

function zip(poster, val) {
  return skrivZip(Object.entries(poster).map(([namn, data]) => ({ namn, data: Buffer.from(data) })), val)
}

function docx(documentXml, extra = {}) {
  return zip({
    '[Content_Types].xml': '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="xml" ContentType="application/xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    'word/document.xml': documentXml,
    ...extra,
  })
}

test('en orimlig numreringsnivå i en rubrik låser inte inläsningen', () => {
  const styles = `<?xml version="1.0"?><w:styles ${W}><w:style w:styleId="Rubrik1">` +
    '<w:name w:val="heading 1"/></w:style></w:styles>'
  const fil = docx(`<?xml version="1.0"?><w:document ${W}><w:body>` +
    '<w:p><w:pPr><w:pStyle w:val="Rubrik1"/><w:numPr><w:ilvl w:val="1e15"/>' +
    '<w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>Hej</w:t></w:r></w:p>' +
    '</w:body></w:document>', { 'word/styles.xml': styles })
  assert.ok(fil.length < 4096, 'provfilen ska vara liten')
  const start = Date.now()
  const dok = lasDocx(fil, { titel: 'prov' })
  assert.ok(Date.now() - start < 2000, 'inläsningen ska bli klar direkt')
  assert.equal(dok.block[0].nummer, '1.')
})

test('en XML-del med orimligt många element avvisas i stället för att ta slut på minnet', () => {
  assert.throws(() => tolkaXml('<a>' + '<b/>'.repeat(2_000_001) + '</a>'), /för många element/)
  assert.equal(tolkaXml('<a>' + '<b/>'.repeat(1000) + '</a>').barn[0].barn.length, 1000)
})

test('många överlappande kolumnintervall i xlsx expanderas inte obegränsat', () => {
  const cols = '<col min="1" max="16384" hidden="1" width="5"/>'.repeat(5000)
  const fil = zip({
    '[Content_Types].xml': '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
    'xl/workbook.xml': '<?xml version="1.0"?><workbook><sheets><sheet name="Blad1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml': `<?xml version="1.0"?><worksheet><cols>${cols}</cols>` +
      '<sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>a</t></is></c></row></sheetData></worksheet>',
  })
  assert.ok(fil.length < 40_000, 'provfilen ska vara liten')
  const start = Date.now()
  const bok = lasXlsx(fil, { maxCeller: 200000 })
  assert.ok(Date.now() - start < 5000, 'inläsningen ska bli klar fort')
  assert.ok(bok.blad[0].doldaKolumner.length <= 16_384)
})

test('upprepade blanksteg i ODF-text får en samlad budget, inte bara ett tak per nod', () => {
  const stycken = '<text:p><text:s text:c="256"/></text:p>'.repeat(60_000)
  const fil = zip({
    mimetype: 'application/vnd.oasis.opendocument.text',
    'content.xml': `<?xml version="1.0"?><document-content><body><text>${stycken}</text></body></document-content>`,
  }, { odf: true })
  assert.throws(() => läsOdf(fil, 'prov'), /text är för lång|för många stycken/)
})

test('många sldId mot samma bild läser bilden en gång', () => {
  const sldIds = Array.from({ length: 400 }, (_, i) => `<p:sldId id="${256 + i}" r:id="rId1"/>`).join('')
  const fil = zip({
    '[Content_Types].xml': '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
    'ppt/presentation.xml': `<?xml version="1.0"?><p:presentation><p:sldIdLst>${sldIds}</p:sldIdLst>` +
      '<p:sldSz cx="9144000" cy="6858000"/></p:presentation>',
    'ppt/_rels/presentation.xml.rels': '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/></Relationships>',
    'ppt/slides/slide1.xml': '<?xml version="1.0"?><p:sld><p:cSld><p:spTree>' +
      '<p:sp><p:txBody><a:p><a:r><a:t>Hej</a:t></a:r></a:p></p:txBody></p:sp>'.repeat(200) +
      '</p:spTree></p:cSld></p:sld>',
  })
  const start = Date.now()
  const presentation = lasPptx(fil, { titel: 'prov' })
  assert.ok(Date.now() - start < 5000, 'inläsningen ska bli klar fort')
  assert.equal(presentation.slides.length, 1)
})
