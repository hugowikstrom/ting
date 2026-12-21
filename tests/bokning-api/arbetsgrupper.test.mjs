import { test } from 'node:test'
import assert from 'node:assert/strict'
import { jsonInit, startaAuth } from '../auth-api/hjalp.mjs'
import { nollställTak } from '../../server/bokning.mjs'
import { skapaAnvandare } from '../../server/personer.mjs'

const ALLA_DAGAR = Object.fromEntries(
  Array.from({ length: 7 }, (_, i) => [i + 1, [{ fran: '08:00', till: '17:00' }]]),
)

function omDagar(antal) {
  const datum = new Date()
  datum.setDate(datum.getDate() + antal)
  const två = (tal) => String(tal).padStart(2, '0')
  return `${datum.getFullYear()}-${två(datum.getMonth() + 1)}-${två(datum.getDate())}`
}

async function uppsättning(s) {
  const hugo = await s.loggaIn('test-hugo@example.org')
  const anna = await s.loggaIn('test-anna@example.org')
  const hugoHuvud = { 'content-type': 'application/json', cookie: hugo.cookie }
  const annaHuvud = { 'content-type': 'application/json', cookie: anna.cookie }
  const lista = await s.json('/api/anvandare', { headers: { cookie: hugo.cookie } })
  return {
    hugo: { id: hugo.data.anvandare.id, headers: hugoHuvud },
    anna: {
      id: lista.data.anvandare.find((p) => p.epost === 'test-anna@example.org').id,
      headers: annaHuvud,
    },
  }
}

test('en arbetsgrupp bjuder in, och medlemmen svarar själv', async () => {
  nollställTak()
  const s = await startaAuth()
  try {
    const { hugo, anna } = await uppsättning(s)
    const skapad = await s.json('/api/arbetsgrupper', {
      ...jsonInit({ namn: 'Kontoret', medlemmar: [anna.id] }, 'POST'),
      headers: hugo.headers,
    })
    assert.equal(skapad.svar.status, 201)
    const grupp = skapad.data.grupp
    assert.equal(grupp.agare, hugo.id)
    assert.equal(grupp.medlemmar.find((m) => m.id === hugo.id).medlemskap, 'medlem')
    const annaPost = grupp.medlemmar.find((m) => m.id === anna.id)
    assert.equal(annaPost.medlemskap, 'inbjuden')
    assert.equal(annaPost.insyn, 'upptagen', 'standard är upptagen-tid')
    assert.equal(annaPost.bokningsbar, false)

    // Ägaren kan inte svara åt medlemmen.
    const försök = await s.json(`/api/arbetsgrupper/${grupp.id}`, {
      ...jsonInit({
        namn: 'Kontoret',
        medlemmar: [anna.id],
      }, 'PUT'),
      headers: hugo.headers,
    })
    assert.equal(försök.svar.status, 200)
    assert.equal(försök.data.grupp.medlemmar.find((m) => m.id === anna.id).medlemskap, 'inbjuden')

    // Men medlemmen kan.
    const svar = await s.json(`/api/arbetsgrupper/${grupp.id}/medlemskap`, {
      ...jsonInit({ medlemskap: 'medlem', insyn: 'detaljer', bokningsbar: true }, 'PUT'),
      headers: anna.headers,
    })
    assert.equal(svar.svar.status, 200)
    const efter = svar.data.grupp.medlemmar.find((m) => m.id === anna.id)
    assert.equal(efter.medlemskap, 'medlem')
    assert.equal(efter.insyn, 'detaljer')
    assert.equal(efter.bokningsbar, true)

    // En utomstående kan inte ändra gruppen.
    const utan = await s.json(`/api/arbetsgrupper/${grupp.id}/medlemskap`, {
      ...jsonInit({ medlemskap: 'medlem' }, 'PUT'),
      headers: { 'content-type': 'application/json' },
    })
    assert.equal(utan.svar.status, 401)
  } finally {
    await s.stäng()
  }
})

