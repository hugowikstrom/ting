// Dokumentmodellen: block, runs, ångra/gör om och redigering på modellnivå.
// DOM:en är bara en vy; alla ändringar går hit först och renderas om.

const FORMAT_NYCKLAR = [
  'fet',
  'kursiv',
  'understruken',
  'genomstruken',
  'upphöjd',
  'nedsänkt',
  'farg',
  'markering',
  'storlek',
  'teckensnitt',
  'teckenavstand',
]

// Ord per minut vid tyst läsning av löpande text på svenska.
const LÄSHASTIGHET = 230

const TECKENDELARE = typeof Intl?.Segmenter === 'function'
  ? new Intl.Segmenter('sv', { granularity: 'grapheme' })
  : { segment: (text) => [...text].map((segment) => ({ segment })) }

function kopia(varde) {
  return structuredClone(varde)
}

function runLika(a, b) {
  if (a.fotnot || b.fotnot) return false
  if ((a.lank?.href ?? '') !== (b.lank?.href ?? '')) return false
  return FORMAT_NYCKLAR.every((nyckel) => (a[nyckel] ?? null) === (b[nyckel] ?? null))
}

export function normaliseraRuns(runs) {
  const ut = []
  for (const run of runs ?? []) {
    if (!run || typeof run.text !== 'string' || run.text === '') continue
    const förra = ut[ut.length - 1]
    if (förra && runLika(förra, run)) {
      förra.text += run.text
    } else {
      ut.push(kopia(run))
    }
  }
  return ut
}

function runsLängd(runs) {
  return (runs ?? []).reduce((summa, run) => summa + run.text.length, 0)
}

function delaRuns(runs, offset) {
  const vänster = []
  const höger = []
  let kvar = Math.max(0, Math.min(offset, runsLängd(runs)))

  for (const run of runs) {
    if (kvar <= 0) {
      höger.push(kopia(run))
      continue
    }
    if (kvar >= run.text.length) {
      vänster.push(kopia(run))
      kvar -= run.text.length
      continue
    }
    vänster.push({ ...kopia(run), text: run.text.slice(0, kvar) })
    höger.push({ ...kopia(run), text: run.text.slice(kvar) })
    kvar = 0
  }
  return [normaliseraRuns(vänster), normaliseraRuns(höger)]
}

function tillämpaFormat(runs, start, slut, format) {
  const ut = []
  let position = 0

  for (const run of runs) {
    const runStart = position
    const runSlut = position + run.text.length
    position = runSlut

    if (runSlut <= start || runStart >= slut) {
      ut.push(kopia(run))
      continue
    }

    const från = Math.max(start, runStart) - runStart
    const till = Math.min(slut, runSlut) - runStart

    if (från > 0) ut.push({ ...kopia(run), text: run.text.slice(0, från) })

    const vald = { ...kopia(run), text: run.text.slice(från, till) }
    for (const [nyckel, värde] of Object.entries(format)) {
      if (värde === null || värde === undefined || värde === false) delete vald[nyckel]
      else vald[nyckel] = värde
    }
    ut.push(vald)

    if (till < run.text.length) ut.push({ ...kopia(run), text: run.text.slice(till) })
  }

  return normaliseraRuns(ut)
}

function textAvBlock(block) {
  if (!block) return ''
  if (block.typ === 'stycke' || block.typ === 'rubrik') {
    return (block.runs ?? []).map((run) => run.text).join('')
  }
  if (block.typ === 'lista') {
    return block.punkter.map((punkt) => (punkt.runs ?? []).map((run) => run.text).join('')).join('\n')
  }
  if (block.typ === 'tabell') {
    return block.rader
      .map((rad) => rad.map((cell) => cell.block.map(textAvBlock).join('\n')).join('\t'))
      .join('\n')
  }
  if (block.typ === 'bild') return block.text ?? ''
  return ''
}

function tomtStycke(justering = 'vanster') {
  return { typ: 'stycke', stil: 'Normal', justering, runs: [] }
}

function hämtaRuns(block, punktIndex, cell) {
  if (!block) return null
  if (cell) {
    const cellData = block.rader?.[cell.rad]?.[cell.kol]
    return cellData?.block?.[0]?.runs ?? null
  }
  if (block.typ === 'stycke' || block.typ === 'rubrik') return block.runs
  if (block.typ === 'lista' && punktIndex !== undefined && punktIndex !== null) {
    return block.punkter[punktIndex]?.runs ?? null
  }
  return null
}

function sättRuns(block, punktIndex, runs, cell) {
  if (!block) return
  if (cell) {
    const cellData = block.rader?.[cell.rad]?.[cell.kol]
    if (cellData) {
      cellData.block = [{ typ: 'stycke', stil: 'Normal', justering: 'vanster', runs }]
    }
    return
  }
  if (block.typ === 'stycke' || block.typ === 'rubrik') block.runs = runs
  else if (block.typ === 'lista' && block.punkter[punktIndex]) block.punkter[punktIndex].runs = runs
}

