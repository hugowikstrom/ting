// Tolkar en fråga skriven som en människa talar: "vad sa Anna om budgeten i
// höstas". Allt här sker i servern, utan nätet och utan språkmodell — det är
// grundtolkningen som alltid gäller. Modellen förfinar den bara när
// användaren uttryckligen har bett om det (se sokai.mjs).

// Vanliga funktionsord och frågeord. De bär ingen information om vad
// användaren letar efter, men de hindrar varje träff så länge sökningen
// kräver att alla ord finns.
const SMÅORD = new Set(`
jag mig min mitt mina du dig din ditt dina vi oss vår vårt våra ni er ert era
han hon hen den det de dem denna detta dessa sin sitt sina
och eller men som att är var vara varit blev blir bli bliv har hade haft ha
kan kunde ska skall skulle vill ville måste får fick finns fanns
vad vem vems vart när hur varför vilken vilka vilket vilkens
i på av för till från med om under över vid mot utan genom efter före mellan hos åt
en ett så mer mest alla allt all något några någon ingen inget inte ju bara
hitta hitta hittar visa visar sök söka söker leta letar
hände händer hänt gjorde göra gjort sa sade sagt skrev skrivit skriva
nämnde nämnt berättade pratade snackade står stod
`.trim().split(/\s+/u))

const MÅNADER = new Map(Object.entries({
  januari: 1, februari: 2, mars: 3, april: 4, maj: 5, juni: 6, juli: 7,
  augusti: 8, september: 9, oktober: 10, november: 11, december: 12,
  jan: 1, feb: 2, mar: 3, apr: 4, jun: 6, jul: 7, aug: 8, sep: 9, okt: 10, nov: 11, dec: 12,
}))

// Uttryck som bara säger något om tiden. De plockas bort ur sökorden och
// blir ett intervall i stället.
const PERIODER = [
  ['i förrgår', (d) => dagar(d, -2, -2)],
  ['i går', (d) => dagar(d, -1, -1)],
  ['igår', (d) => dagar(d, -1, -1)],
  ['i dag', (d) => dagar(d, 0, 0)],
  ['idag', (d) => dagar(d, 0, 0)],
  ['förra veckan', (d) => dagar(d, -14, -7)],
  ['senaste veckan', (d) => dagar(d, -7, 0)],
  ['förra månaden', (d) => månadFörskjuten(d, -1)],
  ['senaste månaden', (d) => dagar(d, -30, 0)],
  ['i höstas', (d) => säsong(d, 9, 11)],
  ['i våras', (d) => säsong(d, 3, 5)],
  ['i somras', (d) => säsong(d, 6, 8)],
  ['i vintras', (d) => säsong(d, 12, 2)],
  ['i fjol', (d) => år(d.getUTCFullYear() - 1)],
  ['förra året', (d) => år(d.getUTCFullYear() - 1)],
  ['i år', (d) => år(d.getUTCFullYear())],
]

function datumText(d) {
  return d.toISOString().slice(0, 10)
}

function dagar(idag, från, till) {
  const a = new Date(idag)
  a.setUTCDate(a.getUTCDate() + från)
  const b = new Date(idag)
  b.setUTCDate(b.getUTCDate() + till)
  return { från: datumText(a), till: datumText(b) }
}

function år(tal) {
  return { från: `${tal}-01-01`, till: `${tal}-12-31` }
}

function månadsintervall(tal, månad) {
  const sista = new Date(Date.UTC(tal, månad, 0)).getUTCDate()
  const två = String(månad).padStart(2, '0')
  return { från: `${tal}-${två}-01`, till: `${tal}-${två}-${sista}` }
}

function månadFörskjuten(idag, steg) {
  const d = new Date(Date.UTC(idag.getUTCFullYear(), idag.getUTCMonth() + steg, 1))
  return månadsintervall(d.getUTCFullYear(), d.getUTCMonth() + 1)
}

