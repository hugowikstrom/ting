import { createHash, createHmac, randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { lasKropp, svara } from './hjalp.mjs'
import { listaJson, normaliseraEpost, saneraEnkelText, serialisera } from './lagring.mjs'
import { importeraPersoner, listaAnvandare, listaKontakter, tolkaImportfil } from './personer.mjs'
import { förhandsgranskaICS, skapaHändelse } from './kalender.mjs'
import { mailMapp, taEmotMeddelande } from './mail.mjs'
import { normaliseraFilnamn, skapaDrive } from './drive.mjs'
import { listaZipNamn, ZIP_GRANSER_KONTOR } from './ooxml/zip.mjs'
import { tolkaBrev } from './import-brev.mjs'

const nyckel = randomBytes(32)
const paketdel = new Map([
  ['docx', 'word/document.xml'], ['pptx', 'ppt/presentation.xml'], ['xlsx', 'xl/workbook.xml'],
  ['odt', 'content.xml'], ['ods', 'content.xml'], ['odp', 'content.xml'], ['odg', 'content.xml'],
])

function fel(status, meddelande) {
  throw Object.assign(new Error(meddelande), { status })
}

function kontaktId(p) {
  return normaliseraEpost(p.epost) || JSON.stringify([saneraEnkelText(p.namn, 120), saneraEnkelText(p.telefon, 40)])
}

async function importeraBrev(data, driv, brev) {
  const bilagor = []
  try {
    for (const fil of brev.bilagefiler) bilagor.push(await driv.laddaUpp(fil))
    const { dubblett } = await taEmotMeddelande(data, brev, {
      importdatum: brev.datum, importbrev: { ...brev, bilagor },
    })
    if (!dubblett) return 'Importerad'
  } catch (fel) {
    // Brevfilen kan redan finnas om det bara var indexeringen som misslyckades.
    const sparad = (await listaJson(mailMapp(data))).some(post =>
      post.externId === brev.externId && post.bilagor?.some(b => bilagor.some(f => b.id === f.id)))
    if (!sparad) await ångraBilagor(driv, bilagor)
    throw fel
  }
  await ångraBilagor(driv, bilagor)
  return 'Dubblett'
}

async function ångraBilagor(driv, bilagor) {
  // Bara nya orörda filer, aldrig permanent radering.
  for (const fil of bilagor) {
    if (fil.version === 1 && !fil.kastad) await driv.tillPapperskorg(fil.id)
  }
}

// Läs metadata direkt. Att öppna postlådan kan skicka planerade brev,
// och Drives vanliga initiering skapar kataloger även på ett tomt kontor.
async function planera(data, driv, filer, anvandare) {
  const poster = []
  const åtgärder = []
  const mappar = new Map()
  const sedda = new Set()
  const nyaKontakter = []
  let kontakter, brev, objekt, läskopia
  let storlek = 0

  function lägg(stig, namn, app, status, utför) {
    if (poster.length >= 2000) fel(413, 'Välj högst 2 000 poster i taget')
    const rad = { stig, namn: saneraEnkelText(namn, 300), app, status }
    poster.push(rad)
    if (status === 'Ny' && utför) åtgärder.push(async () => {
      try {
        rad.status = await utför() || 'Importerad'
      } catch {
        rad.status = 'Misslyckades'
      }
    })
    return rad
  }

  for (const fil of filer) {
    const stig = fil?.stig
    if (typeof stig !== 'string' || stig.length > 1024 || stig.includes('\\') ||
        typeof fil.base64 !== 'string') fel(400, 'Ogiltig fil')
    const delar = stig.split('/')
    if (delar.length > 32 || delar.some(d => normaliseraFilnamn(d) !== d.normalize('NFC') || !d)) {
      fel(400, 'Kontrollera mappdjup och filnamn')
    }
    const namn = delar.pop()
    const typ = namn.split('.').pop().toLowerCase()
    const bytes = Buffer.from(fil.base64, 'base64')
    storlek += bytes.length
    if (storlek > 32 * 1024 ** 2) fel(413, 'Välj högst 32 MiB i taget')
    if (!bytes.length || bytes.toString('base64') !== fil.base64) {
      lägg(stig, namn, '–', 'Ogiltig')
      continue
    }
    const antal = poster.length
    if (typ === 'vcf' || typ === 'vcard') {
      kontakter ??= new Set([...await listaAnvandare(data), ...await listaKontakter(data)].map(kontaktId))
      const text = bytes.toString()
      if (text.split(/BEGIN:VCARD/i, 2002).length > 2001) fel(413, 'Välj högst 2 000 poster i taget')
      for (const p of tolkaImportfil(text, 'kort.vcf')) {
        const id = kontaktId(p)
        const ogiltig = !p.namn?.trim() || (p.epost && !normaliseraEpost(p.epost))
        const rad = lägg(stig, p.namn || namn, 'Kontakter', ogiltig ? 'Ogiltig' : kontakter.has(id) ? 'Dubblett' : 'Ny')
        if (rad.status === 'Ny') {
          kontakter.add(id)
          nyaKontakter.push({ rad, p })
        }
      }
    } else if (typ === 'ics') {
      const text = bytes.toString()
      if (text.split(/BEGIN:VEVENT/i, 2002).length > 2001) fel(413, 'Välj högst 2 000 poster i taget')
      for (const p of await förhandsgranskaICS(data, text)) {
        const icsUid = !p.uid ? '' : p.ändratTillfälle ? p.uid + '#' + (p.tillfälle ?? p.startDatum) : p.uid
        const id = icsUid || JSON.stringify([p.titel, p.startDatum, p.startTid, p.slutDatum, p.slutTid])
        lägg(stig, p.titel || namn, 'Kalender', p.hoppaÖver ? 'Ogiltig' : p.dubblett || sedda.has(id) ? 'Dubblett' : 'Ny',
          async () => {
            await skapaHändelse(data, { ...p, icsUid, slutDatum: p.slutDatum || p.startDatum }, { skapadAv: anvandare?.id })
          })
        if (!p.hoppaÖver) sedda.add(id)
      }
    } else if (paketdel.has(typ) || typ === 'eml' || typ === 'mbox') {
      const kontor = paketdel.has(typ)
      if (kontor) {
        let giltig = false
        try { giltig = listaZipNamn(bytes, ZIP_GRANSER_KONTOR).includes(paketdel.get(typ)) } catch {}
        if (!giltig) {
          lägg(stig, namn, 'Drive', 'Ogiltig')
          continue
        }
      } else {
        brev ??= new Set((await listaJson(mailMapp(data))).filter(p => p.kanal === 'epost').map(p => p.externId))
        for (const p of tolkaBrev(bytes, typ === 'mbox')) {
          const rad = lägg(stig, p?.amne || namn, 'Mail', !p ? 'Ogiltig' : brev.has(p.externId) ? 'Dubblett' : 'Ny',
            () => importeraBrev(data, driv, p))
          if (p?.flerBilagor) rad.varning = 'Bara de första 10 bilagorna följer med till Mail. Hela originalet sparas i Drive.'
          if (p) brev.add(p.externId)
        }
        if (!poster.slice(antal).some(p => p.status !== 'Ogiltig')) {
          if (poster.length === antal) lägg(stig, namn, 'Mail', 'Ogiltig')
          continue
        }
      }
      objekt ??= await listaJson(join(data, 'drive', 'objekt'))
      const id = createHash('sha256').update(bytes).digest('hex')
      let dubblett = sedda.has('fil:' + id)
      for (const p of objekt) {
        if (dubblett) break
        if (!p.kastad && p.slag === 'binar' && p.storlek === bytes.length) {
          // Samma skrivfria ögonblicksbild som i zip-arbetaren. En kall
          // initiering av vanliga Drive kan ändra dokumentlänkar på disk.
          läskopia ??= skapaDrive({ dataDir: data, zipIndex: objekt })
          try { dubblett = (await läskopia.läsInnehåll(p.id)).data.equals(bytes) }
          catch (e) { if (e.status !== 404) throw e }
        }
      }
      sedda.add('fil:' + id)
      lägg(stig, namn, kontor ? 'Drive + redigerbar kopia' : 'Drive', dubblett ? 'Dubblett' : 'Ny', async () => {
        let foralder = null
        for (const mapp of delar) {
          const nyckel = JSON.stringify([foralder, mapp])
          if (!mappar.has(nyckel)) {
            const barn = (await driv.lista(foralder)).objekt
            const post = barn.find(p => p.slag === 'mapp' && p.namn === mapp) ?? await driv.skapaMapp({ namn: mapp, foralder })
            mappar.set(nyckel, post.id)
          }
          foralder = mappar.get(nyckel)
        }
        const original = await driv.laddaUpp({ namn, foralder, data: bytes })
        if (kontor) {
          try { await driv.oppna(original.id) } catch { return 'Endast original' }
        }
      })
    } else lägg(stig, namn, '–', 'Stöds inte')
    if (poster.length === antal) lägg(stig, namn, '–', 'Ogiltig')
  }
  // En gemensam skrivkö för hela adressboken, utan att läsa om den per post.
  if (nyaKontakter.length) åtgärder.push(async () => {
    try {
      await importeraPersoner(data, nyaKontakter.map(k => k.p), {
        påRad(index, status) { nyaKontakter[index].rad.status = status },
      })
    } catch {
      // Behåll kvittenser för redan skrivna kort om lagringen avbryts.
      for (const { rad } of nyaKontakter) if (rad.status === 'Ny') rad.status = 'Misslyckades'
    }
  })
  return { poster, åtgärder }
}

export async function importera(data, driv, indata, anvandare) {
  if (!Array.isArray(indata?.filer) || !indata.filer.length || indata.filer.length > 500) fel(400, 'Välj 1–500 filer')
  return serialisera('import:' + data, async () => {
    const { poster, åtgärder } = await planera(data, driv, indata.filer, anvandare)
    // Signera även dubblettbeslut. Samtidiga importer får granska på nytt.
    const bekräfta = createHmac('sha256', nyckel)
      .update(JSON.stringify([data, anvandare?.id, indata.filer, poster])).digest('hex')
    if (!indata.bekräfta) return { poster, bekräfta }
    if (indata.bekräfta !== bekräfta) fel(409, 'Innehållet har ändrats. Granska filerna igen.')
    for (const utför of åtgärder) await utför()
    return { poster }
  })
}

export async function hanteraImport(req, res, data, driv, anvandare) {
  const kropp = await lasKropp(req, 48 * 1024 ** 2)
  let indata
  try { indata = JSON.parse(kropp) } catch { fel(400, 'Ogiltig import') }
  svara(res, 200, await importera(data, driv, indata, anvandare))
}
