// Verktygsraden för presentationer. Menyn och knapparna gör inget som inte
// modellen kan; allt går via modellens operationer.

import { lagernamn } from '../rita/lager.js'
import { MAX_BILDER, tomtElement } from './modell.js'

export function kopplaVerktyg({
  rot,
  modell,
  duk,
  index,
  påÄndra = () => {},
  påBytBild = () => {},
  påPresentera = () => {},
  påBild = () => {},
  påTabell = () => {},
  påMedia = () => {},
  påObjekt = () => {},
  påBesked = () => {},
}) {
  const knappar = [...rot.querySelectorAll('[data-kommando]')]
  const bakgrund = rot.querySelector('#bakgrund')
  const textFormatKnappar = [...rot.querySelectorAll('[data-textformat]')]
  const teckensnitt = rot.querySelector('#slide-teckensnitt')
  const storlek = rot.querySelector('#slide-storlek')
  const textfarg = rot.querySelector('#slide-textfarg')
  const formfyllning = rot.querySelector('#formfyllning')
  const linjefarg = rot.querySelector('#linjefarg')
  const linjebredd = rot.querySelector('#linjebredd')
  const linjestil = rot.querySelector('#linjestil')
  const skuggaKnapp = rot.querySelector('#skugga-knapp')
  const formatmalareKnapp = rot.querySelector('#formatmalare-knapp')
  const gradientKnapp = rot.querySelector('#gradient-knapp')
  const formfyllning2 = rot.querySelector('#formfyllning2')
  const fyllningvinkel = rot.querySelector('#fyllningvinkel')
  let kopieratFormat = null
  const justeraVal = rot.querySelector('#justera')
  const layoutVal = rot.querySelector('#layoutval')
  const overgangVal = rot.querySelector('#overgang')

  function valtElement() {
    const id = duk.valtId()
    if (!id) return null
    return modell.data().slides[index()]?.element.find((element) => element.id === id) ?? null
  }

  // Knapparna arbetar på hela markeringen. Utan markering men med ett
  // primärt objekt (t.ex. efter ett vanligt klick) gäller det objektet.
  function valdaIder() {
    const valda = duk.valda?.() ?? []
    if (valda.length) return valda
    const id = duk.valtId()
    return id ? [id] : []
  }

  // Flera objekt ska behålla sin inbördes ordning när de flyttas i djupled.
  // Listan är bakifrån och fram: stigande ordning för fram och ner,
  // fallande för bak och upp, annars kan två markerade byta plats.
  function iZOrdning(i, stigande) {
    const lista = modell.data().slides[i]?.element ?? []
    const valda = new Set(valdaIder())
    const ider = lista.filter((el) => valda.has(el.id)).map((el) => el.id)
    return stigande ? ider : ider.reverse()
  }

  function formateraText(ändra) {
    const element = valtElement()
    if (!element?.runs) return
    const runs = element.runs.map((run) => {
      const ny = { ...run }
      ändra(ny)
      return ny
    })
    modell.uppdateraElement(index(), element.id, { runs }, `format:${element.id}`)
    // Formatering ändrar modellen, inte DOM:en; duken måste ritas om.
    påÄndra('struktur')
    uppdatera()
  }

  function sättForm(ändringar) {
    const element = valtElement()
    if (!element || element.typ !== 'form') return
    modell.uppdateraElement(index(), element.id, ändringar, `form:${element.id}`)
    påÄndra('form')
    uppdatera()
  }

  function kommando(namn) {
    const i = index()
    if (namn === 'objekt') return påObjekt()
    if (namn === 'gruppera' || namn === 'avgruppera') {
      const bild = modell.slide(i)
      const val = new Set(valdaIder())
      if (bild.kopplingar?.some(par => par.some(id => val.has(id)))) {
        return påBesked('Ta bort kopplingarna före gruppering eller avgruppering.')
      }
      const lager = new Set(bild.element.filter(el => val.has(el.id)).map(lagernamn))
      if (lager.size > 1) return påBesked('Lägg objekten på samma lager före gruppering.')
    }
    if (namn === 'angra') {
      if (modell.ångra()) påÄndra('struktur')
    } else if (namn === 'gor-om') {
      if (modell.görOm()) påÄndra('struktur')
    } else if (namn === 'ny-bild') {
      const ny = modell.läggTillSlide(i)
      påBytBild(ny)
      const layout = layoutVal?.value ?? 'tom'
      modell.sättSlideLayout(ny, layout)
      const { bredd, hojd } = modell.data().storlek
      const rubrikCentrerad = layout === 'titel'
      const harTopprubrik = ['titel-innehall', 'enbart-titel', 'tva-innehall', 'rubrik-bild'].includes(layout)
      if (rubrikCentrerad || harTopprubrik) {
        modell.läggTillElement(ny, tomtElement('text', {
          x: 60,
          y: rubrikCentrerad ? (hojd - 140) / 2 : 40,
          bredd: bredd - 120,
          hojd: 120,
          justering: 'center',
          lodratt: 'mitten',
          runs: [{ text: 'Rubrik', storlek: 40, fet: true }],
        }))
      }
      if (layout === 'titel-innehall') {
        modell.läggTillElement(ny, tomtElement('text', {
          x: 60,
          y: 180,
          bredd: bredd - 120,
          hojd: hojd - 230,
          justering: 'vanster',
          lodratt: 'topp',
          runs: [{ text: 'Brödtext', storlek: 20 }],
        }))
      }
      if (layout === 'tva-innehall') {
        const kolumnbredd = (bredd - 120 - 30) / 2
        modell.läggTillElement(ny, tomtElement('text', {
          x: 60,
          y: 180,
          bredd: kolumnbredd,
          hojd: hojd - 230,
          justering: 'vanster',
          lodratt: 'topp',
          runs: [{ text: 'Brödtext', storlek: 20 }],
        }))
        modell.läggTillElement(ny, tomtElement('text', {
          x: 60 + kolumnbredd + 30,
          y: 180,
          bredd: kolumnbredd,
          hojd: hojd - 230,
          justering: 'vanster',
          lodratt: 'topp',
          runs: [{ text: 'Brödtext', storlek: 20 }],
        }))
      }
      if (layout === 'rubrik-bild') {
        modell.läggTillElement(ny, tomtElement('text', {
          x: 60,
          y: 180,
          bredd: bredd - 120,
          hojd: hojd - 230,
          justering: 'center',
          lodratt: 'mitten',
          runs: [{ text: 'Infoga en bild via Infoga-menyn', storlek: 18, kursiv: true }],
        }))
      }
      påÄndra('struktur')
    } else if (namn === 'duplicera-bild') {
      påBytBild(modell.dupliceraSlide(i))
      påÄndra('struktur')
    } else if (namn === 'ta-bort-bild') {
      påBytBild(modell.taBortSlide(i))
      påÄndra('struktur')
    } else if (namn === 'flytta-upp') {
      påBytBild(modell.flyttaSlide(i, -1))
      påÄndra('struktur')
    } else if (namn === 'flytta-ner') {
      påBytBild(modell.flyttaSlide(i, 1))
      påÄndra('struktur')
    } else if (namn === 'text') {
      duk.välj(modell.läggTillElement(i, tomtElement('text')))
      påÄndra('struktur')
    } else if (namn === 'rektangel') {
      duk.välj(modell.läggTillElement(i, tomtElement('form', { form: 'rektangel' })))
      påÄndra('struktur')
    } else if (namn === 'rundad') {
      duk.välj(modell.läggTillElement(i, tomtElement('form', { form: 'rundad-rektangel' })))
      påÄndra('struktur')
    } else if (namn === 'ellips') {
      duk.välj(modell.läggTillElement(i, tomtElement('form', { form: 'ellips' })))
      påÄndra('struktur')
    } else if (namn === 'linje') {
      duk.välj(modell.läggTillElement(i, tomtElement('form', {
        form: 'linje',
        bredd: 400,
        hojd: 40,
        fyllning: 'transparent',
        linje: { farg: '#202124', bredd: 3 },
      })))
      påÄndra('struktur')
    } else if (namn === 'pil') {
      duk.välj(modell.läggTillElement(i, tomtElement('form', { form: 'pil' })))
      påÄndra('struktur')
    } else if (namn === 'triangel') {
      duk.välj(modell.läggTillElement(i, tomtElement('form', { form: 'triangel' })))
      påÄndra('struktur')
    } else if (namn === 'stjarna') {
      duk.välj(modell.läggTillElement(i, tomtElement('form', { form: 'stjärna' })))
      påÄndra('struktur')
    } else if (namn === 'bild') {
      påBild()
    } else if (namn === 'tabell') {
      påTabell()
    } else if (['fram', 'bak', 'element-upp', 'element-ner'].includes(namn)) {
      const riktning = { fram: 'fram', bak: 'bak', 'element-upp': 'upp', 'element-ner': 'ner' }[namn]
      const ider = iZOrdning(i, riktning === 'fram' || riktning === 'ner')
      for (const id of ider) modell.zOrdning(i, id, riktning)
      if (ider.length) påÄndra('struktur')
    } else if (namn === 'ta-bort-element') {
      const ids = valdaIder()
      if (ids.length) {
        for (const id of ids) modell.taBortElement(i, id)
        duk.avmarkera()
        påÄndra('struktur')
      }
    } else if (namn === 'duplicera-element') {
      const nya = []
      for (const id of valdaIder()) {
        const nytt = modell.dupliceraElement(i, id)
        if (nytt) nya.push(nytt)
      }
      if (nya.length) {
        duk.väljFlera ? duk.väljFlera(nya) : duk.välj(nya[0])
        påÄndra('struktur')
      }
    } else if (namn === 'gruppera') {
      const ids = duk.valda?.() ?? []
      if (ids.length >= 2) {
        const nytt = modell.grupperaElement(i, ids)
        if (nytt) duk.välj(nytt)
        påÄndra('struktur')
      }
    } else if (namn === 'avgruppera') {
      const id = duk.valtId()
      if (id) {
        const nya = modell.avgrupperaElement(i, id)
        duk.avmarkera()
        påÄndra('struktur')
        for (const nyttId of nya) duk.välj(nyttId, { tillägg: true })
      }
    } else if (namn === 'media') {
      påMedia()
    } else if (namn === 'presentera') {
      påPresentera()
    }
    uppdatera()
  }

  function uppdatera() {
    const i = index()
    const data = modell.data()
    const valt = duk.valtId()
    for (const knapp of knappar) {
      const namn = knapp.dataset.kommando
      let av = false
      if (namn === 'angra') av = !modell.kanÅngra()
      else if (namn === 'gor-om') av = !modell.kanGörOm()
      else if (namn === 'ta-bort-bild') av = data.slides.length <= 1
      else if (namn === 'ny-bild' || namn === 'duplicera-bild') av = data.slides.length >= MAX_BILDER
      else if (['flytta-upp'].includes(namn)) av = i === 0
      else if (['flytta-ner'].includes(namn)) av = i >= data.slides.length - 1
      else if ([
        'fram', 'bak', 'element-upp', 'element-ner', 'ta-bort-element', 'duplicera-element',
      ].includes(namn)) av = valdaIder().length === 0
      else if (namn === 'gruppera') av = (duk.valda?.() ?? []).length < 2
      else if (namn === 'avgruppera') av = valtElement()?.typ !== 'grupp'
      knapp.disabled = av
    }
    if (bakgrund && data.slides[i]) {
      bakgrund.value = data.slides[i].bakgrund ?? '#ffffff'
    }
    if (overgangVal && data.slides[i]) {
      overgangVal.value = ['toning', 'glid', 'zoom', 'svep'].includes(data.slides[i].övergång)
        ? data.slides[i].övergång
        : 'ingen'
    }

    const valtElementNu = valtElement()
    const förstaRun = valtElementNu?.runs?.[0] ?? {}
    for (const knapp of textFormatKnappar) {
      knapp.setAttribute('aria-pressed', String(förstaRun[knapp.dataset.textformat] === true))
      knapp.disabled = !valtElementNu?.runs
    }
    if (teckensnitt) {
      teckensnitt.value = förstaRun.teckensnitt ?? ''
      teckensnitt.disabled = !valtElementNu?.runs
    }
    if (storlek) {
      storlek.value = förstaRun.storlek ? String(Math.round(förstaRun.storlek)) : ''
      storlek.disabled = !valtElementNu?.runs
    }
    if (textfarg) {
      textfarg.value = förstaRun.farg ?? '#202124'
      textfarg.disabled = !valtElementNu?.runs
    }

    const form = valtElementNu?.typ === 'form' ? valtElementNu : null
    const ärGradient = form?.fyllning && typeof form.fyllning === 'object' && form.fyllning.typ === 'gradient'
    if (formfyllning) {
      formfyllning.disabled = !form
      if (ärGradient) formfyllning.value = form.fyllning.from
      else if (form?.fyllning && form.fyllning !== 'transparent') formfyllning.value = form.fyllning
    }
    if (gradientKnapp) {
      gradientKnapp.disabled = !form
      gradientKnapp.setAttribute('aria-pressed', String(Boolean(ärGradient)))
    }
    if (formfyllning2) {
      formfyllning2.hidden = !ärGradient
      if (ärGradient) formfyllning2.value = form.fyllning.to
    }
    if (fyllningvinkel) {
      fyllningvinkel.hidden = !ärGradient
      if (ärGradient) fyllningvinkel.value = String(form.fyllning.vinkel ?? 90)
    }
    if (linjefarg) {
      linjefarg.disabled = !form
      if (form?.linje?.farg) linjefarg.value = form.linje.farg
    }
    if (linjebredd) {
      linjebredd.disabled = !form
      linjebredd.value = String(form?.linje?.bredd ?? 2)
    }
    if (linjestil) {
      linjestil.disabled = !form
      linjestil.value = form?.linje?.stil ?? 'heldragen'
    }
    if (skuggaKnapp) {
      skuggaKnapp.disabled = !form
      skuggaKnapp.setAttribute('aria-pressed', String(Boolean(form?.skugga)))
    }
  }

  for (const knapp of knappar) {
    knapp.addEventListener('click', () => kommando(knapp.dataset.kommando))
  }

  for (const knapp of textFormatKnappar) {
    knapp.addEventListener('mousedown', (händelse) => händelse.preventDefault())
    knapp.addEventListener('click', () => {
      const flagga = knapp.dataset.textformat
      const första = valtElement()?.runs?.[0]?.[flagga] === true
      formateraText((run) => {
        if (första) delete run[flagga]
        else run[flagga] = true
      })
    })
  }

  teckensnitt?.addEventListener('change', () => {
    formateraText((run) => {
      if (teckensnitt.value) run.teckensnitt = teckensnitt.value
      else delete run.teckensnitt
    })
  })
  storlek?.addEventListener('change', () => {
    formateraText((run) => {
      if (storlek.value) run.storlek = Number(storlek.value)
      else delete run.storlek
    })
  })
  textfarg?.addEventListener('change', () => {
    formateraText((run) => {
      run.farg = textfarg.value
    })
  })

  function läsFyllning() {
    const form = valtElement()
    if (form?.fyllning && typeof form.fyllning === 'object' && form.fyllning.typ === 'gradient') {
      return form.fyllning
    }
    return null
  }

  formfyllning?.addEventListener('change', () => {
    const gradient = läsFyllning()
    if (gradient) {
      sättForm({ fyllning: { ...gradient, from: formfyllning.value } })
    } else {
      sättForm({ fyllning: formfyllning.value })
    }
  })
  gradientKnapp?.addEventListener('click', () => {
    const gradient = läsFyllning()
    if (gradient) {
      sättForm({ fyllning: formfyllning?.value ?? '#e8f0fe' })
    } else {
      sättForm({
        fyllning: {
          typ: 'gradient',
          from: formfyllning?.value ?? '#e8f0fe',
          to: formfyllning2?.value ?? '#1a73e8',
          vinkel: Number(fyllningvinkel?.value) || 90,
        },
      })
    }
  })
  formfyllning2?.addEventListener('change', () => {
    const gradient = läsFyllning()
    if (!gradient) return
    sättForm({ fyllning: { ...gradient, to: formfyllning2.value } })
  })
  fyllningvinkel?.addEventListener('change', () => {
    const gradient = läsFyllning()
    if (!gradient) return
    const vinkel = Math.max(0, Math.min(360, Math.round(Number(fyllningvinkel.value) || 0)))
    sättForm({ fyllning: { ...gradient, vinkel } })
  })
  linjefarg?.addEventListener('change', () => {
    const form = valtElement()
    if (!form) return
    sättForm({ linje: { ...(form.linje ?? {}), farg: linjefarg.value } })
  })
  linjebredd?.addEventListener('change', () => {
    const form = valtElement()
    if (!form) return
    const bredd = Math.max(0, Math.min(40, Math.round(Number(linjebredd.value) || 0)))
    sättForm({ linje: { ...(form.linje ?? {}), bredd } })
  })
  linjestil?.addEventListener('change', () => {
    const form = valtElement()
    if (!form) return
    sättForm({ linje: { ...(form.linje ?? {}), stil: linjestil.value } })
  })
  skuggaKnapp?.addEventListener('click', () => {
    const form = valtElement()
    if (!form) return
    sättForm({ skugga: !form.skugga })
  })

  formatmalareKnapp?.addEventListener('click', () => {
    const element = valtElement()
    if (!kopieratFormat) {
      if (!element) return
      kopieratFormat = element.runs
        ? { typ: 'text', ...(element.runs[0] ?? {}) }
        : { typ: 'form', fyllning: element.fyllning, linje: element.linje, skugga: element.skugga }
      delete kopieratFormat.text
      formatmalareKnapp.setAttribute('aria-pressed', 'true')
      return
    }
    if (element) {
      if (kopieratFormat.typ === 'text' && element.runs) {
        const { typ, ...fält } = kopieratFormat
        formateraText((run) => Object.assign(run, fält))
      } else if (kopieratFormat.typ === 'form' && !element.runs) {
        sättForm({ fyllning: kopieratFormat.fyllning, linje: kopieratFormat.linje, skugga: kopieratFormat.skugga })
      }
    }
    kopieratFormat = null
    formatmalareKnapp.setAttribute('aria-pressed', 'false')
  })

  function fördelaJämnt(led, ids) {
    const i = index()
    const valda = ids
      .map((id) => modell.data().slides[i]?.element.find((el) => el.id === id))
      .filter(Boolean)
    if (valda.length < 3) {
      påBesked('Markera minst tre objekt för att fördela dem jämnt.')
      return false
    }
    const storleksnyckel = led === 'h' ? 'bredd' : 'hojd'
    const positionsnyckel = led === 'h' ? 'x' : 'y'
    const sorterade = [...valda].sort((a, b) => a[positionsnyckel] - b[positionsnyckel])
    const vänster = sorterade[0][positionsnyckel]
    const höger = Math.max(...sorterade.map(el => el[positionsnyckel] + el[storleksnyckel]))
    const totalStorlek = sorterade.reduce((summa, el) => summa + el[storleksnyckel], 0)
    // Vid överlapp får ett negativt mellanrum inte kasta om ordningen.
    const minstaSteg = Math.min(...sorterade.slice(0, -1).map(el => el[storleksnyckel]))
    const mellanrum = Math.max(0.1 - minstaSteg, (höger - vänster - totalStorlek) / (sorterade.length - 1))
    let markör = vänster
    modell.ändraSida(i, () => {
      for (const el of sorterade) {
        el[positionsnyckel] = Math.round(markör * 10) / 10
        markör += el[storleksnyckel] + mellanrum
      }
    })
    return true
  }

  justeraVal?.addEventListener('change', () => {
    const läge = justeraVal.value
    justeraVal.value = ''
    if (!läge) return
    const ids = duk.valda?.() ?? []
    if (läge === 'distribuera-h' || läge === 'distribuera-v') {
      if (!fördelaJämnt(läge === 'distribuera-h' ? 'h' : 'v', ids)) return
      påÄndra('struktur')
      uppdatera()
      return
    }
    const valda = ids
      .map((id) => modell.data().slides[index()]?.element.find((el) => el.id === id))
      .filter(Boolean)
    if (!valda.length) {
      påBesked('Markera ett eller flera objekt för att justera dem.')
      return
    }
    const storlek = modell.data().storlek
    const minX = Math.min(...valda.map((el) => el.x))
    const maxX = Math.max(...valda.map((el) => el.x + el.bredd))
    const minY = Math.min(...valda.map((el) => el.y))
    const maxY = Math.max(...valda.map((el) => el.y + el.hojd))
    modell.ändraSida(index(), () => {
      for (const el of valda) {
        let { x, y } = el
        if (läge === 'vanster') x = valda.length === 1 ? 0 : minX
        else if (läge === 'hoger') {
          x = valda.length === 1 ? storlek.bredd - el.bredd : maxX - el.bredd
        } else if (läge === 'mitten') {
          x = valda.length === 1
            ? (storlek.bredd - el.bredd) / 2
            : (minX + maxX) / 2 - el.bredd / 2
        } else if (läge === 'topp') y = valda.length === 1 ? 0 : minY
        else if (läge === 'botten') {
          y = valda.length === 1 ? storlek.hojd - el.hojd : maxY - el.hojd
        } else if (läge === 'lodratt') {
          y = valda.length === 1
            ? (storlek.hojd - el.hojd) / 2
            : (minY + maxY) / 2 - el.hojd / 2
        }
        el.x = Math.round(x * 10) / 10
        el.y = Math.round(y * 10) / 10
      }
    })
    påÄndra('struktur')
  })

  overgangVal?.addEventListener('change', () => {
    modell.sättÖvergång(index(), overgangVal.value)
    påÄndra('struktur')
  })

  bakgrund?.addEventListener('input', () => {
    modell.sättBakgrund(index(), bakgrund.value)
    påÄndra('bakgrund')
    uppdatera()
  })

  return { uppdatera }
}
