// Trohet mot förlagan vid pptx-import: styckeindrag, textrutans marginaler,
// teckenavstånd, nedsänkt text, temats brödtextsnitt och pilar på sneda
// kopplingslinjer. Filerna byggs här i koden, inte ur någon riktig
// presentation.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { saneraSlide } from '../../server/presentation.mjs'
import { skrivZip } from '../../server/ooxml/zip-skriv.mjs'
import { lasPptx } from '../../server/pptx/las.mjs'
import { skrivPptx } from '../../server/pptx/skriv.mjs'

const NS = [
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"',
  'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"',
  'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"',
].join(' ')

function tema(brodtext = 'Urbanist') {
  return `<?xml version="1.0" encoding="UTF-8"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Prov">
 <a:themeElements>
  <a:clrScheme name="Prov">
   <a:dk1><a:srgbClr val="202020"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>
   <a:dk2><a:srgbClr val="203020"/></a:dk2><a:lt2><a:srgbClr val="F0F0F0"/></a:lt2>
   <a:accent1><a:srgbClr val="206050"/></a:accent1><a:accent2><a:srgbClr val="E0C0A0"/></a:accent2>
   <a:accent3><a:srgbClr val="808080"/></a:accent3><a:accent4><a:srgbClr val="404040"/></a:accent4>
   <a:accent5><a:srgbClr val="C0C0C0"/></a:accent5><a:accent6><a:srgbClr val="101010"/></a:accent6>
   <a:hlink><a:srgbClr val="0000FF"/></a:hlink><a:folHlink><a:srgbClr val="800080"/></a:folHlink>
  </a:clrScheme>
  <a:fontScheme name="Prov">
   <a:majorFont><a:latin typeface="Rubrikssnitt"/></a:majorFont>
   <a:minorFont><a:latin typeface="${brodtext}"/></a:minorFont>
  </a:fontScheme>
 </a:themeElements>
</a:theme>`
}

function byggPptx(spTree, { brodtext = 'Urbanist', delar = {} } = {}) {
  const poster = [
    {
      namn: 'ppt/presentation.xml',
      data: Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
<p:presentation ${NS}>
 <p:sldIdLst><p:sldId id="256" r:id="rId2"/></p:sldIdLst>
 <p:sldSz cx="12192000" cy="6858000"/>
</p:presentation>`),
    },
    {
      namn: 'ppt/_rels/presentation.xml.rels',
      data: Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
 <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>
 <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/>
</Relationships>`),
    },
    { namn: 'ppt/theme/theme1.xml', data: Buffer.from(tema(brodtext)) },
    {
      namn: 'ppt/slides/slide1.xml',
      data: Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
<p:sld ${NS}><p:cSld><p:spTree>
 <p:nvGrpSpPr><p:cNvPr id="1" name="Shape 1"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
 <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
 ${spTree}
</p:spTree></p:cSld></p:sld>`),
    },
    {
      namn: 'ppt/slides/_rels/slide1.xml.rels',
      data: Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>`),
    },
  ]
  for (const [namn, xml] of Object.entries(delar)) {
    const post = poster.find((p) => p.namn === namn)
    if (post) post.data = Buffer.from(xml)
    else poster.push({ namn, data: Buffer.from(xml) })
  }
  return skrivZip(poster)
}

function bild(presentation) {
  return presentation.slides[0]
}

test('blandade runs i samma stycke behåller sin ordning och sina egenskaper', () => {
  const p = lasPptx(byggPptx(`
 <p:sp><p:nvSpPr><p:cNvPr id="2" name="Rubrik"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
  <p:spPr><a:xfrm><a:off x="914400" y="914400"/><a:ext cx="6096000" cy="914400"/></a:xfrm>
   <a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>
  <p:txBody><a:bodyPr/><a:lstStyle/>
   <a:p>
    <a:r><a:rPr lang="en-US" sz="2800"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:rPr><a:t>Vi bygger, </a:t></a:r>
    <a:r><a:rPr lang="en-US" sz="2800"><a:solidFill><a:srgbClr val="E8CBA8"/></a:solidFill></a:rPr><a:t>tillsammans</a:t></a:r>
   </a:p>
  </p:txBody></p:sp>`), { titel: 'prov' })

  const text = bild(p).element.find((el) => el.typ === 'text')
  assert.deepEqual(text.runs.map((run) => [run.text, run.farg]), [
    ['Vi bygger, ', '#ffffff'],
    ['tillsammans', '#e8cba8'],
  ])
  // Runs i samma <a:p> får ingen radbrytning mellan sig.
  assert.ok(!text.runs.some((run) => run.text.includes('\n')))
})

