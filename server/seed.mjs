// Seedade konton och demodata. Testprofilen används av e2e-sviterna;
// demoprofilen är den lokala kopia som kan jämföras med Google Workspace.
// Allt är fiktivt och inga verkliga personuppgifter skrivs hit.

import { join } from 'node:path'
import { hashLosenord } from './auth.mjs'
import {
  hittaAnvandareViaEpost,
  listaKontakter,
  skapaAnvandare,
  skapaKontakt,
} from './personer.mjs'
import { lasJson, skrivJson } from './lagring.mjs'
import { skapaMeddelande, skickaMeddelande, stjärnaMeddelande, taEmotMeddelande } from './mail.mjs'
import { skapaHändelse } from './kalender.mjs'
import { skapaLista, skapaUppgift, sparaUppgift } from './uppgifter.mjs'
import { skapaRum } from './moten.mjs'

const DEMO_VERSION = 2

const DEMO_ANVANDARE = [
  {
    namn: 'Hugo Lind',
    epost: 'hugo@example.org',
    titel: 'Kontorsledare',
    avdelning: 'Kontoret',
    telefon: '070-000 00 01',
    roll: 'admin',
    farg: '#1a73e8',
  },
  {
    namn: 'Anna Berg',
    epost: 'anna@example.org',
    titel: 'Projektledare',
    avdelning: 'Produkt',
    telefon: '070-000 00 02',
    roll: 'medlem',
    farg: '#188038',
  },
  {
    namn: 'Erik Sjöberg',
    epost: 'erik@example.org',
    titel: 'Utvecklare',
    avdelning: 'Teknik',
    telefon: '070-000 00 03',
    roll: 'medlem',
    farg: '#9334e6',
  },
  {
    namn: 'Maria Ek',
    epost: 'maria@example.org',
    titel: 'Ekonomi',
    avdelning: 'Administration',
    telefon: '070-000 00 04',
    roll: 'medlem',
    farg: '#e8710a',
  },
  {
    namn: 'Rasmus',
    epost: 'rasmus@example.org',
    titel: 'Medarbetare',
    avdelning: 'Kontoret',
    telefon: '',
    roll: 'medlem',
    farg: '#9334e6',
  },
]

const DEMO_KONTAKTER = [
  {
    namn: 'Lars Holm',
    epost: 'lars.holm@example.com',
    telefon: '+46 70 100 00 01',
    foretag: 'Exempel Bygg AB',
    titel: 'Inköpschef',
  },
  {
    namn: 'Sara Lindqvist',
    epost: 'sara.lindqvist@example.org',
    telefon: '+46 70 100 00 02',
    foretag: 'Nordisk Form',
    titel: 'Arkitekt',
  },
  {
    namn: 'Omar Haddad',
    epost: 'omar.haddad@example.com',
    telefon: '+46 70 100 00 03',
    foretag: 'Haddad & Partners',
    titel: 'Jurist',
  },
  {
    namn: 'Ingrid Nyström',
    epost: 'ingrid.nystrom@example.org',
    telefon: '+46 70 100 00 04',
    foretag: 'Nyström Redovisning',
    titel: 'Revisor',
  },
  {
    namn: 'Kim Ålund',
    epost: 'kim.alund@example.com',
    telefon: '+46 70 100 00 05',
    foretag: 'Frilans',
    titel: 'Formgivare',
  },
]

// Demokopians konton är påhittade och lösenordet är avsiktligt offentligt.
// Egna instanser sätter ett annat med TING_DEMO_LOSENORD.
const DEMO_LOSENORD = process.env.TING_DEMO_LOSENORD || 'demo1234'

const DEMO_EXTRA_ANVANDARE = [
  'Jim', 'Joakim', 'Johannes', 'Lasse', 'Nizo',
  'Thomas', 'Robert', 'Henrik', 'Micke',
].map((namn) => ({
  namn,
  epost: `${namn.toLowerCase()}@example.org`,
  titel: 'Medarbetare',
  avdelning: 'Kontoret',
  telefon: '',
  roll: 'medlem',
  losenord: DEMO_LOSENORD,
}))

DEMO_EXTRA_ANVANDARE.push({
  namn: 'Johan',
  epost: 'johan@example.org',
  titel: 'Medarbetare',
  avdelning: 'Kontoret',
  telefon: '',
  roll: 'medlem',
  losenord: DEMO_LOSENORD,
})

