import { htmlTillText } from './mail-text.mjs'
import { skrivZip } from './ooxml/zip-skriv.mjs'

const xml = värde => String(värde ?? '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '')
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const text = el => (el.runs ?? []).map(r => r.text).join('')
const stycke = värde => '<text:p>' + xml(värde).replaceAll('\n', '<text:line-break/>')
  .replace(/ {2,}/g, s => `<text:s text:c="${s.length}"/>`) + '</text:p>'

function dokument(block) {
  return block.map(b => {
    if (b.typ === 'tabell') {
      return '<table:table><table:table-column table:number-columns-repeated="' +
        Math.max(1, ...b.rader.map(r => r.length)) + '"/>' + b.rader.map(rad =>
          '<table:table-row>' + rad.map(c => '<table:table-cell>' + dokument(c.block ?? []) +
          '</table:table-cell>').join('') + '</table:table-row>').join('') + '</table:table>'
    }
    return stycke(text(b) || b.text)
  }).join('')
}

function cell(c) {
  const typ = typeof c.v === 'number' ? `float" office:value="${c.v}` :
    typeof c.v === 'boolean' ? `boolean" office:boolean-value="${c.v}` : 'string'
  // Enkel A1-referens i OpenFormula. Behåll annars det beräknade värdet.
  const formel = /^=[A-Z0-9+*/().: -]+$/i.test(c.f) ?
    ' table:formula="of:' + xml(c.f.replace(/\b[A-Z]+\d+(?::[A-Z]+\d+)?\b/gi, a => '[.' + a.replace(':', ':.') + ']')) + '"' : ''
  return `<table:table-cell office:value-type="${typ}"${formel}>${stycke(c.v)}</table:table-cell>`
}

function blad(b) {
  const rader = new Map()
  for (const [adress, värde] of Object.entries(b.celler)) {
    const [, bokstäver, rad] = /^([A-Z]+)(\d+)$/.exec(adress) ?? []
    if (!rad) continue
    const kol = [...bokstäver].reduce((n, c) => 26 * n + c.charCodeAt(0) - 64, 0)
    if (!rader.has(+rad)) rader.set(+rad, new Map())
    rader.get(+rad).set(kol, värde)
  }
  let ut = `<table:table table:name="${xml(b.namn)}">`
  let förra = 0
  for (const [rad, celler] of [...rader].sort(([a],[b]) => a-b)) {
    if (rad > förra+1) ut += `<table:table-row table:number-rows-repeated="${rad-förra-1}"><table:table-cell/></table:table-row>`
    förra = rad
    ut += '<table:table-row>'
    let sist = 0
    for (const [kol, c] of [...celler].sort(([a],[b]) => a-b)) {
      if (kol > sist+1) ut += `<table:table-cell table:number-columns-repeated="${kol-sist-1}"/>`
      sist = kol
      ut += cell(c)
    }
    ut += '</table:table-row>'
  }
  return ut + '</table:table>'
}

function bildspel(slides) {
  return slides.map((s, i) => `<draw:page draw:name="Bild ${i+1}" draw:master-page-name="Standard">` +
    s.element.map(e => `<draw:frame svg:x="${e.x/40}cm" svg:y="${e.y/40}cm" svg:width="${e.bredd/40}cm" svg:height="${e.hojd/40}cm"><draw:text-box>${stycke(text(e) || e.text)}</draw:text-box></draw:frame>`).join('') +
    '</draw:page>').join('')
}

export function odf(post) {
  const typ = { dokument: 'text', ark: 'spreadsheet', presentation: 'presentation' }[post.typ]
  const innehåll = typ === 'text' ? dokument(post.block) : typ === 'spreadsheet' ?
    post.blad.map(blad).join('') : bildspel(post.slides)
  const mime = 'application/vnd.oasis.opendocument.' + typ
  const namn = ['office', 'text', 'table', 'drawing', 'svg-compatible', 'of'].map(n =>
    `xmlns:${({ drawing:'draw', 'svg-compatible':'svg' })[n] ?? n}="urn:oasis:names:tc:opendocument:xmlns:${n}:${n === 'of' ? '1.2' : '1.0'}"`).join(' ')
  return skrivZip(new Map([
    ['mimetype', mime],
    ['content.xml', `<office:document-content ${namn} office:version="1.3"><office:body><office:${typ}>${innehåll}</office:${typ}></office:body></office:document-content>`],
    ['META-INF/manifest.xml', `<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3"><manifest:file-entry manifest:full-path="/" manifest:media-type="${mime}"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/></manifest:manifest>`],
  ]), { odf: true })
}

async function figur(e, driv) {
  const { bredd:w, hojd:h } = e
  let ut = `<g transform="translate(${e.x} ${e.y}) rotate(${e.rotation} ${w/2} ${h/2})">`
  if (e.typ === 'grupp') {
    for (const b of e.barn) ut += await figur({ ...b, x:b.xPct*w, y:b.yPct*h, bredd:b.breddPct*w, hojd:b.hojdPct*h }, driv)
  } else if (e.typ === 'bild') {
    const bild = await driv.läsInnehåll(e.fil).catch(() => null)
    if (bild && /^image\/(png|jpeg|gif|webp)$/.test(bild.post.mime)) {
      ut += `<image width="${w}" height="${h}" href="data:${bild.post.mime};base64,${bild.data.toString('base64')}"/>`
    } else ut += `<text y="20">${xml(e.text || 'Bild saknas')}</text>`
  } else if (e.linje) {
    ut += `<g stroke="${xml(e.linje.farg)}" stroke-width="${e.linje.bredd}" fill="${xml(e.fyllning?.from ?? e.fyllning ?? 'none')}">`
    if (e.typ === 'frihand') ut += `<polyline points="${e.punkter.map(p => p.x*w+','+p.y*h).join(' ')}"/>`
    else if (e.form === 'ellips') ut += `<ellipse cx="${w/2}" cy="${h/2}" rx="${w/2}" ry="${h/2}"/>`
    else if (e.form === 'triangel') ut += `<polygon points="${w/2},0 0,${h} ${w},${h}"/>`
    else if (['linje','pil'].includes(e.form)) ut += `<line x2="${w}" y2="${h}"/>`
    else ut += `<rect width="${w}" height="${h}" rx="${e.form === 'rundad-rektangel' ? 12 : 0}"/>`
    ut += '</g>'
  }
  if (text(e)) ut += `<text y="${e.runs[0].storlek || 16}">${e.runs.map(r =>
    `<tspan font-size="${r.storlek || 16}" fill="${xml(r.farg || '#000')}">${xml(r.text)}</tspan>`).join('')}</text>`
  return ut + '</g>'
}

export async function svg(sida, storlek, driv) {
  let ut = `<svg xmlns="http://www.w3.org/2000/svg" width="${storlek.bredd}" height="${storlek.hojd}"><rect width="100%" height="100%" fill="${xml(sida.bakgrund)}"/>`
  for (const el of sida.element) ut += await figur(el, driv)
  return ut + '</svg>'
}

function koda(text) {
  return String(text ?? '').match(/.{1,11}/gsu)?.map(s => '=?UTF-8?B?' + Buffer.from(s).toString('base64') + '?=').join('\r\n ') ?? ''
}
const adress = p => /^[^\s<>@]+@[^\s<>@]+$/.test(p?.epost) ? p.epost : 'okand@ting.invalid'
const person = p => koda(p?.namn) + ' <' + adress(p) + '>'
const kodad = bytes => bytes.toString('base64').replace(/.{76}/g, '$&\r\n')

// 4 tecken per tre byte, med CRLF efter varje full rad.
function kodadLängd(byte) {
  const tecken = Math.ceil(byte / 3) * 4
  return tecken + Math.floor(tecken / 76) * 2
}

function brevtext(html) {
  return htmlTillText(html.replace(/<br\b[^>]*>|<\/(?:div|p|li|blockquote|h[1-6])>/gi, '\n')
    .replace(/<[^<>]*>/g, '')).trim().replace(/\r?\n/g, '\r\n')
}

export async function brev(b, driv, kvar = Infinity, { eml = false } = {}) {
  const datum = new Date(b.datum || b.skapad)
  const gräns = 'ting-' + b.id
  // En vidarebefordran har också svarTill, men börjar en egen tråd.
  const förälder = b.trad && b.trad !== b.id && b.svarTill
  const referenser = [...new Set([b.trad, förälder].filter(id => id && id !== b.id))]
    .map(id => '<' + id + '@ting.invalid>').join(' ')
  const huvud = [
    'From ' + adress(b.fran) + ' ' + datum.toUTCString().replace(/^(...), (..) (...) (....) (........) GMT$/, '$1 $3 $2 $5 $4'),
    'From: ' + person(b.fran),
    ...(b.till.length ? ['To: ' + b.till.map(person).join(',\r\n ')] : []),
    ...(b.kopia.length ? ['Cc: ' + b.kopia.map(person).join(',\r\n ')] : []),
    'Subject: ' + koda(b.amne),
    'Date: ' + datum.toUTCString().replace('GMT', '+0000'),
    'Message-ID: <' + b.id + '@ting.invalid>',
    ...(förälder ? ['In-Reply-To: <' + förälder + '@ting.invalid>'] : []),
    ...(referenser ? ['References: ' + referenser] : []),
    'MIME-Version: 1.0',
    'Content-Type: multipart/mixed; boundary="' + gräns + '"',
    '',
    '--' + gräns,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
  ]
  if (eml) huvud.shift()
  const slut = '--' + gräns + '--\r\n\r\n'
  const bilagor = []
  const saknade = []
  function reservera(n) {
    kvar -= n
    if (kvar < 0) throw Object.assign(new Error('Brevet ryms inte i arkivet.'), { status: 413 })
  }
  reservera(Buffer.byteLength(huvud.join('\r\n') + '\r\n' + slut))
  for (const bilaga of b.bilagor ?? []) {
    let post
    try { post = driv.hämta(bilaga.id) }
    catch (fel) {
      if (fel.status !== 404) throw fel
    }
    if (post?.slag !== 'binar') {
      saknade.push('Bilaga saknas: ' + bilaga.namn)
      continue
    }
    const filnamn = encodeURIComponent(post.namn.toWellFormed()).replaceAll("'", '%27')
    const rubrik = ['--' + gräns, 'Content-Type: application/octet-stream',
      "Content-Disposition: attachment; filename*=UTF-8''" + filnamn,
      'Content-Transfer-Encoding: base64', '', ''].join('\r\n')
    reservera(Buffer.byteLength(rubrik) + kodadLängd(post.storlek) + 2)
    bilagor.push({ id: bilaga.id, rubrik, storlek: post.storlek })
  }
  const text = Buffer.from([brevtext(b.text), ...saknade].join('\r\n\r\n'))
  reservera(kodadLängd(text.length) + 2)
  const delar = [huvud.join('\r\n'), '\r\n', kodad(text), '\r\n']
  for (const bilaga of bilagor) {
    const fil = await driv.läsInnehåll(bilaga.id)
    if (fil.data.length !== bilaga.storlek) throw Object.assign(
      new Error('En bilaga ändrades under exporten. Försök igen.'), { status: 409 })
    delar.push(bilaga.rubrik, kodad(fil.data), '\r\n')
  }
  delar.push(slut)
  return delar.join('')
}
