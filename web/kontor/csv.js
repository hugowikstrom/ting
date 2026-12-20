// Kalkylprogram tolkar celler som börjar med =, +, - eller @ som formler,
// även när de kommer från en textfil. En apostrof först gör cellen till text.
const FORMELSTART = /^[=+\-@\t\r]/

export function csvFält(värde) {
  let text = String(värde ?? '')
  if (FORMELSTART.test(text)) text = `'${text}`
  return /[",;\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}
