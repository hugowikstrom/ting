// Objektlistan går även att använda för flerval på pekskärm.
import { lagernamn, redigerbar } from '../rita/lager.js'

const LAGER = { underlag: 'Underlag', mellan1: 'Lager 1', mellan2: 'Lager 2', mellan3: 'Lager 3', forgrund: 'Förgrund' }

export function öppnaObjekt({ modell, index, duk, påÄndra }) {
  const bild = modell.slide(index)
  const dialog = document.querySelector('#objektdialog')
  const lista = dialog.querySelector('#objektlista')
  const koppla = dialog.querySelector('#koppla-objekt')
  const lager = dialog.querySelector('#objektlager')
  const underlag = dialog.querySelector('#bild-underlag')
  const punkt = dialog.querySelector('#objektpunkt')
  const effekt = dialog.querySelector('#objekteffekt')
  const lägen = ['underlag', 'mellan1', 'mellan2', 'mellan3'].map(namn => {
    let val = dialog.querySelector('#bild-' + namn)
    if (!val) {
      val = underlag.cloneNode(true)
      val.id = 'bild-' + namn
      const etikett = document.createElement('label')
      etikett.className = 'dialog-falt'
      etikett.append(LAGER[namn], val)
      dialog.querySelector('.objektlager-val').append(etikett)
    }
    val.value = bild[namn] ?? ''
    return { namn, val }
  })
  const valda = new Set(duk.valda())
  lista.replaceChildren()
  lager.value = ''
  punkt.value = effekt.value = ''
  for (const [i, el] of bild.element.entries()) {
    const rad = document.createElement('label')
    const ruta = document.createElement('input')
    ruta.type = 'checkbox'
    ruta.value = el.id
    ruta.disabled = !redigerbar(bild, el)
    ruta.checked = valda.has(el.id) && !ruta.disabled
    const text = el.runs?.map(run => run.text).join('').slice(0, 60) || el.form || el.typ
    rad.append(ruta, `${i + 1}. ${text} · ${LAGER[lagernamn(el)]}${el.animering ? ' · ' + el.animering : ''}`)
    lista.append(rad)
  }
  if (!bild.element.length) lista.textContent = 'Bilden har inga objekt.'
  function markerade() {
    return [...lista.querySelectorAll('input:checked')].map(ruta => ruta.value)
  }
  function befintlig(ids) {
    return bild.kopplingar?.find(par => par.every(id => ids.includes(id)))
  }
  function uppdatera() {
    const ids = markerade()
    lager.disabled = punkt.disabled = effekt.disabled = !ids.length
    const finns = ids.length === 2 && befintlig(ids)
    koppla.disabled = ids.length !== 2 || (!finns && bild.kopplingar?.length >= 1000)
    koppla.textContent = finns ? 'Ta bort koppling' : 'Koppla ihop'
  }
  lista.onchange = uppdatera
  uppdatera()
  dialog.querySelector('form').onsubmit = händelse => {
    if (händelse.submitter?.value === 'avbryt' || modell.slide(index) !== bild) return
    const ids = markerade()
    const koppling = händelse.submitter === koppla
    const finns = befintlig(ids)
    if (koppling || (lager.value || punkt.value || effekt.value) && ids.length ||
        lägen.some(({ namn, val }) => val.value !== (bild[namn] ?? ''))) {
      modell.ändraSida(index, sida => {
        if (koppling) {
          sida.kopplingar ??= []
          if (finns) sida.kopplingar = sida.kopplingar.filter(par => par !== finns)
          else sida.kopplingar.push(ids)
        }
        for (const { namn, val } of lägen) sida[namn] = val.value
        for (const el of sida.element) {
          if (!ids.includes(el.id)) continue
          if (lager.value) {
            el.underlag = lager.value === 'underlag'
            el.lager = lager.value.startsWith('mellan') ? lager.value : undefined
          }
          if (punkt.value) el.fastpunkt = punkt.value === 'mitt' ? undefined : punkt.value
          if (effekt.value) el.animering = effekt.value === 'ingen' ? undefined : effekt.value
        }
      })
      påÄndra()
    }
    duk.väljFlera(bild.element.filter(el => ids.includes(el.id) && redigerbar(bild, el)).map(el => el.id))
  }
  dialog.showModal()
}
