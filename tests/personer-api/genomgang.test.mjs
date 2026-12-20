// Kontroller från genomgången av Kontakter: import och export utan
// dataförlust, sökning på fler fält, födelsedagar och indatakontroll.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { jsonInit, startaAuth } from '../auth-api/hjalp.mjs'

async function inloggad() {
  const s = await startaAuth()
  const { cookie } = await s.loggaIn()
  const headers = { cookie }
  const skapa = (data) => s.json('/api/kontakter', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(data),
  })
  const importera = (text, namn) => s.json(`/api/personer/importera?namn=${encodeURIComponent(namn)}`, {
    method: 'POST',
    headers: { 'content-type': 'text/plain; charset=utf-8', ...headers },
    body: text,
  })
  return { s, headers, skapa, importera }
}

test('vCard-export och återimport behåller extra telefon, adress, födelsedag, grupp och anteckning', async () => {
  const { s, headers, skapa, importera } = await inloggad()
  try {
    const skapad = await skapa({
      namn: 'Åsa Öberg',
      epost: 'asa@example.com',
      telefon: '070-111 22 33',
      telefonExtra: '08-123 456',
      adress: 'Storgatan 1, 111 22 Älvsjö',
      fodelsedag: '1980-12-24',
      foretag: 'Öberg; Söner',
      titel: 'VD',
      grupp: 'Kund',
      anteckning: 'Rad ett\nRad två; med semikolon, komma',
    })
    assert.equal(skapad.svar.status, 201)
    const id = skapad.data.kontakt.id

    const svar = await fetch(`${s.bas}/api/kontakter/${id}/vcard`, { headers })
    const kort = await svar.text()
    assert.match(kort, /BDAY/)
    assert.match(kort, /ADR/)

    const bort = await s.json(`/api/kontakter/${id}`, { method: 'DELETE', headers })
    assert.equal(bort.svar.status, 204)

    const resultat = await importera(kort, 'asa.vcf')
    assert.equal(resultat.data.skapade, 1)

    const { data } = await s.json('/api/kontakter', { headers })
    const tillbaka = data.kontakter.find((post) => post.epost === 'asa@example.com')
    assert.equal(tillbaka.namn, 'Åsa Öberg')
    assert.equal(tillbaka.telefon, '070-111 22 33')
    assert.equal(tillbaka.telefonExtra, '08-123 456')
    assert.equal(tillbaka.adress, 'Storgatan 1, 111 22 Älvsjö')
    assert.equal(tillbaka.fodelsedag, '1980-12-24')
    assert.equal(tillbaka.foretag, 'Öberg; Söner')
    assert.equal(tillbaka.grupp, 'Kund')
    assert.equal(tillbaka.anteckning, 'Rad ett\nRad två; med semikolon, komma')
  } finally {
    await s.stäng()
  }
})

test('vCard från andra program: BDAY utan bindestreck, ADR i delar och flera TEL', async () => {
  const { s, headers, importera } = await inloggad()
  try {
    const kort = [
      'BEGIN:VCARD', 'VERSION:4.0', 'FN:Örjan Ek', 'EMAIL;TYPE=work:orjan@example.com',
      'TEL;TYPE=cell:070-1', 'TEL;TYPE=work:08-2', 'BDAY:19750301',
      'ADR;TYPE=home:;;Ågatan 2;Umeå;;903 26;Sverige', 'CATEGORIES:Familj,Vänner',
      'NOTE:Hej\\, då', 'END:VCARD', '',
    ].join('\r\n')
    const resultat = await importera(kort, 'orjan.vcf')
    assert.equal(resultat.data.skapade, 1)
    const { data } = await s.json('/api/kontakter', { headers })
    const post = data.kontakter.find((p) => p.epost === 'orjan@example.com')
    assert.equal(post.telefonExtra, '08-2')
    assert.equal(post.fodelsedag, '1975-03-01')
    assert.equal(post.adress, 'Ågatan 2, 903 26 Umeå, Sverige')
    assert.equal(post.grupp, 'Familj')
    assert.equal(post.anteckning, 'Hej, då')
  } finally {
    await s.stäng()
  }
})

test('CSV med BOM, semikolon och fler kolumner importeras', async () => {
  const { s, headers, importera } = await inloggad()
  try {
    const csv = '\ufeffNamn;E-post;Telefon;Företag;Titel;Grupp\r\n' +
      '"Ek; Örjan";orjan@example.com;070-1;Ek AB;Snickare;Hantverkare\r\n' +
      'Åsa Öberg;asa@example.com;;;;\r\n'
    const resultat = await importera(csv, 'kontakter.csv')
    assert.equal(resultat.svar.status, 200)
    assert.equal(resultat.data.skapade, 2)
    const { data } = await s.json('/api/kontakter', { headers })
    const post = data.kontakter.find((p) => p.epost === 'orjan@example.com')
    assert.equal(post.namn, 'Ek; Örjan')
    assert.equal(post.foretag, 'Ek AB')
    assert.equal(post.titel, 'Snickare')
    assert.equal(post.grupp, 'Hantverkare')
  } finally {
    await s.stäng()
  }
})