const TEST_ANVANDARE = [
  {
    namn: 'Test Hugo',
    epost: 'test-hugo@example.org',
    titel: 'Test',
    avdelning: 'Test',
    roll: 'admin',
    farg: '#1a73e8',
  },
  {
    namn: 'Test Anna',
    epost: 'test-anna@example.org',
    titel: 'Test',
    avdelning: 'Test',
    roll: 'medlem',
    farg: '#188038',
  },
]

async function säkerställAnvandare(dataDir, lista, losenord) {
  const skapade = []
  for (const post of lista) {
    if (await hittaAnvandareViaEpost(dataDir, post.epost)) continue
    const anvandare = await skapaAnvandare(dataDir, {
      ...post,
      losenordHash: await hashLosenord(post.losenord ?? losenord),
    })
    skapade.push(anvandare.epost)
  }
  return skapade
}

async function säkerställKontakter(dataDir, lista) {
  const befintliga = new Set((await listaKontakter(dataDir)).map((post) => post.epost))
  const skapade = []
  for (const post of lista) {
    if (befintliga.has(post.epost)) continue
    await skapaKontakt(dataDir, post)
    skapade.push(post.epost)
  }
  return skapade
}

export async function seedaTest(dataDir) {
  return säkerställAnvandare(dataDir, TEST_ANVANDARE, 'test1234')
}

function datum(antal = 0) {
  const nu = new Date()
  nu.setDate(nu.getDate() + antal)
  const två = (tal) => String(tal).padStart(2, '0')
  return `${nu.getFullYear()}-${två(nu.getMonth() + 1)}-${två(nu.getDate())}`
}