export function skapaModell(dokument) {
  let data = kopia(dokument)
  if (!Array.isArray(data.block) || data.block.length === 0) {
    data.block = [tomtStycke()]
  }

  let historik = []
  let framåt = []
  let senasteGrupp = null
  let senasteTid = 0
  let ändringslogg = []
  const lyssnare = []

  function meddela(händelse) {
    for (const fn of lyssnare) {
      try {
        fn(händelse)
      } catch {
        // En trasig lyssnare får inte stoppa redigeringen.
      }
    }
  }

  function ögonblicksbild() {
    return kopia({
      titel: data.titel,
      sida: data.sida,
      stilar: data.stilar,
      block: data.block,
      sidhuvud: data.sidhuvud,
      sidfot: data.sidfot,
      // Kommentarer hör till det som ångras. Annars förbrukar Ångra ett
      // steg utan att något syns hända.
      kommentarer: data.kommentarer ?? [],
    })
  }

  function ändra(fn, { grupp = null } = {}) {
    const nu = Date.now()
    const sammaGrupp = grupp && grupp !== 'ersatt' && senasteGrupp === grupp && nu - senasteTid < 900

    if (!sammaGrupp) {
      historik.push(ögonblicksbild())
      if (historik.length > 100) historik.shift()
      framåt = []
      ändringslogg.push({ grupp, tid: nu })
      if (ändringslogg.length > 200) ändringslogg.shift()
    }
    senasteGrupp = grupp
    senasteTid = nu

    const resultat = fn(data)
    meddela('andring')
    return resultat
  }

  function ersättData(ny) {
    data = { ...data, ...ny }
    senasteGrupp = null
    meddela('ersatt')
  }

  function ångra() {
    if (!historik.length) return false
    framåt.push(ögonblicksbild())
    const föregående = historik.pop()
    ersättData(föregående)
    return true
  }

  function görOm() {
    if (!framåt.length) return false
    historik.push(ögonblicksbild())
    const nästa = framåt.pop()
    ersättData(nästa)
    return true
  }

  function sättTitel(titel, grupp = 'titel') {
    if (data.titel === titel) return
    ändra((d) => {
      d.titel = String(titel ?? '')
    }, { grupp })
  }

  function sättBlock(index, block, grupp = null) {
    ändra((d) => {
      if (d.block[index]) d.block[index] = block
    }, { grupp })
  }

  function ersättBlock(index, blocks, grupp = null) {
    ändra((d) => {
      d.block.splice(index, 1, ...blocks)
    }, { grupp })
  }

  function läggTillBlockEfter(index, block, grupp = null) {
    ändra((d) => {
      d.block.splice(index + 1, 0, block)
    }, { grupp })
  }

  function taBortBlock(index, grupp = null) {
    ändra((d) => {
      if (d.block.length > 1) d.block.splice(index, 1)
    }, { grupp })
  }

  function delaVid(blockIndex, punktIndex, offset) {
    return ändra((d) => {
      const block = d.block[blockIndex]
      if (!block) return null

      if (block.typ === 'lista') {
        const punkt = block.punkter[punktIndex]
        if (!punkt) return null
        const [vänster, höger] = delaRuns(punkt.runs ?? [], offset)
        punkt.runs = vänster
        block.punkter.splice(punktIndex + 1, 0, { niva: punkt.niva, runs: höger })
        return { blockIndex, punktIndex: punktIndex + 1, offset: 0 }
      }

      const [vänster, höger] = delaRuns(block.runs ?? [], offset)
      block.runs = vänster
      const ny = tomtStycke(block.justering ?? 'vanster')
      ny.runs = höger
      d.block.splice(blockIndex + 1, 0, ny)
      return { blockIndex: blockIndex + 1, punktIndex: null, offset: 0 }
    }, { grupp: 'dela' })
  }

  function slåIHopFöregående(blockIndex, punktIndex, offset) {
    if (offset !== 0) return null
    return ändra((d) => {
      const block = d.block[blockIndex]
      if (!block) return null

      if (block.typ === 'lista') {
        const punkt = block.punkter[punktIndex]
        if (!punkt) return null

        if (block.punkter.length > 1) {
          if (punktIndex > 0) {
            const föregående = block.punkter[punktIndex - 1]
            const gammalLängd = runsLängd(föregående.runs ?? [])
            föregående.runs = normaliseraRuns([
              ...(föregående.runs ?? []),
              ...(punkt.runs ?? []),
            ])
            block.punkter.splice(punktIndex, 1)
            return { blockIndex, punktIndex: punktIndex - 1, offset: gammalLängd }
          }

          // Första punkten: texten får aldrig försvinna. Slå ihop den med
          // föregående block, annars blir den ett eget stycke före listan.
          const föregående = d.block[blockIndex - 1]
          if (föregående?.typ === 'stycke' || föregående?.typ === 'rubrik') {
            const gammalLängd = runsLängd(föregående.runs ?? [])
            föregående.runs = normaliseraRuns([
              ...(föregående.runs ?? []),
              ...(punkt.runs ?? []),
            ])
            block.punkter.splice(0, 1)
            if (!block.punkter.length) d.block.splice(blockIndex, 1)
            return { blockIndex: blockIndex - 1, punktIndex: null, offset: gammalLängd }
          }
          if (föregående?.typ === 'lista' && föregående.punkter.length) {
            const sista = föregående.punkter[föregående.punkter.length - 1]
            const gammalLängd = runsLängd(sista.runs ?? [])
            sista.runs = normaliseraRuns([...(sista.runs ?? []), ...(punkt.runs ?? [])])
            block.punkter.splice(0, 1)
            if (!block.punkter.length) d.block.splice(blockIndex, 1)
            return {
              blockIndex: blockIndex - 1,
              punktIndex: föregående.punkter.length - 1,
              offset: gammalLängd,
            }
          }

          const stycke = tomtStycke()
          stycke.runs = normaliseraRuns(punkt.runs ?? [])
          block.punkter.splice(0, 1)
          d.block.splice(blockIndex, 0, stycke)
          return { blockIndex, punktIndex: null, offset: runsLängd(stycke.runs) }
        }

        // Enda punkten: backa ut ur listan.
        const stycke = tomtStycke()
        stycke.runs = punkt.runs ?? []
        d.block[blockIndex] = stycke
        return { blockIndex, punktIndex: null, offset: 0 }
      }

      const föregående = d.block[blockIndex - 1]
      if (blockIndex === 0 || !föregående) return null

      if (föregående.typ === 'stycke' || föregående.typ === 'rubrik') {
        const gammalLängd = runsLängd(föregående.runs ?? [])
        const sammanfogad = normaliseraRuns([...(föregående.runs ?? []), ...(block.runs ?? [])])
        föregående.runs = sammanfogad
        d.block.splice(blockIndex, 1)
        return { blockIndex: blockIndex - 1, punktIndex: null, offset: gammalLängd }
      }

      if (föregående.typ === 'lista') {
        const sista = föregående.punkter[föregående.punkter.length - 1]
        if (!sista) return null
        const gammalLängd = runsLängd(sista.runs ?? [])
        sista.runs = normaliseraRuns([...(sista.runs ?? []), ...(block.runs ?? [])])
        d.block.splice(blockIndex, 1)
        return {
          blockIndex: blockIndex - 1,
          punktIndex: föregående.punkter.length - 1,
          offset: gammalLängd,
        }
      }

      return null
    }, { grupp: 'sammanfoga' })
  }

  // Raderar ett urval som sträcker sig över flera block eller listpunkter.
  // Första blockets text före urvalet och sista blockets text efter urvalet
  // slås ihop; allt däremellan tas bort. Format lagras som runs och bevaras.
  function flyttaBlock(blockIndex, riktning) {
    return ändra((d) => {
      const mål = blockIndex + riktning
      if (mål < 0 || mål >= d.block.length) return null
      const [block] = d.block.splice(blockIndex, 1)
      d.block.splice(mål, 0, block)
      return { blockIndex: mål, punktIndex: null, offset: 0 }
    }, { grupp: 'flytta' })
  }

  function tompTabellcell() {
    return { block: [tomtStycke()] }
  }

  function antalTabellkolumner(block) {
    return Math.max(0, ...(block.rader ?? []).map((rad) => rad.length))
  }

  function infogaTabellRad(blockIndex, radIndex, före = false) {
    return ändra((d) => {
      const block = d.block[blockIndex]
      if (block?.typ !== 'tabell') return null
      const kolumner = antalTabellkolumner(block)
      const rad = Array.from({ length: kolumner }, () => tompTabellcell())
      const mål = Math.max(0, Math.min(block.rader.length, radIndex + (före ? 0 : 1)))
      block.rader.splice(mål, 0, rad)
      return { blockIndex, punktIndex: null, offset: 0 }
    }, { grupp: 'tabell' })
  }

  function taBortTabellRad(blockIndex, radIndex) {
    return ändra((d) => {
      const block = d.block[blockIndex]
      if (block?.typ !== 'tabell' || block.rader.length <= 1) return null
      block.rader.splice(radIndex, 1)
      return { blockIndex, punktIndex: null, offset: 0 }
    }, { grupp: 'tabell' })
  }

  function infogaTabellKolumn(blockIndex, kolIndex, före = false) {
    return ändra((d) => {
      const block = d.block[blockIndex]
      if (block?.typ !== 'tabell') return null
      const mål = Math.max(0, Math.min(antalTabellkolumner(block), kolIndex + (före ? 0 : 1)))
      for (const rad of block.rader) rad.splice(mål, 0, tompTabellcell())
      if (Array.isArray(block.kolumnbredder)) {
        const standard = block.kolumnbredder[kolIndex] ?? 120
        block.kolumnbredder.splice(mål, 0, standard)
      }
      return { blockIndex, punktIndex: null, offset: 0 }
    }, { grupp: 'tabell' })
  }

  function taBortTabellKolumn(blockIndex, kolIndex) {
    return ändra((d) => {
      const block = d.block[blockIndex]
      if (block?.typ !== 'tabell' || antalTabellkolumner(block) <= 1) return null
      for (const rad of block.rader) rad.splice(kolIndex, 1)
      if (Array.isArray(block.kolumnbredder)) block.kolumnbredder.splice(kolIndex, 1)
      return { blockIndex, punktIndex: null, offset: 0 }
    }, { grupp: 'tabell' })
  }

  function sattTabellkolumnbredd(blockIndex, kolIndex, bredd) {
    return ändra((d) => {
      const block = d.block[blockIndex]
      if (block?.typ !== 'tabell') return null
      const antal = antalTabellkolumner(block)
      if (kolIndex < 0 || kolIndex >= antal) return null
      if (!Array.isArray(block.kolumnbredder)) {
        block.kolumnbredder = Array.from({ length: antal }, () => 120)
      }
      block.kolumnbredder[kolIndex] = Math.max(20, Math.min(2000, Math.round(Number(bredd) || 120)))
      return { blockIndex, punktIndex: null, offset: 0 }
    }, { grupp: 'tabell' })
  }

  function sattCellbakgrund(blockIndex, radIndex, kolIndex, farg) {
    return ändra((d) => {
      const cell = d.block[blockIndex]?.rader?.[radIndex]?.[kolIndex]
      if (!cell) return null
      if (farg) cell.bakgrund = farg
      else delete cell.bakgrund
      return { blockIndex, punktIndex: null, offset: 0 }
    }, { grupp: 'tabell' })
  }

  function växlaTabellstil(blockIndex, fält) {
    return ändra((d) => {
      const block = d.block[blockIndex]
      if (block?.typ !== 'tabell') return null
      block[fält] = !block[fält]
      return { blockIndex, punktIndex: null, offset: 0 }
    }, { grupp: null })
  }

  function raderaUrval(delar) {
    if (!Array.isArray(delar) || !delar.length) return null
    const sorterade = [...delar].sort((a, b) =>
      a.blockIndex - b.blockIndex ||
      (a.punktIndex ?? -1) - (b.punktIndex ?? -1) ||
      a.start - b.start)
    const första = sorterade[0]
    const sista = sorterade[sorterade.length - 1]

    return ändra((d) => {
      const förstaBlock = d.block[första.blockIndex]
      const sistaBlock = d.block[sista.blockIndex]
      if (!förstaBlock || !sistaBlock) return null

      if (första.blockIndex === sista.blockIndex) {
        const block = förstaBlock
        if (block.typ === 'lista' && första.punktIndex !== sista.punktIndex) {
          const startPunkt = block.punkter[första.punktIndex]
          const slutPunkt = block.punkter[sista.punktIndex]
          if (!startPunkt || !slutPunkt) return null
          const prefix = delaRuns(startPunkt.runs ?? [], första.start)[0]
          const suffix = delaRuns(slutPunkt.runs ?? [], sista.slut)[1]
          startPunkt.runs = normaliseraRuns([...prefix, ...suffix])
          block.punkter.splice(första.punktIndex + 1, sista.punktIndex - första.punktIndex)
          return {
            blockIndex: första.blockIndex,
            punktIndex: första.punktIndex,
            offset: runsLängd(prefix),
          }
        }
        const runs = hämtaRuns(block, första.punktIndex, första.cell)
        if (!runs) return null
        const prefix = delaRuns(runs, första.start)[0]
        const suffix = delaRuns(runs, sista.slut)[1]
        sättRuns(block, första.punktIndex, normaliseraRuns([...prefix, ...suffix]), första.cell)
        return {
          blockIndex: första.blockIndex,
          punktIndex: första.punktIndex,
          offset: runsLängd(prefix),
        }
      }

      const förstaRuns = hämtaRuns(förstaBlock, första.punktIndex, första.cell)
      const sistaRuns = hämtaRuns(sistaBlock, sista.punktIndex, sista.cell)
      if (!förstaRuns || !sistaRuns) {
        // Ett icke-textblock (bild, tabell, sidbrytning) i urvalet: behåll
        // första blockets början och ta bort resten av urvalet.
        d.block.splice(första.blockIndex + 1, sista.blockIndex - första.blockIndex)
        return {
          blockIndex: första.blockIndex,
          punktIndex: första.punktIndex,
          offset: första.start,
        }
      }

      const prefix = delaRuns(förstaRuns, första.start)[0]
      const suffix = delaRuns(sistaRuns, sista.slut)[1]
      const svans = sistaBlock.typ === 'lista' &&
        sista.punktIndex !== null &&
        sista.punktIndex < sistaBlock.punkter.length - 1
        ? sistaBlock.punkter.slice(sista.punktIndex + 1)
        : null

      d.block.splice(första.blockIndex + 1, sista.blockIndex - första.blockIndex)

      if (förstaBlock.typ === 'lista' && första.punktIndex !== null) {
        const punkt = förstaBlock.punkter[första.punktIndex]
        if (!punkt) return null
        punkt.runs = normaliseraRuns([...prefix, ...suffix])
        förstaBlock.punkter.splice(första.punktIndex + 1)
        if (svans?.length) förstaBlock.punkter.push(...svans)
        return {
          blockIndex: första.blockIndex,
          punktIndex: första.punktIndex,
          offset: runsLängd(prefix),
        }
      }

      if (förstaBlock.typ === 'stycke' || förstaBlock.typ === 'rubrik') {
        förstaBlock.runs = normaliseraRuns([...prefix, ...suffix])
        if (svans?.length) {
          d.block.splice(första.blockIndex + 1, 0, {
            typ: 'lista',
            ordnad: sistaBlock.ordnad === true,
            punkter: svans,
          })
        }
        return { blockIndex: första.blockIndex, punktIndex: null, offset: runsLängd(prefix) }
      }

      return null
    }, { grupp: 'radera' })
  }

  // Infogar text vid offset. Med slut > offset ersätts tecknen däremellan;
  // formatering och länkar utanför det ersatta området rörs inte.
  function infogaText(blockIndex, punktIndex, offset, text, slut = offset) {
    // Formaterad inklistring ger en lista av runs per rad.
    const rader = Array.isArray(text) ? text : String(text ?? '').replace(/\r\n?/g, '\n')
      .split('\n').map((rad) => [{ text: rad }])
    const tillOffset = Math.max(offset, Number(slut) || 0)
    return ändra((d) => {
      const block = d.block[blockIndex]
      if (!block) return null

      if (block.typ === 'lista') {
        const punkt = block.punkter[punktIndex]
        if (!punkt) return null
        const vänster = delaRuns(punkt.runs ?? [], offset)[0]
        const höger = delaRuns(punkt.runs ?? [], tillOffset)[1]
        punkt.runs = normaliseraRuns([...vänster, ...rader[0]])
        let sistaIndex = punktIndex
        for (let i = 1; i < rader.length; i += 1) {
          block.punkter.splice(sistaIndex + 1, 0, { niva: punkt.niva, runs: normaliseraRuns(rader[i]) })
          sistaIndex += 1
        }
        const sista = block.punkter[sistaIndex]
        sista.runs = normaliseraRuns([...(sista.runs ?? []), ...höger])
        return {
          blockIndex,
          punktIndex: sistaIndex,
          offset: runsLängd(sista.runs ?? []) - runsLängd(höger),
        }
      }

      if (block.typ !== 'stycke' && block.typ !== 'rubrik') return null
      const vänster = delaRuns(block.runs ?? [], offset)[0]
      const höger = delaRuns(block.runs ?? [], tillOffset)[1]
      if (rader.length === 1) {
        block.runs = normaliseraRuns([...vänster, ...rader[0], ...höger])
        return { blockIndex, punktIndex: null, offset: offset + runsLängd(rader[0]) }
      }

      block.runs = normaliseraRuns([...vänster, ...rader[0]])
      const mellan = rader.slice(1, -1).map((rad) => {
        const stycke = tomtStycke()
        stycke.runs = normaliseraRuns(rad)
        return stycke
      })
      const sista = tomtStycke(block.justering ?? 'vanster')
      sista.runs = normaliseraRuns([...rader.at(-1), ...höger])
      d.block.splice(blockIndex + 1, 0, ...mellan, sista)

      return {
        blockIndex: blockIndex + mellan.length + 1,
        punktIndex: null,
        offset: runsLängd(rader.at(-1)),
      }
    }, { grupp: 'klistra' })
  }

  function formateraUrval(delar, format) {
    if (!delar?.length) return
    ändra((d) => {
      for (const del of delar) {
        const block = d.block[del.blockIndex]
        const runs = hämtaRuns(block, del.punktIndex, del.cell)
        if (!runs || del.slut <= del.start) continue
        sättRuns(
          block,
          del.punktIndex,
          tillämpaFormat(runs, del.start, del.slut, format),
          del.cell,
        )
      }
    }, { grupp: 'format' })
  }

  function bytStil(index, stil, punktIndex = null) {
    return ändra((d) => {
      const block = d.block[index]
      if (!block || block.typ === 'tabell' || block.typ === 'bild' || block.typ === 'sidbrytning') {
        return null
      }

      function skapa(runs, justering = 'vanster') {
        if (stil === 'Normal') {
          return { typ: 'stycke', stil: 'Normal', justering, runs: runs ?? [] }
        }
        const traff = /^Rubrik([1-6])$/.exec(stil)
        if (!traff) return null
        return { typ: 'rubrik', niva: Number(traff[1]), justering, runs: runs ?? [] }
      }

      if (block.typ === 'lista') {
        // Med en känd punkt och fler än en kvar i listan: lyft bara den
        // punkten ur listan (som en egen rubrik/stycke) och behåll resten -
        // annars skulle hela listan oavsiktligt förvandlas till rubriker.
        if (punktIndex !== null && block.punkter[punktIndex] && block.punkter.length > 1) {
          const ny = skapa(block.punkter[punktIndex].runs)
          if (!ny) return null
          const före = block.punkter.slice(0, punktIndex)
          const efter = block.punkter.slice(punktIndex + 1)
          const nyaBlock = []
          if (före.length) nyaBlock.push({ ...block, punkter: före })
          nyaBlock.push(ny)
          if (efter.length) nyaBlock.push({ ...block, punkter: efter })
          d.block.splice(index, 1, ...nyaBlock)
          return { blockIndex: index + (före.length ? 1 : 0), punktIndex: null, offset: 0 }
        }
        const nya = block.punkter.map((punkt) => skapa(punkt.runs)).filter(Boolean)
        if (!nya.length) return null
        d.block.splice(index, 1, ...nya)
        return { blockIndex: index, punktIndex: null, offset: 0 }
      }

      const ny = skapa(block.runs ?? [], block.justering ?? 'vanster')
      if (!ny) return null
      d.block[index] = ny
      return null
    }, { grupp: 'stil' })
  }

  function sättJustering(index, justering) {
    ändra((d) => {
      const block = d.block[index]
      if (block && (block.typ === 'stycke' || block.typ === 'rubrik')) {
        block.justering = justering
      }
    }, { grupp: 'justering' })
  }

  function sättLista(index, läge) {
    return ändra((d) => {
      const block = d.block[index]
      if (!block) return null

      if (block.typ === 'lista') {
        if (läge === null) {
          const stycken = block.punkter.map((punkt) => {
            const stycke = tomtStycke()
            stycke.runs = punkt.runs ?? []
            return stycke
          })
          d.block.splice(index, 1, ...stycken)
          return { blockIndex: index, punktIndex: null, offset: 0 }
        }
        block.ordnad = läge === true
        block.checklista = läge === 'checklista'
        if (block.checklista) {
          for (const punkt of block.punkter) punkt.bockad = punkt.bockad === true
        }
        return null
      }

      if (block.typ === 'stycke' || block.typ === 'rubrik') {
        if (läge === null) return null
        d.block[index] = {
          typ: 'lista',
          ordnad: läge === true,
          checklista: läge === 'checklista',
          punkter: [{
            niva: 0,
            runs: block.runs ?? [],
            ...(läge === 'checklista' ? { bockad: false } : {}),
          }],
        }
        return { blockIndex: index, punktIndex: 0, offset: runsLängd(block.runs ?? []) }
      }
      return null
    }, { grupp: 'lista' })
  }

  function växlaBockad(blockIndex, punktIndex) {
    ändra((d) => {
      const punkt = d.block[blockIndex]?.punkter?.[punktIndex]
      if (punkt) punkt.bockad = !punkt.bockad
    }, { grupp: 'checklista' })
  }

  function sättIndrag(blockIndex, värde) {
    return ändra((d) => {
      const block = d.block[blockIndex]
      if (!block || !['stycke', 'rubrik', 'lista'].includes(block.typ)) return null
      const tal = Math.round(Number(värde))
      if (Number.isFinite(tal) && tal > 0) block.indrag = Math.min(500, tal)
      else delete block.indrag
      return { blockIndex, punktIndex: null, offset: 0 }
    }, { grupp: 'indrag' })
  }

  function sättBildstorlek(blockIndex, bredd, hojd) {
    return ändra((d) => {
      const block = d.block[blockIndex]
      if (!block || block.typ !== 'bild') return null
      block.bredd = Math.max(20, Math.round(bredd))
      block.hojd = Math.max(20, Math.round(hojd))
      return { blockIndex, punktIndex: null, offset: 0 }
    }, { grupp: 'bildstorlek' })
  }

  function växlaEnsamRad(index) {
    return ändra((d) => {
      const block = d.block[index]
      if (block?.typ !== 'stycke') return null
      block.skyddaEnstakaRader = block.skyddaEnstakaRader === false
      return true
    }, { grupp: 'ensamRad' })
  }

  function växlaHållIhop(index) {
    return ändra((d) => {
      const block = d.block[index]
      if (!['stycke', 'rubrik'].includes(block?.typ)) return null
      block.hallIhopMedNasta = !(block.hallIhopMedNasta ?? block.typ === 'rubrik')
      return true
    }, { grupp: 'hallIhop' })
  }

  function sättRadavstand(blockIndex, värde) {
    return ändra((d) => {
      const block = d.block[blockIndex]
      if (!block || !['stycke', 'rubrik', 'lista'].includes(block.typ)) return null
      const tal = Number(värde)
      if (Number.isFinite(tal) && tal >= 1 && tal <= 3) block.radavstand = tal
      else delete block.radavstand
      return { blockIndex, punktIndex: null, offset: 0 }
    }, { grupp: 'radavstand' })
  }

  function ändraPunktNivå(blockIndex, punktIndex, riktning) {
    ändra((d) => {
      const block = d.block[blockIndex]
      if (block?.typ !== 'lista') return
      const punkt = block.punkter[punktIndex]
      if (!punkt) return
      punkt.niva = Math.max(0, Math.min(8, (punkt.niva ?? 0) + riktning))
    }, { grupp: 'niva' })
  }

  function sättSida(ändringar = {}) {
    ändra((d) => {
      d.sida = {
        ...d.sida,
        ...ändringar,
        marginal: { ...d.sida.marginal, ...(ändringar.marginal ?? {}) },
      }
    }, { grupp: 'sida' })
  }

  function* textdelar(block) {
    for (const del of block ?? []) {
      if (del.typ === 'stycke' || del.typ === 'rubrik') yield del
      if (del.typ === 'lista') yield* del.punkter
      if (del.typ === 'tabell') {
        for (const rad of del.rader) {
          for (const cell of rad) yield* textdelar(cell.block)
        }
      }
    }
  }

  // Sök i hela stycken så att formatering inte delar ord mitt i en träff.
  function* sökträffar(term, skiftläge = true) {
    if (!term) return
    const mönster = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), skiftläge ? 'gu' : 'giu')
    // delnr är textdelens ordningsnummer i dokumentet, för att kunna
    // fortsätta en sökning efter en viss plats.
    let delnr = 0
    for (const block of [data.sidhuvud, data.block, data.sidfot]) {
      for (const del of textdelar(block)) {
        delnr += 1
        const text = (del.runs ?? []).map(run => run.text).join('')
        for (const träff of text.matchAll(mönster)) {
          yield { del, delnr, text, start: träff.index, slut: träff.index + träff[0].length }
        }
      }
    }
  }

  function ersättAlla(term, ersättning, skiftläge = true) {
    let antal = 0
    const ändringar = new Map()
    let position, index, nya
    for (const { del, start, slut } of sökträffar(term, skiftläge)) {
      if (!ändringar.has(del)) {
        nya = del.runs.map(run => ({ ...run, text: '' }))
        ändringar.set(del, nya)
        position = index = 0
      }
      // Flytta fram till träffen och behåll allt före den. Ersättningen
      // får första tecknets format, även när träffen går över flera runs.
      while (position + del.runs[index].text.length <= start) {
        const run = del.runs[index]
        position += run.text.length
        index++
      }
      nya[index].text += del.runs[index].text.slice(nya[index].läst ?? 0, start - position) + ersättning
      while (position + del.runs[index].text.length < slut) {
        nya[index].läst = del.runs[index].text.length
        position += del.runs[index++].text.length
      }
      nya[index].läst = slut - position
      antal++
    }
    if (antal) ändra(() => {
      for (const [del, runs] of ändringar) {
        for (const [i, run] of runs.entries()) {
          run.text += del.runs[i].text.slice(run.läst ?? 0)
          delete run.läst
        }
        del.runs = normaliseraRuns(runs)
      }
    }, { grupp: 'ersatt' })
    return antal
  }

  function antalTräffar(term, skiftläge = true) {
    let antal = 0
    for (const _ of sökträffar(term, skiftläge)) antal += 1
    return antal
  }

  function finnsKvar(del) {
    for (const block of [data.sidhuvud, data.block, data.sidfot]) {
      for (const kandidat of textdelar(block)) if (kandidat === del) return true
    }
    return false
  }

  // Ersätter en enda träff från sökträffar(). Träffen måste fortfarande
  // stämma med texten: efter en annan ändring eller Ångra gäller den inte.
  function ersättTräff(träff, ersättning) {
    const del = träff?.del
    if (!del || !finnsKvar(del)) return false
    const text = (del.runs ?? []).map((run) => run.text).join('')
    if (text !== träff.text) return false
    const före = delaRuns(del.runs, träff.start)[0]
    const efter = delaRuns(del.runs, träff.slut)[1]
    // Ersättningen får formatet hos träffens första tecken, som Ersätt alla.
    const [mitt] = delaRuns(delaRuns(del.runs, träff.start)[1], 1)[0]
    ändra(() => {
      del.runs = normaliseraRuns([
        ...före,
        ...(ersättning ? [{ ...(mitt ?? {}), text: String(ersättning) }] : []),
        ...efter,
      ])
    }, { grupp: 'ersatt' })
    return true
  }

  function sättHuvudBlock(fält, blocks) {
    ändra((d) => {
      const rena = (blocks ?? []).map((block) => ({
        typ: block.typ === 'rubrik' ? 'rubrik' : 'stycke',
        stil: block.stil ?? 'Normal',
        justering: block.justering ?? 'vanster',
        ...(block.typ === 'rubrik' ? { niva: block.niva ?? 1 } : {}),
        runs: normaliseraRuns(block.runs ?? []),
      }))
      if (fält === 'sidhuvud') d.sidhuvud = rena
      else d.sidfot = rena
    }, { grupp: 'huvud' })
  }

  function sättHuvud(fält, runs) {
    sättHuvudBlock(fält, [{
      typ: 'stycke',
      stil: 'Normal',
      justering: 'vanster',
      runs,
    }])
  }

  function läggTillKommentar(text, mal = null) {
    return ändra((d) => {
      const rensad = String(text ?? '').trim().slice(0, 2000)
      if (!rensad) return null
      d.kommentarer = [
        ...(d.kommentarer ?? []),
        {
          id: crypto.randomUUID(),
          text: rensad,
          skapad: new Date().toISOString(),
          lost: false,
          ...(mal ? { mal } : {}),
        },
      ]
      return d.kommentarer.at(-1).id
    }, { grupp: 'kommentar' })
  }

  function sättKommentarLöst(id, lost = true) {
    ändra((d) => {
      const kommentar = (d.kommentarer ?? []).find((post) => post.id === id)
      if (kommentar) kommentar.lost = lost === true
    }, { grupp: 'kommentar' })
  }

  function taBortKommentar(id) {
    ändra((d) => {
      d.kommentarer = (d.kommentarer ?? []).filter((post) => post.id !== id)
    }, { grupp: 'kommentar' })
  }

  function tillJson() {
    return kopia({
      titel: data.titel,
      sida: data.sida,
      stilar: data.stilar,
      block: data.block,
      sidhuvud: data.sidhuvud,
      sidfot: data.sidfot,
      kommentarer: data.kommentarer ?? [],
      version: data.version,
    })
  }

  // Ord, tecken, stycken och lästid för hela dokumentet eller för en
  // markering (delar från redigerarens urval()). Ett tecken är det läsaren
  // ser som ett tecken: en emoji eller ett é med lös accent räknas som ett.
  function statistik(delar = null) {
    const texter = []
    if (Array.isArray(delar) && delar.length) {
      for (const del of delar) {
        const runs = hämtaRuns(data.block[del.blockIndex], del.punktIndex, del.cell) ?? []
        texter.push(runs.map((run) => run.text).join('').slice(del.start, del.slut))
      }
    } else {
      for (const del of textdelar(data.block)) texter.push((del.runs ?? []).map((run) => run.text).join(''))
    }

    let ord = 0
    let tecken = 0
    let teckenUtanBlanksteg = 0
    let stycken = 0
    for (const text of texter) {
      if (text.trim()) stycken += 1
      ord += (text.match(/\S+/g) ?? []).length
      // Tryckbar ASCII och latinska bokstäver i Latin-1 bildar alltid
      // egna grafem. Låt Segmenter hantera övriga texter, även CRLF.
      if (!/[^ -~À-ÿ]/u.test(text)) {
        tecken += text.length
        teckenUtanBlanksteg += text.replaceAll(' ', '').length
        continue
      }
      for (const { segment } of TECKENDELARE.segment(text)) {
        tecken += 1
        if (/\S/u.test(segment)) teckenUtanBlanksteg += 1
      }
    }
    return {
      ord,
      tecken,
      teckenUtanBlanksteg,
      stycken,
      lästidMinuter: ord ? Math.max(1, Math.ceil(ord / LÄSHASTIGHET)) : 0,
    }
  }

  function ordräkning() {
    return statistik().ord
  }

  function teckenräkning() {
    return statistik().tecken
  }

  return {
    data: () => data,
    tillJson,
    paAndring: (fn) => lyssnare.push(fn),
    sättVersion: (version) => {
      data.version = version
    },
    sättTitel,
    sättBlock,
    ersättBlock,
    läggTillBlockEfter,
    taBortBlock,
    delaVid,
    slåIHopFöregående,
    flyttaBlock,
    raderaUrval,
    infogaTabellRad,
    taBortTabellRad,
    infogaTabellKolumn,
    taBortTabellKolumn,
    sattTabellkolumnbredd,
    sattCellbakgrund,
    växlaTabellstil,
    infogaText,
    formateraUrval,
    bytStil,
    sättJustering,
    sättLista,
    växlaBockad,
    växlaEnsamRad,
    växlaHållIhop,
    sättRadavstand,
    sättBildstorlek,
    sättIndrag,
    ändraPunktNivå,
    sättSida,
    sökträffar,
    antalTräffar,
    ersättTräff,
    ersättAlla,
    statistik,
    sättHuvud,
    sättHuvudBlock,
    läggTillKommentar,
    sättKommentarLöst,
    taBortKommentar,
    ångra,
    görOm,
    ordräkning,
    teckenräkning,
    kanÅngra: () => historik.length > 0,
    kanGörOm: () => framåt.length > 0,
    hämtaÄndringslogg: () => [...ändringslogg],
    hämtaRuns: (blockIndex, punktIndex, cell) =>
      hämtaRuns(data.block[blockIndex], punktIndex, cell),
  }
}
