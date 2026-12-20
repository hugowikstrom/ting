import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { importera } from '../../server/import.mjs'
import { skapaDrive } from '../../server/drive.mjs'
import { listaKontakter, skapaKontakt } from '../../server/personer.mjs'
import { listaMeddelanden } from '../../server/mail.mjs'
import { skrivDocx } from '../../server/docx/skriv.mjs'
import { skrivPptx } from '../../server/pptx/skriv.mjs'
import { skrivXlsx } from '../../server/xlsx/skriv.mjs'
import { tomArbetsbok } from '../../server/ark.mjs'
import { saneraDokument, skapaDokument } from '../../server/dokument.mjs'
import { saneraPresentation } from '../../server/presentation.mjs'
import { odf } from '../../server/export-format.mjs'

async function tomt(t) {
  const data = await mkdtemp('var/import-')
  t.after(() => rm(data, { recursive: true, force: true }))
  return { data, driv: skapaDrive({ dataDir: data }) }
}

const fil = (stig, text) => ({ stig, base64: Buffer.from(text).toString('base64') })

// Egna provdata enligt RFC 6350, 5545, 4155, 5322 och 2045–2047.
test('Takeout, Nextcloud och IMAP granskas skrivfritt och kan läsas igen utan dubbletter', async t => {
  const { data, driv } = await tomt(t)
  const brev = 'From: Bo <bo@example.org>\r\nMessage-ID: <b1@example.org>\r\nSubject: =?utf-8?Q?H=C3=B6st?=\r\n' +
    'Date: Tue, 1 Dec 2026 10:00:00 +0100\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary="grans"\r\n\r\n' +
    '--grans\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n' +
    'Fr=C3=A5n Sundet\r\n--grans\r\nContent-Disposition: attachment; filename="prov.txt"\r\n\r\nBilaga\r\n--grans--\r\n'
  const start = 'From bo@example.org Tue Dec  1 10:00:00 2026\r\n'
  const filer = [
    fil('Takeout/Kontakter/Alla.vcf', 'BEGIN:VCARD\r\nVERSION:4.0\r\nFN:Åke Ö\r\n ström\r\nEMAIL;TYPE=work:ake@example.org\r\nEND:VCARD\r\n'),
    fil('Nextcloud/Egen.ics', 'BEGIN:VCALENDAR\nVERSION:2.0\nPRODID:-//ting//SV\nBEGIN:VEVENT\nUID:jul@example.org\nDTSTAMP:20261010T000000Z\nDTSTART;VALUE=DATE:20261224\nSUMMARY:Ledig\nEND:VEVENT\nEND:VCALENDAR'),
    fil('Takeout/Mail/Inkorg.mbox', start + brev + '\r\n' + start + brev.replace('b1@', 'b2@')),
    fil('IMAP/Inkorg/brev.eml', brev),
    fil('bild.png', 'x'),
    fil('trasig.ods', 'x'),
  ]
  const granskning = await importera(data, driv, { filer })
  assert.deepEqual(granskning.poster.map(p => p.status), ['Ny','Ny','Ny','Ny','Ny','Dubblett','Ny','Stöds inte','Ogiltig'])
  assert.deepEqual(await readdir(data), [])
  const bekräfta = granskning.bekräfta
  await assert.rejects(importera(data, driv, { filer: filer.slice(1), bekräfta }), { status: 409 })
  assert.deepEqual(await readdir(data), [])
  const ut = await importera(data, driv, { filer, bekräfta })
  assert.equal(ut.poster.filter(p => p.status === 'Importerad').length, 6)
  assert.equal((await listaKontakter(data))[0].namn, 'Åke Öström')
  const mail = await listaMeddelanden(data)
  assert.equal(mail.length, 2)
  assert.equal(mail[0].amne, 'Höst')
  assert.equal(mail[0].datum, '2026-12-01T09:00:00.000Z')
  assert.equal(mail[0].text, 'Från Sundet')
  await assert.rejects(importera(data, driv, { filer, bekräfta }), { status: 409 })
  const ny = await importera(data, skapaDrive({ dataDir: data }), { filer })
  assert.equal(ny.poster.filter(p => p.status === 'Dubblett').length, 7)
})

