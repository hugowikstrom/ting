import test from 'node:test'
import assert from 'node:assert/strict'
import { formateraTid, skapaTidtagning } from '../../web/presentation/tidtagning.js'

function klocka() {
  let tid = 1_000_000
  return { nu: () => tid, gå: (ms) => { tid += ms } }
}

test('formateraTid visar minuter och timmar', () => {
  assert.equal(formateraTid(0), '00:00')
  assert.equal(formateraTid(9_400), '00:09')
  assert.equal(formateraTid(65_000), '01:05')
  assert.equal(formateraTid(3_600_000), '1:00:00')
  assert.equal(formateraTid(3_725_000), '1:02:05')
  assert.equal(formateraTid(-5_000), '00:00')
})

test('paus fryser tiden och fortsätt räknar vidare', () => {
  const k = klocka()
  const tid = skapaTidtagning({ nu: k.nu })
  k.gå(30_000)
  assert.equal(tid.läs().gång, 30_000)
  tid.pausa()
  k.gå(120_000)
  assert.equal(tid.läs().gång, 30_000, 'pausad klocka står stilla')
  assert.equal(tid.läs().pausad, true)
  tid.fortsätt()
  k.gå(10_000)
  assert.equal(tid.läs().gång, 40_000)
  assert.equal(tid.läs().pausad, false)
})

test('en upprepad paus eller fortsättning ändrar inget', () => {
  const k = klocka()
  const tid = skapaTidtagning({ nu: k.nu })
  k.gå(5_000)
  tid.pausa()
  tid.pausa()
  k.gå(60_000)
  assert.equal(tid.läs().gång, 5_000)
  tid.fortsätt()
  tid.fortsätt()
  k.gå(1_000)
  assert.equal(tid.läs().gång, 6_000)
})

test('nollställning tömmer både total- och bildklockan, även pausad', () => {
  const k = klocka()
  const tid = skapaTidtagning({ nu: k.nu })
  k.gå(90_000)
  tid.pausa()
  tid.nollställ()
  assert.equal(tid.läs().gång, 0)
  assert.equal(tid.läs().bild, 0)
  assert.equal(tid.läs().pausad, true, 'nollställning startar inte om en pausad klocka')
  k.gå(10_000)
  assert.equal(tid.läs().gång, 0)
  tid.fortsätt()
  k.gå(10_000)
  assert.equal(tid.läs().gång, 10_000)
})

test('bildklockan börjar om vid bildbyte utan att röra totaltiden', () => {
  const k = klocka()
  const tid = skapaTidtagning({ nu: k.nu })
  k.gå(45_000)
  tid.nyBild()
  k.gå(7_000)
  assert.equal(tid.läs().bild, 7_000)
  assert.equal(tid.läs().gång, 52_000)
})

test('måltiden ger tid kvar och slår om till över tiden', () => {
  const k = klocka()
  const tid = skapaTidtagning({ nu: k.nu, mål: 60_000 })
  assert.equal(tid.läs().kvar, 60_000)
  assert.equal(tid.läs().över, false)
  k.gå(75_000)
  assert.equal(tid.läs().kvar, -15_000)
  assert.equal(tid.läs().över, true)
  tid.sättMål(10)
  assert.equal(tid.läs().mål, 600_000)
  assert.equal(tid.läs().över, false)
  tid.sättMål('')
  assert.equal(tid.läs().mål, null)
  assert.equal(tid.läs().kvar, null)
  assert.equal(tid.läs().över, false, 'utan mål finns ingen övertid')
})

test('ett orimligt mål läses som inget mål alls', () => {
  const tid = skapaTidtagning()
  for (const dåligt of [0, -5, 'tolv', NaN, Infinity, null]) {
    tid.sättMål(dåligt)
    assert.equal(tid.läs().mål, null, String(dåligt))
  }
})
