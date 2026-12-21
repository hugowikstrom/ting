import { api, jsonKropp } from '../kontor/api.js'

const välj = id => document.getElementById(id)
const formulär = document.querySelector('.flytt form')
const fält = document.querySelector('.flytt fieldset')
const besked = välj('besked')
const poster = välj('poster')
const spara = välj('spara')
const rensa = välj('rensa')
let filer, bekräfta

formulär.addEventListener('submit', async händelse => {
  händelse.preventDefault()
  const knapp = formulär.querySelector('button')
  if (knapp.disabled) return
  knapp.disabled = true
  const app = välj('app').value
  const status = välj('exportbesked')
  status.textContent = 'Packar kopian. Låt fliken vara öppen.'
  try {
    const svar = await fetch('/api/export?app=' + encodeURIComponent(app))
    if (!svar.ok) throw new Error((await svar.json()).fel)
    if (!svar.headers.get('content-type')?.startsWith('application/zip')) throw new Error('Logga in igen.')
    const länk = document.createElement('a')
    länk.href = URL.createObjectURL(await svar.blob())
    länk.download = 'ting-' + app + '.zip'
    länk.click()
    setTimeout(() => URL.revokeObjectURL(länk.href), 10000)
    status.textContent = 'Kopian är klar. Se webbläsarens hämtningar.'
  } catch (fel) {
    status.textContent = fel instanceof TypeError ? 'Kunde inte hämta kopian. Kontrollera nätet.' : fel.message
  } finally {
    knapp.disabled = false
  }
})

function töm() {
  filer = bekräfta = null
  poster.replaceChildren()
  besked.textContent = ''
  spara.hidden = rensa.hidden = true
}

function läs(fil) {
  return new Promise((klar, avvisa) => {
    const läsare = new FileReader()
    läsare.onload = () => klar({ stig: fil.webkitRelativePath || fil.name, base64: läsare.result.split(',')[1] })
    läsare.onerror = () => avvisa(new Error('Kunde inte läsa ' + fil.name))
    läsare.readAsDataURL(fil)
  })
}

async function behandla(urval) {
  if (fält.disabled) return
  fält.disabled = spara.disabled = rensa.disabled = true
  try {
    if (urval) {
      töm()
      if (urval.length > 500 || urval.reduce((n, f) => n + f.size, 0) > 32 * 1024 ** 2) {
        throw new Error('Välj högst 500 filer och 32 MiB i taget.')
      }
      besked.textContent = 'Granskar filerna…'
      filer = []
      for (const fil of urval) filer.push(await läs(fil))
    } else {
      besked.textContent = 'Importerar. Låt fliken vara öppen.'
    }
    const { svar, data } = await api('/api/importera', jsonKropp({ filer, bekräfta }, 'POST'))
    if (!svar.ok || !data?.poster) throw new Error(data?.fel || 'Kunde inte läsa svaret. Granska på nytt.')
    bekräfta = data.bekräfta
    const antal = new Map()
    poster.replaceChildren()
    for (const rad of data.poster) {
      antal.set(rad.status, (antal.get(rad.status) || 0) + 1)
      const post = document.createElement('li')
      post.textContent = rad.status + ' · ' + rad.namn
      const väg = document.createElement('small')
      väg.textContent = rad.app + ' · ' + rad.stig
      post.append(väg)
      if (rad.varning) {
        const varning = document.createElement('strong')
        varning.textContent = rad.varning
        post.append(varning)
      }
      poster.append(post)
    }
    besked.textContent = (urval ? 'Förhandsgranskning. ' : 'Resultat. ') +
      Array.from(antal, ([namn, n]) => namn + ' (' + n + ')').join(' · ')
    spara.hidden = !bekräfta || !antal.has('Ny')
    if (spara.hidden) filer = null
    rensa.hidden = false
  } catch (fel) {
    töm()
    const orsak = fel instanceof TypeError ? 'Kontrollera nätet och granska filerna på nytt.' : fel.message
    besked.textContent = urval ? orsak : orsak + ' Vissa poster kan redan ha sparats.'
  } finally {
    fält.disabled = spara.disabled = rensa.disabled = false
  }
}

for (const [knapp, id] of [['valj', 'filer'], ['katalog', 'mapp']]) {
  const inmatning = välj(id)
  välj(knapp).onclick = () => inmatning.click()
  inmatning.onchange = () => {
    const urval = Array.from(inmatning.files)
    inmatning.value = ''
    if (urval.length) behandla(urval)
  }
}
spara.onclick = () => behandla()
rensa.onclick = töm
fält.disabled = false
