import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { skapaFranData } from '../../server/ai.mjs'

test('AI-data blir ett kalkylark med tal, text och formler', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-ai-ark-'))
  try {
    const resultat = await skapaFranData(dataDir, {
      mål: 'ark',
      titel: 'AI-budget',
      ark: {
        blad: [{
          namn: 'Budget',
          rader: [
            ['Post', 'Belopp'],
            ['Boende', 12000],
            ['Summa', '=SUM(B2:B2)'],
          ],
        }],
      },
    }, 'Skapa en budget')
    assert.equal(resultat.app, 'ark')
    const bok = JSON.parse(await readFile(join(dataDir, 'ark', `${resultat.id}.json`), 'utf8'))
    assert.equal(bok.blad[0].namn, 'Budget')
    assert.equal(bok.blad[0].celler.A2.v, 'Boende')
    assert.equal(bok.blad[0].celler.B2.v, 12000)
    assert.equal(bok.blad[0].celler.B3.f, '=SUM(B2:B2)')
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
})

test('AI-data blir ett dokument och saneringen gäller', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-ai-dok-'))
  try {
    const resultat = await skapaFranData(dataDir, {
      mål: 'dokument',
      titel: 'AI-protokoll',
      dokument: {
        block: [
          { typ: 'rubrik', niva: 1, runs: [{ text: 'Protokoll' }] },
          { typ: 'stycke', runs: [{ text: 'Beslut', lank: { href: 'javascript:alert(1)' } }] },
        ],
      },
    }, 'Skapa ett protokoll')
    assert.equal(resultat.app, 'dokument')
    const dok = JSON.parse(await readFile(join(dataDir, 'dokument', `${resultat.id}.json`), 'utf8'))
    assert.equal(dok.block[0].typ, 'rubrik')
    assert.equal(dok.block[1].runs[0].lank, undefined)
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
})

test('AI-data blir en ritning', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-ai-rita-'))
  try {
    const resultat = await skapaFranData(dataDir, {
      mål: 'ritning',
      titel: 'AI-flöde',
      ritning: {
        sidor: [{
          bakgrund: '#ffffff',
          element: [{ typ: 'form', form: 'rektangel', x: 60, y: 60, bredd: 300, hojd: 140, fyllning: '#e8f0fe' }],
        }],
      },
    }, 'Rita ett flödesschema')
    assert.equal(resultat.app, 'ritning')
    const ritning = JSON.parse(await readFile(join(dataDir, 'ritningar', `${resultat.id}.json`), 'utf8'))
    assert.equal(ritning.sidor[0].element[0].form, 'rektangel')
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
})

test('AI-data blir en kalenderhändelse med dikterad tid', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-ai-kal-'))
  try {
    const resultat = await skapaFranData(dataDir, {
      mål: 'kalender',
      titel: 'Avstämning',
      kalender: { startDatum: '2026-12-01', startTid: '14:00', slutTid: '14:30', plats: 'Rum 3' },
    }, 'Boka avstämning')
    assert.equal(resultat.app, 'kalender')
    assert.equal(resultat.datum, '2026-12-01')
    const fil = JSON.parse(await readFile(join(dataDir, 'kalender', `${resultat.id}.json`), 'utf8'))
    assert.equal(fil.startTid, '14:00')
    assert.equal(fil.plats, 'Rum 3')
    assert.equal(fil.helaDagen, false)
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
})

test('AI-data utan tid blir en heldagshändelse', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-ai-kal-heldag-'))
  try {
    const resultat = await skapaFranData(dataDir, {
      mål: 'kalender',
      titel: 'Studiedag',
      kalender: { startDatum: '2026-12-02' },
    }, 'Boka en studiedag')
    const fil = JSON.parse(await readFile(join(dataDir, 'kalender', `${resultat.id}.json`), 'utf8'))
    assert.equal(fil.helaDagen, true)
    assert.equal(fil.startTid, null)
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
})

test('AI-data blir flera uppgifter i samma, namngivna lista', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-ai-todo-'))
  try {
    const resultat = await skapaFranData(dataDir, {
      mål: 'uppgifter',
      titel: 'Ärenden',
      uppgifter: {
        lista: 'Hushåll',
        todos: [{ titel: 'Handla mjölk' }, { titel: 'Posta brevet', forfaller: '2026-12-05' }],
      },
    }, 'Handla mjölk och posta brevet')
    assert.equal(resultat.app, 'uppgifter')
    const skapad = JSON.parse(await readFile(join(dataDir, 'uppgifter', 'uppgifter', `${resultat.id}.json`), 'utf8'))
    assert.equal(skapad.titel, 'Handla mjölk')

    const listnamn = await readdir(join(dataDir, 'uppgifter', 'listor'))
    assert.equal(listnamn.length, 1)
    const lista = JSON.parse(await readFile(join(dataDir, 'uppgifter', 'listor', listnamn[0]), 'utf8'))
    assert.equal(lista.namn, 'Hushåll')
    assert.equal(skapad.listaId, lista.id)

    const uppgiftsnamn = await readdir(join(dataDir, 'uppgifter', 'uppgifter'))
    assert.equal(uppgiftsnamn.length, 2)
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
})

