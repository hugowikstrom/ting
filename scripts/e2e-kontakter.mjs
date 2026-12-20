// E2E för den gemensamma katalogen: lista, sök, skapa/redigera/ta bort
// kontakt samt personväljarens autocomplete.

import { readFile } from 'node:fs/promises'
import {
  skapaDataKatalog,
  skapaE2E,
  skapaWebbläsare,
  startaServer,
} from './e2e/hjalp.mjs'

const e2e = skapaE2E()

const TEMAN = ['ting', 'strikt', 'candy', 'cartoon', 'google', 'microsoft', 'libreoffice', 'flower-power', '8-bit', 'svartvit']

// Kör en kontroll som med avsikt får servern att svara med en felkod, och
// plockar bort just de konsolraderna så att övriga sidfel fortfarande syns.
async function medVäntatSvar(status, fn) {
  const före = e2e.sidfel.length
  try {
    return await fn()
  } finally {
    const mönster = new RegExp(`^Failed to load resource: the server responded with a status of (${status.join('|')}) `)
    const nya = e2e.sidfel.splice(före).filter((text) => !mönster.test(text))
    e2e.sidfel.push(...nya)
  }
}

// En kontroll som kastar (t.ex. väntar förgäves) räknas som röd i stället
// för att avbryta resten av körningen.
async function prova(namn, fn) {
  try {
    const resultat = await fn()
    e2e.kolla(namn, resultat !== false, resultat === false ? 'villkoret höll inte' : '')
  } catch (fel) {
    e2e.kolla(namn, false, String(fel.message).split('\n')[0])
  }
}

