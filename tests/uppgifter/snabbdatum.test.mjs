import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tolkaSnabbdatum } from '../../web/uppgifter/snabbdatum.js'

// 2026-12-20 är en söndag.
const NU = '2026-12-20'
const tolka = (text) => {
  const { titel, förfaller } = tolkaSnabbdatum(text, NU)
  return [titel, förfaller]
}

test('i dag och i morgon tolkas både särskrivet och ihopskrivet', () => {
  assert.deepEqual(tolka('Ring banken i dag'), ['Ring banken', '2026-12-20'])
  assert.deepEqual(tolka('Ring banken idag'), ['Ring banken', '2026-12-20'])
  assert.deepEqual(tolka('I morgon skicka brev'), ['skicka brev', '2026-12-21'])
  assert.deepEqual(tolka('Skicka brev imorgon'), ['Skicka brev', '2026-12-21'])
  assert.deepEqual(tolka('Hämta paket i övermorgon'), ['Hämta paket', '2026-12-22'])
})

test('om N dagar och veckor', () => {
  assert.deepEqual(tolka('Följ upp om 3 dagar'), ['Följ upp', '2026-12-23'])
  assert.deepEqual(tolka('Följ upp om 1 dag'), ['Följ upp', '2026-12-21'])
  assert.deepEqual(tolka('Boka resa om 2 veckor'), ['Boka resa', '2027-01-03'])
  assert.deepEqual(tolka('Boka resa om en vecka'), ['Boka resa', '2026-12-27'])
})

test('veckodagar ger nästa sådan dag, aldrig i dag', () => {
  assert.deepEqual(tolka('Möte på måndag'), ['Möte', '2026-12-21'])
  assert.deepEqual(tolka('Städa på söndag'), ['Städa', '2026-12-27'])
  assert.deepEqual(tolka('Lunch på Lördag'), ['Lunch', '2026-12-26'])
})

test('dag och månad ger nästa sådant datum', () => {
  assert.deepEqual(tolka('Julklappar 24/12'), ['Julklappar', '2026-12-24'])
  assert.deepEqual(tolka('Deklarera 2/5'), ['Deklarera', '2027-05-02'])
  assert.deepEqual(tolka('Fira den 6 juni'), ['Fira', '2027-06-06'])
  assert.deepEqual(tolka('Bokslut 31 dec'), ['Bokslut', '2026-12-31'])
})

test('sådant som inte är datum lämnas orört', () => {
  for (const text of [
    'Betala 1/2 av hyran',
    'Planera nästa vecka',
    'Skriv 31/2',
    'Köp 3 decilitermått',
    'Måndagsmöte',
    'Bidag till festen',
    'Läs om 3 dagars krig',
    'Middag',
    'Åka påidag',
  ]) {
    assert.deepEqual(tolka(text), [text, null], text)
  }
})

test('en uppgift som bara är en datumfras får tom titel', () => {
  assert.deepEqual(tolka('i morgon'), ['', '2026-12-21'])
})

test('uttryckligt år styr och en ogiltig skottdag får stå kvar', () => {
  assert.deepEqual(tolka('Fira den 6 juni 2031'), ['Fira', '2031-06-06'])
  assert.deepEqual(tolka('Fira 29/2/2028'), ['Fira', '2028-02-29'])
  assert.deepEqual(tolka('Fira 29/2/2027'), ['Fira 29/2/2027', null])
  assert.deepEqual(tolka('Fira 29 februari 2027'), ['Fira 29 februari 2027', null])
  assert.deepEqual(tolka('Fira 29/2'), ['Fira', '2028-02-29'])
  assert.deepEqual(tolka('Fira 2028-02-29'), ['Fira', '2028-02-29'])
})

test('klockslag tolkas med kl, klockan och punkt eller kolon', () => {
  const nu = '2026-03-10'
  assert.deepEqual(tolkaSnabbdatum('Möte på fredag kl 14', nu),
    { titel: 'Möte', förfaller: '2026-03-13', tid: '14:00' })
  assert.deepEqual(tolkaSnabbdatum('Ring tandläkaren klockan 9.30', nu),
    { titel: 'Ring tandläkaren', förfaller: nu, tid: '09:30' })
  assert.deepEqual(tolkaSnabbdatum('Avstämning i morgon kl. 07:05', nu),
    { titel: 'Avstämning', förfaller: '2026-03-11', tid: '07:05' })
})

test('ett tal utan kl är ingen tid, och en omöjlig tid lämnas i titeln', () => {
  const nu = '2026-03-10'
  assert.deepEqual(tolkaSnabbdatum('Köp 14 kuvert', nu),
    { titel: 'Köp 14 kuvert', förfaller: null, tid: null })
  assert.deepEqual(tolkaSnabbdatum('Möte kl 25', nu),
    { titel: 'Möte kl 25', förfaller: null, tid: null })
  assert.deepEqual(tolkaSnabbdatum('Betala 24/12', nu),
    { titel: 'Betala', förfaller: '2026-12-24', tid: null })
})