// Den senast passerade säsongen. "I höstas" i december betyder årets höst,
// i mars betyder det förra årets. Vintern går över ett årsskifte.
function säsong(idag, första, sista) {
  const dag = datumText(idag)
  for (let steg = 0; steg < 3; steg++) {
    const slutÅr = idag.getUTCFullYear() - steg
    const startÅr = första > sista ? slutÅr - 1 : slutÅr
    const spann = { från: månadsintervall(startÅr, första).från, till: månadsintervall(slutÅr, sista).till }
    if (spann.till < dag) return spann
  }
  return år(idag.getUTCFullYear() - 1)
}

// Den månad användaren menar: innevarande år om den redan varit, annars
// förra året. "November" i december betyder november i år.
function nämndMånad(idag, månad) {
  const iÅr = månadsintervall(idag.getUTCFullYear(), månad)
  if (iÅr.från <= datumText(idag)) return iÅr
  return månadsintervall(idag.getUTCFullYear() - 1, månad)
}

// Stam som sökindexet redan använder, så att "dokumenten" hittar "dokument".
export function stam(ord) {
  return ord.replace(/^([a-zåäö]{4,}?)(arna|erna|orna|ande|ens|ets|en|et|ar|or|er)$/u, '$1')
}

/**
 * @param {string} rå — frågan som användaren skrev
 * @param {{ idag?: Date, personer?: Array<{id,namn,epost}> }} val
 * @returns {{ text, ord, krav, personer, appar, från, till, perioder }}
 */
export function tolkaFråga(rå, { idag = new Date(), personer = [] } = {}) {
  let text = String(rå ?? '').slice(0, 300).normalize('NFC').toLocaleLowerCase('sv')
  const krav = []
  const appar = []
  const perioder = []
  let från = ''
  let till = ''

  // Citat blir krav: de måste finnas i träffen.
  text = text.replace(/"([^"]{1,80})"/gu, (_, inne) => {
    const ren = inne.trim()
    if (ren) krav.push(ren)
    return ' '
  })

  // app:mail — ett uttryckligt val av app.
  text = text.replace(/\bapp:([a-zåäö]{2,20})\b/gu, (_, namn) => {
    appar.push(namn)
    return ' '
  })

  for (const [uttryck, räkna] of PERIODER) {
    if (!text.includes(uttryck)) continue
    const spann = räkna(idag)
    från = från && från < spann.från ? från : spann.från
    till = till && till > spann.till ? till : spann.till
    perioder.push(uttryck)
    text = text.replaceAll(uttryck, ' ')
  }

  const råaOrd = text.split(/[^\p{L}\p{N}:@._-]+/u).filter(Boolean)
  const ord = []
  const nämnda = []
  for (const bit of råaOrd) {
    const årtal = bit.match(/^(19|20)\d{2}$/)
    if (årtal) {
      const spann = år(Number(bit))
      från = från && från < spann.från ? från : spann.från
      till = till && till > spann.till ? till : spann.till
      perioder.push(bit)
      continue
    }
    const månad = MÅNADER.get(bit)
    if (månad) {
      const spann = nämndMånad(idag, månad)
      från = från && från < spann.från ? från : spann.från
      till = till && till > spann.till ? till : spann.till
      perioder.push(bit)
      // Månadsnamnet behålls som sökord: det står ofta i titlar.
      ord.push(bit)
      continue
    }
    if (SMÅORD.has(bit) || bit.length < 2) continue
    ord.push(stam(bit))
  }

  // Namn i katalogen som nämns i frågan. Bara för- eller efternamn räcker.
  for (const person of personer) {
    const delar = String(person.namn ?? '').toLocaleLowerCase('sv').split(/\s+/u).filter(d => d.length > 2)
    const adress = String(person.epost ?? '').toLocaleLowerCase('sv')
    const träff = delar.some(del => ord.includes(del) || ord.includes(stam(del))) ||
      (adress && råaOrd.includes(adress))
    if (träff) nämnda.push({ id: person.id, namn: person.namn, epost: person.epost })
  }

  const unika = [...new Set([...krav.map(k => k.toLocaleLowerCase('sv')), ...ord])].slice(0, 8)
  return {
    text: unika.join(' '),
    ord: unika,
    krav: krav.map(k => k.toLocaleLowerCase('sv')),
    personer: nämnda.slice(0, 5),
    appar,
    från,
    till,
    perioder,
  }
}
