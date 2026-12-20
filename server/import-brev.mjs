// RFC 4155, 5322, 2045–2047. Originalet sparas separat i Drive.
// Brevets läskopia använder bara text, aldrig inkörda HTML-element.
import { createHash } from 'node:crypto'
import { htmlTillText } from './mail-text.mjs'

function avkoda(rå, kodning, teckenkodning = 'utf-8') {
  if (/^quoted-printable$/i.test(kodning)) {
    rå = rå.replace(/=\r?\n/g, '').replace(/=([0-9a-f]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
  }
  const bytes = Buffer.from(rå, /^base64$/i.test(kodning) ? 'base64' : 'latin1')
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

function lästext({ huvud, kropp }, djup = 0) {
  if (!huvud || djup > 6 || /^attachment/i.test(huvud['content-disposition'])) return ''
  const typ = huvud['content-type'] ?? 'text/plain'
  if (/^multipart\//i.test(typ)) {
    const gräns = /boundary\s*=\s*"?([^";\r\n]{1,100})/i.exec(typ)?.[1]?.trim()
    if (!gräns) return ''
    for (const del of ('\n' + kropp).split('\n--' + gräns, 101).slice(1)) {
      if (del.startsWith('--')) break
      const text = lästext(dela(del.replace(/^\r?\n/, '')), djup + 1)
      if (text) return text
    }
    return ''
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
    const externId = 'import-' + createHash('sha256').update(id).digest('hex')
    yield {
      kanal: 'epost', externId, datum: h.date, fran: { namn: namn || epost, epost },
      amne: rubrik(h.subject) || '(Inget ämne)',
      text: lästext(brev) || 'Se originalbrevet i Drive.',
    }
  }
}
