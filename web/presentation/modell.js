// Presentationsmodellen: bilder med absolut positionerade element och en egen
// ångra/gör om-historik. Alla ändringar går via modellen; duken är en vy.

export const MAX_BILDER = 200

function kopia(varde) {
  return structuredClone(varde)
}

function nyttId() {
  return crypto.randomUUID()
}

export function tomtElement(typ, extra = {}) {
  const grund = {
    id: nyttId(),
    typ,
    x: 80,
    y: 60,
    bredd: typ === 'text' ? 800 : 240,
    hojd: typ === 'text' ? 120 : 160,
    rotation: 0,
  }
  if (typ === 'text') {
    return {
      ...grund,
      justering: 'vanster',
      lodratt: 'topp',
      runs: [{ text: 'Skriv här', storlek: 32 }],
      ...extra,
    }
  }
  if (typ === 'form') {
    return {
      ...grund,
      form: 'rektangel',
      fyllning: '#e8f0fe',
      linje: { farg: '#1a73e8', bredd: 2, stil: 'heldragen' },
      skugga: false,
      runs: [],
      ...extra,
    }
  }
  if (typ === 'tabell') {
    return {
      ...grund,
      bredd: 520,
      hojd: 180,
      rader: Array.from({ length: 3 }, () =>
        Array.from({ length: 3 }, () => ({ text: '' })),
      ),
      ...extra,
    }
  }
  if (typ === 'frihand') {
    // Punkterna lagras i procent av elementets egen ruta (0–1), så att
    // linjen skalar korrekt med bredd/höjd precis som grupp-barnens xPct/
    // yPct — inga absoluta pixelkoordinater att räkna om vid storleksändring.
    return {
      ...grund,
      linje: { farg: '#202124', bredd: 3, stil: 'heldragen' },
      punkter: [],
      ...extra,
    }
  }
  return { ...grund, fil: null, text: '', ...extra }
}