test('textrutans marginaler läses, med OOXML:s standardvärden när de saknas', () => {
  const p = lasPptx(byggPptx(`
 <p:sp><p:nvSpPr><p:cNvPr id="2" name="Egen"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
  <p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="3000000" cy="400000"/></a:xfrm>
   <a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>
  <p:txBody><a:bodyPr lIns="91425" tIns="91425" rIns="91425" bIns="91425"/><a:lstStyle/>
   <a:p><a:r><a:rPr lang="en-US" sz="1100"/><a:t>Egen marginal</a:t></a:r></a:p>
  </p:txBody></p:sp>
 <p:sp><p:nvSpPr><p:cNvPr id="3" name="Standard"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
  <p:spPr><a:xfrm><a:off x="0" y="600000"/><a:ext cx="3000000" cy="400000"/></a:xfrm>
   <a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>
  <p:txBody><a:bodyPr/><a:lstStyle/>
   <a:p><a:r><a:rPr lang="en-US" sz="1100"/><a:t>Standardmarginal</a:t></a:r></a:p>
  </p:txBody></p:sp>`), { titel: 'prov' })

  const [egen, standard] = bild(p).element
  assert.deepEqual(egen.insats, { vanster: 9.6, topp: 9.6, hoger: 9.6, botten: 9.6 })
  assert.deepEqual(standard.insats, { vanster: 9.6, topp: 4.8, hoger: 9.6, botten: 4.8 })

  // Marginalerna följer med ut igen.
  const igen = lasPptx(skrivPptx(p, new Map()), { titel: 'igen' })
  assert.deepEqual(igen.slides[0].element[0].insats, egen.insats)
})

test('hängande indrag och egen justering per stycke bevaras tur och retur', () => {
  const p = lasPptx(byggPptx(`
 <p:sp><p:nvSpPr><p:cNvPr id="2" name="Lista"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
  <p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="6000000" cy="2000000"/></a:xfrm>
   <a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>
  <p:txBody><a:bodyPr/><a:lstStyle/>
   <a:p><a:pPr marL="457200" indent="-457200" algn="l"/><a:r><a:rPr lang="sv-SE"/><a:t>01 Första punkten</a:t></a:r></a:p>
   <a:p><a:pPr marL="457200" indent="-457200" algn="l"/><a:r><a:rPr lang="sv-SE"/><a:t>02 Andra punkten</a:t></a:r></a:p>
   <a:p><a:pPr algn="ctr"/><a:r><a:rPr lang="sv-SE"/><a:t>Mitten</a:t></a:r></a:p>
  </p:txBody></p:sp>`), { titel: 'prov' })

  const text = bild(p).element[0]
  assert.equal(text.justering, 'vanster')
  assert.equal(text.stycken.length, 3)
  assert.equal(text.stycken[0].marL, 48)
  assert.equal(text.stycken[0].indent, -48)
  assert.equal(text.stycken[0].justering, undefined)
  assert.equal(text.stycken[2].justering, 'center')

  const igen = lasPptx(skrivPptx(p, new Map()), { titel: 'igen' })
  const text2 = igen.slides[0].element[0]
  assert.equal(text2.stycken[1].marL, 48)
  assert.equal(text2.stycken[1].indent, -48)
  assert.equal(text2.stycken[2].justering, 'center')
})

test('en mjuk radbrytning ärver sitt styckes indrag', () => {
  const p = lasPptx(byggPptx(`
 <p:sp><p:nvSpPr><p:cNvPr id="2" name="Lista"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
  <p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="6000000" cy="2000000"/></a:xfrm>
   <a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>
  <p:txBody><a:bodyPr/><a:lstStyle/>
   <a:p><a:pPr marL="457200" indent="-457200"/><a:r><a:rPr lang="sv-SE"/><a:t>Rad ett</a:t></a:r><a:br/><a:r><a:rPr lang="sv-SE"/><a:t>Rad två</a:t></a:r></a:p>
  </p:txBody></p:sp>`), { titel: 'prov' })

  const text = bild(p).element[0]
  assert.equal(text.stycken.length, 2)
  assert.equal(text.stycken[0].indent, -48)
  // Raden efter brytningen hör till samma stycke: samma vänstermarginal,
  // men inget hängande indrag en gång till.
  assert.equal(text.stycken[1].marL, 48)
  assert.equal(text.stycken[1].indent, 0)
})

