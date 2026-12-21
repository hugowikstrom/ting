import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { saneraProjekt, listaProjekt, skapaProjekt, sparaProjekt } from '../../server/projekt.mjs'

test('en milstolpe låser slut till start oavsett vad klienten skickar', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-projekt-milstolpe-'))
  try {
    const projekt = await skapaProjekt(dataDir, {
      titel: 'Test',
      uppgifter: [
        { titel: 'Lansering', typ: 'milstolpe', start: '2026-06-01', slut: '2026-06-15' },
      ],
    })
    assert.equal(projekt.uppgifter[0].typ, 'milstolpe')
    assert.equal(projekt.uppgifter[0].slut, '2026-06-01')
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
})

test('typ som saknas eller är okänt blir en vanlig uppgift', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-projekt-typ-'))
  try {
    const projekt = await skapaProjekt(dataDir, {
      titel: 'Test',
      uppgifter: [
        { titel: 'A', start: '2026-06-01', slut: '2026-06-05' },
        { titel: 'B', typ: 'nagot-påhittat', start: '2026-06-01', slut: '2026-06-05' },
      ],
    })
    assert.equal(projekt.uppgifter[0].typ, 'uppgift')
    assert.equal(projekt.uppgifter[1].typ, 'uppgift')
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
})

test('en fas utan namn sparas aldrig — samma princip gäller vid spara som vid skapa', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-projekt-fasnamn-'))
  try {
    const projekt = await skapaProjekt(dataDir, { titel: 'Test', faser: [{ namn: 'Planering' }] })
    const resultat = await sparaProjekt(dataDir, projekt.id, {
      version: 1,
      titel: 'Test',
      faser: [{ namn: '' }, { namn: 'Planering' }],
      uppgifter: [],
    })
    assert.equal(resultat.projekt.faser.length, 1)
    assert.equal(resultat.projekt.faser[0].namn, 'Planering')
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
})

test('ett beroende som sluter en cirkel tas bort när projektet sparas', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-projekt-cirkel-'))
  try {
    const a = '11111111-1111-4111-8111-111111111111'
    const b = '22222222-2222-4222-8222-222222222222'
    const c = '33333333-3333-4333-8333-333333333333'
    const projekt = await skapaProjekt(dataDir, {
      titel: 'Cirkel',
      uppgifter: [
        { id: a, titel: 'A', start: '2026-06-01', slut: '2026-06-02', beroenden: [c, a] },
        { id: b, titel: 'B', start: '2026-06-03', slut: '2026-06-04', beroenden: [a] },
        { id: c, titel: 'C', start: '2026-06-05', slut: '2026-06-06', beroenden: [b] },
      ],
    })
    const [ua, ub, uc] = projekt.uppgifter
    assert.equal(ua.beroenden.includes(a), false, 'ingen uppgift beror på sig själv')
    // Kedjan A → B → C → A bryts på exakt ett ställe; övriga beroenden behålls.
    const kvar = ua.beroenden.length + ub.beroenden.length + uc.beroenden.length
    assert.equal(kvar, 2)
    const beror = new Map(projekt.uppgifter.map((u) => [u.id, u.beroenden]))
    for (const startId of [a, b, c]) {
      const kö = [...beror.get(startId)]
      const sedda = new Set()
      while (kö.length) {
        const id = kö.pop()
        assert.notEqual(id, startId, 'ingen kedja leder tillbaka till sin början')
        if (sedda.has(id)) continue
        sedda.add(id)
        kö.push(...beror.get(id))
      }
    }
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
})

test('en sparning utan giltig uppgiftslista behåller de uppgifter som finns', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-projekt-behall-'))
  try {
    const projekt = await skapaProjekt(dataDir, {
      titel: 'Behåll',
      faser: [{ namn: 'Fas' }],
      uppgifter: [{ titel: 'A', start: '2026-06-01', slut: '2026-06-02' }],
    })
    const ett = await sparaProjekt(dataDir, projekt.id, { version: 1, uppgifter: 'trasigt', faser: null })
    assert.equal(ett.projekt.uppgifter.length, 1)
    assert.equal(ett.projekt.faser.length, 1)
    const två = await sparaProjekt(dataDir, projekt.id, { version: 2, uppgifter: [] })
    assert.equal(två.projekt.uppgifter.length, 0, 'en tom lista är däremot ett giltigt sätt att tömma')
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
})

test('en uppgift pekar aldrig på en fas som inte finns', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-projekt-fas-'))
  try {
    const projekt = await skapaProjekt(dataDir, {
      titel: 'Fas',
      uppgifter: [{ titel: 'A', start: '2026-06-01', slut: '2026-06-02', fas: '44444444-4444-4444-8444-444444444444' }],
    })
    assert.equal(projekt.uppgifter[0].fas, null)
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
})

test('projektlistan visar hur långt varje projekt har kommit', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-projekt-lista-'))
  try {
    await skapaProjekt(dataDir, {
      titel: 'Läge',
      uppgifter: [
        { titel: 'A', start: '2020-06-01', slut: '2020-06-02', framsteg: 100, status: 'klar' },
        { titel: 'B', start: '2020-06-03', slut: '2020-06-04', framsteg: 0, status: 'pagar' },
      ],
    })
    const [post] = await listaProjekt(dataDir)
    assert.equal(post.antalUppgifter, 2)
    assert.equal(post.klara, 1)
    assert.equal(post.framsteg, 50)
    assert.equal(post.forsenade, 1)
    assert.equal(post.slut, '2020-06-04')
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
})