test('gruppvyn visar upptagen-tid som standard och detaljer bara efter eget val', async () => {
  nollställTak()
  const s = await startaAuth()
  try {
    const { hugo, anna } = await uppsättning(s)
    const dag = omDagar(2)
    const händelse = await s.json('/api/kalender', {
      ...jsonInit({
        titel: 'Annas hemliga möte',
        startDatum: dag,
        startTid: '09:00',
        slutDatum: dag,
        slutTid: '10:00',
        plats: 'Rum 9',
        beskrivning: 'Mycket känsligt',
      }, 'POST'),
      headers: anna.headers,
    })
    assert.equal(händelse.svar.status, 201)

    const grupp = (await s.json('/api/arbetsgrupper', {
      ...jsonInit({ namn: 'Kontoret', medlemmar: [anna.id] }, 'POST'),
      headers: hugo.headers,
    })).data.grupp

    // Innan Anna svarat ser Hugo ingenting om henne.
    const innan = await s.json(`/api/arbetsgrupper/${grupp.id}/kalender?fran=${dag}&till=${dag}`, {
      headers: hugo.headers,
    })
    assert.equal(innan.svar.status, 200)
    assert.ok(!innan.data.personer.some((p) => p.id === anna.id), 'en inbjuden syns inte i vyn')

    await s.json(`/api/arbetsgrupper/${grupp.id}/medlemskap`, {
      ...jsonInit({ medlemskap: 'medlem' }, 'PUT'),
      headers: anna.headers,
    })

    const upptagen = await s.json(`/api/arbetsgrupper/${grupp.id}/kalender?fran=${dag}&till=${dag}`, {
      headers: hugo.headers,
    })
    const annasRad = upptagen.data.personer.find((p) => p.id === anna.id)
    assert.equal(annasRad.insyn, 'upptagen')
    assert.equal(annasRad.handelser.length, 1)
    const text = JSON.stringify(upptagen.data)
    assert.ok(!text.includes('Annas hemliga möte'), 'titeln läckte')
    assert.ok(!text.includes('Rum 9'), 'platsen läckte')
    assert.ok(!text.includes('Mycket känsligt'), 'beskrivningen läckte')
    assert.ok(!text.includes(händelse.data.handelse.id), 'händelsens id läckte')
    assert.deepEqual(Object.keys(annasRad.handelser[0]).sort(),
      ['helaDagen', 'insyn', 'slutDatum', 'slutTid', 'startDatum', 'startTid'])
    assert.equal(annasRad.handelser[0].startTid, '09:00')

    // Anna höjer själv insynen.
    await s.json(`/api/arbetsgrupper/${grupp.id}/medlemskap`, {
      ...jsonInit({ insyn: 'detaljer' }, 'PUT'),
      headers: anna.headers,
    })
    const detaljer = await s.json(`/api/arbetsgrupper/${grupp.id}/kalender?fran=${dag}&till=${dag}`, {
      headers: hugo.headers,
    })
    const med = detaljer.data.personer.find((p) => p.id === anna.id)
    assert.equal(med.insyn, 'detaljer')
    assert.equal(med.handelser[0].titel, 'Annas hemliga möte')
    assert.equal(med.handelser[0].plats, 'Rum 9')
    // Beskrivningen följer aldrig med, inte ens med detaljer.
    assert.ok(!JSON.stringify(detaljer.data).includes('Mycket känsligt'))
  } finally {
    await s.stäng()
  }
})

test('den som inte är medlem ser inte gruppens kalender', async () => {
  nollställTak()
  const s = await startaAuth()
  try {
    const { hugo, anna } = await uppsättning(s)
    const grupp = (await s.json('/api/arbetsgrupper', {
      ...jsonInit({ namn: 'Bara Hugo' }, 'POST'),
      headers: hugo.headers,
    })).data.grupp
    const dag = omDagar(2)
    const svar = await s.json(`/api/arbetsgrupper/${grupp.id}/kalender?fran=${dag}&till=${dag}`, {
      headers: anna.headers,
    })
    assert.equal(svar.svar.status, 404)
    const läsa = await s.json(`/api/arbetsgrupper/${grupp.id}`, { headers: anna.headers })
    assert.equal(läsa.svar.status, 404)
    const ändra = await s.json(`/api/arbetsgrupper/${grupp.id}`, {
      ...jsonInit({ namn: 'Kapad' }, 'PUT'),
      headers: anna.headers,
    })
    assert.equal(ändra.svar.status, 403)
  } finally {
    await s.stäng()
  }
})

