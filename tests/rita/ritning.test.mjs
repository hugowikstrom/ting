import test from 'node:test'
import assert from 'node:assert/strict'
import { saneraRitning } from '../../server/rita.mjs'

function spara(element) {
  return saneraRitning({ sidor: [{ element }] }).sidor[0].element
}

test('Grupper bevarar undergrupper och små relativa mått vid upprepad sparning', () => {
  const barn = { typ: 'form', form: 'ellips', xPct: 0.321, breddPct: 0.003, linje: { bredd: -1 } }
  const indata = [{ typ: 'grupp', barn: [{ typ: 'grupp', barn: [barn] }] }]
  const sparat = spara(indata)
  assert.equal(sparat.length, 1)
  const form = sparat[0].barn[0].barn[0]
  assert.equal(form.breddPct, barn.breddPct)
  assert.equal(form.xPct, barn.xPct)
  assert.equal(form.linje.bredd, 0)
  assert.deepEqual(spara(sparat), sparat)
})

test('För djupa grupper och för många objekt i grupper avvisas tydligt', () => {
  let grupp = { typ: 'text' }
  for (let i = 0; i < 50; i++) grupp = { typ: 'grupp', barn: [grupp] }
  assert.throws(() => spara([grupp]), { status: 413 })
  const barn = Array(501).fill({ typ: 'form' })
  assert.throws(() => spara([{ typ: 'grupp', barn }, { typ: 'grupp', barn }]), { status: 413 })
})

test('Frihand bevarar små rörelser och båda ändarna av långa streck', () => {
  const punkter = Array.from({ length: 4000 }, (_, i) => ({ x: i / 3999, y: 0.01234 }))
  const [linje] = spara([{ typ: 'frihand', punkter }])
  assert.equal(linje.punkter.length, 2000)
  assert.deepEqual(linje.punkter.at(-1), punkter.at(-1))
  assert.deepEqual(linje.punkter[0], punkter[0])
})

test('Kopplingar finns bara mellan två olika objekt på samma sida', () => {
  const element = spara([{ typ: 'form' }, { typ: 'text' }])
  const [a, b] = element.map(el => el.id)
  const sida = { element, kopplingar: [[a,b], [b,a], [a,a], [b,'okänd'], null], underlag: 'dolt' }
  const ren = saneraRitning({ sidor: [sida] }).sidor[0]
  assert.deepEqual(ren.kopplingar, [[a,b]])
  assert.equal(ren.underlag, 'dolt')
  assert.throws(() => saneraRitning({ sidor: [{ element, kopplingar: Array(1001).fill([a,b]) }] }), { status: 413 })
})

test('formbibliotekets former överlever saneringen', () => {
  const nya = ['romb', 'hexagon', 'parallellogram', 'chevron', 'plus', 'dubbelpil']
  const element = spara(nya.map((form) => ({ typ: 'form', form, x: 0, y: 0, bredd: 100, hojd: 60 })))
  assert.deepEqual(element.map((el) => el.form), nya)
})

test('en okänd form blir fortfarande en rektangel', () => {
  assert.equal(spara([{ typ: 'form', form: 'moln', x: 0, y: 0, bredd: 10, hojd: 10 }])[0].form, 'rektangel')
})