test('beroenden till bortsorterade uppgifter rensas och dubbla id:n skiljs åt', async () => {
  const a = '11111111-1111-4111-8111-111111111111'
  const b = '22222222-2222-4222-8222-222222222222'
  const { uppgifter } = await saneraProjekt(null, {
    uppgifter: [{ id: a, titel: 'A', beroenden: [b] }, { id: b, titel: '' }, { id: a, titel: 'B' }],
  })
  assert.deepEqual(uppgifter[0].beroenden, [])
  assert.notEqual(uppgifter[0].id, uppgifter[1].id)
})

test('dubbla fas-id visar inte samma uppgift två gånger', async () => {
  const id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
  const { faser } = await saneraProjekt('', { faser: [{ id, namn: 'A' }, { id, namn: 'B' }] })
  assert.notEqual(faser[0].id, faser[1].id)
})

test('baslinjen behåller även borttagna uppgifter, faktiska datum kräver klar status', async () => {
  const rad = { id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', titel: 'Mål', start: '2026-03-01', slut: '2026-03-20' }
  const plan = await saneraProjekt('', {
    baslinje: { datum: rad.start, rader: [null, { ...rad, slut: '2026-02-31' }, rad, rad] },
    uppgifter: [
      { titel: 'Öppen', klardatum: rad.slut },
      { titel: 'Klar', status: 'klar', klardatum: rad.start },
    ],
  })
  assert.deepEqual(plan.baslinje.rader, [rad])
  assert.deepEqual(plan.uppgifter.map(u => u.klardatum), [null, rad.start])
})

test('äldre klienter bevarar uppgiftskopplingen och null tar bort den', async () => {
  const kort = { id: '00000000-0000-4000-8000-000000000001', titel: 'Granska' }
  const tidigare = new Map([[kort.id, { ...kort, uppgiftId: 'original' }]])
  const { uppgifter } = await saneraProjekt('', { uppgifter: [
    kort, { ...kort, id: undefined, uppgiftId: 'fel?id' },
  ] }, {}, tidigare)
  assert.equal(uppgifter[0].uppgiftId, 'original')
  assert.equal(uppgifter[1].uppgiftId, null)
  const ändrat = await saneraProjekt('', { uppgifter: [{ ...kort, uppgiftId: null }] }, {}, tidigare)
  assert.equal(ändrat.uppgifter[0].uppgiftId, null)
})

test('även status härledd från framsteg får klardatum och äldre klienter bevarar utfallet', async () => {
  const { uppgifter: [klar] } = await saneraProjekt('', { uppgifter: [{ titel: 'Mål', framsteg: 100 }] })
  assert.equal(klar.status, 'klar')
  assert.match(klar.klardatum, /^\d{4}-\d{2}-\d{2}$/)
  const tidigare = new Map([[klar.id, klar]])
  const ny = await saneraProjekt('', { uppgifter: [{ ...klar, klardatum: undefined }] }, {}, tidigare)
  assert.equal(ny.uppgifter[0].klardatum, klar.klardatum)
})

test('veckohistoriken räknas av servern och sparar inga raderade titlar', async t => {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-projekt-vecka-'))
  t.after(() => rm(dataDir, { recursive: true, force: true }))
  const p = await skapaProjekt(dataDir)
  const { projekt: ny } = await sparaProjekt(dataDir, p.id, {
    version: 1, uppgifter: [{ titel: 'Återblick' }], historik: [{ text: 'Fel' }],
  })
  const { projekt: tom } = await sparaProjekt(dataDir, p.id, { version: 2, uppgifter: [] })
  assert.deepEqual(tom.historik.map(h => h.text), ['Borttagen', 'Tillagd'])
  assert.ok(tom.historik.every(h => h.id === ny.uppgifter[0].id))
  assert.ok(!JSON.stringify(tom.historik).includes('Återblick'))
})

test('konflikter omfattar inneslutna arbeten och gemensam slutdag men inte nästa dag', async () => {
  const { krockar } = await import('../../web/projekt/uppfoljning.js')
  const jobb = [['01','08'], ['02','03'], ['08','08'], ['09','10']].map(([start, slut]) => ({ start, slut }))
  assert.deepEqual(krockar(jobb), jobb.slice(0, 3))
})

test('nytt arbete utan datum börjar på samma lokala dag som utfallet', async t => {
  const zon = process.env.TZ
  process.env.TZ = 'Europe/Stockholm'
  t.after(() => {
    if (zon === undefined) delete process.env.TZ
    else process.env.TZ = zon
  })
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-20T23:30:00Z') })
  const { uppgifter: [u] } = await saneraProjekt('', { uppgifter: [{ titel: 'Nattpass', status: 'klar' }] })
  assert.equal(u.start, '2026-12-21')
  assert.equal(u.start, u.klardatum)
})
