// Byggstenarna under de nya vägarna: CBOR-läsaren, COSE-nycklarna och
// pushkrypteringen. Allt är skrivet i ting självt, så det ska också provas
// mot specernas egna exempel.

import { strict as assert } from 'node:assert'
import { describe, test } from 'node:test'
import { avkodaCbor, coseTillJwk, tolkaAuthData, WebauthnFel } from '../../server/webauthn.mjs'
import { krypteraNyttolast } from '../../server/webbpush.mjs'
import { maskeraNummer, normaliseraNummer, platsFrånIp, webblasareFrånAgent } from '../../server/inloggningsvagar.mjs'

describe('cbor-läsaren', () => {
  test('läser tal, text, byten, listor och kartor', () => {
    assert.equal(avkodaCbor(Buffer.from([0x0a])), 10)
    assert.equal(avkodaCbor(Buffer.from([0x29])), -10)
    assert.equal(avkodaCbor(Buffer.from([0x18, 0xff])), 255)
    assert.equal(avkodaCbor(Buffer.from([0x19, 0x01, 0x00])), 256)
    assert.equal(avkodaCbor(Buffer.from([0x63, 0x61, 0x62, 0x63])), 'abc')
    assert.deepEqual(avkodaCbor(Buffer.from([0x42, 0x01, 0x02])), Buffer.from([1, 2]))
    assert.deepEqual(avkodaCbor(Buffer.from([0x82, 0x01, 0x02])), [1, 2])
    assert.deepEqual(avkodaCbor(Buffer.from([0xa1, 0x01, 0x02])), new Map([[1, 2]]))
    assert.equal(avkodaCbor(Buffer.from([0xf5])), true)
  })

  test('avvisar det som inte hör hemma i ett webauthn-svar', () => {
    const fall = [
      ['obestämd längd', [0x5f, 0x41, 0x01, 0xff]],
      ['dubblerad nyckel', [0xa2, 0x01, 0x02, 0x01, 0x03]],
      ['skräp efter värdet', [0x01, 0x01]],
      ['avhuggen byteföljd', [0x45, 0x01, 0x02]],
      ['flyttal', [0xfb, 0, 0, 0, 0, 0, 0, 0, 0]],
      ['tagg', [0xc1, 0x01]],
      ['orimligt lång lista', [0x9a, 0xff, 0xff, 0xff, 0xff]],
    ]
    for (const [namn, byten] of fall) {
      assert.throws(() => avkodaCbor(Buffer.from(byten)), WebauthnFel, namn)
    }
  })

  test('djup nästling avvisas i stället för att sluka stacken', () => {
    const djupt = Buffer.from(Array.from({ length: 40 }, () => 0x81).concat([0x01]))
    assert.throws(() => avkodaCbor(djupt), WebauthnFel)
  })
})

describe('cose-nycklar', () => {
  const ec = new Map([
    [1, 2],
    [3, -7],
    [-1, 1],
    [-2, Buffer.alloc(32, 1)],
    [-3, Buffer.alloc(32, 2)],
  ])

  test('en P-256-nyckel blir en jwk utan hemlig del', () => {
    const { alg, jwk } = coseTillJwk(ec)
    assert.equal(alg, -7)
    assert.equal(jwk.kty, 'EC')
    assert.equal(jwk.crv, 'P-256')
    assert.equal(jwk.d, undefined)
  })

  test('okända kurvor, längder och algoritmer avvisas', () => {
    assert.throws(() => coseTillJwk(new Map([...ec, [-1, 2]])), WebauthnFel, 'annan kurva')
    assert.throws(() => coseTillJwk(new Map([...ec, [-2, Buffer.alloc(31)]])), WebauthnFel, 'fel längd')
    assert.throws(() => coseTillJwk(new Map([...ec, [3, -8]])), WebauthnFel, 'annan algoritm')
    assert.throws(() => coseTillJwk(new Map([...ec, [1, 1]])), WebauthnFel, 'okänd nyckeltyp')
    assert.throws(() => coseTillJwk('inte en karta'), WebauthnFel)
  })

  test('en rsa-nyckel med rimlig längd godtas', () => {
    const { alg, jwk } = coseTillJwk(new Map([
      [1, 3],
      [3, -257],
      [-1, Buffer.alloc(256, 9)],
      [-2, Buffer.from([1, 0, 1])],
    ]))
    assert.equal(alg, -257)
    assert.equal(jwk.kty, 'RSA')
  })
})