async function skapaDemodata(dataDir) {
  const hugo = await hittaAnvandareViaEpost(dataDir, 'hugo@example.org')
  const anna = await hittaAnvandareViaEpost(dataDir, 'anna@example.org')
  const erik = await hittaAnvandareViaEpost(dataDir, 'erik@example.org')
  const maria = await hittaAnvandareViaEpost(dataDir, 'maria@example.org')
  const kontakter = await listaKontakter(dataDir)
  const lars = kontakter.find((post) => post.epost === 'lars.holm@example.com')
  const sara = kontakter.find((post) => post.epost === 'sara.lindqvist@example.org')
  if (!hugo || !anna) return

  const inkommet = await skapaMeddelande(dataDir, {
    amne: 'Veckans status',
    text: 'Hej Hugo!\n\nHär är veckans status. Ekonomin är klar och kundmötet gick bra.\n\n/Anna',
    till: [hugo.id],
    mapp: 'inkorg',
    las: false,
  }, { anvandare: anna })
  await stjärnaMeddelande(dataDir, inkommet.id)

  const svar = await skapaMeddelande(dataDir, {
    typ: 'svar',
    svarTill: inkommet.id,
    text: 'Tack Anna! Jag tar med det på fredagens möte.',
    till: [anna.id],
    mapp: 'utkast',
  }, { anvandare: hugo })
  await skickaMeddelande(dataDir, svar.id, { version: svar.version, anvandare: hugo })

  if (erik) {
    await skapaMeddelande(dataDir, {
      amne: 'Lunch på torsdag?',
      text: 'Har du tid för lunch på torsdag? Vi kan gå till stället vid torget.',
      till: [hugo.id],
      mapp: 'inkorg',
      las: false,
    }, { anvandare: erik })
  }

  if (lars) {
    await skapaMeddelande(dataDir, {
      amne: 'Offert till Lars',
      text: 'Hej Lars!\n\nHär är offerten vi pratade om. Hör av dig om du har frågor.\n\n/Hugo',
      till: [lars.id],
      mapp: 'skickat',
      las: true,
      etiketter: ['Jobb'],
    }, { anvandare: hugo })
  }

  await skapaMeddelande(dataDir, {
    amne: 'Budgetunderlag',
    text: 'Utkast till budgetunderlag för nästa kvartal.',
    till: [anna.id],
    mapp: 'utkast',
    etiketter: ['Jobb'],
  }, { anvandare: hugo })

  if (maria) {
    await skapaMeddelande(dataDir, {
      amne: 'Fakturor att attestera',
      text: 'Tre fakturor ligger och väntar på attest.',
      till: [hugo.id],
      mapp: 'inkorg',
      las: false,
    }, { anvandare: maria })
  }

  // Den samlade inkorgen: samma lista tar emot chatt och sociala medier.
  await taEmotMeddelande(dataDir, {
    kanal: 'whatsapp',
    fran: { namn: 'Lisa Berg', handtag: '+46701112233' },
    text: 'Hej! Har ni öppet på lördag? Tänkte komma förbi och hämta beställningen.',
  })
  await taEmotMeddelande(dataDir, {
    kanal: 'instagram',
    fran: { namn: 'Nordljus Design', handtag: '@nordljusdesign' },
    text: 'Snyggt jobb med nya kontoret! Tar ni emot studiebesök?',
  })
  await taEmotMeddelande(dataDir, {
    kanal: 'webbchatt',
    fran: { namn: 'Besökare på webbplatsen', handtag: 'chatt-4821' },
    text: 'Jag hittar inte er prislista. Kan ni skicka en länk?',
    externTrad: 'chatt-4821',
  })

  await skapaHändelse(dataDir, {
    titel: 'Veckomöte',
    startDatum: datum(0),
    startTid: '10:00',
    slutDatum: datum(0),
    slutTid: '11:00',
    plats: 'Rum 2',
    beskrivning: 'Status i teamet och nästa veckas prioriteringar.',
    deltagare: [anna.id, erik?.id, maria?.id].filter(Boolean),
    skapaMeet: true,
  }, { skapadAv: hugo.id })

  await skapaHändelse(dataDir, {
    titel: 'Planeringsdag',
    helaDagen: true,
    startDatum: datum(1),
    slutDatum: datum(1),
    beskrivning: 'Heldag för nästa kvartals planering.',
  }, { skapadAv: hugo.id })

  if (sara) {
    await skapaHändelse(dataDir, {
      titel: 'Avstämning med Sara',
      startDatum: datum(7),
      startTid: '14:00',
      slutDatum: datum(7),
      slutTid: '14:45',
      plats: 'Videomöte',
      deltagare: [anna.id, sara.id],
      skapaMeet: true,
    }, { skapadAv: hugo.id })
  }

  const arbete = await skapaLista(dataDir, { namn: 'Arbete', farg: '#1a73e8' })
  const privat = await skapaLista(dataDir, { namn: 'Privat', farg: '#188038' })

  await skapaUppgift(dataDir, {
    listaId: arbete.id,
    titel: 'Skicka veckorapport',
    forfaller: datum(0),
    prioritet: 'hog',
    ansvarigId: anna.id,
    anteckning: 'Sammanställ siffrorna och skicka före lunch.',
  }, { skapadAv: hugo.id })

  await skapaUppgift(dataDir, {
    listaId: arbete.id,
    titel: 'Förbered kundmöte',
    forfaller: datum(2),
    prioritet: 'normal',
    ansvarigId: erik?.id ?? null,
  }, { skapadAv: hugo.id })

  await skapaUppgift(dataDir, {
    listaId: privat.id,
    titel: 'Boka tandläkartid',
    forfaller: datum(7),
    prioritet: 'lag',
  }, { skapadAv: hugo.id })

  const gjord = await skapaUppgift(dataDir, {
    listaId: arbete.id,
    titel: 'Skicka fakturaunderlag',
    forfaller: datum(-2),
    prioritet: 'normal',
  }, { skapadAv: hugo.id })
  await sparaUppgift(dataDir, gjord.id, { version: gjord.version, klar: true })

  await skapaRum(dataDir, {
    namn: 'Öppet kontorsrum',
    skapadAv: hugo.id,
  })
}

export async function seedaDemo(dataDir) {
  await säkerställAnvandare(dataDir, DEMO_EXTRA_ANVANDARE, DEMO_LOSENORD)
  const markörFil = join(dataDir, '.ting-seed.json')
  const markör = await lasJson(markörFil, null)
  if (markör?.profil === 'demo' && Number(markör.version) >= DEMO_VERSION) {
    return { redanSeedad: true }
  }
  const anvandare = await säkerställAnvandare(dataDir, DEMO_ANVANDARE, 'demo1234')
  const kontakter = await säkerställKontakter(dataDir, DEMO_KONTAKTER)
  if (Number(markör?.version ?? 0) < DEMO_VERSION) {
    await skapaDemodata(dataDir)
  }
  await skrivJson(markörFil, {
    profil: 'demo',
    version: DEMO_VERSION,
    seedad: new Date().toISOString(),
  })
  return { redanSeedad: false, anvandare, kontakter }
}

export async function seeda(dataDir, profil) {
  if (profil === 'test') return { anvandare: await seedaTest(dataDir) }
  if (profil === 'demo') return seedaDemo(dataDir)
  return { anvandare: [] }
}

export { DEMO_ANVANDARE, DEMO_EXTRA_ANVANDARE, DEMO_KONTAKTER, TEST_ANVANDARE }
