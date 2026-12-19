import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:net'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { generateKeyPairSync, createVerify } from 'node:crypto'
import { byggBrev, mejlInställningar, skickaMail, skickaViaGoogle } from '../../server/smtp.mjs'

// En liten SMTP-server som spelar in vad klienten säger.
async function låtsasServer({ kravAuth = false } = {}) {
  const rader = []
  const öppna = new Set()
  const server = createServer((socket) => {
    öppna.add(socket)
    socket.on('close', () => öppna.delete(socket))
    let iData = false
    let buffert = ''
    socket.write('220 test ESMTP\r\n')
    socket.on('data', (bit) => {
      buffert += bit.toString('utf8')
      let slut
      while ((slut = buffert.indexOf('\r\n')) >= 0) {
        const rad = buffert.slice(0, slut)
        buffert = buffert.slice(slut + 2)
        rader.push(rad)
        if (iData) {
          if (rad === '.') {
            iData = false
            socket.write('250 OK\r\n')
          }
          continue
        }
        if (rad.startsWith('EHLO')) socket.write('250-test\r\n250-AUTH PLAIN\r\n250 OK\r\n')
        else if (rad.startsWith('AUTH PLAIN')) socket.write(kravAuth === rad.slice(11) ? '235 OK\r\n' : '535 Fel uppgifter\r\n')
        else if (rad === 'DATA') {
          iData = true
          socket.write('354 Kör\r\n')
        } else if (rad === 'QUIT') socket.end('221 Hej då\r\n')
        else socket.write('250 OK\r\n')
      }
    })
    socket.on('error', () => {})
  })
  await new Promise((klar) => server.listen(0, '127.0.0.1', klar))
  return { rader, port: server.address().port, stäng: () => new Promise((klar) => {
    for (const socket of öppna) socket.destroy()
    server.close(klar)
  }) }
}

test('brevet får kodat ämne, avsändarnamn och base64-kropp', () => {
  const brev = byggBrev({ från: 'proj@nattviken.com', frånNamn: 'ting', till: 'a@b.se', ämne: 'Din inloggningslänk', text: 'Hej å ä ö\n.punkt' })
  assert.match(brev, /^From: ting <proj@nattviken\.com>\r\n/)
  assert.match(brev, /\r\nMessage-ID: <[0-9a-f]{32}@nattviken\.com>\r\n/)
  const kropp = Buffer.from(brev.split('\r\n\r\n')[1].replace(/\r\n/g, ''), 'base64').toString('utf8')
  assert.equal(kropp, 'Hej å ä ö\r\n.punkt')
  assert.match(byggBrev({ från: 'a@b.se', till: 'c@d.se', ämne: 'Återställ', text: '' }), /Subject: =\?UTF-8\?B\?/)
  assert.throws(() => byggBrev({ från: 'a@b.se', till: 'c@d.se\r\nBcc: x@y.se', ämne: 'x', text: '' }))
})

test('skickar med inloggning och röjer inte lösenordet i fel', async () => {
  const rätt = Buffer.from('\0proj@nattviken.com\0hemligt-ord').toString('base64')
  const s = await låtsasServer({ kravAuth: rätt })
  try {
    await skickaMail({ host: '127.0.0.1', port: s.port, från: 'proj@nattviken.com', till: 'a@b.se', ämne: 'Hej', text: 'Rad', användare: 'proj@nattviken.com', lösenord: 'hemligt-ord' })
    assert.ok(s.rader.includes('MAIL FROM:<proj@nattviken.com>'))
    assert.ok(s.rader.includes('RCPT TO:<a@b.se>'))
    await assert.rejects(
      skickaMail({ host: '127.0.0.1', port: s.port, från: 'proj@nattviken.com', till: 'a@b.se', ämne: 'Hej', text: 'Rad', användare: 'proj@nattviken.com', lösenord: 'fel-ord' }),
      (fel) => /nekade inloggningen/.test(fel.message) && !fel.message.includes('fel-ord') && !fel.message.includes('AUTH PLAIN'),
    )
  } finally {
    await s.stäng()
  }
})

test('inloggning över okrypterad anslutning till annan maskin vägras', async () => {
  await assert.rejects(
    skickaMail({ host: '192.0.2.1', port: 25, från: 'a@b.se', till: 'c@d.se', ämne: 'x', text: 'y', användare: 'u', lösenord: 'p', timeout: 300 }),
    /krypterad anslutning/,
  )
})

test('inställningarna läses ur fil och 587 betyder starttls', async () => {
  const mapp = await mkdtemp(join(tmpdir(), 'ting-mejl-'))
  try {
    const fil = join(mapp, 'mejl.env')
    await writeFile(fil, '# kommentar\nTING_SMTP_HOST=smtp.gmail.com\nTING_SMTP_PORT=587\nTING_SMTP_ANVANDARE=proj@nattviken.com\nTING_SMTP_LOSENORD="abcd efgh"\n')
    const m = mejlInställningar(fil)
    assert.equal(m.säker, 'starttls')
    assert.equal(m.lösenord, 'abcd efgh')
    assert.equal(m.från, 'proj@nattviken.com')
    assert.equal(m.fångas, false)
    assert.equal(mejlInställningar(join(mapp, 'finns-inte')).fångas, true)
  } finally {
    await rm(mapp, { recursive: true, force: true })
  }
})

test('Gmail-vägen signerar som brevlådan och skickar brevet med token', async () => {
  const mapp = await mkdtemp(join(tmpdir(), 'ting-google-'))
  try {
    const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
    const fil = join(mapp, 'nyckel.json')
    await writeFile(fil, JSON.stringify({ client_email: 'konto@prov.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }))
    const anrop = []
    const hämta = async (url, val) => {
      anrop.push({ url, val })
      if (url.includes('oauth2')) return new Response(JSON.stringify({ access_token: 'tok-1', expires_in: 3600 }))
      return new Response(JSON.stringify({ id: 'm1' }))
    }
    await skickaViaGoogle({ googleNyckel: fil, från: 'proj@nattviken.com', frånNamn: 'ting', till: 'a@b.se', ämne: 'Hej', text: 'Rad', hämta })
    const [huvud, krav, signatur] = anrop[0].val.body.get('assertion').split('.')
    const k = JSON.parse(Buffer.from(krav, 'base64url').toString('utf8'))
    assert.equal(k.sub, 'proj@nattviken.com')
    assert.equal(k.scope, 'https://www.googleapis.com/auth/gmail.compose')
    assert.ok(createVerify('RSA-SHA256').update(`${huvud}.${krav}`).verify(publicKey, Buffer.from(signatur, 'base64url')))
    assert.equal(anrop[1].val.headers.authorization, 'Bearer tok-1')
    const brev = Buffer.from(JSON.parse(anrop[1].val.body).raw, 'base64url').toString('utf8')
    assert.match(brev, /^From: ting <proj@nattviken\.com>\r\nTo: a@b\.se\r\n/)
    await assert.rejects(skickaViaGoogle({ googleNyckel: join(mapp, 'saknas.json'), från: 'x@y.se', till: 'a@b.se', ämne: 'x', text: 'y', hämta }), /gick inte att läsa/)
  } finally {
    await rm(mapp, { recursive: true, force: true })
  }
})
