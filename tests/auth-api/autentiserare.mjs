// En låtsasautentiserare för proven: gör precis det en telefon eller en
// säkerhetsnyckel gör, fast i Node. Den har en egen CBOR-skrivare — servern
// har bara en läsare — så att proven inte bara speglar serverns egen kod.

import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto'

function huvud(major, n) {
  if (n < 24) return Buffer.from([(major << 5) | n])
  if (n < 0x100) return Buffer.from([(major << 5) | 24, n])
  if (n < 0x10000) {
    const b = Buffer.alloc(3)
    b[0] = (major << 5) | 25
    b.writeUInt16BE(n, 1)
    return b
  }
  const b = Buffer.alloc(5)
  b[0] = (major << 5) | 26
  b.writeUInt32BE(n, 1)
  return b
}

export function kodaCbor(värde) {
  if (typeof värde === 'number' && Number.isInteger(värde)) {
    return värde >= 0 ? huvud(0, värde) : huvud(1, -1 - värde)
  }
  if (Buffer.isBuffer(värde)) return Buffer.concat([huvud(2, värde.length), värde])
  if (typeof värde === 'string') {
    const text = Buffer.from(värde, 'utf8')
    return Buffer.concat([huvud(3, text.length), text])
  }
  if (Array.isArray(värde)) {
    return Buffer.concat([huvud(4, värde.length), ...värde.map(kodaCbor)])
  }
  if (värde instanceof Map) {
    const delar = [huvud(5, värde.size)]
    for (const [nyckel, post] of värde) delar.push(kodaCbor(nyckel), kodaCbor(post))
    return Buffer.concat(delar)
  }
  throw new Error('Kan inte koda värdet')
}

function sha256(data) {
  return createHash('sha256').update(data).digest()
}

function b64u(buf) {
  return Buffer.from(buf).toString('base64url')
}

// Skapar en autentiserare för en viss webbplats. `rpId` och `origin` måste
// stämma med vad servern väntar sig, precis som i en riktig webbläsare.
// `alg` är ES256 (det telefoner och säkerhetsnycklar använder) eller RS256
// (äldre TPM-baserade Windows Hello). Båda ska gå att verifiera.
export function skapaAutentiserare({
  rpId = 'localhost',
  origin = 'http://localhost',
  alg = 'ES256',
} = {}) {
  const { privateKey, publicKey } = alg === 'RS256'
    ? generateKeyPairSync('rsa', { modulusLength: 2048 })
    : generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
  const jwk = publicKey.export({ format: 'jwk' })
  const credId = randomBytes(32)
  let räknare = 0

  function coseNyckel() {
    if (alg === 'RS256') {
      return kodaCbor(new Map([
        [1, 3],
        [3, -257],
        [-1, Buffer.from(jwk.n, 'base64url')],
        [-2, Buffer.from(jwk.e, 'base64url')],
      ]))
    }
    return kodaCbor(new Map([
      [1, 2],
      [3, -7],
      [-1, 1],
      [-2, Buffer.from(jwk.x, 'base64url')],
      [-3, Buffer.from(jwk.y, 'base64url')],
    ]))
  }

  function authData({ medNyckel, flaggor = 0x05, egetRpId = rpId }) {
    const delar = [sha256(egetRpId), Buffer.from([flaggor | (medNyckel ? 0x40 : 0)])]
    const räknarbuffert = Buffer.alloc(4)
    räknarbuffert.writeUInt32BE(räknare)
    delar.push(räknarbuffert)
    if (medNyckel) {
      delar.push(Buffer.alloc(16))
      const längd = Buffer.alloc(2)
      längd.writeUInt16BE(credId.length)
      delar.push(längd, credId, coseNyckel())
    }
    return Buffer.concat(delar)
  }

  function klientdata(typ, challenge, egetOrigin = origin) {
    return Buffer.from(JSON.stringify({
      type: typ,
      challenge,
      origin: egetOrigin,
      crossOrigin: false,
    }), 'utf8')
  }

  return {
    get id() {
      return b64u(credId)
    },
    get räknare() {
      return räknare
    },
    sättRäknare(värde) {
      räknare = värde
    },
    // Svaret på navigator.credentials.create().
    registrera(challenge, { flaggor = 0x05, egetOrigin, egetRpId } = {}) {
      const data = authData({ medNyckel: true, flaggor, egetRpId })
      const attestation = kodaCbor(new Map([
        ['fmt', 'none'],
        ['attStmt', new Map()],
        ['authData', data],
      ]))
      return {
        id: b64u(credId),
        svar: {
          clientDataJSON: b64u(klientdata('webauthn.create', challenge, egetOrigin)),
          attestationObject: b64u(attestation),
        },
      }
    },
    // Svaret på navigator.credentials.get().
    loggaIn(challenge, { flaggor = 0x05, egetOrigin, egetRpId, anvandareId = null, höjRäknare = true } = {}) {
      if (höjRäknare) räknare += 1
      const data = authData({ medNyckel: false, flaggor, egetRpId })
      const klient = klientdata('webauthn.get', challenge, egetOrigin)
      const underlag = Buffer.concat([data, sha256(klient)])
      const signatur = alg === 'RS256'
        ? sign('sha256', underlag, privateKey)
        : sign('sha256', underlag, { key: privateKey, dsaEncoding: 'der' })
      return {
        id: b64u(credId),
        svar: {
          clientDataJSON: b64u(klient),
          authenticatorData: b64u(data),
          signature: b64u(signatur),
          ...(anvandareId ? { userHandle: Buffer.from(anvandareId, 'utf8').toString('base64url') } : {}),
        },
      }
    },
  }
}
