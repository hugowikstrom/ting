// Egna bakgrundsbilder till Meet.
//
// En uppladdad bakgrund är användarens egen data. Den ska aldrig gå att hämta
// av någon annan - inte av en kollega, inte av en deltagare i samma möte.
//
// Därför bär *sökvägen* ägaren: varje bild ligger under
// data/moten/bakgrunder/<ägare>/<id>.(json|bin), och varje funktion här kräver
// ägaren som argument. Ber någon om en annans bild letas den i fel katalog och
// finns inte. Det är ingen kontroll som kan glömmas bort i en ny kodväg - det
// finns ingen väg till bilden som inte går genom ägarens katalog.
//
// Bilden sparas som en vanlig fil, inte som bas64 i en inställning. Själva
// bilden ligger bredvid sin metadata i samma katalog.

import { join } from 'node:path'
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { giltigtId, lasJson, nuIso, saneraEnkelText, skapaId, skrivJson } from './lagring.mjs'

// Det får plats gott om bakgrunder, men inte obegränsat: en bakgrund är en
// bild att välja bland, inte ett bildarkiv.
export const TAK_PER_ANVÄNDARE = 12
export const TAK_BYTE = 8 * 1024 * 1024

// Bara bildformat som alla webbläsare ritar, och bara sådana som avgörs av
// innehållet. Ändelsen i ett filnamn säger ingenting om vad filen är.
const TYPER = [
  { mime: 'image/png', ändelse: 'png', test: (b) => b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  { mime: 'image/jpeg', ändelse: 'jpg', test: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  {
    mime: 'image/webp',
    ändelse: 'webp',
    test: (b) => b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP',
  },
]

function fel(status, meddelande) {
  throw Object.assign(new Error(meddelande), { status })
}

export function bestamBildtyp(buffer) {
  return TYPER.find((t) => t.test(buffer)) ?? null
}

export function bakgrundsMapp(dataDir) {
  return join(dataDir, 'moten', 'bakgrunder')
}

// Ägarens katalog. Ett ogiltigt ägar-id får aldrig bli en sökväg: då skulle
// "../" i ett id kunna peka ut ur katalogen.
export function ägarMapp(dataDir, ägare) {
  if (!giltigtId(ägare)) fel(400, 'Ogiltig ägare')
  return join(bakgrundsMapp(dataDir), ägare)
}

function metaVäg(dataDir, ägare, id) {
  if (!giltigtId(id)) fel(400, 'Ogiltigt id')
  return join(ägarMapp(dataDir, ägare), `${id}.json`)
}

function bildVäg(dataDir, ägare, id, ändelse) {
  if (!giltigtId(id)) fel(400, 'Ogiltigt id')
  if (!TYPER.some((t) => t.ändelse === ändelse)) fel(400, 'Okänt bildformat')
  return join(ägarMapp(dataDir, ägare), `${id}.${ändelse}`)
}

function publik(post) {
  return {
    id: post.id,
    namn: post.namn,
    mime: post.mime,
    storlek: post.storlek,
    skapad: post.skapad,
  }
}

// Alla bakgrunder en viss användare äger. Ingen annans katalog läses.
export async function listaBakgrunder(dataDir, ägare) {
  const mapp = ägarMapp(dataDir, ägare)
  let filer
  try {
    filer = await readdir(mapp)
  } catch (orsak) {
    if (orsak.code === 'ENOENT') return []
    throw orsak
  }
  const poster = []
  for (const namn of filer) {
    if (!namn.endsWith('.json')) continue
    const post = await lasJson(join(mapp, namn))
    // En post som påstår en annan ägare än katalogen den ligger i är inte att
    // lita på. Den hoppas över i stället för att visas.
    if (post?.id && post.ägare === ägare) poster.push(post)
  }
  poster.sort((a, b) => String(a.skapad).localeCompare(String(b.skapad)))
  return poster.map(publik)
}

export async function sparaBakgrund(dataDir, ägare, { namn, data } = {}) {
  if (!Buffer.isBuffer(data) || data.length === 0) fel(400, 'Tom fil')
  if (data.length > TAK_BYTE) {
    fel(413, `Bilden är för stor. Högst ${Math.round(TAK_BYTE / 1024 / 1024)} MB.`)
  }
  const typ = bestamBildtyp(data)
  if (!typ) fel(415, 'Bakgrunden måste vara en PNG-, JPEG- eller WebP-bild.')
  const fanns = await listaBakgrunder(dataDir, ägare)
  if (fanns.length >= TAK_PER_ANVÄNDARE) {
    fel(409, `Du har redan ${TAK_PER_ANVÄNDARE} egna bakgrunder. Ta bort en först.`)
  }
  const id = skapaId()
  const mapp = ägarMapp(dataDir, ägare)
  await mkdir(mapp, { recursive: true })
  const bild = bildVäg(dataDir, ägare, id, typ.ändelse)
  const temp = `${bild}.${randomUUID()}.tmp`
  try {
    await writeFile(temp, data, { mode: 0o600, flush: true })
    await rename(temp, bild)
  } catch (orsak) {
    await rm(temp, { force: true }).catch(() => {})
    throw orsak
  }
  const post = {
    id,
    typ: 'motesbakgrund',
    ägare,
    namn: saneraEnkelText(namn, 120) || 'Egen bakgrund',
    mime: typ.mime,
    ändelse: typ.ändelse,
    storlek: data.length,
    skapad: nuIso(),
  }
  await skrivJson(metaVäg(dataDir, ägare, id), post)
  return publik(post)
}

// Bilden och dess metadata, men bara ur ägarens egen katalog.
export async function lasBakgrund(dataDir, ägare, id) {
  const post = await lasJson(metaVäg(dataDir, ägare, id))
  if (!post?.id || post.ägare !== ägare) return null
  try {
    const data = await readFile(bildVäg(dataDir, ägare, id, post.ändelse))
    return { post: publik(post), data, mime: post.mime }
  } catch (orsak) {
    if (orsak.code === 'ENOENT') return null
    throw orsak
  }
}

export async function taBortBakgrund(dataDir, ägare, id) {
  const post = await lasJson(metaVäg(dataDir, ägare, id))
  if (!post?.id || post.ägare !== ägare) return false
  await rm(bildVäg(dataDir, ägare, id, post.ändelse), { force: true })
  await rm(metaVäg(dataDir, ägare, id), { force: true })
  return true
}

// Allt en användare äger, bilder och allt, för kontots export.
export async function bakgrunderFörExport(dataDir, ägare) {
  if (!giltigtId(ägare)) return []
  const ut = []
  for (const post of await listaBakgrunder(dataDir, ägare)) {
    const läst = await lasBakgrund(dataDir, ägare, post.id)
    if (läst) ut.push({ ...post, data: läst.data })
  }
  return ut
}