describe('authenticatorData', () => {
  test('för kort data avvisas', () => {
    assert.throws(() => tolkaAuthData(Buffer.alloc(36)), WebauthnFel)
  })

  test('flaggorna läses', () => {
    const data = Buffer.alloc(37)
    data[32] = 0x05
    data.writeUInt32BE(7, 33)
    const tolkad = tolkaAuthData(data)
    assert.equal(tolkad.närvarande, true)
    assert.equal(tolkad.verifierad, true)
    assert.equal(tolkad.räknare, 7)
    assert.equal(tolkad.credId, null)
  })

  test('ett påstått nyckel-id som inte får plats avvisas', () => {
    const data = Buffer.alloc(37 + 18)
    data[32] = 0x45
    data.writeUInt16BE(1000, 53)
    assert.throws(() => tolkaAuthData(data), WebauthnFel)
  })
})

describe('pushkrypteringen', () => {
  // Exemplet i RFC 8291 §5, med specens egna nycklar och salt.
  test('ger exakt samma meddelande som RFC 8291 §5', () => {
    const ut = krypteraNyttolast({
      p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
      auth: 'BTBZMqHH6r4Tts7J_aSIgg',
      salt: Buffer.from('DGv6ra1nlYgDCS1FRnbzlw', 'base64url'),
      privat: Buffer.from('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', 'base64url'),
      text: 'When I grow up, I want to be a watermelon',
    })
    assert.equal(
      ut.toString('base64url'),
      'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIg' +
      'Dll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVB' +
      'St2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
    )
  })

  test('prenumerationer med fel nyckellängd avvisas', () => {
    assert.throws(() => krypteraNyttolast({
      p256dh: Buffer.alloc(64, 4).toString('base64url'),
      auth: Buffer.alloc(16).toString('base64url'),
      text: 'hej',
    }), /fel form/)
    assert.throws(() => krypteraNyttolast({
      p256dh: Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 1)]).toString('base64url'),
      auth: Buffer.alloc(8).toString('base64url'),
      text: 'hej',
    }), /fel längd/)
  })
})

describe('det som visas i frågan', () => {
  test('webbläsare och system läses ur user-agent', () => {
    assert.equal(
      webblasareFrånAgent('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36'),
      'Chrome på Android',
    )
    assert.equal(
      webblasareFrånAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit/605.1.15 Version/17.0 Safari/604.1'),
      'Safari på iOS',
    )
    assert.equal(webblasareFrånAgent(''), 'okänd webbläsare')
  })

  test('privata adresser känns igen utan att någon utomstående frågas', () => {
    assert.equal(platsFrånIp('127.0.0.1'), 'den här datorn')
    assert.equal(platsFrånIp('::ffff:127.0.0.1'), 'den här datorn')
    assert.equal(platsFrånIp('192.168.1.42'), 'samma nätverk')
    assert.equal(platsFrånIp('10.0.0.5'), 'samma nätverk')
    assert.equal(platsFrånIp('172.20.1.1'), 'samma nätverk')
    assert.equal(platsFrånIp('172.32.1.1'), '172.32.1.1')
    assert.equal(platsFrånIp('203.0.113.9'), '203.0.113.9')
  })

  test('telefonnummer normaliseras och maskeras', () => {
    assert.equal(normaliseraNummer('+46 70-123 45 67'), '+46701234567')
    assert.equal(normaliseraNummer('0701234567'), null)
    assert.equal(normaliseraNummer('+4670'), null)
    assert.equal(normaliseraNummer('+46701234567890123'), null)
    assert.equal(maskeraNummer('+46701234567'), '••• 4567')
    assert.equal(maskeraNummer(''), '')
  })
})
