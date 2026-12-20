// Vem som får se vad i ett mötesrum: väntrum, väntlista, chatthistorik och
// återanslutning. Körs direkt mot server/moten.mjs med låtsasströmmar.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  aktivaDeltagare,
  anslutRum,
  kopplaBort,
  lämnaRum,
  nekaTillträde,
  publiktRum,
  skapaRum,
  sparaRum,
  signalera,
  uppdateraMedia,
  skapaOmröstning,
  avslutaOmröstning,
  rösta,
  skickaChatt,
  släppIn,
  sättVärdfrist,
} from '../../server/moten.mjs'

function ström() {
  const händelser = []
  return {
    händelser,
    destroyed: false,
    write(text) {
      const träff = /^event: (.+)\ndata: (.*)\n\n$/s.exec(text)
      if (träff) händelser.push({ event: träff[1], data: JSON.parse(träff[2]) })
    },
    end() {
      this.avslutad = true
    },
    av(event) {
      return händelser.filter((post) => post.event === event)
    },
  }
}

async function rumMed(t, värd = 'hugo') {
  const mapp = await mkdtemp(join(tmpdir(), 'ting-atkomst-'))
  const { id } = await skapaRum(mapp, { skapadAv: värd, namn: 'Styrelsen' })
  const anslutna = []
  t.after(async () => {
    for (const klientId of anslutna) kopplaBort(id, klientId)
    await rm(mapp, { recursive: true, force: true })
  })
  async function anslut(klientId, konto) {
    const svar = ström()
    anslutna.push(klientId)
    await anslutRum(mapp, id, { klientId, anvandare: { id: konto, namn: konto }, svar })
    return svar
  }
  return { mapp, id, anslut }
}

const närvarande = (id) => aktivaDeltagare(id).map((post) => post.id)

test('väntlistan skickas bara till värden', async (t) => {
  const { id, anslut } = await rumMed(t)
  const anna = await anslut('anna-1', 'anna') // före värden: går rakt in
  const hugo = await anslut('hugo-1', 'hugo')
  await anslut('erik-1', 'erik')
  assert.deepEqual(närvarande(id), ['anna-1', 'hugo-1'])
  assert.equal(hugo.av('vantande').at(-1).data.vantande.length, 1)
  assert.equal(anna.av('vantande').length, 0, 'en vanlig deltagare ska inte få väntlistan')
})

test('den som släpps in får chatthistoriken och rummets namn', async (t) => {
  const { mapp, id, anslut } = await rumMed(t)
  await anslut('hugo-1', 'hugo')
  await skickaChatt(mapp, id, { fran: 'hugo-1', text: 'Dagordningen ligger i Drive' })
  const anna = await anslut('anna-1', 'anna')
  assert.equal(anna.av('vantar').length, 1)
  assert.equal(anna.av('valkommen').length, 0)
  await släppIn(mapp, id, { fran: 'hugo-1', till: 'anna-1' })
  const insläppt = anna.av('insläppt')[0].data
  assert.equal(insläppt.chatt?.[0]?.text, 'Dagordningen ligger i Drive')
  assert.equal(insläppt.rum?.namn, 'Styrelsen')
})

test('den som väntar får ingen chatt och kan inte släppa in sig själv', async (t) => {
  const { mapp, id, anslut } = await rumMed(t)
  await anslut('hugo-1', 'hugo')
  const anna = await anslut('anna-1', 'anna')
  await skickaChatt(mapp, id, { fran: 'hugo-1', text: 'Hemligt' })
  assert.equal(anna.av('chatt').length, 0)
  await assert.rejects(släppIn(mapp, id, { fran: 'anna-1', till: 'anna-1' }), { status: 410 })
  await assert.rejects(skickaChatt(mapp, id, { fran: 'anna-1', text: 'Hej' }), { status: 410 })
  await anslut('erik-1', 'erik')
  await assert.rejects(nekaTillträde(mapp, id, { fran: 'anna-1', till: 'erik-1' }), { status: 410 })
})