test('ingen kan läggas som resurs utan att själv ha gått med på det', async () => {
  nollställTak()
  const s = await startaAuth()
  try {
    const { hugo, anna } = await uppsättning(s)

    // Att känna till ett person-id räcker inte.
    const utan = await s.json('/api/bokning/typer', {
      ...jsonInit({ namn: 'Två', langd: 30, dagar: ALLA_DAGAR, resurser: [anna.id] }, 'POST'),
      headers: hugo.headers,
    })
    assert.equal(utan.svar.status, 403)

    const grupp = (await s.json('/api/arbetsgrupper', {
      ...jsonInit({ namn: 'Kontoret', medlemmar: [anna.id] }, 'POST'),
      headers: hugo.headers,
    })).data.grupp

    // Inte heller en inbjudan räcker.
    const inbjuden = await s.json('/api/bokning/typer', {
      ...jsonInit({ namn: 'Två', langd: 30, dagar: ALLA_DAGAR, resurser: [anna.id] }, 'POST'),
      headers: hugo.headers,
    })
    assert.equal(inbjuden.svar.status, 403)

    // Medlemskap utan samtycke till bokning räcker inte.
    await s.json(`/api/arbetsgrupper/${grupp.id}/medlemskap`, {
      ...jsonInit({ medlemskap: 'medlem' }, 'PUT'),
      headers: anna.headers,
    })
    const medlem = await s.json('/api/bokning/typer', {
      ...jsonInit({ namn: 'Två', langd: 30, dagar: ALLA_DAGAR, resurser: [anna.id] }, 'POST'),
      headers: hugo.headers,
    })
    assert.equal(medlem.svar.status, 403)

    // Samtycke i gruppen men ingen påslagen bokningsprofil räcker inte heller.
    await s.json(`/api/arbetsgrupper/${grupp.id}/medlemskap`, {
      ...jsonInit({ bokningsbar: true }, 'PUT'),
      headers: anna.headers,
    })
    const utanProfil = await s.json('/api/bokning/typer', {
      ...jsonInit({ namn: 'Två', langd: 30, dagar: ALLA_DAGAR, resurser: [anna.id] }, 'POST'),
      headers: hugo.headers,
    })
    assert.equal(utanProfil.svar.status, 403)

    // Först när Anna själv slagit på sin bokningsprofil går det.
    await s.json('/api/bokning/profil', {
      ...jsonInit({ bokningsbar: true, dagar: ALLA_DAGAR, framforhallningTimmar: 0 }, 'PUT'),
      headers: anna.headers,
    })
    const klar = await s.json('/api/bokning/typer', {
      ...jsonInit({ namn: 'Två', langd: 30, dagar: ALLA_DAGAR, framforhallningTimmar: 0, resurser: [anna.id] }, 'POST'),
      headers: hugo.headers,
    })
    assert.equal(klar.svar.status, 201, JSON.stringify(klar.data))
    assert.deepEqual(klar.data.bokningstyp.resurser.map((r) => r.id), [hugo.id, anna.id])

    // Och Anna kan ta tillbaka sitt samtycke.
    await s.json('/api/bokning/profil', {
      ...jsonInit({ bokningsbar: false }, 'PUT'),
      headers: anna.headers,
    })
    const åter = await s.json('/api/bokning/typer', {
      ...jsonInit({ namn: 'Tre', langd: 30, dagar: ALLA_DAGAR, resurser: [anna.id] }, 'POST'),
      headers: hugo.headers,
    })
    assert.equal(åter.svar.status, 403)
  } finally {
    await s.stäng()
  }
})