test('AI-data blir ett mailutkast utan påhittad mottagare', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-ai-mail-'))
  try {
    const resultat = await skapaFranData(dataDir, {
      mål: 'mail',
      titel: 'Budgetfrågan',
      mail: { amne: 'Budgetfrågan', text: 'Hej,\n\nSer vi till att...' },
    }, 'Skriv ett mail om budgetfrågan')
    assert.equal(resultat.app, 'mail')
    const brev = JSON.parse(await readFile(join(dataDir, 'mail', `${resultat.id}.json`), 'utf8'))
    assert.equal(brev.mapp, 'utkast')
    assert.equal(brev.amne, 'Budgetfrågan')
    assert.deepEqual(brev.till, [])
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
})

test('AI-data blir en kontakt — men bara med en riktig e-postadress', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-ai-kontakt-'))
  try {
    await assert.rejects(
      () => skapaFranData(dataDir, { mål: 'kontakt', titel: 'Anna', kontakt: { namn: 'Anna' } }, 'Lägg till Anna'),
      /e-postadress/,
    )
    const resultat = await skapaFranData(dataDir, {
      mål: 'kontakt',
      titel: 'Anna Svensson',
      kontakt: { namn: 'Anna Svensson', epost: 'anna@exempel.se', foretag: 'Acme' },
    }, 'Lägg till Anna Svensson, anna@exempel.se')
    assert.equal(resultat.app, 'kontakter')
    const kontakt = JSON.parse(await readFile(join(dataDir, 'kontakter', `${resultat.id}.json`), 'utf8'))
    assert.equal(kontakt.epost, 'anna@exempel.se')
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
})

test('AI-data blir ett projekt med faser och ett beroende löst via titel', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-ai-projekt-'))
  try {
    const resultat = await skapaFranData(dataDir, {
      mål: 'projekt',
      titel: 'Webblansering',
      projekt: {
        faser: [{ namn: 'Planering' }, { namn: 'Lansering' }],
        uppgifter: [
          { titel: 'Skriv kravspec', start: '2026-12-01', slut: '2026-12-05', fas: 'Planering' },
          {
            titel: 'Publicera sidan',
            start: '2026-12-08',
            slut: '2026-12-10',
            fas: 'Lansering',
            beroendeAv: ['Skriv kravspec'],
          },
        ],
      },
    }, 'Sätt upp ett projekt för webblanseringen')
    assert.equal(resultat.app, 'projekt')
    const projekt = JSON.parse(await readFile(join(dataDir, 'projekt', `${resultat.id}.json`), 'utf8'))
    assert.equal(projekt.faser.length, 2)
    const kravspec = projekt.uppgifter.find((u) => u.titel === 'Skriv kravspec')
    const publicera = projekt.uppgifter.find((u) => u.titel === 'Publicera sidan')
    assert.equal(publicera.beroenden[0], kravspec.id)
    assert.equal(kravspec.fas, projekt.faser.find((f) => f.namn === 'Planering').id)
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
})

test('AI-data med namnlösa faser droppar dem i stället för att hitta på "Fas"', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-ai-projekt-namnlos-'))
  try {
    const resultat = await skapaFranData(dataDir, {
      mål: 'projekt',
      titel: 'Fiskodling',
      projekt: {
        faser: [{ farg: '#1a73e8' }, { namn: '' }, { namn: '   ' }],
        uppgifter: [{ titel: 'Samla information', start: '2026-11-11', slut: '2026-11-18' }],
      },
    }, 'Sätt upp ett fiskodlingsprojekt')
    const projekt = JSON.parse(await readFile(join(dataDir, 'projekt', `${resultat.id}.json`), 'utf8'))
    assert.deepEqual(projekt.faser, [])
    assert.equal(projekt.uppgifter[0].fas, null)
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
})

test('AI-data blir en presentation', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-ai-pres-'))
  try {
    const resultat = await skapaFranData(dataDir, {
      mål: 'presentation',
      titel: 'AI-bilder',
      presentation: {
        slides: [{
          bakgrund: '#ffffff',
          anteckningar: 'Notering',
          element: [
            {
              typ: 'text',
              x: 40,
              y: 40,
              bredd: 800,
              hojd: 100,
              runs: [{ text: 'Rubrik', storlek: 40, fet: true }],
            },
          ],
        }],
      },
    }, 'Skapa en presentation')
    assert.equal(resultat.app, 'presentation')
    const pres = JSON.parse(await readFile(join(dataDir, 'presentationer', `${resultat.id}.json`), 'utf8'))
    assert.equal(pres.slides[0].element[0].runs[0].text, 'Rubrik')
    assert.equal(pres.slides[0].anteckningar, 'Notering')
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
})

test('transkribering lämnar inte ut svarets innehåll vid tjänstefel', async t => {
  const { transkribera } = await import('../../server/ai.mjs')
  t.mock.method(globalThis, 'fetch', async () => new Response('Privat transkript', { status: 403 }))
  await assert.rejects(transkribera(Buffer.from('test')), fel => {
    assert.doesNotMatch(fel.message, /Privat transkript/)
    assert.equal(fel.status, 502)
    return true
  })
})
