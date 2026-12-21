// Vikterna till ett litet urskiljningsnät, i ett format vi kan läsa själva.
//
// ting har ingen byggkedja och inga beroenden, så ingen flatbuffer-läsare och
// ingen protobuf. Formatet här är med flit så enkelt att hela läsaren får
// plats på en skärm, och så att en skadad fil upptäcks i stället för att tolkas
// som något annat.
//
//   byte 0-7    "TINGNAT1" i ASCII
//   byte 8-11   huvudets längd i byte, osignerat 32 bitar, lågt byte först
//   byte 12-…   huvudet som UTF-8-kodad JSON
//   därefter    vikterna, i den ordning huvudet räknar upp dem, var och en
//               utfylld till jämn fyra-byte-gräns
//
// Huvudet beskriver lagren:
//
//   {
//     "format": 1,
//     "namn": "…", "licens": "…", "ursprung": "…",
//     "in": { "bredd": 256, "höjd": 144, "kanaler": 3 },
//     "ut": { "bredd": 256, "höjd": 144, "kanaler": 1 },
//     "lager": [
//       { "typ": "konv", "kärna": 3, "steg": 2, "in": 3, "ut": 16,
//         "aktivering": "hardswish", "vikt": 0, "bias": 1 },
//       …
//     ],
//     "block": [ { "byte": 432, "typ": "f32", "form": [16,3,3,3] }, … ]
//   }
//
// `vikt` och `bias` pekar ut block i listan. Ett block är antingen "f32" eller
// "f16"; f16 packas upp vid läsningen, så att resten av koden bara ser
// Float32Array. Vikterna i selfie-modellen är f16-kvantiserade, och ett nät i
// den storleken blir hälften så stort att hämta i f16.
//
// Licensen följer med i huvudet. En modell som ska serveras från ting:s egen
// server ska bära sin licens i filen, inte bara i ett dokument bredvid.

export const MAGI = 'TINGNAT1'

export const AKTIVERINGAR = ['linjär', 'relu', 'relu6', 'hardswish', 'sigmoid']
export const LAGERTYPER = ['konv', 'djupkonv', 'konvtranspose', 'uppskala', 'addera', 'aktivering']

function fel(meddelande) {
  throw new Error(`Viktfilen är skadad: ${meddelande}`)
}

// Halvprecision till Float32. Ingen DataView har getFloat16 överallt ännu, så
// biten plockas isär för hand. Subnormala tal och oändligheter ingår.
export function f16TillF32(bitar) {
  const tecken = (bitar & 0x8000) ? -1 : 1
  const exponent = (bitar >> 10) & 0x1f
  const bråk = bitar & 0x3ff
  if (exponent === 0) return tecken * bråk * 2 ** -24
  if (exponent === 31) return bråk ? NaN : tecken * Infinity
  return tecken * (1024 + bråk) * 2 ** (exponent - 25)
}

export function packaUppF16(bytes, antal) {
  const vy = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const ut = new Float32Array(antal)
  for (let i = 0; i < antal; i++) ut[i] = f16TillF32(vy.getUint16(i * 2, true))
  return ut
}

function antalIForm(form) {
  return form.reduce((a, b) => a * b, 1)
}

function kontrolleraLager(lager, block) {
  if (!LAGERTYPER.includes(lager.typ)) fel(`okänt lager "${lager.typ}"`)
  if (lager.aktivering && !AKTIVERINGAR.includes(lager.aktivering)) {
    fel(`okänd aktivering "${lager.aktivering}"`)
  }
  for (const nyckel of ['vikt', 'bias']) {
    const i = lager[nyckel]
    if (i === undefined || i === null) continue
    if (!Number.isInteger(i) || i < 0 || i >= block.length) {
      fel(`${lager.typ}.${nyckel} pekar utanför blocklistan`)
    }
  }
  // Formen ska stämma med lagrets egna mått. Ett nät som räknar fel är värre
  // än ett som vägrar starta.
  if (lager.typ === 'konv' && lager.vikt !== undefined) {
    const v = block[lager.vikt].form
    const vänta = [lager.ut, lager.kärna, lager.kärna, lager.in]
    if (String(v) !== String(vänta)) fel(`konv väntade formen ${vänta}, fick ${v}`)
  }
  if (lager.typ === 'djupkonv' && lager.vikt !== undefined) {
    const v = block[lager.vikt].form
    const vänta = [lager.kärna, lager.kärna, lager.in]
    if (String(v) !== String(vänta)) fel(`djupkonv väntade formen ${vänta}, fick ${v}`)
  }
}

