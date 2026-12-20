// En signal först när appens atomiska byte eller borttagning har lyckats.
// Indexet läser bara ändrade filer vid nästa sökning, aldrig vid tangenttryck.
const lyssnare = new Set()

export function följSparningar(ändrad) {
  lyssnare.add(ändrad)
  return () => lyssnare.delete(ändrad)
}

export function filÄndrad(fil) {
  for (const ändrad of lyssnare) ändrad(fil)
}
