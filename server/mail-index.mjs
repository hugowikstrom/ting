// Återskapbar sidodatabas. JSON-filerna är alltid originalen. Vid omstart
// kontrollerar vi filernas signaturer även för brev som ändrats utifrån.
import { mkdir, readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { giltigtId, lasJson } from './lagring.mjs'
import { htmlTillText } from './mail-text.mjs'

let aktivt

export async function iOmgångar(lista, gör) {
  for (let i = 0; i < lista.length; i += 16) {
    await Promise.all(lista.slice(i, i + 16).map(gör))
  }
}

function öppna(mapp) {
  // Den lokala Wasm-varianten saknar Mail och SQLite.
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite')
  const db = new DatabaseSync(join(mapp, '.index', 'brev-v1.sqlite'))
  db.exec(`
    PRAGMA busy_timeout = 2000;
    CREATE TABLE IF NOT EXISTS brev (
      id TEXT UNIQUE, signatur TEXT, trad TEXT, datum TEXT, mapp TEXT,
      arkiv INTEGER, stjarna INTEGER, planerat INTEGER, olast INTEGER, kanal TEXT,
      etiketter TEXT, huvud TEXT
    );
    CREATE INDEX IF NOT EXISTS grupp ON brev(trad, datum);
    CREATE INDEX IF NOT EXISTS plan ON brev(planerat);
    CREATE VIRTUAL TABLE IF NOT EXISTS sok USING fts5(text, tokenize='trigram');
  `)
  db.function('gemen', { deterministic: true }, text => text?.toLowerCase() ?? '')
  return {
    mapp, db, ändrade: new Set(),
    hitta: db.prepare('SELECT rowid, signatur FROM brev WHERE id=?'),
    radera: db.prepare('DELETE FROM brev WHERE rowid=?'),
    taBortText: db.prepare('DELETE FROM sok WHERE rowid=?'),
    läggTill: db.prepare('INSERT INTO brev VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'),
    indexera: db.prepare('INSERT INTO sok(rowid, text) VALUES (?, ?)'),
  }
}

function uppdatera(index, ändringar) {
  if (!ändringar.length) return
  index.db.exec('BEGIN IMMEDIATE')
  try {
    for (const { id, signatur, post } of ändringar) {
      const gammal = index.hitta.get(id)
      if (gammal) {
        index.taBortText.run(gammal.rowid)
        index.radera.run(gammal.rowid)
      }
      if (post?.typ !== 'meddelande' || !giltigtId(id) || post.id !== id) continue
      const { text, ...huvud } = post
      const rad = index.läggTill.run(id, signatur, post.trad ?? id, post.datum ?? '', post.mapp ?? '',
        +!!post.arkiverad, +!!post.stjarna, +(post.mapp === 'utkast' && !!post.skickas),
        +!post.las, post.kanal ?? 'epost', JSON.stringify(post.etiketter ?? []), JSON.stringify(huvud))
      const underlag = [
        post.amne, htmlTillText(text), post.fran?.namn, post.fran?.epost,
        ...(post.till ?? []).flatMap(person => [person.namn, person.epost]),
        ...(post.kopia ?? []).flatMap(person => [person.namn, person.epost]),
      ].join(' ').normalize()
      index.indexera.run(rad.lastInsertRowid, underlag)
    }
    index.db.exec('COMMIT')
  } catch (fel) {
    index.db.exec('ROLLBACK')
    throw fel
  }
}

async function filsignatur(fil) {
  try {
    const { ino, ctimeNs, size } = await stat(fil, { bigint: true })
    return [ino, ctimeNs, size].join('/')
  } catch (fel) {
    if (fel.code === 'ENOENT') return null
    throw fel
  }
}

// En sparad JSON-fil får inte rapporteras som osparad om indexeringen
// misslyckas. Nästa läsning försöker då igen mot originalet.
export async function registrera(mapp, id, post) {
  const index = aktivt
  try {
    if (index?.mapp !== mapp) {
      await hämtaIndex(mapp)
      return
    }
    const signatur = post && await filsignatur(join(mapp, id + '.json'))
    uppdatera(index, [{ id, signatur, post }])
  } catch (fel) {
    if (index) index.ogiltigt = true
    console.warn('Mail behöver läsa om sitt sökindex', fel.code)
  }
}

// Kör alltid i postlådans skrivkö. Bevakningen fångar även leveranser från
// andra processer. Utan bevakning kontrolleras metadata på nytt varje gång.
export async function hämtaIndex(mapp) {
  let index = aktivt
  if (index?.mapp !== mapp || index.ogiltigt) {
    index?.bevakare?.close()
    index?.db.close()
    aktivt = null
    await mkdir(join(mapp, '.index'), { recursive: true, mode: 0o700 })
    index = aktivt = öppna(mapp)
    try {
      const fs = process.getBuiltinModule('node:fs')
      index.bevakare = fs.watch(mapp, { persistent: false }, (_, namn) => {
        if (!namn || namn === 'mail') index.ogiltigt = true
        else if (namn.endsWith('.json') && !namn.startsWith('.')) index.ändrade.add(namn.slice(0, -5))
      })
      index.bevakare.on('error', () => { index.ogiltigt = true })
    } catch { /* Reservvägen nedan jämför alla signaturer. */ }
  }
  try {
    if (!index.klar || !index.bevakare) {
      for (const fil of await readdir(mapp)) {
        if (fil.endsWith('.json') && !fil.startsWith('.')) index.ändrade.add(fil.slice(0, -5))
      }
      for (const rad of index.db.prepare('SELECT id FROM brev').iterate()) index.ändrade.add(rad.id)
      index.klar = true
    }
    // Begränsa minne och transaktionslängd när en gammal brevlåda
    // indexeras för första gången.
    const namn = [...index.ändrade]
    index.ändrade.clear()
    for (let i = 0; i < namn.length; i += 256) {
      const ändringar = []
      await iOmgångar(namn.slice(i, i + 256), async id => {
        const fil = join(mapp, id + '.json')
        const signatur = await filsignatur(fil)
        if ((index.hitta.get(id)?.signatur ?? null) === signatur) return
        ändringar.push({ id, signatur, post: signatur && await lasJson(fil) })
      })
      uppdatera(index, ändringar)
    }
    return index.db
  } catch (fel) {
    index.ogiltigt = true
    throw fel
  }
}

// Citera varje ord som en bokstavlig fras. Trigram ger delordsträffar.
// För ett eller två tecken räcker inte trigram. Då söker vi i indexets
// rena text med instr, med samma skiftlägeshantering som tidigare.
export function sökvillkor(ord, parametrar) {
  if (ord.some(del => del.includes('\0'))) return '0'
  const långa = ord.filter(del => [...del].length >= 3)
  const korta = ord.filter(del => [...del].length < 3)
  const villkor = []
  if (långa.length) {
    villkor.push('sok MATCH ?')
    parametrar.push(långa.map(del => '"' + del.replaceAll('"', '""') + '"').join(' AND '))
  }
  for (const del of korta) {
    villkor.push('instr(gemen(sok.text), ?) > 0')
    parametrar.push(del)
  }
  return villkor.join(' AND ') || '1'
}
