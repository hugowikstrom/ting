// Formellexer. Kanonisk inmatning är engelsk: '.' som decimal och ',' mellan
// argument. Svenskt läge tar ',' som decimal och ';' mellan argument.

const FEL_LITERAL = /#(?:DIV\/0!|VALUE!|REF!|NAME\?|N\/A|NUM!|NULL!|SPILL!|CALC!)/iy

function arBokstav(tecken) {
  return /[A-Za-zÅÄÖåäö]/.test(tecken)
}

function arNamntecken(tecken) {
  return /[A-Za-zÅÄÖåäö0-9_$\.\\]/.test(tecken)
}

export class LexFel extends Error {
  constructor(meddelande, position) {
    super(meddelande)
    this.name = 'LexFel'
    this.position = position
  }
}

export function lex(text, { sprak = 'en' } = {}) {
  const svensk = sprak === 'sv'
  const decimal = svensk ? ',' : '.'
  const avgransare = svensk ? ';' : ','
  const tokens = []
  let i = 0

  const lagg = (typ, varde, start) => tokens.push({ typ, varde, start, slut: i })

  while (i < text.length) {
    const tecken = text[i]

    if (/\s/.test(tecken)) {
      i += 1
      continue
    }

    const start = i

    if (tecken === '"') {
      i += 1
      let varde = ''
      let klar = false
      while (i < text.length) {
        if (text[i] === '"') {
          if (text[i + 1] === '"') {
            varde += '"'
            i += 2
            continue
          }
          i += 1
          klar = true
          break
        }
        varde += text[i]
        i += 1
      }
      if (!klar) throw new LexFel('Citaten tar aldrig slut', start)
      lagg('text', varde, start)
      continue
    }

    if (tecken === "'") {
      i += 1
      let varde = ''
      let klar = false
      while (i < text.length) {
        if (text[i] === "'") {
          if (text[i + 1] === "'") {
            varde += "'"
            i += 2
            continue
          }
          i += 1
          klar = true
          break
        }
        varde += text[i]
        i += 1
      }
      if (!klar) throw new LexFel('Bladnamnet saknar avslutande citat', start)
      lagg('bladnamn', varde, start)
      continue
    }

    if (tecken === '#') {
      FEL_LITERAL.lastIndex = i
      const traff = FEL_LITERAL.exec(text)
      if (!traff) throw new LexFel('Okänt felvärde', start)
      i += traff[0].length
      lagg('fel', traff[0].toUpperCase(), start)
      continue
    }

    if (/[0-9]/.test(tecken) || (tecken === decimal && /[0-9]/.test(text[i + 1] ?? ''))) {
      i += 1
      while (/[0-9]/.test(text[i] ?? '')) i += 1
      if (text[i] === decimal) {
        i += 1
        while (/[0-9]/.test(text[i] ?? '')) i += 1
      }
      if (/[eE]/.test(text[i] ?? '')) {
        const innan = i
        i += 1
        if (/[+-]/.test(text[i] ?? '')) i += 1
        if (/[0-9]/.test(text[i] ?? '')) {
          while (/[0-9]/.test(text[i] ?? '')) i += 1
        } else {
          i = innan
        }
      }
      const rå = text.slice(start, i).split(decimal).join('.')
      lagg('tal', Number(rå), start)
      continue
    }

    if (arBokstav(tecken) || tecken === '$' || tecken === '_' || tecken === '\\') {
      i += 1
      while (i < text.length && arNamntecken(text[i])) i += 1
      lagg('namn', text.slice(start, i), start)
      continue
    }

    if (tecken === '(' || tecken === ')' || tecken === ':' || tecken === '!' || tecken === '%') {
      i += 1
      lagg('punkt', tecken, start)
      continue
    }

    if (tecken === avgransare || (!svensk && tecken === ';') || (svensk && tecken === ';')) {
      i += 1
      lagg('punkt', ',', start)
      continue
    }

    if (tecken === '<') {
      if (text[i + 1] === '>' || text[i + 1] === '=') {
        i += 2
        lagg('op', text.slice(start, i), start)
      } else {
        i += 1
        lagg('op', '<', start)
      }
      continue
    }

    if (tecken === '>') {
      if (text[i + 1] === '=') {
        i += 2
        lagg('op', '>=', start)
      } else {
        i += 1
        lagg('op', '>', start)
      }
      continue
    }

    if ('+-*/^&=,'.includes(tecken)) {
      i += 1
      if (tecken === ',') {
        lagg('punkt', ',', start)
      } else {
        lagg('op', tecken, start)
      }
      continue
    }

    throw new LexFel(`Oväntat tecken "${tecken}"`, start)
  }

  tokens.push({ typ: 'slut', varde: null, start: text.length, slut: text.length })
  return tokens
}
