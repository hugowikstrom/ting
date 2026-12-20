import { test } from 'node:test'
import assert from 'node:assert/strict'
import { teckensnittskedja } from '../../web/dokument/typsnitt.js'

test('kedjan börjar alltid med det begärda snittet', () => {
  assert.match(teckensnittskedja('Arial'), /^Arial,/)
  assert.match(teckensnittskedja('Times New Roman'), /^"Times New Roman",/)
  assert.match(teckensnittskedja('Tahoma'), /^Tahoma,/)
})

test('kontorssnitt får sin måttlika fria motsvarighet', () => {
  // Carlito har Calibris mått, Caladea har Cambrias, Liberation Sans har
  // Arials och Liberation Serif har Times New Romans.
  assert.match(teckensnittskedja('Calibri'), /Carlito/)
  assert.match(teckensnittskedja('Aptos'), /Carlito/)
  assert.match(teckensnittskedja('Cambria'), /Caladea/)
  assert.match(teckensnittskedja('Arial'), /"Liberation Sans"/)
  assert.match(teckensnittskedja('Times New Roman'), /"Liberation Serif"/)
  assert.match(teckensnittskedja('Courier New'), /"Liberation Mono"/)
})

test('okända snitt gissas efter namnet och slutar i en generisk familj', () => {
  assert.match(teckensnittskedja('Whatever Sans Pro'), /sans-serif$/)
  assert.match(teckensnittskedja('Whatever Serif Pro'), /serif$/)
  assert.match(teckensnittskedja('Whatever Mono Pro'), /monospace$/)
  // Grundvalet är sans: ett serifgrundval gjorde varje rubrik utan eget
  // snitt till Liberation Serif.
  assert.match(teckensnittskedja('Okänt Snitt'), /sans-serif$/)
})

test('namn med mellanslag citeras så att CSS tar dem som ett familjenamn', () => {
  assert.match(teckensnittskedja('Segoe UI'), /^"Segoe UI",/)
  assert.equal(teckensnittskedja(''), '')
  assert.equal(teckensnittskedja(null), '')
})

test('snittet upprepas inte om kedjan redan börjar med det', () => {
  const kedja = teckensnittskedja('Liberation Sans')
  assert.equal(kedja.split(',').filter((del) => del.includes('Liberation Sans')).length, 1)
})