test('teckenavstånd och nedsänkt text läses och skrivs', () => {
  const p = lasPptx(byggPptx(`
 <p:sp><p:nvSpPr><p:cNvPr id="2" name="Etikett"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
  <p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="4000000" cy="400000"/></a:xfrm>
   <a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>
  <p:txBody><a:bodyPr/><a:lstStyle/>
   <a:p>
    <a:r><a:rPr lang="en-US" sz="1000" spc="300"/><a:t>THE WHY</a:t></a:r>
    <a:r><a:rPr lang="en-US" sz="1000"/><a:t> CO</a:t></a:r>
    <a:r><a:rPr lang="en-US" sz="1000" baseline="-25000"/><a:t>2</a:t></a:r>
   </a:p>
  </p:txBody></p:sp>`), { titel: 'prov' })

  const runs = bild(p).element[0].runs
  assert.equal(runs[0].teckenavstand, 3)
  assert.equal(runs[1].teckenavstand, undefined)
  assert.equal(runs[2].nedsänkt, true)

  const igen = lasPptx(skrivPptx(p, new Map()), { titel: 'igen' })
  const runs2 = igen.slides[0].element[0].runs
  assert.equal(runs2[0].teckenavstand, 3)
  assert.equal(runs2[2].nedsänkt, true)
})

test('temats brödtextsnitt läses ur minorFont', () => {
  const p = lasPptx(byggPptx(`
 <p:sp><p:nvSpPr><p:cNvPr id="2" name="Text"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
  <p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="4000000" cy="400000"/></a:xfrm>
   <a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>
  <p:txBody><a:bodyPr/><a:lstStyle/>
   <a:p><a:r><a:rPr lang="sv-SE"/><a:t>Utan eget snitt</a:t></a:r></a:p>
  </p:txBody></p:sp>`, { brodtext: 'Urbanist' }), { titel: 'prov' })

  assert.equal(p.tema.typsnitt, 'Urbanist')
  assert.equal(bild(p).element[0].runs[0].teckensnitt, 'Urbanist')
})

test('sneda kopplingslinjer med pilspets får rätt riktning och överlever export', () => {
  const p = lasPptx(byggPptx(`
 <p:cxnSp><p:nvCxnSpPr><p:cNvPr id="2" name="Pil"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr>
  <p:spPr><a:xfrm flipV="1"><a:off x="1000000" y="1000000"/><a:ext cx="2000000" cy="1200000"/></a:xfrm>
   <a:prstGeom prst="straightConnector1"><a:avLst/></a:prstGeom>
   <a:ln w="19050"><a:solidFill><a:srgbClr val="206050"/></a:solidFill><a:tailEnd type="triangle"/></a:ln>
  </p:spPr></p:cxnSp>
 <p:cxnSp><p:nvCxnSpPr><p:cNvPr id="3" name="Böjd"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr>
  <p:spPr><a:xfrm><a:off x="4000000" y="1000000"/><a:ext cx="1500000" cy="900000"/></a:xfrm>
   <a:prstGeom prst="bentConnector3"><a:avLst/></a:prstGeom>
   <a:ln w="12700"><a:solidFill><a:srgbClr val="206050"/></a:solidFill><a:headEnd type="arrow"/></a:ln>
  </p:spPr></p:cxnSp>`), { titel: 'prov' })

  const [sned, böjd] = bild(p).element
  assert.equal(sned.form, 'linje')
  assert.equal(sned.linje.pilSlut, true)
  // flipV="1": linjen går från nedre vänstra hörnet upp till högra.
  assert.deepEqual(sned.linje.fran, { x: 0, y: 1 })
  assert.deepEqual(sned.linje.till, { x: 1, y: 0 })

  // En böjd kopplingslinje ritades förut som en rektangel med kant.
  assert.equal(böjd.form, 'linje')
  assert.equal(böjd.linje.pilStart, true)
  assert.deepEqual(böjd.linje.fran, { x: 0, y: 0 })

  const igen = lasPptx(skrivPptx(p, new Map()), { titel: 'igen' })
  const [sned2, böjd2] = igen.slides[0].element
  assert.equal(sned2.linje.pilSlut, true)
  assert.deepEqual(sned2.linje.fran, { x: 0, y: 1 })
  assert.equal(böjd2.linje.pilStart, true)
})

