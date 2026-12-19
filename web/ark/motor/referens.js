// A1-referenser. Den enda platsen där kolumnbokstäver och radtal översätts.
// Allt annat — motor, modell, import, klipp — går genom dessa funktioner.

export const MAX_RAD = 1_048_576
export const MAX_KOLUMN = 16_384

const REF = /^(\$?)([A-Za-z]{1,3})(\$?)([1-9][0-9]*)$/
const KOLUMN = /^(\$?)([A-Za-z]{1,3})$/

export function kolTillTal(kol) {
  let tal = 0
  const text = String(kol).toUpperCase()
  for (let i = 0; i < text.length; i += 1) {
    const kod = text.charCodeAt(i)
    if (kod < 65 || kod > 90) return 0
    tal = tal * 26 + (kod - 64)
  }
  return tal
}

export function talTillKol(tal) {
  if (!Number.isInteger(tal) || tal < 1) return ''
  let text = ''
  let kvar = tal
  while (kvar > 0) {
    const rest = (kvar - 1) % 26
    text = String.fromCharCode(65 + rest) + text
    kvar = Math.floor((kvar - 1) / 26)
  }
  return text
}

// { kol, rad, absKol, absRad } eller null. Kolumn och rad är 1-baserade.
export function tolkaReferens(text) {
  if (typeof text !== 'string') return null
  const traff = REF.exec(text.trim())
  if (!traff) return null
  const kol = kolTillTal(traff[2])
  const rad = Number(traff[4])
  if (kol < 1 || kol > MAX_KOLUMN || rad < 1 || rad > MAX_RAD) return null
  return { kol, rad, absKol: traff[1] === '$', absRad: traff[3] === '$' }
}

// Kolumnreferens utan rad, för A:A.
export function tolkaKolumn(text) {
  if (typeof text !== 'string') return null
  const traff = KOLUMN.exec(text.trim())
  if (!traff) return null
  const kol = kolTillTal(traff[2])
  if (kol < 1 || kol > MAX_KOLUMN) return null
  return { kol, abs: traff[1] === '$' }
}

export function referensText(ref) {
  return `${ref.absKol ? '$' : ''}${talTillKol(ref.kol)}${ref.absRad ? '$' : ''}${ref.rad}`
}

export function sammaReferens(a, b) {
  return a.kol === b.kol && a.rad === b.rad
}

export function flyttaReferens(ref, dRad, dKol, { klamra = true } = {}) {
  const rad = ref.absRad ? ref.rad : ref.rad + dRad
  const kol = ref.absKol ? ref.kol : ref.kol + dKol
  if (rad < 1 || kol < 1 || rad > MAX_RAD || kol > MAX_KOLUMN) {
    if (!klamra) return null
    return {
      ...ref,
      rad: Math.min(MAX_RAD, Math.max(1, rad)),
      kol: Math.min(MAX_KOLUMN, Math.max(1, kol)),
    }
  }
  return { ...ref, rad, kol }
}

// Delar upp "A1:B4" i två referenser. Returnerar null om det inte är ett område.
export function tolkaOmrade(text) {
  if (typeof text !== 'string') return null
  const delar = text.split(':')
  if (delar.length !== 2) return null
  const start = tolkaReferens(delar[0])
  const slut = tolkaReferens(delar[1])
  return start && slut ? { start, slut } : null
}

export function omradeText(start, slut) {
  return `${referensText(start)}:${referensText(slut)}`
}

export function normaliseraOmrade(start, slut) {
  return {
    start: {
      kol: Math.min(start.kol, slut.kol),
      rad: Math.min(start.rad, slut.rad),
      absKol: start.absKol,
      absRad: start.absRad,
    },
    slut: {
      kol: Math.max(start.kol, slut.kol),
      rad: Math.max(start.rad, slut.rad),
      absKol: slut.absKol,
      absRad: slut.absRad,
    },
  }
}

export function rutorIAttOmrade(start, slut) {
  const omrade = normaliseraOmrade(start, slut)
  const rutor = []
  for (let rad = omrade.start.rad; rad <= omrade.slut.rad; rad += 1) {
    for (let kol = omrade.start.kol; kol <= omrade.slut.kol; kol += 1) {
      rutor.push({ rad, kol })
    }
  }
  return rutor
}

export function inutiOmrade(ref, start, slut) {
  const omrade = normaliseraOmrade(start, slut)
  return (
    ref.rad >= omrade.start.rad &&
    ref.rad <= omrade.slut.rad &&
    ref.kol >= omrade.start.kol &&
    ref.kol <= omrade.slut.kol
  )
}
