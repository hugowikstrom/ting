// Tidszoner för bokningslänkar. Kalendern i övrigt är lokal tid utan
// tidszoner (se kontor/tid.js); en bokningssida måste däremot visa samma
// tidpunkt för en ägare i Stockholm och en besökare i Lissabon. Därför
// räknas varje erbjuden tid om till en absolut tidpunkt här, med Intl som
// enda källa — inget tidszonsbibliotek, inga egna sommartidsregler.

const formatterare = new Map()

function format(tidszon) {
  let fmt = formatterare.get(tidszon)
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('sv-SE', {
      timeZone: tidszon,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
    formatterare.set(tidszon, fmt)
  }
  return fmt
}

export function giltigTidszon(namn) {
  if (typeof namn !== 'string' || !/^[A-Za-z0-9_+\-/]{1,64}$/.test(namn)) return false
  try {
    new Intl.DateTimeFormat('sv-SE', { timeZone: namn })
    return true
  } catch {
    return false
  }
}

export function saneraTidszon(namn, standard = 'Europe/Stockholm') {
  return giltigTidszon(namn) ? namn : standard
}

// Zonens avstånd från UTC i minuter vid en viss tidpunkt. Positivt öster om
// Greenwich, alltså +60 för svensk vintertid.
export function zonOffsetMinuter(tidszon, tidpunkt) {
  const delar = {}
  for (const del of format(tidszon).formatToParts(tidpunkt)) delar[del.type] = del.value
  const vägg = Date.UTC(
    Number(delar.year),
    Number(delar.month) - 1,
    Number(delar.day),
    Number(delar.hour) % 24,
    Number(delar.minute),
    Number(delar.second),
  )
  return Math.round((vägg - tidpunkt.getTime()) / 60000)
}

// Väggtiden YYYY-MM-DD + HH:MM i en zon till en absolut tidpunkt. Två pass
// behövs: det första gissar med offseten vid den naiva tidpunkten, det andra
// rättar gissningen när ett sommartidsskifte ligger emellan. Under den timme
// som hoppas över på våren finns ingen sådan väggtid; då landar svaret på
// närmaste verkliga tidpunkt, vilket är vad en kalender rimligen gör.
export function instansFrånVäggtid(tidszon, datum, tid) {
  const [år, månad, dag] = String(datum).split('-').map(Number)
  const [timme, minut] = String(tid).split(':').map(Number)
  if (![år, månad, dag, timme, minut].every(Number.isFinite)) return null
  const naiv = Date.UTC(år, månad - 1, dag, timme, minut)
  let ms = naiv - zonOffsetMinuter(tidszon, new Date(naiv)) * 60000
  ms = naiv - zonOffsetMinuter(tidszon, new Date(ms)) * 60000
  return new Date(ms)
}

function två(tal) {
  return String(tal).padStart(2, '0')
}

// Den absoluta tidpunkten uttryckt som väggtid i en zon.
export function väggtidIZon(tidszon, tidpunkt) {
  const delar = {}
  for (const del of format(tidszon).formatToParts(tidpunkt)) delar[del.type] = del.value
  return {
    datum: `${delar.year}-${delar.month}-${delar.day}`,
    tid: `${två(Number(delar.hour) % 24)}:${delar.minute}`,
  }
}

// ISO 8601 med zonens egen offset, så att en mottagare utan tillgång till
// zondatabasen ändå läser rätt tidpunkt.
export function isoMedOffset(tidszon, tidpunkt) {
  const offset = zonOffsetMinuter(tidszon, tidpunkt)
  const { datum, tid } = väggtidIZon(tidszon, tidpunkt)
  if (offset === 0) return `${datum}T${tid}:00Z`
  const tecken = offset > 0 ? '+' : '-'
  const absolut = Math.abs(offset)
  return `${datum}T${tid}:00${tecken}${två(Math.floor(absolut / 60))}:${två(absolut % 60)}`
}
