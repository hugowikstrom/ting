// Val av mikrofon, kamera och högtalare. Valet sparas i webbläsaren och
// gäller både förhandsvisningen i lobbyn och själva mötet.

const NYCKEL = 'ting-meet-enheter'
const SLAG = [
  { slag: 'mikrofon', typ: 'audioinput', etikett: 'Mikrofon', okänd: 'Mikrofon' },
  { slag: 'kamera', typ: 'videoinput', etikett: 'Kamera', okänd: 'Kamera' },
  { slag: 'hogtalare', typ: 'audiooutput', etikett: 'Högtalare', okänd: 'Högtalare' },
]

export function läsEnhetsval() {
  try {
    const sparat = JSON.parse(localStorage.getItem(NYCKEL) ?? '{}')
    return {
      mikrofon: typeof sparat.mikrofon === 'string' ? sparat.mikrofon : '',
      kamera: typeof sparat.kamera === 'string' ? sparat.kamera : '',
      hogtalare: typeof sparat.hogtalare === 'string' ? sparat.hogtalare : '',
    }
  } catch {
    return { mikrofon: '', kamera: '', hogtalare: '' }
  }
}

export function sparaEnhetsval(val) {
  try {
    localStorage.setItem(NYCKEL, JSON.stringify(val))
  } catch {
    // Spärrad lagring: valet gäller tills sidan stängs.
  }
}

export function kanVäljaHögtalare() {
  return typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype
}

export async function listaEnheter() {
  if (!navigator.mediaDevices?.enumerateDevices) return []
  try {
    return await navigator.mediaDevices.enumerateDevices()
  } catch {
    return []
  }
}

// Bygger tre märkta listor i rot. påVal(slag, deviceId) anropas när
// användaren väljer. uppdatera(aktiva) läser om enheterna och markerar de
// som faktiskt används just nu.
export function skapaEnhetsval(rot, { prefix, påVal }) {
  const fält = new Map()
  for (const { slag, etikett } of SLAG) {
    const rad = document.createElement('label')
    rad.className = 'enhetsval-rad'
    rad.dataset.slag = slag
    const text = document.createElement('span')
    text.textContent = etikett
    const lista = document.createElement('select')
    lista.id = `${prefix}-${slag}`
    lista.addEventListener('change', () => påVal(slag, lista.value))
    rad.append(text, lista)
    rot.append(rad)
    fält.set(slag, { rad, lista })
  }

  async function uppdatera(aktiva = {}) {
    const enheter = await listaEnheter()
    for (const { slag, typ, okänd } of SLAG) {
      const { rad, lista } = fält.get(slag)
      const mina = enheter.filter((enhet) => enhet.kind === typ)
      // Utan tillstånd lämnar webbläsaren tomma namn. Då finns inget att välja.
      const namngivna = mina.filter((enhet) => enhet.label)
      const visas = slag === 'hogtalare'
        ? kanVäljaHögtalare() && namngivna.length > 0
        : namngivna.length > 0
      rad.hidden = !visas
      const fokus = document.activeElement === lista
      lista.replaceChildren()
      namngivna.forEach((enhet, index) => {
        const val = document.createElement('option')
        val.value = enhet.deviceId
        val.textContent = enhet.label || `${okänd} ${index + 1}`
        lista.append(val)
      })
      const aktiv = aktiva[slag]
      if (aktiv && namngivna.some((enhet) => enhet.deviceId === aktiv)) lista.value = aktiv
      else if (namngivna.some((enhet) => enhet.deviceId === 'default')) lista.value = 'default'
      lista.disabled = namngivna.length < 2
      lista.title = namngivna.length < 2 ? 'Det finns bara en enhet att välja' : ''
      if (fokus) lista.focus()
    }
    return enheter
  }

  return { uppdatera, fält }
}

// Begränsning för getUserMedia med en uttryckligt vald enhet. Ett önskemål
// (ideal) räcker inte: webbläsaren väger det mot övriga önskemål och kan
// välja en annan enhet.
export function medEnhet(begränsning, deviceId) {
  if (!deviceId || deviceId === 'default') return begränsning
  return { ...(begränsning === true ? {} : begränsning), deviceId: { exact: deviceId } }
}

// Öppnar mikrofon och kamera med de sparade valen. Finns en sparad enhet
// inte kvar används webbläsarens förval i stället.
export async function öppnaMedValdaEnheter(val, { audio, video }) {
  const öppna = (mikrofon, kamera) => navigator.mediaDevices.getUserMedia({
    audio: medEnhet(audio, mikrofon),
    video: medEnhet(video, kamera),
  })
  try {
    return await öppna(val.mikrofon, val.kamera)
  } catch (fel) {
    const saknas = fel?.name === 'OverconstrainedError' || fel?.name === 'NotFoundError'
    if (!saknas || (!val.mikrofon && !val.kamera)) throw fel
    return öppna('', '')
  }
}
