// WebRTC-mesh med perfect negotiation. Varje deltagare har en
// RTCPeerConnection per motpart. STUN används för att hitta kandidater;
// TURN krävs för symmetriska NAT:ar och är inte konfigurerat här.

export function skapaPeerNät({
  egenId,
  påSignal,
  påFjärrström,
  påFjärrBort,
  påStatus,
}) {
  const peers = new Map()
  const lokalStröm = new MediaStream()

  function skapa(remoteId) {
    if (peers.has(remoteId)) return peers.get(remoteId)
    // På localhost behövs ingen STUN; hostkandidaterna räcker och slipper
    // vänta på externa svar. Över LAN/internet hjälper STUN till.
    const lokal = ['localhost', '127.0.0.1', '::1'].includes(location.hostname)
    const pc = new RTCPeerConnection({
      iceServers: lokal ? [] : [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun.nextcloud.com:3478' },
      ],
    })
    const post = {
      pc,
      remoteId,
      polite: String(egenId) > String(remoteId),
      makingOffer: false,
      ignoreOffer: false,
      kandidater: [],
      harFjärr: false,
    }
    peers.set(remoteId, post)

    const spår = lokalStröm?.getTracks() ?? []
    for (const lokalt of spår) pc.addTrack(lokalt, lokalStröm)
    // Det lägre klient-id:t inleder även när användaren saknar kamera,
    // mikrofon eller ännu väntar på tillstånd. Motparten kan då sända direkt.
    if (!post.polite) {
      for (const typ of ['audio', 'video']) {
        if (!spår.some((s) => s.kind === typ)) pc.addTransceiver(typ, { direction: 'recvonly' })
      }
    }

    pc.onnegotiationneeded = async () => {
      // Båda kan få deltagarlistan samtidigt. Två första erbjudanden
      // kan få Chrome att avbryta ICE-insamlingen vid rollback.
      if (post.polite && !pc.remoteDescription) return
      if (post.makingOffer || pc.signalingState !== 'stable') return
      try {
        post.makingOffer = true
        await pc.setLocalDescription()
        påSignal?.(remoteId, 'erbjudande', pc.localDescription)
      } catch {
        // Stängd anslutning.
      } finally {
        post.makingOffer = false
      }
    }

    pc.onicecandidate = (händelse) => {
      if (händelse.candidate) påSignal?.(remoteId, 'kandidat', händelse.candidate)
    }

    pc.ontrack = (händelse) => {
      post.harFjärr = true
      // Ett spår som byts in i en mottagande mediarad kan sakna ström.
      post.ström = händelse.streams[0] ?? post.ström ?? new MediaStream()
      if (!post.ström.getTracks().includes(händelse.track)) post.ström.addTrack(händelse.track)
      påFjärrström?.(remoteId, post.ström)
    }

    pc.onconnectionstatechange = () => {
      påStatus?.(remoteId, pc.connectionState)
      if (pc.connectionState === 'failed') {
        try {
          pc.restartIce()
        } catch {
          // Ignorera; nästa signal kan återställa.
        }
      }
    }

    return post
  }

  async function hanteraSignal(fran, typ, data) {
    const post = skapa(fran)
    const { pc } = post
    try {
      if (typ === 'erbjudande') {
        const krock = post.makingOffer || pc.signalingState !== 'stable'
        post.ignoreOffer = !post.polite && krock
        if (post.ignoreOffer) return
        if (krock && post.polite) {
          await pc.setLocalDescription({ type: 'rollback' }).catch(() => {})
        }
        await pc.setRemoteDescription(data)
        await flushaKandidater(post)
        await pc.setLocalDescription()
        påSignal?.(fran, 'svar', pc.localDescription)
        return
      }
      if (typ === 'svar') {
        await pc.setRemoteDescription(data)
        await flushaKandidater(post)
        return
      }
      if (typ === 'kandidat') {
        if (pc.remoteDescription) await pc.addIceCandidate(data)
        else post.kandidater.push(data)
      }
    } catch {
      // En kandidat kan komma efter att anslutningen stängts.
    }
  }

  async function flushaKandidater(post) {
    for (const kandidat of post.kandidater.splice(0)) {
      try {
        await post.pc.addIceCandidate(kandidat)
      } catch {
        // Ignorera gamla kandidater.
      }
    }
  }

  function sättLokalStröm(ström) {
    for (const spår of ström.getTracks()) {
      if (!lokalStröm.getTracks().some(s => s.kind === spår.kind)) lokalStröm.addTrack(spår)
    }
    for (const post of peers.values()) {
      const redan = new Set(post.pc.getSenders().map((sändare) => sändare.track))
      for (const spår of lokalStröm.getTracks()) {
        if (!redan.has(spår)) post.pc.addTrack(spår, lokalStröm)
      }
    }
  }

  // Byter det spår som sänds av en viss typ ('audio' eller 'video') utan att
  // lägga till nya mediarader. En sändare som tömts (delning utan kamera) har
  // inget spår kvar, så den hittas via mottagarens typ i samma mediarad.
  async function bytSpår(typ, spår) {
    for (const tidigare of lokalStröm.getTracks()) {
      if (tidigare.kind === typ) lokalStröm.removeTrack(tidigare)
    }
    if (spår) lokalStröm.addTrack(spår)
    for (const post of peers.values()) {
      try {
        const rad = post.pc.getTransceivers().find((kandidat) =>
          !kandidat.stopped &&
          (kandidat.sender.track?.kind ?? kandidat.receiver.track?.kind) === typ)
        if (!rad) {
          if (spår) post.pc.addTrack(spår, lokalStröm)
          continue
        }
        await rad.sender.replaceTrack(spår)
        if (spår) {
          rad.sender.setStreams?.(lokalStröm)
          if (rad.direction === 'recvonly') rad.direction = 'sendrecv'
          else if (rad.direction === 'inactive') rad.direction = 'sendonly'
        }
      } catch {
        // Anslutningen stängdes under bytet.
      }
    }
  }

  // Sena deltagare ska få samma bild som de som redan är anslutna.
  const bytVideosspår = (spår) => bytSpår('video', spår)

  // Ljudnivå 0–1 för det motparten sänt sedan förra frågan, eller null om
  // okänd. Räknas ur den samlade ljudenergin, så att korta ljud mellan två
  // mätningar inte missas.
  async function ljudnivå(remoteId) {
    const post = peers.get(remoteId)
    if (!post) return null
    try {
      const mottagare = post.pc.getReceivers().find((kandidat) => kandidat.track?.kind === 'audio')
      if (!mottagare) return null
      for (const stat of (await mottagare.getStats()).values()) {
        if (stat.type !== 'inbound-rtp' || typeof stat.totalAudioEnergy !== 'number') continue
        const förra = post.ljud
        post.ljud = { energi: stat.totalAudioEnergy, tid: stat.totalSamplesDuration ?? 0 }
        if (!förra || post.ljud.tid <= förra.tid) return 0
        return Math.sqrt(Math.max(0, post.ljud.energi - förra.energi) / (post.ljud.tid - förra.tid))
      }
      return null
    } catch {
      return null
    }
  }

  function anslut(remoteId) {
    skapa(remoteId)
  }

  // Grov nätverkskvalitet (RTT + paketförlust på inkommande video) för en
  // enskild motpart. Används för att visa en signal-ikon per deltagare.
  async function statistikFör(remoteId) {
    const post = peers.get(remoteId)
    if (!post) return null
    let rtt = null
    let förlust = null
    try {
      const rapport = await post.pc.getStats()
      for (const stat of rapport.values()) {
        if (
          stat.type === 'candidate-pair' &&
          (stat.state === 'succeeded' || stat.nominated) &&
          typeof stat.currentRoundTripTime === 'number'
        ) {
          rtt = stat.currentRoundTripTime * 1000
        }
        if (stat.type === 'inbound-rtp' && stat.kind === 'video' && !stat.isRemote) {
          const förlorade = stat.packetsLost ?? 0
          const mottagna = stat.packetsReceived ?? 0
          if (förlorade + mottagna > 0) förlust = förlorade / (förlorade + mottagna)
        }
      }
    } catch {
      return null
    }
    if (rtt === null && förlust === null) return null
    return { rtt, förlust }
  }

  function stäng(remoteId) {
    const post = peers.get(remoteId)
    if (!post) return
    try {
      post.pc.close()
    } catch {
      // Redan stängd.
    }
    peers.delete(remoteId)
    påFjärrBort?.(remoteId)
  }

  function stängAlla() {
    for (const remoteId of [...peers.keys()]) stäng(remoteId)
  }

  return {
    anslut, hanteraSignal, sättLokalStröm, bytSpår, bytVideosspår, ljudnivå, stäng, stängAlla, statistikFör,
    antal: () => peers.size,
  }
}