// Läser en viktfil. Svarar med huvudet och en Float32Array per block.
export function läsVikter(buffert) {
  const bytes = buffert instanceof Uint8Array
    ? buffert
    : new Uint8Array(buffert.buffer ?? buffert, buffert.byteOffset ?? 0, buffert.byteLength)
  if (bytes.byteLength < 12) fel('för kort fil')
  let magi = ''
  for (let i = 0; i < 8; i++) magi += String.fromCharCode(bytes[i])
  if (magi !== MAGI) fel(`fel inledning "${magi}"`)
  const vy = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const huvudlängd = vy.getUint32(8, true)
  if (12 + huvudlängd > bytes.byteLength) fel('huvudet räcker utanför filen')
  let huvud
  try {
    huvud = JSON.parse(new TextDecoder().decode(bytes.subarray(12, 12 + huvudlängd)))
  } catch {
    fel('huvudet är inte giltig JSON')
  }
  if (huvud.format !== 1) fel(`okänd formatversion ${huvud.format}`)
  if (!Array.isArray(huvud.block)) fel('huvudet saknar blocklista')
  if (!Array.isArray(huvud.lager)) fel('huvudet saknar lagerlista')

  const block = []
  let plats = 12 + huvudlängd
  for (const [i, b] of huvud.block.entries()) {
    if (!Array.isArray(b.form)) fel(`block ${i} saknar form`)
    const antal = antalIForm(b.form)
    const bredd = b.typ === 'f16' ? 2 : 4
    const längd = antal * bredd
    if (b.byte !== längd) fel(`block ${i} säger ${b.byte} byte men formen kräver ${längd}`)
    if (plats + längd > bytes.byteLength) fel(`block ${i} räcker utanför filen`)
    const rå = bytes.subarray(plats, plats + längd)
    block.push(b.typ === 'f16'
      ? packaUppF16(rå, antal)
      // Kopiera: en Float32Array måste ligga på en fyra-byte-gräns, och det
      // gör den inte nödvändigtvis mitt i en hämtad buffert.
      : new Float32Array(rå.slice().buffer))
    plats += längd + ((4 - (längd % 4)) % 4)
  }
  for (const lager of huvud.lager) kontrolleraLager(lager, huvud.block)
  return { ...huvud, block }
}

// Skriver en viktfil. Används av verktyget som omvandlar en modell, och av
// proven, så att läsaren provas mot något som skrivits av samma format.
export function skrivVikter({ block, ...huvud }) {
  const delar = []
  const beskrivning = []
  for (const b of block) {
    const värden = b.värden instanceof Float32Array ? b.värden : Float32Array.from(b.värden)
    const form = b.form ?? [värden.length]
    if (antalIForm(form) !== värden.length) {
      throw new Error(`Formen ${form} stämmer inte med ${värden.length} värden`)
    }
    const typ = b.typ === 'f16' ? 'f16' : 'f32'
    let rå
    if (typ === 'f16') {
      rå = new Uint8Array(värden.length * 2)
      const vy = new DataView(rå.buffer)
      for (let i = 0; i < värden.length; i++) vy.setUint16(i * 2, f32TillF16(värden[i]), true)
    } else {
      rå = new Uint8Array(värden.buffer.slice(värden.byteOffset, värden.byteOffset + värden.byteLength))
    }
    beskrivning.push({ byte: rå.byteLength, typ, form })
    delar.push(rå)
    const utfyllnad = (4 - (rå.byteLength % 4)) % 4
    if (utfyllnad) delar.push(new Uint8Array(utfyllnad))
  }
  const huvudJson = new TextEncoder().encode(JSON.stringify({
    format: 1, ...huvud, block: beskrivning,
  }))
  const total = 12 + huvudJson.byteLength + delar.reduce((s, d) => s + d.byteLength, 0)
  const ut = new Uint8Array(total)
  for (let i = 0; i < 8; i++) ut[i] = MAGI.charCodeAt(i)
  new DataView(ut.buffer).setUint32(8, huvudJson.byteLength, true)
  ut.set(huvudJson, 12)
  let plats = 12 + huvudJson.byteLength
  for (const del of delar) {
    ut.set(del, plats)
    plats += del.byteLength
  }
  return ut
}

// Float32 till halvprecision, med avrundning till närmaste jämna.
export function f32TillF16(värde) {
  const buf = new DataView(new ArrayBuffer(4))
  buf.setFloat32(0, värde)
  const bitar = buf.getUint32(0)
  const tecken = (bitar >>> 16) & 0x8000
  let exponent = (bitar >>> 23) & 0xff
  let bråk = bitar & 0x7fffff
  if (exponent === 255) return tecken | 0x7c00 | (bråk ? 0x200 : 0)
  let e = exponent - 127 + 15
  if (e >= 31) return tecken | 0x7c00
  if (e <= 0) {
    if (e < -10) return tecken
    bråk |= 0x800000
    const skift = 14 - e
    const halv = 1 << (skift - 1)
    let v = (bråk + halv - (((bråk >>> skift) & 1) ^ 1)) >>> skift
    return tecken | v
  }
  const halv = 1 << 12
  let v = bråk + halv - (((bråk >>> 13) & 1) ^ 1)
  if (v & 0x800000) {
    v = 0
    e += 1
    if (e >= 31) return tecken | 0x7c00
  }
  return tecken | (e << 10) | ((v >>> 13) & 0x3ff)
}
