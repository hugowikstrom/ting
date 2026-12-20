const HTML_KODER = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

// Texten så som läsaren ser den: utan taggar och med HTML-koderna avkodade.
// Används för utdrag, sökning och det som lämnar ting som ren text.
export function htmlTillText(html) {
  return String(html ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|[a-z]{2,6});/gi, (hel, kod) => {
      if (kod[0] !== '#') return HTML_KODER[kod.toLowerCase()] ?? hel
      const punkt = kod[1].toLowerCase() === 'x' ? parseInt(kod.slice(2), 16) : parseInt(kod.slice(1), 10)
      return punkt > 0 && punkt <= 0x10ffff && !(punkt >= 0xd800 && punkt <= 0xdfff)
        ? String.fromCodePoint(punkt)
        : hel
    })
}