test('layout och bildbakgrund ärvs per nivå och kan skrivas över, även efter sparning och export', () => {
  const delar = {
    'ppt/slides/_rels/slide1.xml.rels': '<Relationships><Relationship Id="l" Type="p/slideLayout" Target="../slideLayouts/l.xml"/><Relationship Id="b" Type="p/image" Target="../media/b.png"/></Relationships>',
    'ppt/media/b.png': 'provbild',
    'ppt/slideLayouts/l.xml': `<p:sldLayout ${NS}><p:sp><p:ph idx="4" type="obj"/>
      <p:txBody><a:bodyPr anchor="ctr"/><a:lstStyle><a:lvl2pPr marL="381000">
      <a:buChar char="•"/><a:defRPr i="1"/></a:lvl2pPr></a:lstStyle></p:txBody></p:sp></p:sldLayout>`,
    'ppt/slideLayouts/_rels/l.xml.rels': '<Relationships><Relationship Id="m" Type="p/slideMaster" Target="../slideMasters/m.xml"/></Relationships>',
    'ppt/slideMasters/m.xml': `<p:sldMaster ${NS}><p:sp><p:ph type="body" idx="1"/>
      <p:spPr><a:xfrm><a:off x="95250" y="0"/><a:ext cx="3810000" cy="952500"/></a:xfrm></p:spPr></p:sp>
      <p:txStyles><p:bodyStyle><a:lvl2pPr indent="-190500"><a:lnSpc><a:spcPct val="125000"/></a:lnSpc>
      <a:defRPr sz="2100" b="1" cap="all"><a:latin typeface="+mj-lt"/></a:defRPr>
      </a:lvl2pPr></p:bodyStyle></p:txStyles></p:sldMaster>`,
  }
  const p = lasPptx(byggPptx(`<p:sp><p:ph idx="4"/><p:spPr/><p:txBody>
    <a:bodyPr><a:normAutofit fontScale="85000" lnSpcReduction="12000"/></a:bodyPr>
    <a:p><a:pPr lvl="1"><a:spcBef><a:spcPts val="625"/></a:spcBef></a:pPr>
    <a:r><a:t>Å</a:t></a:r><a:r><a:rPr cap="small"/><a:t>äö</a:t></a:r></a:p>
    <a:p><a:pPr lvl="1"><a:spcAft><a:spcPct val="50000"/></a:spcAft><a:buAutoNum type="alphaUcPeriod" startAt="3"/></a:pPr>
    <a:r><a:rPr cap="none" b="0"/><a:t>tre</a:t></a:r></a:p>
    <a:p><a:pPr lvl="1"><a:lnSpc><a:spcPts val="1800"/></a:lnSpc><a:buNone/></a:pPr><a:r><a:t>Slut</a:t></a:r></a:p>
    </p:txBody></p:sp><p:pic><a:blip r:embed="b"/><p:spPr><a:prstGeom prst="ellipse"/></p:spPr></p:pic>`, { delar }))
  p.slides = p.slides.map(saneraSlide)
  const igen = lasPptx(skrivPptx(p, new Map(p.bilder.map(b => [b.id, b]))))
  for (const pres of [p, igen]) {
    const [ruta, bild] = pres.slides[0].element
    assert.equal(ruta.x, 10)
    assert.equal(ruta.lodratt, 'mitten')
    assert.deepEqual(ruta.krympning, { skala: 0.85, minskning: 0.12 })
    const [a, b, c] = ruta.stycken
    assert.deepEqual([a.marL, a.indent, a.niva, a.punkt], [40, -20, 1, '•'])
    assert.deepEqual(a.fore, { pt: 6.25 })
    assert.deepEqual(a.radavstand, { andel: 1.25 })
    assert.deepEqual(b.efter, { andel: 0.5 })
    assert.deepEqual([b.numrering, b.start, b.punkt], ['alphaUcPeriod', 3, undefined])
    assert.equal(c.punkt, false)
    assert.deepEqual(c.radavstand, { pt: 18 })
    const [x, y, z] = ruta.runs.filter(r => r.text.trim())
    assert.deepEqual([x.fet, x.kursiv, x.storlek, x.teckensnitt], [true, true, 21, 'Rubrikssnitt'])
    assert.deepEqual([x.versaler, y.versaler, z.versaler, z.fet], ['all', 'small', undefined, undefined])
    assert.equal(bild.bildform, 'ellipse')
  }
})

