// Tidtagning för presentatörsvyn. Hålls fri från DOM och fönster så att
// den går att kontrollera i Node med en egen klocka — paus, nollställning
// och måltid är lätta att få subtilt fel när tiden mäts med en räknare
// som tickar en gång i sekunden.

export function formateraTid(ms) {
  const totalt = Math.max(0, Math.round(ms / 1000))
  const timmar = Math.floor(totalt / 3600)
  const minuter = Math.floor((totalt % 3600) / 60)
  const sekunder = totalt % 60
  const tvåsiffrigt = (värde) => String(värde).padStart(2, '0')
  return timmar > 0
    ? `${timmar}:${tvåsiffrigt(minuter)}:${tvåsiffrigt(sekunder)}`
    : `${tvåsiffrigt(minuter)}:${tvåsiffrigt(sekunder)}`
}

export function skapaTidtagning({ nu = () => Date.now(), mål = null } = {}) {
  let samlat = 0          // avslutade körperioder, i ms
  let sedan = nu()        // när den pågående perioden började
  let pausad = false
  let bildSamlat = 0
  let bildSedan = sedan
  let måltid = Number.isFinite(mål) && mål > 0 ? mål : null

  function gång() {
    return samlat + (pausad ? 0 : nu() - sedan)
  }

  function påBilden() {
    return bildSamlat + (pausad ? 0 : nu() - bildSedan)
  }

  return {
    pausa() {
      if (pausad) return
      samlat = gång()
      bildSamlat = påBilden()
      pausad = true
    },
    fortsätt() {
      if (!pausad) return
      sedan = nu()
      bildSedan = sedan
      pausad = false
    },
    växla() {
      if (pausad) this.fortsätt()
      else this.pausa()
    },
    nollställ() {
      samlat = 0
      bildSamlat = 0
      sedan = nu()
      bildSedan = sedan
    },
    // Ny bild: bildklockan börjar om, den totala tiden rör sig inte.
    nyBild() {
      bildSamlat = 0
      bildSedan = nu()
    },
    sättMål(minuter) {
      const tal = Number(minuter)
      måltid = Number.isFinite(tal) && tal > 0 ? Math.round(tal * 60_000) : null
    },
    läs() {
      const total = gång()
      const kvar = måltid === null ? null : måltid - total
      return {
        gång: total,
        bild: påBilden(),
        mål: måltid,
        kvar,
        över: kvar !== null && kvar < 0,
        pausad,
      }
    },
  }
}
