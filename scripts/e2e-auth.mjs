// E2E för den riktiga inloggningsgrinden: omdirigering, fel lösenord,
// inloggning, djup länk, skal och utloggning. Ingen testbypass används här.
//
// Här provas också de tre nya vägarna in, i en riktig webbläsare:
//   * passkey, med en virtuell autentiserare via CDP (WebAuthn-domänen) —
//     webbläsaren gör alltså hela WebAuthn-anropet på riktigt,
//   * frågan till telefonen, mot en egen pushmottagare på maskinen,
//   * koden i sms, mot en egen låtsasleverantör på maskinen.
// Ingenting går ut på nätet.

import { createServer } from 'node:http'
import {
  skapaDataKatalog,
  skapaE2E,
  skapaWebbläsare,
  startaServer,
} from './e2e/hjalp.mjs'

const e2e = skapaE2E()

// Tar emot det krypterade pushmeddelandet. Innehållet behöver inte läsas här
// — det provas i tests/auth-api/godkannande.test.mjs — men mottagaren måste
// svara, annars räknas enheten som onåbar.
function startaLyssnare(påPost) {
  const server = createServer((req, res) => {
    const bitar = []
    req.on('data', (bit) => bitar.push(bit))
    req.on('end', () => {
      påPost({ stig: req.url, kropp: Buffer.concat(bitar) })
      res.writeHead(201).end()
    })
  })
  return new Promise((klar) => {
    server.listen(0, '127.0.0.1', () => klar({
      server,
      bas: `http://127.0.0.1:${server.address().port}`,
      stäng: () => new Promise((k) => server.close(k)),
    }))
  })
}