test('en bokningslänk med flera resurser kräver att alla är lediga', async () => {
  nollställTak()
  const s = await startaAuth()
  try {
    const { hugo, anna } = await uppsättning(s)
    const grupp = (await s.json('/api/arbetsgrupper', {
      ...jsonInit({ namn: 'Kontoret', medlemmar: [anna.id] }, 'POST'),
      headers: hugo.headers,
    })).data.grupp
    await s.json(`/api/arbetsgrupper/${grupp.id}/medlemskap`, {
      ...jsonInit({ medlemskap: 'medlem', bokningsbar: true }, 'PUT'),
      headers: anna.headers,
    })
    await s.json('/api/bokning/profil', {
      ...jsonInit({ bokningsbar: true, dagar: ALLA_DAGAR, framforhallningTimmar: 0 }, 'PUT'),
      headers: anna.headers,
    })

    const dag = omDagar(3)
    // Anna är upptagen 09:00–10:00, Hugo är ledig hela dagen.
    await s.json('/api/kalender', {
      ...jsonInit({ titel: 'Annas möte', startDatum: dag, startTid: '09:00', slutDatum: dag, slutTid: '10:00' }, 'POST'),
      headers: anna.headers,
    })

    const typ = (await s.json('/api/bokning/typer', {
      ...jsonInit({
        namn: 'Tillsammans', langd: 30, dagar: ALLA_DAGAR, framforhallningTimmar: 0, resurser: [anna.id],
      }, 'POST'),
      headers: hugo.headers,
    })).data.bokningstyp
    assert.equal(typ.resurser.length, 2)

    const publik = await s.json(`/api/boka/${typ.token}`)
    assert.equal(publik.data.bokning.flera, true)
    assert.deepEqual(publik.data.bokning.vardar.map((v) => v.namn).sort(), ['Test Anna', 'Test Hugo'])

    const tider = await s.json(`/api/boka/${typ.token}/tider?fran=${dag}&till=${dag}`)
    const kvar = tider.data.dagar.find((d) => d.datum === dag).tider.map((t) => t.tid)
    assert.ok(!kvar.includes('09:00'), 'snittet, inte unionen: Annas möte stänger tiden')
    assert.ok(!kvar.includes('09:30'))
    assert.ok(kvar.includes('10:00'))
    // Ingen antydan om vems kalender som stängde tiden.
    assert.ok(!JSON.stringify(tider.data).includes('Annas möte'))

    const bokad = await s.json(`/api/boka/${typ.token}/boka`, jsonInit({
      namn: 'Kim', epost: 'kim@example.net', datum: dag, tid: '11:00',
    }, 'POST'))
    assert.equal(bokad.svar.status, 201)

    // Mötet ska ligga hos båda: en händelse med båda som deltagare.
    const kalender = await s.json(`/api/kalender?fran=${dag}&till=${dag}`, { headers: hugo.headers })
    const möte = kalender.data.handelser.find((h) => h.startTid === '11:00')
    assert.deepEqual(möte.deltagare.map((d) => d.id).sort(), [hugo.id, anna.id].sort())

    // ics bär båda värdarna som gäster plus den som bokat.
    assert.match(bokad.data.ics, /ATTENDEE;RSVP=FALSE:mailto:kim@example\.net/)
    assert.match(bokad.data.ics, /ATTENDEE;RSVP=FALSE:mailto:test-anna@example\.org/)

    // Avbokning tar bort det hos alla.
    await s.json(`/api/boka/bokning/${bokad.data.bokning.id}/avboka`,
      jsonInit({ nyckel: bokad.data.nyckel }, 'POST'))
    const efter = await s.json(`/api/kalender?fran=${dag}&till=${dag}`, { headers: hugo.headers })
    assert.ok(!efter.data.handelser.some((h) => h.startTid === '11:00'), 'mötet ska vara borta hos alla')
  } finally {
    await s.stäng()
  }
})

test('två samtidiga bokningar som delar en resurs: bara en lyckas', async () => {
  nollställTak()
  const s = await startaAuth()
  try {
    const { hugo, anna } = await uppsättning(s)
    const grupp = (await s.json('/api/arbetsgrupper', {
      ...jsonInit({ namn: 'Kontoret', medlemmar: [anna.id] }, 'POST'),
      headers: hugo.headers,
    })).data.grupp
    await s.json(`/api/arbetsgrupper/${grupp.id}/medlemskap`, {
      ...jsonInit({ medlemskap: 'medlem', bokningsbar: true }, 'PUT'),
      headers: anna.headers,
    })
    await s.json('/api/bokning/profil', {
      ...jsonInit({ bokningsbar: true, dagar: ALLA_DAGAR, framforhallningTimmar: 0 }, 'PUT'),
      headers: anna.headers,
    })

    // Två länkar med överlappande resursgrupper: Hugo finns i båda.
    const bada = (await s.json('/api/bokning/typer', {
      ...jsonInit({
        namn: 'Tillsammans', langd: 30, dagar: ALLA_DAGAR, framforhallningTimmar: 0, resurser: [anna.id],
      }, 'POST'),
      headers: hugo.headers,
    })).data.bokningstyp
    const ensam = (await s.json('/api/bokning/typer', {
      ...jsonInit({ namn: 'Bara Hugo', langd: 30, dagar: ALLA_DAGAR, framforhallningTimmar: 0 }, 'POST'),
      headers: hugo.headers,
    })).data.bokningstyp

    const dag = omDagar(4)
    const svar = await Promise.all([
      s.json(`/api/boka/${bada.token}/boka`, jsonInit({
        namn: 'Kim', epost: 'kim@example.net', datum: dag, tid: '13:00',
      }, 'POST')),
      s.json(`/api/boka/${ensam.token}/boka`, jsonInit({
        namn: 'Robin', epost: 'robin@example.net', datum: dag, tid: '13:00',
      }, 'POST')),
    ])
    assert.deepEqual(svar.map((p) => p.svar.status).sort(), [201, 409],
      JSON.stringify(svar.map((p) => p.data)))
    const kalender = await s.json(`/api/kalender?fran=${dag}&till=${dag}`, { headers: hugo.headers })
    assert.equal(kalender.data.handelser.filter((h) => h.startTid === '13:00').length, 1)
  } finally {
    await s.stäng()
  }
})

