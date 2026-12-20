// Enkel datamodell för ett projekt: äger uppgifts- och faslistan i minnet
// och levererar en JSON-ögonblicksbild till skapaAutosparning (se
// web/kontor/autosparning.js). Ingen egen ångra-stack — projektets historik
// är inte kritisk nog för att motivera komplexiteten just nu.

function nyId() {
  return globalThis.crypto?.randomUUID?.() ??
    `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`
}

export function skapaModell(data) {
  const projekt = {
    id: data.id,
    baslinje: data.baslinje ?? null,
    titel: data.titel ?? '',
    beskrivning: data.beskrivning ?? '',
    faser: Array.isArray(data.faser) ? data.faser.map((f) => ({ ...f })) : [],
    uppgifter: Array.isArray(data.uppgifter) ? data.uppgifter.map((u) => ({ ...u })) : [],
    kommentarer: Array.isArray(data.kommentarer) ? data.kommentarer.map((k) => ({ ...k })) : [],
    version: data.version ?? 1,
  }

  function sättTitel(titel) {
    projekt.titel = titel
  }

  function sättBeskrivning(text) {
    projekt.beskrivning = text
  }

  function läggTillFas(namn, farg = '#1a73e8') {
    const fas = { id: nyId(), namn, farg }
    projekt.faser.push(fas)
    return fas
  }

  function taBortFas(id) {
    projekt.faser = projekt.faser.filter((f) => f.id !== id)
    for (const u of projekt.uppgifter) if (u.fas === id) u.fas = null
  }

  function läggTillUppgift(indata = {}) {
    const uppgift = {
      id: nyId(),
      titel: indata.titel ?? 'Ny uppgift',
      typ: indata.typ === 'milstolpe' ? 'milstolpe' : 'uppgift',
      beskrivning: indata.beskrivning ?? '',
      start: indata.start,
      slut: indata.slut,
      framsteg: indata.framsteg ?? 0,
      klardatum: indata.klardatum ?? null,
      fas: indata.fas ?? null,
      tilldelad: indata.tilldelad ?? [],
      beroenden: indata.beroenden ?? [],
      status: indata.status ?? 'ej-paborjad',
      farg: indata.farg ?? null,
    }
    projekt.uppgifter.push(uppgift)
    return uppgift
  }

  function uppdateraUppgift(id, ändring) {
    const uppgift = projekt.uppgifter.find((u) => u.id === id)
    if (!uppgift) return null
    Object.assign(uppgift, ändring)
    return uppgift
  }

  function taBortUppgift(id) {
    projekt.uppgifter = projekt.uppgifter.filter((u) => u.id !== id)
    for (const u of projekt.uppgifter) {
      u.beroenden = (u.beroenden ?? []).filter((b) => b !== id)
    }
  }

  function läggTillKommentar(text, mal = null, { forfattare, svarPa } = {}) {
    const text2 = text.trim()
    if (!text2) return false
    projekt.kommentarer.push({
      id: nyId(),
      text: text2,
      skapad: new Date().toISOString(),
      ...(forfattare ? { forfattare } : {}),
      ...(svarPa ? { svarPa } : {}),
      lost: false,
      ...(mal ? { mal } : {}),
    })
    return true
  }

  function sättKommentarLöst(id, lost) {
    for (const post of projekt.kommentarer) {
      if (post.id === id || post.svarPa === id) post.lost = lost
    }
  }

  function taBortKommentar(id) {
    projekt.kommentarer = projekt.kommentarer.filter((k) => k.id !== id && k.svarPa !== id)
  }

  function sättVersion(version) {
    projekt.version = version
  }

  function data_() {
    return projekt
  }

  function tillJson() {
    return {
      titel: projekt.titel,
      beskrivning: projekt.beskrivning,
      faser: projekt.faser,
      baslinje: projekt.baslinje,
      uppgifter: projekt.uppgifter,
      kommentarer: projekt.kommentarer,
      version: projekt.version,
    }
  }

  return {
    data: data_,
    tillJson,
    sättTitel,
    sättBeskrivning,
    läggTillFas,
    taBortFas,
    läggTillUppgift,
    uppdateraUppgift,
    taBortUppgift,
    läggTillKommentar,
    sättKommentarLöst,
    taBortKommentar,
    sättVersion,
  }
}
