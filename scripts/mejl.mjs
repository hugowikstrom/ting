#!/usr/bin/env node
// Mejlutskick från ting: visa inställningen, prova anslutningen eller skicka
// ett provmejl. Lösenordet skrivs aldrig ut.
//
//   node scripts/mejl.mjs visa
//   node scripts/mejl.mjs prova
//   node scripts/mejl.mjs skicka mottagare@exempel.se
//
// Inställningarna ligger i ~/.config/ting/mejl.env (se README, "Mejlutskick").

import { hämtaGoogleToken, mejlInställningar, provaAnslutning, skicka } from '../server/smtp.mjs'

const [kommando = 'visa', mottagare] = process.argv.slice(2)
const m = mejlInställningar()

function visa() {
  if (m.googleNyckel) {
    console.log('väg:        Gmail-API med tjänstekonto')
    console.log(`avsändare:  ${m.frånNamn} <${m.från}>`)
    return
  }
  console.log(`värd:       ${m.host}:${m.port}`)
  console.log(`kryptering: ${m.säker || 'ingen'}`)
  console.log(`användare:  ${m.användare || '(ingen)'}`)
  console.log(`lösenord:   ${m.lösenord ? 'satt' : '(saknas)'}`)
  console.log(`avsändare:  ${m.frånNamn} <${m.från}>`)
  if (m.fångas) console.log('OBS: lokalt testrelä — mejlen lämnar inte maskinen.')
}

try {
  if (kommando === 'klientlosen') {
    // Läser kontorets lösenord från stdin och skriver ut raden som ska in i
    // ~/.config/ting/mejl.env. Lösenordet sparas aldrig i klartext.
    const { hashLosenord } = await import('../server/auth.mjs')
    let text = ''
    for await (const bit of process.stdin) text += bit
    const losen = text.replace(/\r?\n$/, '')
    if (losen.length < 8) throw new Error('Lösenordet måste vara minst 8 tecken.')
    console.log(`TING_KLIENTLOSEN_HASH=${await hashLosenord(losen)}`)
  } else if (kommando === 'visa') {
    visa()
  } else if (kommando === 'prova') {
    visa()
    if (m.googleNyckel) {
      await hämtaGoogleToken(m)
      console.log('Google godkände tjänstekontot för brevlådan. Inget mejl skickat.')
      process.exit(0)
    }
    const svar = await provaAnslutning(m)
    console.log(`Anslutningen fungerar (${svar.krypterad ? 'krypterad' : 'okrypterad'}${svar.inloggad ? ', inloggad' : ', utan inloggning'}).`)
  } else if (kommando === 'skicka' && mottagare) {
    await skicka(m, {
      till: mottagare,
      ämne: 'Provmejl från ting',
      text: 'Hej!\n\nDet här är ett provmejl från ting. Kommer det fram fungerar utskicken.\n',
    })
    console.log(`Provmejl skickat till ${mottagare}${m.fångas ? ' (fångat i det lokala testreläet)' : ''}.`)
  } else {
    console.error('Användning: node scripts/mejl.mjs visa | prova | skicka <adress>')
    process.exit(2)
  }
} catch (fel) {
  console.error(`Misslyckades: ${fel.message}`)
  process.exit(1)
}
