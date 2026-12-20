// Vaktar formatet på web/nytt/nytt.json så att sidan Nytt i ting inte går
// sönder när filen fylls på för hand. Reglerna står i docs/utveckling/nytt.md.

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

const TYPER = ['funktion', 'rattning', 'iakttagelse', 'jamforelse']
const APPAR = [
  'ting', 'drive', 'dokument', 'ark', 'presentation', 'rita', 'mail', 'meet',
  'kalender', 'uppgifter', 'projekt', 'kontakter',
]
const FÄLT = ['datum', 'typ', 'app', 'rubrik', 'text']

const poster = JSON.parse(await readFile(new URL('../../web/nytt/nytt.json', import.meta.url), 'utf8'))

function var_(post, index) {
  return `post ${index + 1} (${post?.rubrik ?? 'utan rubrik'})`
}

test('nyhetsfilen är en lista med minst en post', () => {
  assert.ok(Array.isArray(poster))
  assert.ok(poster.length > 0)
})

test('varje post har exakt de fem fälten som text', () => {
  poster.forEach((post, index) => {
    assert.deepEqual(Object.keys(post).sort(), [...FÄLT].sort(), var_(post, index))
    for (const fält of FÄLT) {
      assert.equal(typeof post[fält], 'string', `${var_(post, index)}: ${fält}`)
      assert.equal(post[fält], post[fält].trim(), `${var_(post, index)}: ${fält} har blanksteg i kanten`)
      assert.ok(post[fält].length > 0, `${var_(post, index)}: ${fält} är tomt`)
    }
  })
})

test('datum är riktiga dagar och inte i framtiden', () => {
  // En dags marginal för tidszoner.
  const gräns = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)
  poster.forEach((post, index) => {
    assert.match(post.datum, /^\d{4}-\d{2}-\d{2}$/, var_(post, index))
    const d = new Date(`${post.datum}T00:00:00Z`)
    assert.equal(d.toISOString().slice(0, 10), post.datum, `${var_(post, index)}: ${post.datum} finns inte`)
    assert.ok(post.datum <= gräns, `${var_(post, index)}: ${post.datum} ligger i framtiden`)
  })
})

test('typ och app är kända värden', () => {
  poster.forEach((post, index) => {
    assert.ok(TYPER.includes(post.typ), `${var_(post, index)}: okänd typ ${post.typ}`)
    assert.ok(APPAR.includes(post.app), `${var_(post, index)}: okänd app ${post.app}`)
  })
})

test('rubrik och text håller sig korta och saknar utropstecken', () => {
  poster.forEach((post, index) => {
    assert.ok(post.rubrik.length <= 80, `${var_(post, index)}: rubriken är ${post.rubrik.length} tecken`)
    assert.ok(post.text.length <= 600, `${var_(post, index)}: texten är ${post.text.length} tecken`)
    assert.ok(!/!/.test(post.rubrik + post.text), `${var_(post, index)}: utropstecken`)
  })
})

test('senaste dagen står överst och ingen post är dubblerad', () => {
  const sedda = new Set()
  poster.forEach((post, index) => {
    if (index > 0) {
      assert.ok(poster[index - 1].datum >= post.datum, `${var_(post, index)} står efter en äldre dag`)
    }
    const nyckel = `${post.datum}|${post.app}|${post.rubrik}`
    assert.ok(!sedda.has(nyckel), `${var_(post, index)} finns två gånger`)
    sedda.add(nyckel)
  })
})

test('sidans kod känner till samma typer och appar som testet', async () => {
  const kod = await readFile(new URL('../../web/nytt/app.js', import.meta.url), 'utf8')
  for (const nyckel of [...TYPER, ...APPAR]) {
    assert.match(kod, new RegExp(`^  ${nyckel}: '`, 'm'), `${nyckel} saknas i web/nytt/app.js`)
  }
})