test('rummets publika uppgifter innehåller inte chatten', async (t) => {
  const { mapp, id, anslut } = await rumMed(t)
  await anslut('hugo-1', 'hugo')
  await skickaChatt(mapp, id, { fran: 'hugo-1', text: 'Hemligt' })
  const { lasRum } = await import('../../server/moten.mjs')
  const publikt = publiktRum(await lasRum(mapp, id))
  assert.equal(publikt.namn, 'Styrelsen')
  assert.equal(publikt.skapadAv, 'hugo')
  assert.equal('chatt' in publikt, false)
  assert.equal(JSON.stringify(publikt).includes('Hemligt'), false)
})

test('en insläppt deltagare som återansluter hamnar inte i väntrummet igen', async (t) => {
  const { mapp, id, anslut } = await rumMed(t)
  await anslut('hugo-1', 'hugo')
  await anslut('anna-1', 'anna')
  await släppIn(mapp, id, { fran: 'hugo-1', till: 'anna-1' })
  // Händelseströmmen bryts och webbläsaren ansluter igen med samma id.
  const igen = await anslut('anna-1', 'anna')
  assert.equal(igen.av('vantar').length, 0)
  assert.equal(igen.av('valkommen').length, 1)
  // Omladdning ger ett nytt klient-id men samma konto.
  kopplaBort(id, 'anna-1', igen)
  const omladdad = await anslut('anna-2', 'anna')
  assert.equal(omladdad.av('valkommen').length, 1)
  assert.deepEqual(närvarande(id), ['hugo-1', 'anna-2'])
  // Den som själv väljer Lämna får be om insläpp nästa gång.
  lämnaRum(id, 'anna-2')
  const åter = await anslut('anna-3', 'anna')
  assert.equal(åter.av('vantar').length, 1)
})

test('den som nekats får vänta igen', async (t) => {
  const { mapp, id, anslut } = await rumMed(t)
  await anslut('hugo-1', 'hugo')
  await anslut('anna-1', 'anna')
  await nekaTillträde(mapp, id, { fran: 'hugo-1', till: 'anna-1' })
  const igen = await anslut('anna-2', 'anna')
  assert.equal(igen.av('vantar').length, 1)
})

test('väntande släpps inte in när värdens ström bryts en kort stund', async (t) => {
  sättVärdfrist(80)
  t.after(() => sättVärdfrist())
  const { id, anslut } = await rumMed(t)
  const första = await anslut('hugo-1', 'hugo')
  const anna = await anslut('anna-1', 'anna')
  kopplaBort(id, 'hugo-1', första) // strömmen stängs utan att värden lämnat
  assert.equal(anna.av('insläppt').length, 0, 'ska inte släppas in direkt')
  const tillbaka = await anslut('hugo-2', 'hugo')
  assert.equal(tillbaka.av('valkommen')[0].data.vantande.length, 1)
  await new Promise((klar) => setTimeout(klar, 160))
  assert.equal(anna.av('insläppt').length, 0, 'värden kom tillbaka inom fristen')
  assert.deepEqual(närvarande(id), ['hugo-2'])
})

test('väntande släpps in när värden lämnar eller inte kommer tillbaka', async (t) => {
  sättVärdfrist(60)
  t.after(() => sättVärdfrist())
  const { id, anslut } = await rumMed(t)
  const första = await anslut('hugo-1', 'hugo')
  const anna = await anslut('anna-1', 'anna')
  kopplaBort(id, 'hugo-1', första)
  await new Promise((klar) => setTimeout(klar, 140))
  assert.equal(anna.av('insläppt').length, 1)
  assert.deepEqual(närvarande(id), ['anna-1'])

  const två = await rumMed(t)
  await två.anslut('hugo-1', 'hugo')
  const erik = await två.anslut('erik-1', 'erik')
  lämnaRum(två.id, 'hugo-1') // uttryckligt: direkt
  assert.deepEqual(närvarande(två.id), ['erik-1'])
  await new Promise((klar) => setTimeout(klar, 30)) // historiken läses från disk
  assert.equal(erik.av('insläppt').length, 1)

  const tre = await rumMed(t)
  await tre.anslut('hugo-1', 'hugo')
  await tre.anslut('erik-1', 'erik')
  lämnaRum(tre.id, 'hugo-1', { sidbyte: true }) // omladdning: fristen gäller
  assert.deepEqual(närvarande(tre.id), [])
  await tre.anslut('hugo-2', 'hugo')
  await new Promise((klar) => setTimeout(klar, 120))
  assert.deepEqual(närvarande(tre.id), ['hugo-2'])
})