export function skapaModell(presentation) {
  let data = kopia(presentation)
  let historik = []
  let framåt = []
  let senasteGrupp = null
  let senasteTid = 0

  function ögonblicksbild() {
    return kopia({
      titel: data.titel,
      storlek: data.storlek,
      tema: data.tema,
      slides: data.slides,
    })
  }

  function ändra(fn, { grupp = null } = {}) {
    const nu = Date.now()
    const sammaGrupp = grupp && senasteGrupp === grupp && nu - senasteTid < 900
    if (!sammaGrupp) {
      historik.push(ögonblicksbild())
      if (historik.length > 100) historik.shift()
      framåt = []
    }
    senasteGrupp = grupp
    senasteTid = nu
    const resultat = fn(data)
    return resultat
  }

  function ersättData(ny) {
    data = { ...data, ...ny }
    senasteGrupp = null
  }

  function ångra() {
    if (!historik.length) return false
    framåt.push(ögonblicksbild())
    ersättData(historik.pop())
    return true
  }

  function görOm() {
    if (!framåt.length) return false
    historik.push(ögonblicksbild())
    ersättData(framåt.pop())
    return true
  }

  function sättTitel(titel, grupp = 'titel') {
    if (data.titel === titel) return
    ändra((d) => {
      d.titel = String(titel ?? '')
    }, { grupp })
  }

  function slide(index) {
    return data.slides[index] ?? null
  }

  function läggTillSlide(index) {
    return ändra((d) => {
      const ny = {
        id: nyttId(),
        bakgrund: data.tema?.farger?.bakgrund ?? '#ffffff',
        bakgrundAnpassad: false,
        anteckningar: '',
        element: [],
      }
      d.slides.splice(index + 1, 0, ny)
      return index + 1
    }, { grupp: 'slide' })
  }

  // Ren visningsmetadata för statusfältet (vilken layout bilden skapades
  // med) — ingen undo-historik, bara en etikett.
  function sättSlideLayout(index, layout) {
    if (data.slides[index]) data.slides[index].layout = layout
  }

  function kopieraBild(original) {
    const ny = kopia(original)
    ny.id = nyttId()
    function bytId(element) {
      element.id = nyttId()
      element.barn?.forEach(bytId)
    }
    const nyaId = new Map()
    for (const el of ny.element) {
      const förra = el.id
      bytId(el)
      nyaId.set(förra, el.id)
    }
    // En koppling till ett objekt som inte längre finns på sidan får inte
    // följa med som ett par av tomma id:n.
    if (ny.kopplingar) {
      ny.kopplingar = ny.kopplingar
        .map(par => par.map(id => nyaId.get(id)))
        .filter(par => par.every(Boolean))
    }
    return ny
  }

  function dupliceraSlide(index) {
    if (!slide(index) || data.slides.length >= MAX_BILDER) return index
    return ändra((d) => {
      d.slides.splice(index + 1, 0, kopieraBild(d.slides[index]))
      return index + 1
    })
  }

  // Målet avser ordningen före flytten. Behåll den inbördes ordningen
  // även om bilderna markerades bakifrån eller på båda sidor om målet.
  function placeraBilder(val, före, duplicera) {
    const bilder = data.slides.filter((_, i) => val.has(i))
    if (!bilder.length || (duplicera && data.slides.length + bilder.length > MAX_BILDER)) return null
    const behåll = (_, i) => duplicera || !val.has(i)
    const start = data.slides.slice(0, före).filter(behåll).length
    const ordning = data.slides.filter(behåll)
    ordning.splice(start, 0, ...(duplicera ? bilder.map(kopieraBild) : bilder))
    if (ordning.every((bild, i) => bild === data.slides[i])) return null
    ändra(d => { d.slides = ordning })
    return start
  }

  function taBortSlide(index) {
    return ändra((d) => {
      if (d.slides.length <= 1) return index
      d.slides.splice(index, 1)
      return Math.max(0, Math.min(index, d.slides.length - 1))
    }, { grupp: 'slide' })
  }

  function flyttaSlide(index, riktning) {
    return ändra((d) => {
      const mål = index + riktning
      if (mål < 0 || mål >= d.slides.length) return index
      const [post] = d.slides.splice(index, 1)
      d.slides.splice(mål, 0, post)
      return mål
    }, { grupp: 'slide' })
  }

  // Flytta en bild till en godtycklig position, för drag-och-släpp i
  // bildsorteraren.
  function flyttaSlideTill(frånIndex, tillIndex) {
    return ändra((d) => {
      if (frånIndex < 0 || frånIndex >= d.slides.length) return frånIndex
      const mål = Math.max(0, Math.min(tillIndex, d.slides.length - 1))
      const [post] = d.slides.splice(frånIndex, 1)
      d.slides.splice(mål, 0, post)
      return mål
    }, { grupp: 'slide-flytt' })
  }

  function sättBakgrund(index, farg) {
    ändra((d) => {
      const slide = d.slides[index]
      if (slide) {
        slide.bakgrund = farg
        slide.bakgrundAnpassad = true
      }
    }, { grupp: 'bakgrund' })
  }

  function sättTema(nytt) {
    ändra((d) => {
      d.tema = {
        ...(d.tema ?? {}),
        ...nytt,
        farger: { ...(d.tema?.farger ?? {}), ...(nytt.farger ?? {}) },
      }
      for (const slide of d.slides) {
        if (!slide.bakgrundAnpassad) slide.bakgrund = d.tema.farger.bakgrund
      }
    }, { grupp: 'tema' })
  }

  const ÖVERGÅNGAR = ['toning', 'glid', 'zoom', 'svep', 'ingen']

  function sättÖvergångar(val, typ) {
    if (!ÖVERGÅNGAR.includes(typ)) return false
    const bilder = data.slides.filter((bild, i) => val.has(i) && (bild.övergång ?? 'ingen') !== typ)
    if (!bilder.length) return false
    ändra(() => {
      for (const bild of bilder) bild.övergång = typ
    })
    return true
  }

  function sättÖvergång(index, typ) {
    ändra((d) => {
      if (d.slides[index]) d.slides[index].övergång = ÖVERGÅNGAR.includes(typ) ? typ : 'ingen'
    }, { grupp: 'overgang' })
  }

  function sättAnteckningar(index, text) {
    ändra((d) => {
      if (d.slides[index]) d.slides[index].anteckningar = text
    }, { grupp: 'anteckningar' })
  }

  function läggTillElement(index, element) {
    return ändra((d) => {
      if (!d.slides[index]) return null
      const ny = { ...element, id: element.id ?? nyttId() }
      d.slides[index].element.push(ny)
      return ny.id
    }, { grupp: 'element' })
  }

  function uppdateraElement(index, id, ändringar, grupp = null) {
    ändra((d) => {
      const element = d.slides[index]?.element.find((del) => del.id === id)
      if (element) Object.assign(element, ändringar)
    }, { grupp })
  }

  function taBortElement(index, id) {
    ändra((d) => {
      const lista = d.slides[index]?.element
      if (!lista) return
      const position = lista.findIndex((del) => del.id === id)
      if (position >= 0) lista.splice(position, 1)
      const sida = d.slides[index]
      if (sida.kopplingar) sida.kopplingar = sida.kopplingar.filter(par => !par.includes(id))
    }, { grupp: 'element' })
  }

  function dupliceraElement(index, id) {
    return ändra((d) => {
      const lista = d.slides[index]?.element
      if (!lista) return null
      const original = lista.find((del) => del.id === id)
      if (!original) return null
      const kopiaElement = kopia(original)
      kopiaElement.id = nyttId()
      kopiaElement.x += 24
      kopiaElement.y += 24
      lista.push(kopiaElement)
      return kopiaElement.id
    }, { grupp: 'element' })
  }

  // Gruppen lagrar sina barn med procentuella koordinater relativt gruppens
  // egen ram, så att den kan dras/ändras storlek som ett enda .p-element —
  // samma generiska drag/resize-kod som redan finns behöver inte ändras.
  function grupperaElement(index, ids) {
    return ändra((d) => {
      const lista = d.slides[index]?.element
      if (!lista || ids.length < 2) return null
      const valda = lista.filter((el) => ids.includes(el.id))
      if (valda.length < 2) return null
      const minX = Math.min(...valda.map((e) => e.x))
      const minY = Math.min(...valda.map((e) => e.y))
      const maxX = Math.max(...valda.map((e) => e.x + e.bredd))
      const maxY = Math.max(...valda.map((e) => e.y + e.hojd))
      const bredd = Math.max(1, maxX - minX)
      const hojd = Math.max(1, maxY - minY)
      const barn = valda.map((e) => ({
        ...e,
        xPct: (e.x - minX) / bredd,
        yPct: (e.y - minY) / hojd,
        breddPct: e.bredd / bredd,
        hojdPct: e.hojd / hojd,
      }))
      const grupp = {
        ...(valda[0].lager && valda.every(el => el.lager === valda[0].lager) ? { lager: valda[0].lager } : {}),
        ...(valda.every(el => el.underlag) ? { underlag: true } : {}),
        id: nyttId(), typ: 'grupp', x: minX, y: minY, bredd, hojd, rotation: 0, barn,
      }
      d.slides[index].element = [...lista.filter((e) => !ids.includes(e.id)), grupp]
      return grupp.id
    }, { grupp: 'gruppera' })
  }

  function avgrupperaElement(index, id) {
    return ändra((d) => {
      const lista = d.slides[index]?.element
      const grupp = lista?.find((e) => e.id === id && e.typ === 'grupp')
      if (!grupp) return []
      const vinkel = (grupp.rotation ?? 0) * Math.PI / 180
      const cos = Math.cos(vinkel)
      const sin = Math.sin(vinkel)
      const nya = (grupp.barn ?? []).map((barn) => {
        const { xPct, yPct, breddPct, hojdPct, ...rest } = barn
        // Rotera barnets mittpunkt kring gruppens centrum.
        const bredd = Math.max(1, breddPct * grupp.bredd)
        const hojd = Math.max(1, hojdPct * grupp.hojd)
        const dx = (xPct - 0.5) * grupp.bredd + bredd / 2
        const dy = (yPct - 0.5) * grupp.hojd + hojd / 2
        return {
          ...rest,
          ...(grupp.lager || barn.lager ? { lager: grupp.lager } : {}),
          ...(grupp.underlag || barn.underlag ? { underlag: Boolean(grupp.underlag) } : {}),
          id: nyttId(),
          x: grupp.x + (grupp.bredd - bredd) / 2 + dx * cos - dy * sin,
          y: grupp.y + (grupp.hojd - hojd) / 2 + dx * sin + dy * cos,
          bredd,
          hojd,
          rotation: ((grupp.rotation ?? 0) + (barn.rotation ?? 0)) % 360,
        }
      })
      d.slides[index].element = [...lista.filter((e) => e.id !== id), ...nya]
      return nya.map((e) => e.id)
    }, { grupp: 'avgruppera' })
  }

  function zOrdning(index, id, riktning) {
    ändra((d) => {
      const lista = d.slides[index]?.element
      if (!lista) return
      const position = lista.findIndex((del) => del.id === id)
      if (position < 0) return
      let mål = position
      if (riktning === 'fram') mål = lista.length - 1
      else if (riktning === 'bak') mål = 0
      else if (riktning === 'upp') mål = Math.min(lista.length - 1, position + 1)
      else if (riktning === 'ner') mål = Math.max(0, position - 1)
      if (mål === position) return
      const [post] = lista.splice(position, 1)
      lista.splice(mål, 0, post)
    }, { grupp: 'z' })
  }

  // Kommentarer ligger utanför ångra-historiken. Ögonblicksbilden bär bara
  // bilderna, så ett ångra kunde aldrig ta tillbaka en kommentar ändå — men
  // det förbrukade ett steg och tömde gör om-kön. Nu ändras de direkt.
  function läggTillKommentar(text, { mal = null, forfattare = null, svarPa = null } = {}) {
    const rensad = String(text ?? '').trim().slice(0, 2000)
    if (!rensad) return null
    const rot = svarPa && (data.kommentarer ?? []).some((post) => post.id === svarPa)
      ? svarPa
      : null
    const ny = {
      id: nyttId(),
      text: rensad,
      skapad: new Date().toISOString(),
      lost: false,
      ...(forfattare ? { forfattare } : {}),
      ...(rot ? { svarPa: rot } : {}),
      ...(mal ? { mal } : {}),
    }
    data.kommentarer = [...(data.kommentarer ?? []), ny]
    return ny.id
  }

  function sättKommentarLöst(id, lost = true) {
    const kommentarer = data.kommentarer ?? []
    const kommentar = kommentarer.find((post) => post.id === id)
    if (!kommentar) return
    kommentar.lost = lost === true
    // Ett svar hör ihop med sin tråd: löser man roten löses hela tråden.
    for (const post of kommentarer) {
      if (post.svarPa === id) post.lost = kommentar.lost
    }
  }

  function taBortKommentar(id) {
    data.kommentarer = (data.kommentarer ?? []).filter(
      (post) => post.id !== id && post.svarPa !== id,
    )
  }

  function tillJson() {
    return kopia({
      titel: data.titel,
      storlek: data.storlek,
      tema: data.tema,
      slides: data.slides,
      kommentarer: data.kommentarer ?? [],
      version: data.version,
    })
  }

  return {
    data: () => data,
    tillJson,
    sättVersion: (version) => {
      data.version = version
    },
    sättTitel,
    slide,
    ändraSida: (index, fn) => ändra(d => fn(d.slides[index])),
    läggTillSlide,
    sättSlideLayout,
    dupliceraSlide,
    placeraBilder,
    sättÖvergångar,
    taBortSlide,
    flyttaSlide,
    flyttaSlideTill,
    sättBakgrund,
    sättTema,
    sättÖvergång,
    läggTillKommentar,
    sättKommentarLöst,
    taBortKommentar,
    sättAnteckningar,
    läggTillElement,
    uppdateraElement,
    taBortElement,
    dupliceraElement,
    grupperaElement,
    avgrupperaElement,
    zOrdning,
    ångra,
    görOm,
    kanÅngra: () => historik.length > 0,
    kanGörOm: () => framåt.length > 0,
  }
}
