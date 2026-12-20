// CSV-export av ett projekts uppgifter. Ren funktion utan DOM.

// Kalkylprogram tolkar celler som börjar med =, +, - eller @ som formler,
// även när de kommer från en textfil. En apostrof först gör cellen till text.
const FORMELSTART = /^[=+\-@\t\r]/

export function csvFält(värde) {
  let text = String(värde ?? '')
  if (FORMELSTART.test(text)) text = `'${text}`
  return /[",;\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

const STATUSNAMN = { 'ej-paborjad': 'Ej påbörjad', pagar: 'Pågår', klar: 'Klar' }

export function projektrader(data) {
  const uppgifter = data.uppgifter ?? []
  const fasNamn = new Map((data.faser ?? []).map((f) => [f.id, f.namn]))
  const titlar = new Map(uppgifter.map((u) => [u.id, u.titel]))
  return [
    ['Uppgift', 'Typ', 'Fas', 'Tilldelad', 'Start', 'Slut', 'Framsteg', 'Status', 'Beroende av'],
    ...uppgifter.map((u) => [
      u.titel,
      u.typ === 'milstolpe' ? 'Milstolpe' : 'Uppgift',
      u.fas ? fasNamn.get(u.fas) ?? '' : '',
      (u.tilldelad ?? []).map((p) => p.namn).join('; '),
      u.start,
      u.slut,
      `${u.framsteg}%`,
      STATUSNAMN[u.status] ?? u.status,
      (u.beroenden ?? []).map((id) => titlar.get(id)).filter(Boolean).join('; '),
    ]),
  ]
}

export function byggCsv(data) {
  const rader = projektrader(data)
  // BOM:en först så att Excel tolkar filen som UTF-8 i stället för
  // Windows-1252 (annars blir å/ä/ö fel vid öppning).
  return `\ufeff${rader.map((rad) => rad.map(csvFält).join(',')).join('\r\n')}`
}