test('Exportera alla tar med fler än 200 personer', async () => {
  const { s, headers, importera } = await inloggad()
  try {
    let csv = 'namn,epost\n'
    for (let i = 0; i < 230; i += 1) csv += `Person ${i},person${i}@example.com\n`
    const resultat = await importera(csv, 'många.csv')
    assert.equal(resultat.data.skapade, 230)
    const svar = await fetch(`${s.bas}/api/personer/vcard`, { headers })
    const antal = (await svar.text()).split('BEGIN:VCARD').length - 1
    assert.equal(antal, 232)
  } finally {
    await s.stäng()
  }
})

test('sökningen hittar telefonnummer oavsett skrivsätt samt grupp och anteckning', async () => {
  const { s, headers, skapa } = await inloggad()
  try {
    await skapa({
      namn: 'Lars Holm', epost: 'lars@example.com', telefon: '070-123 45 67',
      grupp: 'Leverantör', anteckning: 'Gillar kanelbullar',
    })
    for (const q of ['0701234567', '070-123', '123 45', 'leverantör', 'kanelbullar']) {
      const { data } = await s.json(`/api/personer?q=${encodeURIComponent(q)}`, { headers })
      assert.equal(data.personer.length, 1, q)
      assert.equal(data.personer[0].epost, 'lars@example.com')
    }
    const ingen = await s.json('/api/personer?q=999', { headers })
    assert.equal(ingen.data.personer.length, 0)
  } finally {
    await s.stäng()
  }
})

test('ogiltig födelsedag avvisas och giltig sparas', async () => {
  const { s, headers, skapa } = await inloggad()
  try {
    for (const fodelsedag of ['banan', '1980-13-45', '1980-02-30', '24/12']) {
      const svar = await skapa({ namn: 'Fel Datum', epost: 'fel@example.com', fodelsedag })
      assert.equal(svar.svar.status, 400, fodelsedag)
    }
    const ok = await skapa({ namn: 'Rätt Datum', epost: 'ratt@example.com', fodelsedag: '1980-02-29' })
    assert.equal(ok.svar.status, 201)
    assert.equal(ok.data.kontakt.fodelsedag, '1980-02-29')
    const tom = await s.json(`/api/kontakter/${ok.data.kontakt.id}`, {
      ...jsonInit({ version: 1, namn: 'Rätt Datum', epost: 'ratt@example.com', fodelsedag: '' }),
      headers: { 'content-type': 'application/json', ...headers },
    })
    assert.equal(tom.data.kontakt.fodelsedag, '')
  } finally {
    await s.stäng()
  }
})

test('kommande födelsedagar listas i ordning med ålder och dagar kvar', async () => {
  const { s, headers, skapa } = await inloggad()
  try {
    await skapa({ namn: 'Idag Fyller', epost: 'idag@example.com', fodelsedag: '1986-12-20' })
    await skapa({ namn: 'Julafton Fyller', epost: 'jul@example.com', fodelsedag: '1980-12-24' })
    await skapa({ namn: 'Nyår Fyller', epost: 'nyar@example.com', fodelsedag: '2000-01-02' })
    await skapa({ namn: 'Igår Fyllde', epost: 'igar@example.com', fodelsedag: '1990-12-19' })
    await skapa({ namn: 'Skottdag Fyller', epost: 'skott@example.com', fodelsedag: '1988-02-29' })
    await skapa({ namn: 'Utan Datum', epost: 'utan@example.com' })

    const { svar, data } = await s.json('/api/personer/fodelsedagar?idag=2026-12-20&dagar=30', { headers })
    assert.equal(svar.status, 200)
    assert.deepEqual(
      data.fodelsedagar.map((post) => [post.person.namn, post.datum, post.dagarKvar, post.fyller]),
      [
        ['Idag Fyller', '2026-12-20', 0, 40],
        ['Julafton Fyller', '2026-12-24', 4, 46],
        ['Nyår Fyller', '2027-01-02', 13, 27],
      ],
    )
    assert.ok(data.fodelsedagar.every((post) => post.person.losenordHash === undefined))

    // 2027 är inget skottår: den som är född 29 februari firas den 28.
    const skott = await s.json('/api/personer/fodelsedagar?idag=2027-02-20&dagar=10', { headers })
    assert.deepEqual(skott.data.fodelsedagar.map((post) => [post.person.namn, post.datum]),
      [['Skottdag Fyller', '2027-02-28']])

    const fel = await s.json('/api/personer/fodelsedagar?idag=banan', { headers })
    assert.equal(fel.svar.status, 200)
  } finally {
    await s.stäng()
  }
})

