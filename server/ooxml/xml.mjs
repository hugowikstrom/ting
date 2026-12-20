// En liten XML-tokenizer för Office Open XML. Den bygger ett träd av noder
// med lokalnamn kvar (t.ex. "r:id"), så att anroparen själv kan välja om
// namnrymden ska spela roll. Inget schema, inga valideringar utöver det som
// behövs för att hitta rätt element.

const ENTITETER = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
}

export function avkodaEntiteter(text) {
  if (!text.includes('&')) return text
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z][a-zA-Z0-9]*);/g, (hel, namn) => {
    if (namn[0] === '#') {
      const kod =
        namn[1] === 'x' || namn[1] === 'X'
          ? Number.parseInt(namn.slice(2), 16)
          : Number.parseInt(namn.slice(1), 10)
      if (Number.isFinite(kod)) {
        try {
          return String.fromCodePoint(kod)
        } catch {
          return hel
        }
      }
      return hel
    }
    return ENTITETER[namn] ?? hel
  })
}

// Gör om en Buffer till text. xlsx-delar är normalt UTF-8, men en del
// verktyg skriver UTF-16 med BOM.
export function avkodaXml(data) {
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data)

  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    return buf.subarray(2).toString('utf16le')
  }
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    const kropp = Buffer.from(buf.subarray(2))
    for (let i = 0; i + 1 < kropp.length; i += 2) {
      const byte = kropp[i]
      kropp[i] = kropp[i + 1]
      kropp[i + 1] = byte
    }
    return kropp.toString('utf16le')
  }
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    return buf.subarray(3).toString('utf8')
  }
  return buf.toString('utf8')
}

export function lokal(namn) {
  if (typeof namn !== 'string') return ''
  const kolon = namn.lastIndexOf(':')
  return kolon >= 0 ? namn.slice(kolon + 1) : namn
}

function nyNod(namn) {
  return { namn, attribut: Object.create(null), barn: [], text: '' }
}

function hittaTagSlut(text, start) {
  // Hittar avslutande '>' utanför citattecken.
  let citat = null
  for (let i = start; i < text.length; i++) {
    const tecken = text[i]
    if (citat) {
      if (tecken === citat) citat = null
    } else if (tecken === '"' || tecken === "'") {
      citat = tecken
    } else if (tecken === '>') {
      return i
    }
  }
  return -1
}

function lasAttribut(text, nod) {
  let i = 0
  const n = text.length
  while (i < n) {
    while (i < n && /\s/.test(text[i])) i++
    if (i >= n) break

    const namnStart = i
    while (i < n && !/[\s=/>]/.test(text[i])) i++
    const namn = text.slice(namnStart, i)
    while (i < n && /\s/.test(text[i])) i++
    if (!namn || text[i] !== '=') {
      // Tåliga mot skräp mellan attribut; hoppa vidare.
      while (i < n && !/\s/.test(text[i])) i++
      continue
    }
    i++
    while (i < n && /\s/.test(text[i])) i++
    if (i >= n || (text[i] !== '"' && text[i] !== "'")) break
    const citat = text[i]
    i++
    const vardeStart = i
    while (i < n && text[i] !== citat) i++
    nod.attribut[namn] = avkodaEntiteter(text.slice(vardeStart, i))
    if (i < n) i++
  }
}

// Varje element blir ett objekt med en egen attributkarta och barnlista, så
// en XML-del full av tomma taggar växer till långt mer minne än filen är
// stor (`<w:p/>` är sex byte och blir ett par hundra). Nedströms finns tak
// på block, celler och objekt, men de prövas först när hela trädet är byggt
// — därför behövs taket redan här, annars tar en liten fil slut på minnet.
// Taket ligger med god marginal över verkliga filer: ett kalkylark med
// importgränsens 200 000 celler ger i storleksordningen en miljon element.
const MAX_ELEMENT = 2_000_000

