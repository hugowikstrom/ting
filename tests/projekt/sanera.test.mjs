import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { skapaProjekt, sparaProjekt } from '../../server/projekt.mjs'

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