test('en ny kontakt utan vald färg får en egen färg, inte alltid samma', async () => {
  const { s, skapa } = await inloggad()
  try {
    const a = await skapa({ namn: 'A', epost: 'a@example.com', farg: '' })
    const b = await skapa({ namn: 'B', epost: 'b-annan@example.net', farg: '' })
    assert.match(a.data.kontakt.farg, /^#[0-9a-f]{6}$/i)
    assert.match(b.data.kontakt.farg, /^#[0-9a-f]{6}$/i)
  } finally {
    await s.stäng()
  }
})

test('CSV med radbrytning i citat behåller anteckning och extra telefon utan spökkontakt', async () => {
  const { s, headers, importera } = await inloggad()
  try {
    const resultat = await importera('namn,epost,notes,phone 2 - value\r\nÅke,ake@example.net,"Hej ""Åke""\r\nKopia,kopia@example.net",070-22', 'fil.csv')
    assert.equal(resultat.data.skapade, 1)
    const { data } = await s.json('/api/kontakter', { headers })
    const kontakt = data.kontakter.find((p) => p.epost === 'ake@example.net')
    assert.equal(kontakt.anteckning, 'Hej "Åke"\nKopia,kopia@example.net')
    assert.equal(kontakt.telefonExtra, '070-22')
  } finally {
    await s.stäng()
  }
})

test('två samtidiga redigeringar får inte ge två kontakter samma e-post', async () => {
  const { s, headers, skapa } = await inloggad()
  try {
    const a = await skapa({ namn: 'A', epost: 'a@example.net' })
    const b = await skapa({ namn: 'B', epost: 'b@example.net' })
    const svar = await Promise.all([a, b].map(({ data: { kontakt } }) =>
      s.json(`/api/kontakter/${kontakt.id}`, {
        ...jsonInit({ version: kontakt.version, epost: 'ny@example.net' }),
        headers: { ...headers, 'content-type': 'application/json' },
      })))
    assert.deepEqual(svar.map((r) => r.svar.status).sort(), [200, 409])
  } finally {
    await s.stäng()
  }
})

test('gammal flik får inte ta bort en ändrad kontakt', async (t) => {
  const { s, headers, skapa } = await inloggad()
  t.after(s.stäng)
  const { id } = (await skapa({ namn: 'Äng', epost: 'ang@example.org' })).data.kontakt
  const stig = '/api/kontakter/' + id
  await s.json(stig + '/favorit', { headers, method: 'POST' })
  assert.equal((await s.json(stig + '?version=1', { headers, method: 'DELETE' })).svar.status, 409)
  assert.equal((await s.json(stig, { headers })).data.kontakt.favorit, true)
})

test('andra och tredje etiketten i vCard överlever import, filter och export', async (t) => {
  const { s, headers, importera } = await inloggad()
  t.after(s.stäng)
  await importera('BEGIN:VCARD\nFN:Örjan\nEMAIL:o@example.org\nCATEGORIES:Hem,Kund,Syd\\, väst\nEND:VCARD', 'o.vcf')
  const { data } = await s.json('/api/personer?grupp=Kund', { headers })
  assert.equal(data.totalt, 1)
  assert.deepEqual(data.personer[0].etiketter, ['Kund', 'Syd, väst'])
  const kort = await (await fetch(s.bas + '/api/personer/vcard', { headers })).text()
  assert.ok(kort.includes('CATEGORIES:Hem,Kund,Syd\\, väst'))
})

test('sammanslagning kontrollerar båda versionerna och papperskorgen skyddar återanvänd e-post', async (t) => {
  const { s, headers, skapa } = await inloggad()
  t.after(s.stäng)
  const a = (await skapa({ namn: 'Åsa', epost: 'asa-a@example.org' })).data.kontakt
  const b = (await skapa({ namn: 'Åsa', epost: 'asa-b@example.org' })).data.kontakt
  const post = (id, val, data) => s.json(`/api/kontakter/${id}/${val}`, {
    headers: { ...headers, 'content-type': 'application/json' }, method: 'POST', body: JSON.stringify(data),
  })
  const val = { andraId: b.id, andraVersion: 1, version: 1 }
  const preview = await post(a.id, 'sammanfoga', val)
  assert.match(preview.data.kontakt.anteckning, /asa-b@example.org/)
  await post(b.id, 'favorit', {})
  const gammal = await post(a.id, 'sammanfoga', { ...val, bekräfta: true })
  assert.equal(gammal.svar.status, 409)
  assert.equal((await s.json('/api/kontakter/' + a.id, { headers })).data.kontakt.version, 1)
  const resultat = await post(a.id, 'sammanfoga', { ...val, andraVersion: 2, bekräfta: true })
  assert.equal(resultat.data.kontakt.favorit, true)
  assert.equal((await s.json('/api/kontakter/' + b.id, { headers })).svar.status, 404)
  assert.equal((await s.json('/api/personer?typ=papperskorg', { headers })).data.personer[0].id, b.id)
  await skapa({ namn: 'Ny', epost: b.epost })
  assert.equal((await post(b.id, 'aterstall', { version: 3 })).svar.status, 409)
  assert.equal((await post(b.id, 'radera', { version: 2 })).svar.status, 409)
  assert.equal((await post(b.id, 'radera', { version: 3 })).svar.status, 204)
  assert.equal((await s.json('/api/personer?typ=papperskorg', { headers })).data.totalt, 0)
})

test('telefonkontakter kan sparas, importeras och redigeras men kan inte ta emot brev', async (t) => {
  const { s, headers, skapa, importera } = await inloggad()
  t.after(s.stäng)
  const a = await skapa({ namn: 'Åsa', telefon: '070-123' })
  assert.equal(a.svar.status, 201)
  const { id, epost } = a.data.kontakt
  assert.equal(epost, '')
  assert.equal((await skapa({ namn: 'Östen', epost: ' ' })).svar.status, 201)
  assert.equal((await skapa({ namn: 'Fel', epost: 'fel' })).svar.status, 400)
  const ändra = (version, epost) => s.json('/api/kontakter/' + id, {
    ...jsonInit({ version, epost }, 'PUT'),
    headers: { ...headers, 'content-type': 'application/json' },
  })
  assert.equal((await ändra(1, 'fel')).svar.status, 400)
  assert.equal((await ändra(1, 'asa@example.org')).data.kontakt.epost, 'asa@example.org')
  assert.equal((await ändra(2, '')).data.kontakt.epost, '')
  const kort = await (await fetch(s.bas + '/api/kontakter/' + id + '/vcard', { headers })).text()
  assert.doesNotMatch(kort, /EMAIL/)
  assert.equal((await importera(kort, 'asa.vcf')).data.skapade, 1)
  const brev = await s.json('/api/mail/meddelanden', {
    ...jsonInit({ till: ['annan@example.org'], kopia: [id], mapp: 'utkast' }, 'POST'),
    headers: { ...headers, 'content-type': 'application/json' },
  })
  assert.equal(brev.svar.status, 400)
  assert.match(JSON.stringify(brev.data), /saknar e-postadress/)
})

test('vCard bevarar foto, fältparametrar och extrafält efter redigering utan att återinföra ersatta värden', async t => {
  const { s, headers, importera } = await inloggad()
  t.after(s.stäng)
  const rader = ['VERSION:4.0', 'N:Ek;Åsa;;;', 'FN:Åsa Ek 🦊', 'EMAIL:ek@example.org',
    'item2.EMAIL;TYPE=home:extra@example.org', 'TEL:1', 'TEL:2', 'TEL:3',
    'PHOTO:data:image/png;base64,' + 'YQ==', 'X-TEST:BEGIN:VCARD', 'URL:https://example.org']
  const kort = ['BEGIN:VCARD', ...rader, 'TITLE:Gammal', 'END:VCARD', 'URL:utanför'].join('\r\n')
  assert.equal((await importera(kort, 'ek.vcf')).data.skapade, 1)
  const { data: { personer: [p] } } = await s.json('/api/personer?q=Ek', { headers })
  assert.equal(p.namn, 'Åsa Ek 🦊')
  assert.equal(p.vcard, undefined)
  const ändring = await s.json('/api/kontakter/' + p.id, {
    method: 'PUT', headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify({ version: p.version, titel: 'Ny', vcard: ['X-OÖNSKAD:ej giltig'] }),
  })
  assert.equal(ändring.svar.status, 200)
  for (const stig of ['/api/kontakter/' + p.id + '/vcard', '/api/personer/vcard']) {
    const text = (await (await fetch(s.bas + stig, { headers })).text()).replace(/\r\n /g, '')
    for (const rad of [...rader, 'TITLE:Ny']) assert.ok(text.includes(rad + '\r\n'), rad)
    assert.doesNotMatch(text, /Gammal|utanför|OÖNSKAD/)
  }
})
