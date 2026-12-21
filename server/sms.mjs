// SMS som andra faktor. ting skickar inga SMS själv — det kräver en
// operatör eller en SMS-tjänst. Det här är det utbytbara lagret mellan ting
// och en sådan tjänst: en funktion som tar ett nummer och en text.
//
// Inställningarna läses ur samma fil som mejlinställningarna
// (~/.config/ting/mejl.env) eller ur miljön:
//
//   TING_SMS_URL      adressen att posta till, t.ex. https://api.exempel.se/sms
//   TING_SMS_NYCKEL   nyckeln som skickas i Authorization: Bearer …
//   TING_SMS_FRAN     avsändaren som visas i telefonen (t.ex. "ting")
//   TING_SMS_FALT     fältnamnen i JSON:en, som "till,fran,text" om
//                     tjänsten vill ha andra namn än ting:s egna
//
// Saknas TING_SMS_URL är vägen avstängd, och gränssnittet erbjuder den inte.
// Ingenting här skriver numret eller koden i en logg — bara statuskoden från
// tjänsten, precis som smtp.mjs bara loggar serverns svarstext.

import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export function smsInställningar(fil = join(homedir(), '.config', 'ting', 'mejl.env')) {
  const filen = {}
  try {
    // Tester ska aldrig styras av (eller skicka via) maskinens riktiga inställning.
    const iTest = arguments.length === 0 &&
      (process.env.NODE_TEST_CONTEXT || process.env.TING_TEST_LAGE === '1')
    for (const rad of iTest ? [] : readFileSync(fil, 'utf8').split('\n')) {
      const i = rad.indexOf('=')
      if (i < 0 || rad.trim().startsWith('#')) continue
      filen[rad.slice(0, i).trim()] = rad.slice(i + 1).trim().replace(/^["']|["']$/g, '')
    }
  } catch {
    // Ingen fil — SMS är avstängt.
  }
  const läs = (namn, standard = '') => process.env[namn] ?? filen[namn] ?? standard
  const url = läs('TING_SMS_URL')
  const [till = 'till', från = 'fran', text = 'text'] =
    läs('TING_SMS_FALT', 'till,fran,text').split(',').map((d) => d.trim())
  return {
    url,
    nyckel: läs('TING_SMS_NYCKEL'),
    från: läs('TING_SMS_FRAN', 'ting'),
    fält: { till, från, text },
    påslaget: Boolean(url),
  }
}

// Posten till tjänsten. Formen är den enklaste tänkbara — en JSON med
// mottagare, avsändare och text — och fältnamnen går att byta, så att de
// flesta tjänster går att koppla in utan ny kod.
export async function skicka(inställningar, { nummer, text }, hämta = fetch) {
  if (!inställningar?.påslaget) {
    throw Object.assign(new Error('SMS är inte påslaget'), { status: 503 })
  }
  const kropp = {
    [inställningar.fält.till]: nummer,
    [inställningar.fält.från]: inställningar.från,
    [inställningar.fält.text]: text,
  }
  let svar
  try {
    svar = await hämta(inställningar.url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(inställningar.nyckel ? { authorization: `Bearer ${inställningar.nyckel}` } : {}),
      },
      body: JSON.stringify(kropp),
      signal: AbortSignal.timeout(10_000),
    })
  } catch {
    // Felet från hämtningen kan innehålla adressen med nyckeln i. Säg bara
    // att det inte gick.
    throw Object.assign(new Error('SMS-tjänsten svarade inte'), { status: 502 })
  }
  if (!svar.ok) {
    throw Object.assign(new Error(`SMS-tjänsten svarade ${svar.status}`), { status: 502 })
  }
  return { status: svar.status }
}