async function main() {
  const dataDir = await skapaDataKatalog('ting-e2e-auth-')
  const browser = await skapaWebbläsare()
  const pushar = []
  const smsar = []
  const push = await startaLyssnare((post) => pushar.push(post))
  const sms = await startaLyssnare((post) => {
    try {
      smsar.push(JSON.parse(post.kropp.toString('utf8')))
    } catch {
      smsar.push(null)
    }
  })
  const server = await startaServer(dataDir, {
    inloggning: 'riktig',
    miljö: { TING_SMS_URL: `${sms.bas}/sms`, TING_SMS_FRAN: 'ting' },
  })
  const { page } = await e2e.nySida(browser)
  try {
    await page.goto(`${server.bas}/`, { waitUntil: 'networkidle' })
    await page.waitForURL(/\/inloggning/)
    e2e.kolla(
      'anonyma skickas till inloggningen',
      new URL(page.url()).pathname === '/inloggning' &&
        new URL(page.url()).searchParams.get('nasta') === '/',
    )
    e2e.kolla(
      'inloggningsformuläret syns',
      await page.locator('#inloggningsform').isVisible(),
    )
    // På en IP-adress vägrar webbläsaren passkeys, så vägen ska inte
    // erbjudas där. Samma sida på localhost provas längre ner.
    e2e.kolla(
      'passkey erbjuds inte på en adress där den inte går, men sms gör det',
      await page.isHidden('#passkeyKnapp') &&
        await page.locator('#smsKnapp').isVisible() &&
        await page.isHidden('#godkannKnapp'),
    )

    await page.setViewportSize({ width: 390, height: 844 })
    e2e.kolla('telefonens båda inloggningsval har egna förklaringar',
      await page.evaluate(() => ['lankKnapp', 'inloggningsknapp'].every(id => {
        const knapp = document.getElementById(id)
        const hjälp = document.getElementById(knapp.getAttribute('aria-describedby'))
        return hjälp?.innerText.includes(id === 'lankKnapp' ? 'länken' : 'lösenord') &&
          knapp.getBoundingClientRect().height >= 44
      })))
    await page.fill('#epost', 'åäö🙂')
    await page.press('#epost', 'Enter')
    e2e.kolla('adressfelet hör till e-postfältet och visar rätt format',
      await page.locator('#epost:focus[aria-invalid="true"][aria-describedby="inloggningsfel"]').count() &&
      (await page.textContent('#inloggningsfel')).includes('namn@exempel.se'))

    // Simulera begränsad leverans utan att skicka mejl.
    const begäran = '**/api/autentisering/lank/begar'
    await page.route(begäran, (rutt) => rutt.fulfill({ json: { utanforDoman: true, fangas: true } }))
    await page.fill('#epost', 'a'.repeat(60) + '@example.org')
    e2e.kolla('tidigare adressfel försvinner när adressen ändras',
      await page.isHidden('#inloggningsfel') && !(await page.getAttribute('#epost', 'aria-invalid')))
    await page.press('#epost', 'Enter')
    await page.waitForSelector('#lankSkickad')
    e2e.kolla('bekräftelsen får fokus och lovar inte leverans till en spärrad domän',
      await page.locator('#lankSkickad h2:focus').count() &&
      !(await page.innerText('main')).includes('Mejlet är på väg') &&
      (await page.innerText('#lankExtra')).includes('bara'))
    e2e.kolla('lång adress ryms på mobil', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await page.click('#lankByt')
    await page.unroute(begäran)
    await page.fill('#epost', 'test-hugo@example.org')
    await page.press('#losenord', 'Enter')
    e2e.kolla('saknat lösenord markeras vid fältet',
      await page.locator('#losenord:focus[aria-invalid="true"][aria-describedby="inloggningsfel"]').count())
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.fill('#losenord', 'fel-lösenord')
    await page.click('#inloggningsknapp')
    await page.waitForSelector('#inloggningsfel:not([hidden])')
    e2e.kolla(
      'fel lösenord ger ett tydligt fel',
      (await page.textContent('#inloggningsfel')).includes('Fel e-post eller lösenord'),
    )

    await page.fill('#losenord', 'test1234')
    await page.click('#inloggningsknapp')
    await page.waitForURL((url) => url.pathname === '/')
    await page.waitForSelector('#ting-skal .skal-avatar')
    e2e.kolla(
      'rätt lösenord öppnar arbetsytan',
      (await page.textContent('#ting-skal .skal-avatar')).trim().length > 0,
    )

    await page.click('#ting-skal .skal-appar')
    await page.waitForSelector('#ting-skal .skal-panel:not([hidden])')
    e2e.kolla(
      'appväxlaren visar apparna',
      (await page.locator('#ting-skal .skal-app').count()) >= 4,
    )

    const nySida = await e2e.nySida(browser)
    await nySida.page.goto(`${server.bas}/drive`, { waitUntil: 'networkidle' })
    await nySida.page.waitForURL(/\/inloggning/)
    e2e.kolla(
      'djup länk sparas som nasta',
      new URL(nySida.page.url()).searchParams.get('nasta') === '/drive',
    )
    await nySida.page.fill('#epost', 'test-anna@example.org')
    await nySida.page.fill('#losenord', 'test1234')
    await nySida.page.click('#inloggningsknapp')
    await nySida.page.waitForURL((url) => url.pathname === '/drive')
    e2e.kolla('djup länk öppnas efter inloggning', true)

    await page.click('#ting-skal .skal-avatar')
    await page.waitForSelector('#ting-skal .skal-konto:not([hidden])')
    await page.click('#ting-skal .skal-ut')
    await page.waitForURL(/\/inloggning/)
    const status = await page.evaluate(async () => {
      const svar = await fetch('/api/autentisering/jag')
      return svar.status
    })
    e2e.kolla('utloggning avslutar sessionen', status === 401, `status ${status}`)

    // ——— passkey, frågan till telefonen och sms ————————————————
    //
    // Allt detta kräver att webbläsaren är på https eller localhost, så den
    // här delen går mot localhost i stället för mot IP-adressen.
    const lokalBas = server.bas.replace('127.0.0.1', 'localhost')
    const passkeyFlik = await e2e.nySida(browser)
    const cdp = await passkeyFlik.kontext.newCDPSession(passkeyFlik.page)
    await cdp.send('WebAuthn.enable')
    await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: {
        protocol: 'ctap2',
        transport: 'internal',
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    })
    const pk = passkeyFlik.page

    await pk.goto(`${lokalBas}/inloggning`, { waitUntil: 'networkidle' })
    e2e.kolla('passkey-knappen syns i en webbläsare som klarar det',
      await pk.locator('#passkeyKnapp').isVisible() &&
      (await pk.textContent('#passkeyhjalp')).includes('Fingeravtryck'))

    await pk.fill('#epost', 'test-hugo@example.org')
    await pk.fill('#losenord', 'test1234')
    await pk.click('#inloggningsknapp')
    await pk.waitForURL((url) => url.pathname === '/')

    await pk.click('#ting-skal .skal-avatar')
    await pk.waitForSelector('#ting-skal .skal-konto:not([hidden])')
    e2e.kolla('kontomenyn leder till säkerhetssidan',
      await pk.locator('#ting-skal .skal-konto a[href="/sakerhet.html"]').count() === 1)
    await pk.click('#ting-skal .skal-konto a[href="/sakerhet.html"]')
    await pk.waitForURL(/\/sakerhet\.html/)
    await pk.waitForSelector('#passkeyTom:not([hidden])')
    e2e.kolla('säkerhetssidan börjar utan passkeys',
      await pk.isHidden('#passkeyVarning') && !(await pk.locator('#passkeyLista li').count()))

    // Webbläsaren gör ett riktigt navigator.credentials.create() mot den
    // virtuella autentiseraren, och servern verifierar CBOR och signatur.
    await pk.click('#passkeyNy')
    await pk.waitForSelector('#fragadialog[open]')
    await pk.fill('#fraga-falt', 'Provtelefonen')
    await pk.click('#fragadialog .fraga-ok')
    await pk.waitForSelector('#passkeyLista li')
    e2e.kolla('en passkey registreras från säkerhetssidan',
      (await pk.textContent('#passkeyLista li .sakerhet-post-namn')) === 'Provtelefonen' &&
      (await pk.textContent('#passkeyLista li .sakerhet-post-detalj')).includes('aldrig använd än'))

    // Logga ut helt och logga in igen med bara passkeyn.
    await pk.evaluate(() => fetch('/api/autentisering/logga-ut', { method: 'POST' }))
    await pk.goto(`${lokalBas}/inloggning`, { waitUntil: 'networkidle' })
    await pk.click('#passkeyKnapp')
    await pk.waitForURL((url) => url.pathname === '/', { timeout: 15_000 })
    await pk.waitForSelector('#ting-skal .skal-avatar')
    e2e.kolla('passkeyn loggar in utan lösenord',
      (await pk.evaluate(async () => (await (await fetch('/api/autentisering/jag')).json()).anvandare.epost)) ===
        'test-hugo@example.org')

    await pk.goto(`${lokalBas}/sakerhet.html`, { waitUntil: 'networkidle' })
    await pk.waitForSelector('#passkeyLista li')
    e2e.kolla('senast använd fylls i efter inloggningen',
      (await pk.textContent('#passkeyLista li .sakerhet-post-detalj')).includes('senast använd'))

    // Frågan till telefonen. Enheten registreras mot den egna mottagaren.
    pushar.length = 0
    const registrerad = await pk.evaluate(async (endpoint) => {
      const nyckel = await (await fetch('/api/autentisering/push/nyckel')).json()
      // En riktig P-256-nyckel, som webbläsarens egen prenumeration har —
      // annars går meddelandet inte att kryptera och enheten räknas som
      // onåbar. Själva krypteringen provas mot RFC 8291:s eget exempel i
      // tests/auth-api/krypto.test.mjs.
      const par = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])
      const p256dh = new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey))
      const auth = crypto.getRandomValues(new Uint8Array(16))
      const bas64 = (b) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
      const svar = await fetch('/api/autentisering/push/registrera', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ endpoint, p256dh: bas64(p256dh), auth: bas64(auth), namn: 'Provenheten' }),
      })
      return { status: svar.status, nyckelLängd: nyckel.nyckel.length }
    }, `${push.bas}/push/prov`)
    e2e.kolla('en enhet registreras för frågan', registrerad.status === 201 && registrerad.nyckelLängd > 80)

    await pk.reload({ waitUntil: 'networkidle' })
    await pk.waitForSelector('#enhetLista li')
    e2e.kolla('enheten syns i listan',
      (await pk.textContent('#enhetLista li .sakerhet-post-namn')) === 'Provenheten')

    // En andra flik loggar in någon annanstans och frågar telefonen.
    const annan = await e2e.nySida(browser)
    await annan.page.goto(`${lokalBas}/inloggning`, { waitUntil: 'networkidle' })
    await annan.page.waitForSelector('#godkannKnapp:not([hidden])')
    e2e.kolla('vägen erbjuds när en enhet finns',
      await annan.page.locator('#godkannKnapp').isVisible())
    await annan.page.fill('#epost', 'test-hugo@example.org')
    await annan.page.click('#godkannKnapp')
    await annan.page.waitForSelector('#godkannVantar:not([hidden])')
    const kod = (await annan.page.textContent('#godkannKod')).trim()
    e2e.kolla('den som loggar in får fyra siffror att jämföra med',
      /^\d{4}$/.test(kod) && pushar.length === 1,
      `kod ${kod}, ${pushar.length} push`)

    await pk.reload({ waitUntil: 'networkidle' })
    await pk.waitForSelector('#fragor:not([hidden])')
    const frågetext = await pk.innerText('#fragorLista')
    e2e.kolla('telefonen ser var ifrån, vilken webbläsare, när och samma siffror',
      frågetext.includes(kod) &&
      frågetext.includes('den här datorn') &&
      /Chrome/.test(frågetext) &&
      frågetext.includes('Logga in på ting nu?'),
      frågetext.replace(/\n/g, ' | '))

    await pk.click('#fragorLista [data-godkann]')
    await annan.page.waitForURL((url) => url.pathname === '/', { timeout: 15_000 })
    e2e.kolla('godkännandet släpper in den andra fliken',
      (await annan.page.evaluate(async () => (await (await fetch('/api/autentisering/jag')).json()).anvandare.epost)) ===
        'test-hugo@example.org')

    // Ett nekande ska spärra försöket.
    const tredje = await e2e.nySida(browser)
    await tredje.page.goto(`${lokalBas}/inloggning`, { waitUntil: 'networkidle' })
    await tredje.page.fill('#epost', 'test-hugo@example.org')
    await tredje.page.waitForSelector('#godkannKnapp:not([hidden])')
    await tredje.page.click('#godkannKnapp')
    await tredje.page.waitForSelector('#godkannVantar:not([hidden])')
    await pk.reload({ waitUntil: 'networkidle' })
    await pk.waitForSelector('#fragorLista [data-neka]')
    await pk.click('#fragorLista [data-neka]')
    await tredje.page.waitForSelector('#godkannFel:not([hidden])', { timeout: 15_000 })
    e2e.kolla('ett nekande spärrar inloggningen',
      (await tredje.page.textContent('#godkannFel')).includes('nekades') &&
      new URL(tredje.page.url()).pathname === '/inloggning')

    // Koden i sms, mot den egna låtsasleverantören.
    smsar.length = 0
    await pk.goto(`${lokalBas}/sakerhet.html`, { waitUntil: 'networkidle' })
    await pk.waitForSelector('#smsDel:not([hidden])')
    e2e.kolla('sms-delen syns när en leverantör är inställd',
      await pk.locator('#smsFormular').isVisible())
    await pk.fill('#smsNummer', '+46701234567')
    await pk.click('#smsBegar')
    await pk.waitForSelector('#smsKodSteg:not([hidden])')
    const kodISms = /\b(\d{6})\b/.exec(smsar.at(-1)?.text ?? '')?.[1]
    e2e.kolla('ett sms går ut till rätt nummer',
      smsar.length === 1 && smsar[0].till === '+46701234567' && Boolean(kodISms),
      JSON.stringify(smsar.map((s) => s?.till)))
    const felFöre = e2e.sidfel.length
    await pk.fill('#smsKod', '000000')
    await pk.click('#smsBekrafta')
    await pk.waitForSelector('#besked:not([hidden])')
    e2e.kolla('fel kod godtas inte',
      (await pk.textContent('#besked')).includes('kod') && await pk.isHidden('#smsNu'))
    // Den medvetet felaktiga koden ger ett 400 i webbläsarens konsol, och
    // inget annat. Räkna det här i stället för att släppa igenom alla 400.
    const medvetet = e2e.sidfel.slice(felFöre)
    e2e.kolla('den felaktiga koden ger bara ett 400 i konsolen',
      medvetet.length === 1 && /status of 400/.test(medvetet[0]),
      medvetet.join(' | '))
    e2e.sidfel.length = felFöre
    await pk.fill('#smsKod', kodISms)
    await pk.click('#smsBekrafta')
    await pk.waitForSelector('#smsNu:not([hidden])')
    e2e.kolla('numret visas bara maskerat efteråt',
      (await pk.textContent('#smsNu')).includes('4567') &&
      !(await pk.innerText('main')).includes('+46701234567'))

    smsar.length = 0
    const fjärde = await e2e.nySida(browser)
    await fjärde.page.goto(`${lokalBas}/inloggning`, { waitUntil: 'networkidle' })
    await fjärde.page.waitForSelector('#smsKnapp:not([hidden])')
    await fjärde.page.fill('#epost', 'test-hugo@example.org')
    await fjärde.page.click('#smsKnapp')
    await fjärde.page.waitForSelector('#smsSteg:not([hidden])')
    e2e.kolla('inloggningen med sms visar bara de fyra sista siffrorna',
      (await fjärde.page.textContent('#smsAdress')).includes('4567') &&
      !(await fjärde.page.innerText('main')).includes('+46701234567'))
    await fjärde.page.fill('#smsKod', /\b(\d{6})\b/.exec(smsar.at(-1)?.text ?? '')?.[1] ?? '')
    await fjärde.page.click('#smsSkicka')
    await fjärde.page.waitForURL((url) => url.pathname === '/', { timeout: 15_000 })
    e2e.kolla('koden i sms loggar in', true)

    // Passkeyn går att ta bort igen.
    await pk.goto(`${lokalBas}/sakerhet.html`, { waitUntil: 'networkidle' })
    await pk.waitForSelector('#passkeyLista li')
    await pk.click('#passkeyLista li .knapp-neka')
    await pk.waitForSelector('#bekraftelsedialog[open]')
    await pk.click('#bekraftelsedialog .bekraftelse-ok')
    await pk.waitForSelector('#passkeyTom:not([hidden])')
    e2e.kolla('passkeyn går att ta bort', !(await pk.locator('#passkeyLista li').count()))

    const oväntade = e2e.sidfel.filter((text) => !/status of 401/.test(text))
    e2e.kolla(
      'inga oväntade sidfel i inloggningsflödet',
      oväntade.length === 0,
      oväntade.join(' | '),
    )
  } finally {
    await e2e.stäng(browser, server, dataDir)
    await push.stäng()
    await sms.stäng()
  }
  e2e.sammanfatta()
}

main().catch((fel) => {
  console.error(fel)
  process.exitCode = 1
})