test('övriga får veta att en ersatt anslutning försvann innan den kom tillbaka', async (t) => {
  const { id, anslut } = await rumMed(t, null)
  const anna = await anslut('anna-1', 'anna')
  await anslut('erik-1', 'erik')
  const före = anna.av('deltagare').length
  await anslut('erik-1', 'erik') // ny ström med samma id, den gamla aldrig stängd
  const listor = anna.av('deltagare').slice(före).map((post) => post.data.deltagare.map((p) => p.id))
  assert.deepEqual(listor, [['anna-1'], ['anna-1', 'erik-1']])
  assert.deepEqual(närvarande(id), ['anna-1', 'erik-1'])
})

test('en gäst som kommer medan värden laddar om får vänta', async (t) => {
  sättVärdfrist(80)
  t.after(() => sättVärdfrist())
  const { id, anslut } = await rumMed(t)
  const första = await anslut('hugo-1', 'hugo')
  kopplaBort(id, 'hugo-1', första)
  const anna = await anslut('anna-1', 'anna')
  assert.equal(anna.av('vantar').length, 1)
  const tillbaka = await anslut('hugo-2', 'hugo')
  assert.equal(tillbaka.av('valkommen')[0].data.vantande.length, 1)
})

test('ett uttryckligt avsked återkallar insläppet även om strömmen stängdes först', async (t) => {
  const { id, anslut } = await rumMed(t)
  const anna = await anslut('anna-1', 'anna')
  await anslut('hugo-1', 'hugo')
  kopplaBort(id, 'anna-1', anna)
  lämnaRum(id, 'anna-1', { anvandareId: 'anna' })
  assert.equal((await anslut('anna-2', 'anna')).av('vantar').length, 1)
})

test('en gästs återanslutningsfrist löper ut', async (t) => {
  sättVärdfrist(10)
  t.after(() => sättVärdfrist())
  const { id, anslut } = await rumMed(t)
  const anna = await anslut('anna-1', 'anna')
  await anslut('hugo-1', 'hugo')
  kopplaBort(id, 'anna-1', anna)
  await new Promise(resolve => setTimeout(resolve, 30))
  assert.equal((await anslut('anna-2', 'anna')).av('vantar').length, 1)
})

test('sparaRum ändrar enbart sanerat namn och versionsuppgifter', async (t) => {
  const { mapp, id } = await rumMed(t)
  const sparat = await sparaRum(mapp, {
    id, namn: 'å'.repeat(200), skapadAv: 'anna', chatt: [{}], omrostningar: [{}], okänd: true,
  })
  assert.equal(sparat.skapadAv, 'hugo')
  assert.deepEqual(sparat.chatt, [])
  assert.deepEqual(sparat.omrostningar, [])
  assert.equal(sparat.namn, 'å'.repeat(160))
  assert.equal('okänd' in sparat, false)
})

for (const [typ, tak] of Object.entries({ media: 20, signal: 80, rosta: 15, omrostning: 6 })) {
  test(typ + ' begränsas per konto även mellan flikar före nästa utskick', async (t) => {
    const { mapp, id, anslut } = await rumMed(t)
    const mottagare = await anslut('ett', 'hugo')
    await anslut('tva', 'hugo')
    const skapa = fran => skapaOmröstning(mapp, id, { fran, fraga: 'Fika?', alternativ: ['Ja', 'Nej'] })
    const val = typ === 'rosta' && await skapa('ett')
    async function gör(fran) {
      if (typ === 'media') return uppdateraMedia(id, { fran, kamera: true })
      if (typ === 'signal') return signalera(mapp, id, { fran, till: 'ett', typ: 'kandidat', data: {} })
      if (typ === 'rosta') return rösta(mapp, id, { fran, omrostning: val.id, val: val.alternativ[0].id })
      const ny = await skapa(fran)
      await avslutaOmröstning(mapp, id, { fran, omrostning: ny.id })
    }
    for (let i = 0; i < tak; i++) await gör('tva')
    const antal = mottagare.händelser.length
    await assert.rejects(gör('ett'), { status: 429 })
    assert.equal(mottagare.händelser.length, antal)
  })
}
