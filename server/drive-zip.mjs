// Export av kontorsdokument, CRC och komprimering kan ta flera sekunder.
import { parentPort, workerData } from 'node:worker_threads'
import { skapaDrive } from './drive.mjs'

try {
  const driv = skapaDrive(workerData)
  const paket = workerData.exportval
    ? await (await import('./export.mjs')).paketera(driv, workerData)
    : await driv.batchZip(workerData.idLista)
  const buffert = paket.data.buffer
  // Små Buffer-objekt kan dela underliggande minne.
  parentPort.postMessage(paket, buffert.byteLength === paket.data.length ? [buffert] : [])
} catch (e) {
  if (!e.status) throw e
  parentPort.postMessage({ status: e.status, fel: e.message })
}