test('procent med procenttecken, nollmarginaler och mjuka brytningar i en numrerad punkt', () => {
  const p = lasPptx(byggPptx(`<p:sp><p:txBody>
    <a:bodyPr lIns="0" rIns="0" tIns="0" bIns="0"><a:normAutofit fontScale="80%" lnSpcReduction="10%"/></a:bodyPr>
    <a:lstStyle><a:lvl1pPr><a:lnSpc><a:spcPct val="110%"/></a:lnSpc>
      <a:spcBef><a:spcPts val="300"/></a:spcBef><a:spcAft><a:spcPts val="500"/></a:spcAft>
      <a:buAutoNum type="arabicPeriod"/></a:lvl1pPr></a:lstStyle>
    <a:p><a:r><a:t>A</a:t></a:r><a:br/><a:r><a:t>B</a:t></a:r></a:p>
    <a:p><a:r><a:t>C</a:t></a:r></a:p></p:txBody></p:sp>`))
  p.slides = p.slides.map(saneraSlide)
  for (const pres of [p, lasPptx(skrivPptx(p))]) {
    const [ruta] = pres.slides[0].element
    assert.deepEqual(ruta.krympning, { skala: 0.8, minskning: 0.1 })
    assert.deepEqual(ruta.insats, { vanster: 0, topp: 0, hoger: 0, botten: 0 })
    const [a, b, c] = ruta.stycken
    assert.equal(a.radavstand.andel, 1.1)
    assert.deepEqual([a.fore.pt, a.efter, b.fore, b.efter.pt], [3, undefined, undefined, 5])
    assert.equal(b.fortsättning, true)
    assert.equal(c.fortsättning, undefined)
    assert.equal(c.numrering, 'arabicPeriod')
  }
})

test('nästlade grupper, kopplingar och lager vid PPTX-export', () => {
  const p = lasPptx(byggPptx(''))
  const a = crypto.randomUUID()
  const b = crypto.randomUUID()
  const form = { typ: 'form', x: 400, y: 120, bredd: 40, hojd: 80 }
  const ruta = { xPct: 0.25, yPct: 0, breddPct: 0.5, hojdPct: 1 }
  const grupp = { typ: 'grupp', id: b, x: 0, y: 10, bredd: 160, hojd: 100, underlag: true,
    barn: [{ typ: 'grupp', ...ruta, barn: [{ ...form, ...ruta, form: 'ellips' }] }] }
  p.slides = [saneraSlide({ element: [{ ...form, id: a }, grupp], kopplingar: [[a, b]] })]
  const läs = () => lasPptx(skrivPptx(p)).slides[0].element
  const resultat = läs()
  assert.deepEqual(resultat.map(el => el.form), ['linje', 'ellips', 'rektangel'])
  assert.equal(resultat[1].x, 60)
  assert.equal(resultat[1].bredd, 40)
  p.slides[0].underlag = 'dolt'
  assert.deepEqual(läs().map(el => el.form), ['rektangel'])
})

test('redigerbar PPTX-import håller ihop grupper, lager och fästpunkter', () => {
  const p = lasPptx(byggPptx(''))
  const a = crypto.randomUUID()
  const b = crypto.randomUUID()
  const form = { typ: 'form', x: 400, y: 120, bredd: 40, hojd: 80 }
  const ruta = { xPct: 0.25, yPct: 0, breddPct: 0.5, hojdPct: 1 }
  const grupp = { typ: 'grupp', id: b, x: 0, y: 10, bredd: 160, hojd: 100, lager: 'mellan2',
    rotation: 30, barn: [{ typ: 'grupp', ...ruta, barn: [{ ...form, ...ruta, form: 'ellips' }] }] }
  p.slides = [saneraSlide({ element: [{ ...form, id: a, fastpunkt: 'topp-hoger', animering: 'glid' }, grupp],
    mellan2: 'last', kopplingar: [[a, b]] })]
  const bild = saneraSlide(lasPptx(skrivPptx(p), { redigerbar: true }).slides[0])
  assert.equal(bild.element.length, 2)
  const [g, f] = bild.element
  assert.equal(g.barn[0].barn[0].form, 'ellips')
  assert.equal(g.barn[0].xPct, 0.25)
  assert.equal(g.rotation, 30)
  assert.equal(g.lager, 'mellan2')
  assert.equal(bild.mellan2, 'last')
  assert.equal(f.fastpunkt, 'topp-hoger')
  assert.equal(f.animering, 'glid')
  assert.deepEqual(bild.kopplingar, [[f.id, g.id]])
})