test('Kontorspaket får original och redigerbar kopia i rätt mapp', async t => {
  const { data, driv } = await tomt(t)
  const runs = [{ text: 'Här är ön' }]
  const dok = { typ: 'dokument', block: [{ typ: 'stycke', runs }] }
  const ppt = { typ: 'presentation', storlek: { bredd: 960, hojd: 540 }, slides: [{ element: [{ typ: 'text', runs, x: 10, y: 30, bredd: 300, hojd: 100 }] }] }
  const ark = tomArbetsbok('Beräkning')
  ark.blad[0].celler.B3 = { v: 42 }
  const filer = [
    fil('Mapp/Ord.docx', skrivDocx(saneraDokument(dok))), fil('Mapp/Bild.pptx', skrivPptx(saneraPresentation(ppt))), fil('Mapp/Tal.xlsx', skrivXlsx(ark)),
    fil('Mapp/Ord.odt', odf(dok)), fil('Mapp/Bild.odp', odf(ppt)), fil('Mapp/Tal.ods', odf(ark)),
  ]
  const { bekräfta } = await importera(data, driv, { filer })
  const { poster } = await importera(data, driv, { filer, bekräfta })
  assert.deepEqual(poster.map(p => p.status), Array(6).fill('Importerad'))
  const mapp = (await driv.lista()).objekt[0]
  assert.equal(mapp.namn, 'Mapp')
  const barn = (await driv.lista(mapp.id)).objekt
  assert.equal(barn.length, 12)
  const öppna = async namn => (await driv.oppna(barn.find(p => p.namn === namn).id)).innehall
  assert.equal((await öppna('Ord.odt')).block[0].runs[0].text, 'Här är ön')
  assert.equal((await öppna('Bild.odp')).slides[0].element[0].runs[0].text, 'Här är ön')
  assert.equal((await öppna('Tal.ods')).blad[0].celler.B3.v, 42)
  const flytt = await importera(data, driv, { filer: [{ ...filer[0], stig: 'Annan/Ord.docx' }] })
  assert.equal(flytt.poster[0].status, 'Dubblett')
})

test('Import avvisar osäkra stigar, främmande bekräftelse och för många poster före skrivning', async t => {
  const { data, driv } = await tomt(t)
  const filer = [fil('Ö.vcf', 'BEGIN:VCARD\nVERSION:3.0\nFN:Åke\nEND:VCARD')]
  const { bekräfta } = await importera(data, driv, { filer }, { id: 'a' })
  await assert.rejects(importera(data, driv, { filer, bekräfta }, { id: 'b' }), { status: 409 })
  await assert.rejects(importera(data, driv, { filer: [fil('../Ö.vcf', 'hej')] }), { status: 400 })
  await assert.rejects(importera(data, driv, { filer: [fil('Ö.vcf', 'BEGIN:VCARD\nFN:Alva\nEND:VCARD\n'.repeat(2001))] }), { status: 413 })
  assert.deepEqual(await readdir(data), [])
})

test('Dubblettgranskning efter omstart får inte skapa Drive-länkar', async t => {
  const { data, driv } = await tomt(t)
  const bytes = skrivDocx(saneraDokument({ titel: 'Brev' }))
  await driv.laddaUpp({ namn: 'Brev.docx', data: bytes })
  await skapaDokument(data, { titel: 'Saknar länk' })
  const före = await readdir(data + '/drive/objekt')
  const { poster } = await importera(data, skapaDrive({ dataDir: data }), {
    filer: [fil('Brev.docx', bytes)],
  })
  assert.equal(poster[0].status, 'Dubblett')
  assert.deepEqual(await readdir(data + '/drive/objekt'), före)
})

test('Samtidig kontaktändring döljer inte redan importerade filer eller namnar', async t => {
  const { data, driv } = await tomt(t)
  const kort = epost => 'BEGIN:VCARD\nVERSION:4.0\nFN:Åke\nEMAIL:' + epost + '\nEND:VCARD\n'
  const filer = [
    fil('Brev.docx', skrivDocx(saneraDokument({ titel: 'Brev' }))),
    fil('Alla.vcf', kort('a@example.org') + kort('b@example.org')),
  ]
  const { bekräfta } = await importera(data, driv, { filer })
  const samtidig = {
    ...driv,
    async laddaUpp(indata) {
      await skapaKontakt(data, { namn: 'Annan', epost: 'b@example.org' })
      return driv.laddaUpp(indata)
    },
  }
  const { poster } = await importera(data, samtidig, { filer, bekräfta })
  assert.deepEqual(poster.map(p => p.status), ['Importerad', 'Importerad', 'Dubblett'])
  assert.equal((await listaKontakter(data)).length, 2)
})
