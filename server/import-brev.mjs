// RFC 4155, 5322, 2045–2047. Originalet sparas separat i Drive.
// Brevets läskopia använder bara text, aldrig inkörda HTML-element.
import { createHash } from 'node:crypto'
import { htmlTillText } from './mail-text.mjs'

function avkodaBytes(rå, kodning) {
  if (/^quoted-printable$/i.test(kodning)) {
    rå = rå.replace(/=\r?\n/g, '').replace(/=([0-9a-f]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
  }
  return Buffer.from(rå, /^base64$/i.test(kodning) ? 'base64' : 'latin1')
}

function avkoda(rå, kodning, teckenkodning = 'utf-8') {
  const bytes = avkodaBytes(rå, kodning)
  try { return new TextDecoder(teckenkodning).decode(bytes) } catch { return bytes.toString() }
}

function rubrik(rå = '') {
  return avkoda(rå).replace(/\?=[ \t]+(?==\?)/g, '?=').replace(/=\?([^?]+)\?([bq])\?([^?]+)\?=/gi,
    (_, tecken, kod, text) => /^b$/i.test(kod)
      ? avkoda(text, 'base64', tecken)
      : avkoda(text.replaceAll('_', ' '), 'quoted-printable', tecken))
}

function dela(rå) {
  const slut = rå.slice(0, 65536).search(/\r?\n\r?\n/)
  if (slut < 0) return {}
  const huvud = Object.create(null)
  for (const rad of rå.slice(0, slut).replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)) {
    const i = rad.indexOf(':')
    if (i > 0) huvud[rad.slice(0, i).toLowerCase()] = rad.slice(i + 1).trim()
  }
  return { huvud, kropp: rå.slice(slut).replace(/^\r?\n\r?\n/, '') }
}

function adresser(rå = '') {
  // Dela före avkodning, så att kodade kommatecken hör till namnet.
  const delar = []
  let start = 0
  let citerad = false
  for (let i = 0; i <= rå.length && delar.length < 50; i++) {
    if (rå[i] === '"' && rå[i - 1] !== '\\') citerad = !citerad
    if (i !== rå.length && (citerad || rå[i] !== ',')) continue
    const del = rå.slice(start, i).trim()
    start = i + 1
    if (!del) continue
    const epost = /<([^<>]+)>/.exec(del)?.[1] ?? del
    const namn = rubrik(del.split('<')[0].trim()).replace(/^"|"$/g, '')
    delar.push({ epost, namn: namn || epost })
  }
  return delar
}

const brevId = id => 'import-' + createHash('sha256').update(id).digest('hex')

function lästext({ huvud, kropp }, bilagor, djup = 0) {
  if (!huvud || djup > 6) return ''
  const disposition = huvud['content-disposition'] ?? ''
  if (/^attachment\b/i.test(disposition)) {
    const kodat = /filename\*\s*=\s*utf-8''([^;\s]+)/i.exec(disposition)?.[1]
    let namn = rubrik(/filename\s*=\s*"([^"]+)"/i.exec(disposition)?.[1] ??
      /filename\s*=\s*([^;]+)/i.exec(disposition)?.[1]) || 'Bilaga'
    try { if (kodat) namn = decodeURIComponent(kodat) } catch {}
    if (bilagor.filer.length >= 10) bilagor.fler = true
    else bilagor.filer.push({
      namn: namn.replace(/[\\/]/g, '_'),
      data: avkodaBytes(kropp, huvud['content-transfer-encoding']),
    })
    return ''
  }
  const typ = huvud['content-type'] ?? 'text/plain'
  if (/^multipart\//i.test(typ)) {
    const gräns = /boundary\s*=\s*"?([^";\r\n]{1,100})/i.exec(typ)?.[1]?.trim()
    if (!gräns) return ''
    let läsbar = ''
    for (const del of ('\n' + kropp).split('\n--' + gräns, 101).slice(1)) {
      if (del.startsWith('--')) break
      const text = lästext(dela(del.replace(/^\r?\n/, '').replace(/\r$/, '')), bilagor, djup + 1)
      if (text && !läsbar) läsbar = text
    }
    return läsbar
  }
  if (!/^text\/(plain|html)\b/i.test(typ)) return ''
  const text = avkoda(kropp, huvud['content-transfer-encoding'], /charset\s*=\s*"?([^";\s]+)/i.exec(typ)?.[1]).trim()
  return /^text\/html/i.test(typ) ? htmlTillText(text.slice(0, 100000)).trim() : text
}

export function* tolkaBrev(bytes, mbox) {
  const rå = bytes.toString('latin1')
  const delar = mbox ? rå.split(/^From [^\r\n]+\r?\n/m, 2002).slice(1) : [rå]
  for (const del of delar) {
    const källa = mbox ? del.replace(/^>(>*From )/gm, '$1') : del
    const brev = dela(källa)
    const h = brev.huvud
    if (!h?.from) {
      yield null
      continue
    }
    const från = rubrik(h.from)
    const epost = /<([^<>]+)>/.exec(från)?.[1] ?? från
    const namn = från.split('<')[0].trim().replace(/^"|"$/g, '')
    const id = h['message-id'] || källa.replaceAll('\r\n', '\n').trim()
    const externId = brevId(id)
    const referenser = (h.references ?? '').match(/<[^<>\s]+>/g) ?? []
    const förälder = /<[^<>\s]+>/.exec(h['in-reply-to'])?.[0] ?? referenser.at(-1)
    const bilagor = { filer: [], fler: false }
    const text = lästext(brev, bilagor)
    yield {
      kanal: 'epost', externId, datum: h.date, fran: { namn: namn || epost, epost },
      amne: rubrik(h.subject) || '(Inget ämne)',
      till: adresser(h.to), kopia: adresser(h.cc), bilagefiler: bilagor.filer, flerBilagor: bilagor.fler,
      externTrad: brevId(referenser[0] ?? förälder ?? id),
      förälderId: förälder && brevId(förälder),
      text: text || 'Se originalbrevet i Drive.',
    }
  }
}
