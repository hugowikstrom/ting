import { Buffer } from 'buffer'
import { filer, kör } from './node.js'

// Drive kontrollerar att förhandsvisad text är giltig UTF-8.
class TextDecoder {
  decode(data) {
    const bitar = Buffer.from(data)
    const text = bitar.toString('utf8')
    if (!Buffer.from(text).equals(bitar)) throw new TypeError('Ogiltig UTF-8')
    return text
  }
}

// Frågesträngens parametrar. En Map duger inte: samma namn kan förekomma
// flera gånger (?id=a&id=b), och servern läser dem med getAll.
class Sökparametrar {
  #par
  constructor(par) {
    this.#par = par.map(([namn, värde]) => [String(namn), String(värde)])
  }

  get(namn) {
    const träff = this.#par.find(([n]) => n === namn)
    return träff ? träff[1] : null
  }

  getAll(namn) {
    return this.#par.filter(([n]) => n === namn).map(([, värde]) => värde)
  }

  has(namn) {
    return this.#par.some(([n]) => n === namn)
  }

  * [Symbol.iterator]() {
    yield* this.#par
  }
}

Object.assign(globalThis, {
  TextDecoder,
  Buffer, process: { env: {} }, setInterval() {}, clearInterval() {},
  crypto: { randomUUID: nyttId },
  structuredClone: värde => JSON.parse(JSON.stringify(värde)),
  URL: class {
    constructor(stig, bas) {
      const { parametrar, ...url } = JSON.parse(tolkaUrl(stig, bas))
      Object.assign(this, url)
      this.searchParams = new Sökparametrar(parametrar)
    }
  },
  console: { error: logga, warn: logga, log: logga },
})

const { skapaServer } = require('../server/ting.mjs')
const hantera = skapaServer({ webDir:'/web', dataDir:'/lokalt' })
globalThis.filer = filer
globalThis.anropa = async fråga => {
  try {
    globalThis.resultat = JSON.stringify(await kör(hantera, fråga))
  } catch (fel) {
    logga(String(fel), fel.stack)
    globalThis.resultat = null
  }
}