function idagPlus(dagar, år) {
  const d = new Date()
  d.setDate(d.getDate() + dagar)
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${år}-${mm}-${dd}`
}

// Kontroller från genomgången i december 2026: fel som rättats och de nya
// funktionerna (födelsedagar, kopiera uppgifter, länk till en person).
async function genomgång(browser, server) {
  const { page, kontext } = await e2e.nySida(browser)
  await kontext.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: server.bas })
  page.setDefaultTimeout(8000)
  const api = (stig, data, metod = 'post') => page.request[metod](server.bas + stig, data ? { data } : undefined)
  const skapa = async (data) => (await (await api('/api/kontakter', data)).json()).kontakt

  const räv = await skapa({
    namn: '🦊 Åsa-Örjan Ärligsson von Ångermanland-Östergötland af Väldigtlångtefternamnsomaldrigtarslut',
    epost: 'asa@example.com',
    telefon: '070-111 22 33',
    adress: 'Storgatan 1, 111 22 Älvsjö',
    grupp: 'Familj',
    fodelsedag: idagPlus(3, 1980),
  })
  const idagBarn = await skapa({ namn: 'Idag Fyller', epost: 'idag@example.com', fodelsedag: idagPlus(0, 1990) })
  await skapa({ namn: 'Långt Bort', epost: 'bort@example.com', fodelsedag: idagPlus(120, 1970) })
  await skapa({ namn: '3M Kontoret', epost: 'tre@example.com' })

  await page.goto(`${server.bas}/kontakter`, { waitUntil: 'networkidle' })
  await page.waitForSelector('.katalog-rad')

  await prova('favorit är en egen knapp utanför personknappen', async () =>
    await page.locator('button button.kontakt-stjarna').count() === 0 &&
    await page.locator('.katalog-rad .kontakt-stjarna').count() > 0)

  await prova('för stor import stoppas före uppladdning', async () => {
    await page.setInputFiles('#importfil', {
      name: 'stor.csv', mimeType: 'text/csv', buffer: Buffer.alloc(2 * 1024 * 1024 + 1),
    })
    return (await page.textContent('#besked')).includes('2 MiB')
  })

  await prova('bokstavsskenan klarar namn som börjar med emoji eller siffra', async () => {
    const bokstäver = await page.locator('.az-bokstav').allTextContents()
    return bokstäver.every((b) => b.isWellFormed() && [...b].length === 1) &&
      bokstäver.includes('#') && bokstäver.at(-1) === '#'
  })

  await prova('granska CSV, avbryt utan ändring och importera endast nya kontakter', async () => {
    const fil = {
      name: 'kontakter.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('namn,epost\nNy Ö,ny@example.com\nRäv,asa@example.com\nSaknad,\n,utannamn@example.org'),
    }
    await page.setInputFiles('#importfil', fil)
    await page.waitForSelector('#import-dialog[open]')
    const lista = await page.textContent('#import-lista')
    await page.keyboard.press('Escape')
    await page.waitForSelector('#importera-knapp:not(:disabled)')
    await page.setInputFiles('#importfil', fil)
    await page.waitForSelector('#import-dialog[open]')
    const antal = await page.textContent('#import-antal')
    await page.click('#import-bekrafta')
    await page.waitForSelector('.katalog-rad:has-text("Ny Ö")')
    return antal === '2 nya, 2 hoppas över.' && lista.includes('Saknad · Utan e-post') && lista.includes('finns redan') &&
      lista.includes('saknar namn') && lista.includes('ny@example.com')
  })

  await prova('en ny kontakt får en egen färg när ingen är vald', async () => {
    await page.click('#ny-kontakt')
    await page.fill('#person-namn', 'Färg Lös')
    await page.fill('#person-epost', 'farg@example.com')
    const [begäran] = await Promise.all([
      page.waitForRequest((r) => r.url().endsWith('/api/kontakter') && r.method() === 'POST'),
      page.click('#person-spara'),
    ])
    await page.waitForSelector('.detalj-namn:has-text("Färg Lös")')
    return !begäran.postDataJSON().farg
  })

  await prova('gruppen visas bland kontaktens uppgifter', async () => {
    await page.click(`.katalog-rad[data-id="${räv.id}"]`)
    await page.waitForSelector('.detalj-namn:has-text("Åsa-Örjan")')
    return (await page.locator('.detalj-fält', { hasText: 'Grupp' }).textContent()).includes('Familj')
  })

  await prova('sökningen hittar telefonnummer', async () => {
    await page.fill('#sok', '0701112233')
    await page.waitForFunction(() => document.querySelectorAll('.katalog-rad').length === 1)
    await page.fill('#sok', '')
    await page.waitForFunction(() => document.querySelectorAll('.katalog-rad').length > 3)
  })

  await prova('dubbelklick ger bara en aktivitetslista', async () => {
    await page.locator(`.katalog-rad[data-id="${räv.id}"]`).evaluate(rad => { rad.click(); rad.click() })
    await page.waitForSelector('.detalj-sektion:has-text("Aktivitet")')
    await page.waitForTimeout(150)
    return await page.locator('.detalj-sektion:has-text("Aktivitet")').count() === 1
  })

  // --- Länk till en person, bakåtknappen och omladdning --------------
  await prova('vald person syns i adressen och bakåtknappen går till listan', async () => {
    await page.click(`.katalog-rad[data-id="${räv.id}"]`)
    await page.waitForURL((url) => url.searchParams.get('person') === räv.id)
    await page.click(`.katalog-rad[data-id="${idagBarn.id}"]`)
    await page.waitForURL((url) => url.searchParams.get('person') === idagBarn.id)
    await page.goBack()
    await page.waitForSelector('#katalog-detalj .tillstand-tomt')
    return new URL(page.url()).pathname === '/kontakter' && !new URL(page.url()).searchParams.has('person')
  })

  await prova('omladdning och direktlänk öppnar samma person', async () => {
    await page.click(`.katalog-rad[data-id="${räv.id}"]`)
    await page.reload({ waitUntil: 'networkidle' })
    await page.waitForSelector('.detalj-namn:has-text("Åsa-Örjan")')
    return (await page.locator('.katalog-rad.vald').count()) === 1
  })

  await prova('en länk till en borttagen person ger listan och ett besked', () => medVäntatSvar([404], async () => {
    await page.goto(`${server.bas}/kontakter?person=00000000-0000-4000-8000-000000000000`, { waitUntil: 'networkidle' })
    await page.waitForSelector('#besked:not([hidden])')
    return (await page.locator('.katalog-rad').count()) > 3 && !new URL(page.url()).searchParams.has('person')
  }))

  // --- Kapplöpningar -------------------------------------------------
  await prova('ett sent söksvar skriver inte över ett nyare', async () => {
    await page.route(/\/api\/personer\?.*q=idag/, async (rutt) => {
      await new Promise((klar) => setTimeout(klar, 900))
      await rutt.continue()
    })
    await page.fill('#sok', 'idag')
    await page.waitForTimeout(300)
    await page.fill('#sok', 'långt bort')
    await page.waitForTimeout(1400)
    await page.unroute(/\/api\/personer\?.*q=idag/)
    const namn = await page.locator('.katalog-rad-namn').allTextContents()
    await page.fill('#sok', '')
    await page.waitForFunction(() => document.querySelectorAll('.katalog-rad').length > 3)
    return namn.length === 1 && namn[0] === 'Långt Bort'
  })

  await prova('en kontakt som redan tagits bort i en annan flik går att ta bort utan fel', () => medVäntatSvar([404], async () => {
    const dubbel = await skapa({ namn: 'Två Flikar', epost: 'tva@example.com' })
    await page.reload({ waitUntil: 'networkidle' })
    await page.click(`.katalog-rad[data-id="${dubbel.id}"]`)
    await page.click('.detalj-knappar button:has-text("Redigera")')
    await page.waitForSelector('#person-dialog[open]')
    await api(`/api/kontakter/${dubbel.id}`, null, 'delete')
    await page.click('#person-ta-bort')
    await page.click('#bekraftelsedialog button[value="ok"]')
    await page.waitForSelector('#person-dialog', { state: 'hidden' })
    return (await page.locator(`.katalog-rad[data-id="${dubbel.id}"]`).count()) === 0
  }))

  await prova('en ändring i en annan flik ger ett tydligt besked och går att spara över', () => medVäntatSvar([409], async () => {
    const delad = await skapa({ namn: 'Delad Kontakt', epost: 'delad@example.com' })
    await page.reload({ waitUntil: 'networkidle' })
    await page.click(`.katalog-rad[data-id="${delad.id}"]`)
    await page.click('.detalj-knappar button:has-text("Redigera")')
    await page.waitForSelector('#person-dialog[open]')
    await api(`/api/kontakter/${delad.id}`, { version: 1, namn: 'Delad Kontakt', epost: 'delad@example.com', titel: 'Annan flik' }, 'put')
    await page.fill('#person-titel', 'Min flik')
    await page.click('#person-spara')
    await page.waitForSelector('#person-fel:not([hidden])')
    const besked = await page.textContent('#person-fel')
    await page.click('#person-spara')
    await page.waitForSelector('#person-dialog', { state: 'hidden' })
    await page.waitForFunction(() => document.querySelector('.detalj-undertitel')?.textContent.includes('Min flik'))
    return /annan flik|annat håll/i.test(besked)
  }))

  await prova('dubbelklick på Visa fler ger inga dubbletter och favoritmarkering behåller listan', async () => {
    let csv = 'namn,epost\n'
    for (let i = 0; i < 70; i += 1) csv += `Massa ${String(i).padStart(2, '0')},massa${i}@example.com\n`
    await page.request.post(`${server.bas}/api/personer/importera?namn=m.csv`, {
      headers: { 'content-type': 'text/plain; charset=utf-8' }, data: csv,
    })
    await page.goto(`${server.bas}/kontakter`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.visa-fler-knapp')
    const antalText = await page.textContent('#katalog-antal')
    await page.evaluate(() => {
      const knapp = document.querySelector('.visa-fler-knapp')
      knapp.click()
      knapp.click()
    })
    await page.waitForFunction(() => document.querySelectorAll('.katalog-rad').length > 50)
    await page.waitForTimeout(400)
    const id = await page.locator('.katalog-rad').evaluateAll((rader) => rader.map((rad) => rad.dataset.id))
    const före = id.length
    await page.locator('.katalog-rad .kontakt-stjarna').last().click()
    await page.waitForSelector('.katalog-rad .kontakt-stjarna.aktiv')
    const efter = await page.locator('.katalog-rad').count()
    return new Set(id).size === före && efter === före && /50 av \d+ personer/.test(antalText)
  })

  // --- Tangentbord ---------------------------------------------------
  await prova('pilarna flyttar mellan raderna i listan', async () => {
    await page.locator('.katalog-rad').first().focus()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    const tredje = await page.locator('.katalog-rad').nth(2).getAttribute('data-id')
    await page.keyboard.press('Enter')
    await page.waitForURL((url) => url.searchParams.get('person') === tredje)
    await page.keyboard.press('End')
    return page.evaluate(() => document.activeElement === [...document.querySelectorAll('.katalog-rad')].at(-1))
  })

  // --- Ny funktion: kopiera uppgifter --------------------------------
  await prova('e-post, telefon och adress kan kopieras med ett klick', async () => {
    await page.goto(`${server.bas}/kontakter?person=${räv.id}`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.detalj-kopiera')
    const urklipp = []
    for (const etikett of ['Kopiera e-post', 'Kopiera telefon', 'Kopiera adress']) {
      await page.getByRole('button', { name: etikett, exact: true }).click()
      await page.waitForSelector('#besked:not([hidden])')
      urklipp.push(await page.evaluate(() => navigator.clipboard.readText()))
    }
    return urklipp.join('|') === 'asa@example.com|070-111 22 33|Storgatan 1, 111 22 Älvsjö'
  })

  // --- Ny funktion: födelsedagar -------------------------------------
  await prova('Födelsedagar visar de närmaste i ordning med ålder', async () => {
    await page.click('.nav-val[data-typ="fodelsedagar"]')
    await page.waitForSelector('.katalog-rad[data-id="' + idagBarn.id + '"]')
    const rader = await page.locator('.katalog-rad').evaluateAll((noder) =>
      noder.map((nod) => [nod.dataset.id, nod.querySelector('.katalog-rad-meta').textContent]))
    const år = new Date().getFullYear()
    return rader.length === 2 && rader[0][0] === idagBarn.id && /Idag/.test(rader[0][1]) &&
      rader[0][1].includes(`fyller ${år - 1990}`) && rader[1][0] === räv.id && /Om 3 dagar/.test(rader[1][1])
  })

  await prova('födelsedagen visas med år och ålder hos personen', async () => {
    await page.click(`.katalog-rad[data-id="${räv.id}"]`)
    const text = await page.locator('.detalj-fält', { hasText: 'Födelsedag' }).textContent()
    return text.includes('1980') && /fyller \d+ om 3 dagar/.test(text)
  })

  // Utskrift från Födelsedagar: raden bär ett eget födelsedagsobjekt, och ett
  // kort som skrivs ut därifrån fick tidigare ett ogiltigt datum och kastade.
  await prova('ett kort kan skrivas ut från Födelsedagar', async () => {
    await page.click(`.katalog-rad[data-id="${räv.id}"]`)
    await page.evaluate(() => {
      window.utskrivet = ''
      window.print = () => { window.utskrivet = document.querySelector('#utskrift').textContent }
    })
    await page.click('.detalj-knappar button:has-text("Skriv ut")')
    await page.waitForFunction(() => window.utskrivet !== '')
    const text = await page.evaluate(() => window.utskrivet)
    return text.includes('asa@example.com') && /Om 3 dagar/.test(text) && !/Invalid|undefined|NaN/.test(text)
  })

  await prova('hela födelsedagslistan kan skrivas ut', async () => {
    await page.evaluate(() => {
      window.utskrivet = ''
      window.print = () => { window.utskrivet = document.querySelector('#utskrift').textContent }
    })
    await page.click('#skriv-lista')
    await page.waitForFunction(() => window.utskrivet !== '')
    const text = await page.evaluate(() => window.utskrivet)
    return text.includes('asa@example.com') && !/Invalid|undefined|NaN/.test(text)
  })

  await prova('Födelsedagar har ett tomt läge när sökningen inte träffar', async () => {
    await page.fill('#sok', 'zzz')
    await page.waitForSelector('#katalog-lista .tillstand-tomt')
    await page.fill('#sok', '')
    await page.waitForSelector('.katalog-rad')
  })
  await e2e.taSkarmbild(page, 'e2e-kontakter-fodelsedagar')

  // --- Företagsvy, markera flera och tidslinje (varv claude-4) ---------

  await skapa({ namn: 'Nora Nilsson', epost: 'nora@example.com', foretag: 'Nattviken AB' })
  await skapa({ namn: 'Olle Ek', epost: 'olle@example.com', foretag: 'nattviken ab' })
  await skapa({ namn: 'Pia Palm', epost: 'pia@example.com', foretag: 'Öhmans' })

  await prova('företagsvyn samlar personer och går att gå tillbaka från', async () => {
    await page.click('.nav-val[data-typ="foretag"]')
    await page.waitForSelector('.foretagsrad')
    const rader = await page.$$eval('.foretagsrad .katalog-rad-namn', (n) => n.map((e) => e.textContent))
    const antalText = await page.$$eval('.foretagsrad .katalog-rad-meta', (n) => n.map((e) => e.textContent))
    e2e.kolla('företagen listas med flest personer först',
      rader[0] === 'Nattviken AB' && antalText[0] === '2 personer',
      JSON.stringify([rader, antalText]))
    e2e.kolla('markera flera erbjuds inte i företagslistan', await page.isHidden('#valj-flera'))

    await page.click('.foretagsrad:has-text("Nattviken AB")')
    await page.waitForSelector('.foretag-huvud')
    const namn = await page.$$eval('.katalog-rad:not(.foretagsrad) .katalog-rad-namn',
      (n) => n.map((e) => e.textContent))
    e2e.kolla('en stavningsvariant hamnar under samma företag',
      namn.length === 2 && namn.includes('Nora Nilsson') && namn.includes('Olle Ek'),
      JSON.stringify(namn))

    await page.click('.foretag-huvud .knapp-liten')
    await page.waitForSelector('.foretagsrad')
    e2e.kolla('vägen tillbaka till företagslistan fungerar', true)
  })

  await prova('markera flera exporterar och grupperar ett urval', async () => {
    // Företaget ger en kort, förutsägbar lista att markera i, oavsett hur
    // många kontakter de tidigare kontrollerna har importerat.
    await page.click('.nav-val[data-typ="foretag"]')
    await page.waitForSelector('.foretagsrad')
    await page.click('.foretagsrad:has-text("Nattviken AB")')
    await page.waitForSelector('.foretag-huvud')
    await page.click('#valj-flera')
    await page.waitForSelector('#urval:not([hidden])')
    e2e.kolla('urvalsåtgärderna är avstängda utan markering',
      await page.isDisabled('#urval-export') && await page.isDisabled('#urval-ta-bort'))

    await page.click('.katalog-rad:has-text("Nora Nilsson") .katalog-kryss')
    e2e.kolla('en rad kan markeras', (await page.textContent('#urval-antal')) === '1 markerad',
      await page.textContent('#urval-antal'))
    await page.click('.katalog-rad:has-text("Olle Ek") .katalog-kryss')
    e2e.kolla('antalet markerade räknas', (await page.textContent('#urval-antal')) === '2 markerade',
      await page.textContent('#urval-antal'))
    e2e.kolla('markerade rader märks ut utan att bara förlita sig på färg',
      await page.locator('.katalog-rad.markerad').count() === 2 &&
      await page.locator('.katalog-rad.markerad').first().evaluate((n) =>
        getComputedStyle(n).boxShadow !== 'none'))

    const [fil] = await Promise.all([
      page.waitForEvent('download', { timeout: 8000 }),
      page.click('#urval-export'),
    ])
    const vcard = await readFile(await fil.path(), 'utf8')
    e2e.kolla('exporten innehåller bara de markerade',
      vcard.includes('Nora Nilsson') && vcard.includes('Olle Ek') && !vcard.includes('Pia Palm'))

    const [tabell] = await Promise.all([
      page.waitForEvent('download'),
      page.click('#urval-csv'),
    ])
    const csv = await readFile(await tabell.path(), 'utf8')
    e2e.kolla('CSV har rubriker och bara de markerade',
      csv.startsWith('\ufeffNamn,E-post,Telefon') && csv.includes('Nora Nilsson') &&
      csv.includes('Olle Ek') && !csv.includes('Pia Palm'))
    await page.click('#urval-grupp')
    await page.waitForSelector('#fragadialog[open]')
    await page.fill('#fraga-falt', 'Leverantör')
    await page.click('#fragadialog button[value="ok"]')
    await page.waitForFunction(() => document.querySelector('#urval-antal').textContent === 'Ingen markerad')
    await page.waitForSelector('.katalog-rad')
    const grupper = await page.evaluate(async () => {
      const svar = await fetch('/api/personer/grupper', { headers: { accept: 'application/json' } })
      return (await svar.json()).grupper
    })
    e2e.kolla('gruppen sattes på båda de markerade', grupper.includes('Leverantör'),
      JSON.stringify(grupper))
    e2e.kolla('markera alla fungerar efter gruppbyte', await page.isEnabled('#urval-alla'))
    await page.locator('.katalog-kryss').first().click()
    await page.evaluate(() => {
      const begär = window.fetch
      window.fetch = async (...args) => {
        if (!String(args[0]).startsWith('/api/personer?')) return begär(...args)
        window.fetch = begär
        return Response.json({ fel: 'Simulerat läsfel' }, { status: 503 })
      }
    })
    await page.fill('#sok', 'saknas')
    await page.getByText('Simulerat läsfel').waitFor({ timeout: 3000 })
    e2e.kolla('osynliga kontakter kan inte väljas eller raderas efter läsfel',
      await page.isDisabled('#urval-ta-bort') && await page.isDisabled('#urval-export'))
    await page.fill('#sok', '')
    await page.waitForSelector('.katalog-rad')
    await page.click('#valj-flera')
    await page.waitForFunction(() => document.querySelector('#urval').hidden)
    // Lämna katalogen i utgångsläget åt kontrollerna som följer.
    await page.click('.nav-val[data-typ="alla"]')
    await page.waitForSelector('.katalog-rad')
  })

  await prova('nya delar syns med god kontrast i alla tio teman, ljust och mörkt', async () => {
    await page.click(`.katalog-rad[data-id="${räv.id}"]`)
    const svaga = []
    for (const läge of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: läge })
      for (const tema of TEMAN) {
        await page.evaluate((id) => window.valjTema(id), tema)
        // Färgerna tonas över vid temabyte; mät slutvärdet, inte mitt i tonen.
        await page.waitForTimeout(350)
        const kontraster = await page.evaluate(() => {
          const duk = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
          const rgb = (färg) => {
            duk.clearRect(0, 0, 1, 1)
            duk.fillStyle = färg
            duk.fillRect(0, 0, 1, 1)
            return [...duk.getImageData(0, 0, 1, 1).data]
          }
          const ljus = ([r, g, b]) => [r, g, b]
            .map((v) => v / 255)
            .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
            .reduce((summa, v, i) => summa + v * [0.2126, 0.7152, 0.0722][i], 0)
          const bakgrund = (nod) => {
            for (let n = nod; n; n = n.parentElement) {
              const färg = rgb(getComputedStyle(n).backgroundColor)
              if (färg[3] > 250) return färg
            }
            return [255, 255, 255, 255]
          }
          return ['.detalj-kopiera', '.katalog-rad.vald .katalog-rad-meta', '.nav-val.aktiv'].map((väljare) => {
            const nod = document.querySelector(väljare)
            if (!nod) return [väljare, 0]
            const a = ljus(rgb(getComputedStyle(nod).color))
            const b = ljus(bakgrund(nod))
            return [väljare, (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)]
          })
        })
        for (const [väljare, kontrast] of kontraster) {
          if (kontrast < 4.5) svaga.push(`${tema}/${läge} ${väljare} ${kontrast.toFixed(2)}`)
        }
      }
    }
    await page.evaluate(() => window.valjTema('ting'))
    await page.emulateMedia({ colorScheme: 'light' })
    if (svaga.length) throw new Error(svaga.join(', '))
  })

  // --- Mobil ---------------------------------------------------------
  const mobil = await e2e.nySida(browser, { viewport: { width: 390, height: 844 } })
  const m = mobil.page
  m.setDefaultTimeout(8000)
  await prova('mobil: födelsedagar, person och kopiera utan sidspill och med stora tryckytor', async () => {
    await m.goto(`${server.bas}/kontakter`, { waitUntil: 'networkidle' })
    await m.click('.nav-val[data-typ="fodelsedagar"]')
    await m.waitForSelector(`.katalog-rad[data-id="${räv.id}"]`)
    const spillLista = await m.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    await m.click(`.katalog-rad[data-id="${räv.id}"]`)
    await m.waitForSelector('.detalj-kopiera')
    await e2e.taSkarmbild(m, 'e2e-kontakter-mobil-person')
    const mått = await m.evaluate(() => ({
      spill: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      små: [...document.querySelectorAll('.detalj-kopiera')]
        .map((knapp) => knapp.getBoundingClientRect())
        .filter((yta) => yta.width < 44 || yta.height < 44).length,
    }))
    if (spillLista || mått.spill || mått.små) throw new Error(JSON.stringify({ spillLista, ...mått }))
  })

  await prova('mobil: webbläsarens bakåtknapp går från personen till listan', async () => {
    await m.goBack()
    await m.waitForSelector('.katalog-rad')
    await m.waitForSelector('.katalog-rad.vald', { state: 'detached' })
    return new URL(m.url()).pathname === '/kontakter' &&
      await m.locator('.nav-val[data-typ="fodelsedagar"]').isVisible()
  })

  await prova('mobil: tillbakaknappen i skalet lämnar ingen extra post i historiken', async () => {
    await m.click(`.katalog-rad[data-id="${räv.id}"]`)
    await m.waitForSelector('.detalj-namn')
    await m.click('#mobil-bak')
    await m.waitForSelector('.katalog-rad.vald', { state: 'detached' })
    return !new URL(m.url()).searchParams.has('person')
  })
}

async function kontaktkort(page, bas, suffix) {
  const namn = 'Åsa 🦊 Öst ' + suffix
  const skapa = async (epost, extra) => (await (await page.request.post(bas + '/api/kontakter', {
    data: { namn, epost, ...extra },
  })).json()).kontakt
  const a = await skapa('a' + suffix + '@example.org', { anteckning: 'Första raden', grupp: 'Vänner' })
  const b = await skapa('b' + suffix + '@example.org', { anteckning: 'Andra raden', grupp: 'Arbete' })
  await page.goto(bas + '/kontakter')
  await page.click('[data-typ="dubbletter"]')
  await page.waitForSelector('.katalog-rad[data-id="' + a.id + '"]')
  await page.waitForSelector('.katalog-rad[data-id="' + b.id + '"]')
  if (await page.locator('.katalog-rad:has-text("Nora Nilsson")').count()) throw Error('Ensam kontakt bland dubbletter')
  await page.click('.katalog-rad[data-id="' + a.id + '"]')
  await page.click('.detalj-knappar button:has-text("Redigera")')
  await page.fill('#person-etiketter', 'Övrigt\nKund' + suffix)
  await page.click('#person-spara')
  await page.waitForSelector('.detalj-varde:has-text("Kund' + suffix + '")')
  await page.click('.detalj-knappar button:has-text("Slå ihop")')
  await page.waitForSelector('#sla-ihop:enabled')
  const preview = await page.textContent('#resultat')
  if (![b.epost, 'Första raden', 'Andra raden', 'Arbete'].every(v => preview.includes(v))) throw Error('Ofullständig jämförelse')
  if (await page.evaluate(() => ['#sammanfoga', '#katalog-detalj'].some(id => {
    const nod = document.querySelector(id)
    return nod.scrollWidth > nod.clientWidth + 1
  }))) throw Error('Sidspill i jämförelsen')
  await page.click('#sla-ihop')
  await page.waitForSelector('.katalog-detalj .detalj-varde:has-text("Andra raden")')
  await page.evaluate(() => { window.print = () => { window.utskrivet = document.querySelector('#utskrift').textContent } })
  await page.click('.detalj-knappar button:has-text("Skriv ut")')
  if (!(await page.evaluate(() => window.utskrivet)).includes(a.epost)) throw Error('Fel kontakt i utskriften')
  await page.goto(bas + '/kontakter')
  await page.evaluate(() => { window.print = () => {} })
  await page.click('#grupp-filter button:has-text("Kund' + suffix + '")')
  await page.waitForFunction(() => document.querySelectorAll('.katalog-rad').length === 1)
  await page.click('#skriv-lista')
  await page.waitForSelector('#utskrift article', { state: 'attached' })
  await page.emulateMedia({ media: 'print' })
  if (!await page.isVisible('#utskrift') || await page.isVisible('.kontakter-ram')) throw Error('Fel utskriftsvy')
  await page.emulateMedia({ media: 'screen' })
  await page.click('[data-typ="papperskorg"]')
  await page.click('.katalog-rad[data-id="' + b.id + '"]')
  await page.click('.detalj-knappar button:has-text("Återställ")')
  await page.waitForSelector('.katalog-rad[data-id="' + b.id + '"]', { state: 'detached' })
  const svar = await page.request.get(bas + '/api/kontakter/' + b.id)
  if (svar.status() !== 200) throw Error('Kortet saknas efter återställning')
}

async function main() {
  const dataDir = await skapaDataKatalog('ting-e2e-kontakter-')
  const browser = await skapaWebbläsare()
  const server = await startaServer(dataDir)
  const { page } = await e2e.nySida(browser)
  try {
    await page.goto(`${server.bas}/kontakter`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.katalog-rad')
    e2e.kolla(
      'katalogen listar användarna',
      (await page.locator('.katalog-rad').count()) === 2,
    )
    await e2e.taSkarmbild(page, 'e2e-kontakter')

    await page.click('.nav-val[data-typ="kontakt"]')
    await page.waitForSelector('.tillstand-tomt')
    e2e.kolla('kontaktfliken är tom från början', true)

    await page.click('#ny-kontakt')
    await page.waitForSelector('#person-dialog[open]')
    await page.fill('#person-namn', 'Lars Holm')
    await page.fill('#person-epost', 'lars@example.com')
    await page.fill('#person-telefon', '070-123 45 67')
    await page.fill('#person-titel', 'Inköpschef')
    await page.fill('#person-foretag', 'Exempel AB')
    await page.click('#person-spara')
    await page.waitForSelector('.katalog-rad:has-text("Lars Holm")')
    e2e.kolla(
      'kontakten skapas och syns i listan',
      (await page.textContent('.detalj-namn')) === 'Lars Holm',
    )

    const rad = page.locator('.katalog-rad', { hasText: 'Lars Holm' })
    await rad.click()
    await page.click('.detalj-knappar button:has-text("Redigera")')
    await page.waitForSelector('#person-dialog[open]')
    await page.fill('#person-titel', 'VD')
    await page.click('#person-spara')
    await page.waitForFunction(() =>
      document.querySelector('.detalj-undertitel')?.textContent?.includes('VD'))
    e2e.kolla('kontakten kan redigeras', true)

    await page.fill('#sok', 'lars')
    await page.waitForFunction(() =>
      document.querySelectorAll('.katalog-rad').length === 1)
    e2e.kolla(
      'sökningen filtrerar katalogen',
      (await page.locator('.katalog-rad').count()) === 1,
    )

    await page.click('.detalj-knappar button:has-text("Redigera")')
    await page.waitForSelector('#person-dialog[open]')
    await page.click('#person-ta-bort')
    await page.waitForSelector('#bekraftelsedialog[open]')
    await page.click('#bekraftelsedialog button[value="ok"]')
    await page.waitForSelector('.tillstand-tomt')
    e2e.kolla('kontakten kan tas bort', true)

    // Personväljaren testas direkt i sidan eftersom den återanvänds av flera
    // appar som ännu inte är byggda.
    await page.fill('#sok', '')
    await page.evaluate(async () => {
      const { skapaPersonvaljare } = await import('/kontor/personvaljare.js')
      const ruta = document.createElement('div')
      ruta.id = 'test-personvaljare'
      document.body.append(ruta)
      skapaPersonvaljare({
        element: ruta,
        flera: true,
        platshållare: 'Sök',
      })
    })
    await page.fill('#test-personvaljare input', 'hugo')
    await page.waitForSelector('.personvaljare-rad')
    await page.click('.personvaljare-rad')
    e2e.kolla(
      'personväljaren lägger till en person som chip',
      (await page.locator('.personchip').count()) === 1,
    )

    await prova('en inskriven adress och samma person från katalogen ger bara ett chip', async () => {
      await page.goto(server.bas + '/mail')
      await page.click('#skriv-knapp')
      const fält = page.locator('#skriv-till input')
      await fält.fill('test-hugo@example.org')
      await fält.press('Enter')
      await fält.fill('hugo')
      await page.locator('#skriv-till .personvaljare-rad', { hasText: 'test-hugo@example.org' }).click()
      return await page.locator('#skriv-till .personchip').count() === 1
    })
    await genomgång(browser, server)
    for (const width of [390, 1280]) {
      await prova(`etiketter, sammanslagning, utskrift och papperskorg vid ${width} px`, async () => {
        await page.setViewportSize({ width, height: 844 })
        page.setDefaultTimeout(5000)
        await kontaktkort(page, server.bas, String(width))
      })
      await prova('vCard med foto, delord och grupputskick vid ' + width + ' px', async () => {
        await page.goto(server.bas + '/kontakter')
        const grupp = 'Skärgård' + width
        const kort = ['BEGIN:VCARD', 'VERSION:3.0', 'FN:Äppelgren ' + width,
          'EMAIL:apple' + width + '@example.org', 'CATEGORIES:' + grupp,
          'PHOTO;ENCODING=b;TYPE=PNG:iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
          'END:VCARD', 'BEGIN:VCARD', 'FN:Öst', 'CATEGORIES:Hem,' + grupp, 'EMAIL:ost' + width + '@example.org',
          'END:VCARD', 'BEGIN:VCARD', 'FN:Telefon', 'CATEGORIES:' + grupp, 'END:VCARD'].join('\r\n')
        await page.setInputFiles('#importfil', { name: 'grupp.vcf', mimeType: 'text/vcard', buffer: Buffer.from(kort) })
        await page.click('#import-bekrafta')
        await page.click('#grupp-filter button:has-text("' + grupp + '")')
        await page.fill('#sok', 'pelgr')
        await page.waitForFunction(() => document.querySelectorAll('.katalog-rad').length === 1)
        await page.click('.katalog-rad:has-text("Äppelgren")')
        await page.waitForSelector('.avatar-stor img')
        if (width === 390) await page.click('#mobil-bak')
        await page.click('#mejla-grupp')
        await page.waitForSelector('#bekraftelsedialog[open]')
        if (!(await page.textContent('#bekraftelsedialog')).includes('1 utan e-post')) return false
        await page.click('#bekraftelsedialog button[value="ok"]')
        await page.waitForSelector('#skriv-till .personchip')
        return (await page.locator('#skriv-till .personchip').count()) === 2
      })
      await prova(`organisation och avdelning i Mail vid ${width} px`, async () => {
        const foretag = 'Ön AB ' + width
        const avdelning = 'Frö 🌱 ' + width
        const namn = 'Åsa ' + width
        const skapa = async data => (await (await page.request.post(server.bas + '/api/kontakter', {
          data: { foretag, avdelning, ...data },
        })).json()).kontakt
        const chef = await skapa({ namn: 'Chef', epost: 'chef' + width + '@example.org' })
        await skapa({ namn: 'Utan adress' })
        await skapa({ namn: 'Annat bolag', foretag: 'Annat', epost: 'annan' + width + '@example.org' })
        await page.emulateMedia({ colorScheme: width === 390 ? 'dark' : 'light' })
        await page.goto(server.bas + '/kontakter')
        await page.click('#ny-kontakt')
        await page.fill('#person-namn', namn)
        await page.fill('#person-epost', 'asa' + width + '@example.org')
        await page.fill('#person-foretag', foretag)
        await page.fill('#person-avdelning', avdelning)
        await page.selectOption('#person-chef', chef.id)
        await page.click('#person-spara')
        await page.getByRole('button', { name: 'Visa organisation' }).click()
        const länk = page.locator('#organisation li li a', { hasText: namn })
        await länk.waitFor()
        for (const tema of TEMAN) {
          await page.evaluate(id => window.valjTema(id), tema)
          if (!await länk.isVisible() || await page.locator('#organisation').evaluate(d => d.scrollWidth > d.clientWidth)) return false
        }
        await länk.press('Enter')
        await page.locator('.detalj-namn', { hasText: namn }).waitFor()
        await page.goto(server.bas + '/mail')
        await page.click('#skriv-knapp')
        const fält = page.locator('#skriv-till input')
        await fält.fill(avdelning)
        await page.locator('#skriv-till .personvaljare-rad', { hasText: 'Hela avdelningen' }).waitFor()
        await fält.press('ArrowDown')
        await fält.press('Enter')
        const valda = await page.locator('#skriv-till .personchip-namn').allTextContents()
        return valda.length === 2 && valda.includes(namn) && valda.includes('Chef') &&
          (await page.textContent('#skriv-till [role=status]')).includes('1 utan e-post')
      })
      await prova(`kontakt utan e-post i Kontakter, Kalender och Mail vid ${width} px`, async () => {
        const namn = 'Åsa Ö ☎ ' + width
        await page.emulateMedia({ colorScheme: width === 390 ? 'dark' : 'light' })
        await page.evaluate(tema => localStorage.setItem('ting-tema', tema), width === 390 ? 'svartvit' : 'candy')
        await page.goto(server.bas + '/kontakter')
        await page.click('#ny-kontakt')
        await page.fill('#person-namn', namn)
        await page.fill('#person-telefon', '070-123')
        await page.fill('#person-epost', 'test-hugo@example.org')
        await medVäntatSvar([409], async () => {
          await page.click('#person-spara')
          await page.waitForSelector('#person-epost[aria-invalid=true][aria-describedby="person-fel"]:focus')
        })
        await page.fill('#person-epost', '')
        await page.click('#person-spara')
        await page.locator('.detalj-namn', { hasText: namn }).waitFor()
        if (await page.locator('.detalj-knappar a[href^="/mail"]').count()) return false

        await page.goto(server.bas + '/kalender')
        await page.click('#ny-handelse')
        await page.fill('#handelse-titel', namn)
        await page.fill('#handelse-deltagare input', namn)
        await page.waitForSelector('.personvaljare-rad')
        await page.press('#handelse-deltagare input', 'Enter')
        const sparat = page.waitForResponse(r => r.url().endsWith('/api/kalender') && r.request().method() === 'POST')
        await page.click('#handelse-spara')
        const { handelse } = await (await sparat).json()
        if (handelse.deltagare[0]?.namn !== namn) return false

        await page.goto(server.bas + '/mail')
        await page.click('#skriv-knapp')
        await page.click('#skriv-skicka')
        await page.waitForSelector('#skriv-till input:focus[aria-invalid=true][aria-errormessage="skriv-fel"]')
        for (const rot of ['#skriv-till', '#skriv-kopia']) {
          await page.fill(rot + ' input', namn)
          await page.waitForSelector(rot + ' [aria-disabled="true"]')
          await page.press(rot + ' input', 'Enter')
          if (await page.locator(rot + ' .personchip').count()) return false
          if (!(await page.textContent(rot + ' [role=status]')).includes('saknar e-postadress')) return false
          await page.fill(rot + ' input', 'ny@example.org')
          await page.press(rot + ' input', 'Enter')
          await page.waitForSelector(rot + ' .personchip')
        }
      })
    }

    e2e.kolla(
      'inga sidfel i katalogen',
      e2e.sidfel.length === 0,
      e2e.sidfel.join(' | '),
    )
  } finally {
    await e2e.stäng(browser, server, dataDir)
  }
  e2e.sammanfatta()
}

main().catch((fel) => {
  console.error(fel)
  process.exitCode = 1
})