export function tolkaXml(text, { textnoder = false } = {}) {
  if (typeof text !== 'string') {
    throw new Error('XML-tolken väntar sig en sträng')
  }

  const rot = nyNod('#dokument')
  const stack = [rot]
  const n = text.length
  let i = 0
  let element = 0

  const laggTillText = (bit, rå = false) => {
    if (!bit) return
    const nod = stack[stack.length - 1]
    const innehåll = rå ? bit : avkodaEntiteter(bit)
    if (textnoder) nod.barn.push({ ...nyNod('#text'), text: innehåll })
    else nod.text += innehåll
  }

  while (i < n) {
    const start = text.indexOf('<', i)
    if (start < 0) {
      laggTillText(text.slice(i))
      break
    }
    laggTillText(text.slice(i, start))

    if (text.startsWith('<!--', start)) {
      const slut = text.indexOf('-->', start + 4)
      if (slut < 0) throw new Error('Ogiltig XML: kommentaren avslutas aldrig')
      i = slut + 3
      continue
    }

    if (text.startsWith('<![CDATA[', start)) {
      const slut = text.indexOf(']]>', start + 9)
      if (slut < 0) throw new Error('Ogiltig XML: CDATA-avsnittet avslutas aldrig')
      laggTillText(text.slice(start + 9, slut), true)
      i = slut + 3
      continue
    }

    if (text.startsWith('<?', start)) {
      const slut = text.indexOf('?>', start + 2)
      if (slut < 0) throw new Error('Ogiltig XML: instruktionen avslutas aldrig')
      i = slut + 2
      continue
    }

    if (text.startsWith('<!', start)) {
      // DOCTYPE kan ha en intern del inom [ ... ]; hoppa över den helt.
      let djup = 0
      let citat = null
      let slut = -1
      for (let k = start + 2; k < n; k++) {
        const tecken = text[k]
        if (citat) {
          if (tecken === citat) citat = null
        } else if (tecken === '"' || tecken === "'") {
          citat = tecken
        } else if (tecken === '[') {
          djup++
        } else if (tecken === ']') {
          djup = Math.max(0, djup - 1)
        } else if (tecken === '>' && djup === 0) {
          slut = k
          break
        }
      }
      if (slut < 0) throw new Error('Ogiltig XML: deklarationen avslutas aldrig')
      i = slut + 1
      continue
    }

    if (text.startsWith('</', start)) {
      const slut = text.indexOf('>', start + 2)
      if (slut < 0) throw new Error('Ogiltig XML: sluttaggen avslutas aldrig')
      const namn = text.slice(start + 2, slut).trim()
      let hittad = -1
      for (let k = stack.length - 1; k >= 1; k--) {
        if (stack[k].namn === namn || lokal(stack[k].namn) === lokal(namn)) {
          hittad = k
          break
        }
      }
      if (hittad >= 1) {
        stack.length = hittad
      }
      i = slut + 1
      continue
    }

    const slut = hittaTagSlut(text, start + 1)
    if (slut < 0) throw new Error('Ogiltig XML: taggen avslutas aldrig')

    let inre = text.slice(start + 1, slut)
    let sjalvstang = false
    if (inre.endsWith('/')) {
      sjalvstang = true
      inre = inre.slice(0, -1)
    }
    inre = inre.trimStart()

    const namnMatch = inre.match(/^[^\s/>]+/)
    if (!namnMatch) {
      i = slut + 1
      continue
    }
    const namn = namnMatch[0]
    if (++element > MAX_ELEMENT) {
      throw new Error('XML-filen har för många element')
    }
    const nod = nyNod(namn)
    lasAttribut(inre.slice(namn.length), nod)

    const foralder = stack[stack.length - 1]
    foralder.barn.push(nod)
    if (!sjalvstang) stack.push(nod)

    i = slut + 1
  }

  return rot
}

// Direkta barn med visst lokalnamn.
export function barn(nod, namn) {
  if (!nod) return []
  const mal = lokal(namn)
  return nod.barn.filter((del) => lokal(del.namn) === mal)
}

export function forsta(nod, namn) {
  if (!nod) return null
  const mal = lokal(namn)
  return nod.barn.find((del) => lokal(del.namn) === mal) ?? null
}

// Första noden med visst lokalnamn, djupet först.
export function hitta(nod, namn) {
  if (!nod) return null
  const mal = lokal(namn)
  for (const del of nod.barn) {
    if (lokal(del.namn) === mal) return del
    const funnen = hitta(del, namn)
    if (funnen) return funnen
  }
  return null
}

export function hittaAlla(nod, namn) {
  if (!nod) return []
  const mal = lokal(namn)
  const ut = []
  for (const del of nod.barn) {
    if (lokal(del.namn) === mal) ut.push(del)
    ut.push(...hittaAlla(del, namn))
  }
  return ut
}

// Attribut slås upp exakt först, därefter på lokalnamn (t.ex. "id" för "r:id").
export function attribut(nod, namn) {
  if (!nod) return undefined
  if (namn in nod.attribut) return nod.attribut[namn]
  const mal = lokal(namn)
  for (const [nyckel, varde] of Object.entries(nod.attribut)) {
    if (lokal(nyckel) === mal) return varde
  }
  return undefined
}
