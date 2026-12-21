// Egna bakgrundsbilder i Meet är användarens egen data.
//
// Det viktiga provet är det som faller om en annan deltagare kan hämta någon
// annans bakgrundsbild. Två konton loggar in, båda går in i samma möte, och
// sedan ber den ena om den andras bild - med dess riktiga id.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { connect } from 'node:net'
import { jsonInit, startaAuth } from '../auth-api/hjalp.mjs'

// Minsta tänkbara giltiga PNG: 1×1 bildpunkt. Innehållet avgör typen, så
// signaturen måste vara äkta.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64')
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 7)])

function laddaUpp(bas, cookie, data, namn = 'Min bakgrund') {
  return fetch(`${bas}/api/meet/bakgrunder?namn=${encodeURIComponent(namn)}`, {
    method: 'POST',
    headers: { cookie, 'content-type': 'application/octet-stream' },
    body: data,
  })
}

test('en annan deltagare kan inte hämta någon annans bakgrundsbild', async (t) => {
  const s = await startaAuth()
  t.after(s.stäng)
  const hugo = await s.loggaIn()
  const anna = await s.loggaIn('test-anna@example.org')

  // Hugo laddar upp sin bakgrund.
  const uppladdad = await laddaUpp(s.bas, hugo.cookie, PNG, 'Mitt kök')
  assert.equal(uppladdad.status, 201)
  const bild = await uppladdad.json()
  assert.ok(bild.id, 'uppladdningen ska svara med ett id')
  assert.equal(bild.namn, 'Mitt kök')
  assert.equal(bild.mime, 'image/png')

  // Båda går in i samma möte. Att dela rum ger ingen tillgång till varandras
  // bilder; det är just det som provas.
  const skapad = await s.json('/api/moten', {
    ...jsonInit({ namn: 'Veckomöte' }, 'POST'),
    headers: { 'content-type': 'application/json', cookie: hugo.cookie },
  })
  assert.equal(skapad.svar.status, 201)

  // Hugo själv kommer åt sin bild.
  const egen = await fetch(`${s.bas}/api/meet/bakgrunder/${bild.id}`, {
    headers: { cookie: hugo.cookie },
  })
  assert.equal(egen.status, 200)
  assert.equal(egen.headers.get('content-type'), 'image/png')
  assert.deepEqual(Buffer.from(await egen.arrayBuffer()), PNG)

  // Anna gör det inte, trots att hon har id:t och är inloggad i samma kontor.
  const annans = await fetch(`${s.bas}/api/meet/bakgrunder/${bild.id}`, {
    headers: { cookie: anna.cookie },
  })
  assert.equal(annans.status, 404, 'Annas förfrågan om Hugos bild måste nekas')

  // Den syns inte heller i hennes lista.
  const annasLista = await s.json('/api/meet/bakgrunder', { headers: { cookie: anna.cookie } })
  assert.equal(annasLista.svar.status, 200)
  assert.deepEqual(annasLista.data.bakgrunder, [])

  // Och hon kan inte ta bort den.
  const radering = await fetch(`${s.bas}/api/meet/bakgrunder/${bild.id}`, {
    method: 'DELETE',
    headers: { cookie: anna.cookie },
  })
  assert.equal(radering.status, 404)
  const kvar = await s.json('/api/meet/bakgrunder', { headers: { cookie: hugo.cookie } })
  assert.equal(kvar.data.bakgrunder.length, 1, 'Hugos bild ska vara kvar')
})

test('utan inloggning går bakgrunderna inte att nå alls', async (t) => {
  const s = await startaAuth()
  t.after(s.stäng)
  const hugo = await s.loggaIn()
  const bild = await (await laddaUpp(s.bas, hugo.cookie, PNG)).json()

  for (const stig of ['/api/meet/bakgrunder', `/api/meet/bakgrunder/${bild.id}`]) {
    const svar = await fetch(`${s.bas}${stig}`)
    assert.ok(svar.status === 401 || svar.status === 403,
      `${stig} svarade ${svar.status} utan session`)
  }
})

// fetch städar bort ../ ur adressen innan den skickas, så ett riktigt prov
// måste skicka sökvägen rå. Servern avkodar procenttecken själv
// (decodeURIComponent på pathname), så %2e%2e%2f blir ../ först inne i
// servern - det är den vägen som ska stängas.
function råBegäran(bas, väg, cookie) {
  return new Promise((klar, fel) => {
    const { port, hostname } = new URL(bas)
    const uttag = connect(Number(port), hostname, () => {
      uttag.write(`GET ${väg} HTTP/1.1\r\nHost: ${hostname}\r\nCookie: ${cookie}\r\n` +
        'Connection: close\r\n\r\n')
    })
    let svar = ''
    uttag.setEncoding('latin1')
    uttag.on('data', (del) => { svar += del })
    uttag.on('end', () => klar(svar))
    uttag.on('error', fel)
  })
}