test('en valfri resurs är en pool: någon av dem måste vara ledig', async () => {
  nollställTak()
  const s = await startaAuth()
  try {
    const { hugo, anna } = await uppsättning(s)
    // En tredje person behövs för att pool-valet ska gå att skilja från en
    // vanlig obligatorisk resurs.
    const bo = await skapaAnvandare(s.dataDir, {
      namn: 'Test Bo',
      epost: 'test-bo@example.org',
      losenordHash: await s.auth.hashLosenord('test1234'),
    })
    const boInloggad = await s.loggaIn('test-bo@example.org')
    const boHuvud = { 'content-type': 'application/json', cookie: boInloggad.cookie }

    const grupp = (await s.json('/api/arbetsgrupper', {
      ...jsonInit({ namn: 'Kontoret', medlemmar: [anna.id, bo.id] }, 'POST'),
      headers: hugo.headers,
    })).data.grupp
    for (const headers of [anna.headers, boHuvud]) {
      await s.json(`/api/arbetsgrupper/${grupp.id}/medlemskap`, {
        ...jsonInit({ medlemskap: 'medlem', bokningsbar: true }, 'PUT'),
        headers,
      })
      await s.json('/api/bokning/profil', {
        ...jsonInit({ bokningsbar: true, dagar: ALLA_DAGAR, framforhallningTimmar: 0 }, 'PUT'),
        headers,
      })
    }

    const dag = omDagar(5)
    // Anna är upptagen 09:00–10:00, Bo är ledig.
    await s.json('/api/kalender', {
      ...jsonInit({ titel: 'Annas möte', startDatum: dag, startTid: '09:00', slutDatum: dag, slutTid: '10:00' }, 'POST'),
      headers: anna.headers,
    })

    const typ = (await s.json('/api/bokning/typer', {
      ...jsonInit({
        namn: 'Någon av oss',
        langd: 30,
        dagar: ALLA_DAGAR,
        framforhallningTimmar: 0,
        resurser: [{ id: anna.id, valfri: true }, { id: bo.id, valfri: true }],
      }, 'POST'),
      headers: hugo.headers,
    })).data.bokningstyp
    assert.equal(typ.resurser.find((r) => r.id === anna.id).valfri, true)
    assert.equal(typ.resurser.find((r) => r.id === hugo.id).valfri, false)

    const tider = await s.json(`/api/boka/${typ.token}/tider?fran=${dag}&till=${dag}`)
    const kvar = tider.data.dagar.find((d) => d.datum === dag).tider.map((t) => t.tid)
    assert.ok(kvar.includes('09:00'), 'Bo är ledig, så tiden ska erbjudas')

    // Bokningen ska landa hos Hugo och Bo, inte hos upptagna Anna.
    const bokad = await s.json(`/api/boka/${typ.token}/boka`, jsonInit({
      namn: 'Kim', epost: 'kim@example.net', datum: dag, tid: '09:00',
    }, 'POST'))
    assert.equal(bokad.svar.status, 201, JSON.stringify(bokad.data))
    const kalender = await s.json(`/api/kalender?fran=${dag}&till=${dag}`, { headers: hugo.headers })
    const möte = kalender.data.handelser.find((h) => h.startTid === '09:00' && h.titel.includes('Kim'))
    assert.deepEqual(möte.deltagare.map((d) => d.id).sort(), [hugo.id, bo.id].sort())

    // Nu är både Anna och Bo upptagna 09:00 — poolen är tom.
    const efter = await s.json(`/api/boka/${typ.token}/tider?fran=${dag}&till=${dag}`)
    const sedan = efter.data.dagar.find((d) => d.datum === dag).tider.map((t) => t.tid)
    assert.ok(!sedan.includes('09:00'), 'ingen i poolen är ledig längre')
  } finally {
    await s.stäng()
  }
})