test('ett id med sökvägstecken når inte ut ur ägarens katalog', async (t) => {
  const s = await startaAuth()
  t.after(s.stäng)
  const hugo = await s.loggaIn()
  // Procentkodade punktsegment avkodas först inne i servern. Just de här
  // måste bakgrundsvägen själv stänga, och gör det: giltigtId släpper inte
  // igenom en punkt, och ett avkodat snedstreck ger 404.
  const vägar = [
    '/api/meet/bakgrunder/..',
    '/api/meet/bakgrunder/%2e%2e%2f%2e%2e%2fanvandare',
    '/api/meet/bakgrunder/abc%2f..%2f..%2fx',
    '/api/meet/bakgrunder/%2e%2e',
    '/api/meet/bakgrunder/.%2e/.%2e/data',
    '/api/meet/bakgrunder/%2e%2e%2f%2e%2e%2fmoten%2fbakgrunder',
  ]
  for (const väg of vägar) {
    const svar = await råBegäran(s.bas, väg, hugo.cookie)
    const status = Number(svar.slice(9, 12))
    assert.ok([400, 404].includes(status), `${väg} svarade ${status}`)
    assert.ok(!svar.includes('image/'), `${väg} svarade med en bild`)
  }

  // Ett okodat ../ städas bort av URL-tolkningen innan någon kod ser det, så
  // begäran hamnar på en helt annan, avsedd adress. Den får gärna svara - men
  // den får aldrig svara med en bakgrundsbild.
  const avledd = await råBegäran(s.bas, '/api/meet/bakgrunder/../../anvandare', hugo.cookie)
  assert.ok(!avledd.includes('image/'), 'en avledd väg får inte ge en bild')
  assert.ok(!avledd.includes('losenord') && !avledd.includes('hash'),
    'en avledd väg får inte ge kontohemligheter')
})

test('bakgrunden sparas som en fil, inte som bas64 i en inställning', async (t) => {
  const s = await startaAuth()
  t.after(s.stäng)
  const hugo = await s.loggaIn()
  const bild = await (await laddaUpp(s.bas, hugo.cookie, JPEG, 'Stranden')).json()
  assert.equal(bild.mime, 'image/jpeg')

  // Hitta ägarkatalogen: den heter ägarens konto-id, och bilden ligger i den
  // som en vanlig fil med sina egna byte.
  const { listaAnvandare } = await import('../../server/personer.mjs')
  const konton = await listaAnvandare(s.dataDir)
  const hugoKonto = konton.find((k) => k.epost === 'test-hugo@example.org')
  assert.ok(hugoKonto, 'kontot ska finnas')
  const mapp = join(s.dataDir, 'moten', 'bakgrunder', hugoKonto.id)
  const rå = await readFile(join(mapp, `${bild.id}.jpg`))
  assert.deepEqual(rå, JPEG, 'filen ska innehålla bildens egna byte')
  const meta = JSON.parse(await readFile(join(mapp, `${bild.id}.json`), 'utf8'))
  assert.equal(meta.ägare, hugoKonto.id)
  assert.equal(meta.namn, 'Stranden')
  assert.ok(!JSON.stringify(meta).includes(JPEG.toString('base64').slice(0, 24)),
    'metadata ska inte bära bilden')
})

test('bara riktiga bildformat tas emot', async (t) => {
  const s = await startaAuth()
  t.after(s.stäng)
  const hugo = await s.loggaIn()

  // En HTML-sida som påstår sig vara en PNG ska nekas: innehållet avgör.
  const falsk = await laddaUpp(s.bas, hugo.cookie, Buffer.from('<html>hej</html>'), 'falsk.png')
  assert.equal(falsk.status, 415)

  const tom = await laddaUpp(s.bas, hugo.cookie, Buffer.alloc(0))
  assert.equal(tom.status, 400)

  const lista = await s.json('/api/meet/bakgrunder', { headers: { cookie: hugo.cookie } })
  assert.deepEqual(lista.data.bakgrunder, [])
})

test('egna bakgrunder går att lista och ta bort', async (t) => {
  const s = await startaAuth()
  t.after(s.stäng)
  const hugo = await s.loggaIn()
  const en = await (await laddaUpp(s.bas, hugo.cookie, PNG, 'Ett')).json()
  const två = await (await laddaUpp(s.bas, hugo.cookie, JPEG, 'Två')).json()

  const lista = await s.json('/api/meet/bakgrunder', { headers: { cookie: hugo.cookie } })
  assert.deepEqual(lista.data.bakgrunder.map((b) => b.namn), ['Ett', 'Två'])
  assert.ok(lista.data.bakgrunder.every((b) => !('ägare' in b)), 'ägaren behöver inte skickas ut')

  const bort = await fetch(`${s.bas}/api/meet/bakgrunder/${en.id}`, {
    method: 'DELETE',
    headers: { cookie: hugo.cookie },
  })
  assert.equal(bort.status, 200)
  const efter = await s.json('/api/meet/bakgrunder', { headers: { cookie: hugo.cookie } })
  assert.deepEqual(efter.data.bakgrunder.map((b) => b.id), [två.id])

  // Bilden ska vara borta från disken också, inte bara ur listan.
  const hämtad = await fetch(`${s.bas}/api/meet/bakgrunder/${en.id}`, {
    headers: { cookie: hugo.cookie },
  })
  assert.equal(hämtad.status, 404)
})

test('egna bakgrunder följer med kontots export, men bara de egna', async (t) => {
  const s = await startaAuth()
  t.after(s.stäng)
  const hugo = await s.loggaIn()
  const anna = await s.loggaIn('test-anna@example.org')
  const min = await (await laddaUpp(s.bas, hugo.cookie, PNG, 'Mitt kök')).json()
  await laddaUpp(s.bas, anna.cookie, JPEG, 'Annas rum')

  const zip = await fetch(`${s.bas}/api/export?app=meet`, { headers: { cookie: hugo.cookie } })
  assert.equal(zip.status, 200)
  const rå = Buffer.from(await zip.arrayBuffer())
  // Filnamnen står i klartext i zip-huvudena; det räcker för att se vad som
  // kom med och vad som inte gjorde det.
  const text = rå.toString('latin1')
  assert.ok(text.includes('Meet/bakgrunder/'), 'den egna bakgrunden ska ligga i exporten')
  assert.ok(text.includes(min.id), 'med sitt eget id')
  assert.ok(!text.includes('Annas rum'), 'någon annans bakgrund får inte följa med')
})
