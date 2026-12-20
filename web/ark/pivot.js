import { talTillKol } from './motor/referens.js'

// Beräkna varje ruta och båda marginalerna direkt ur källraderna.
// Medelvärdet av gruppmedel kan annars bli fel när grupperna är olika stora.
export function byggPivot(kalla, val, nyckel, fet) {
  const { gruppKol, axelKol, vardeKol, funktion, start, slut } = val
  const rader = new Map()
  const kolumner = new Map()
  const summa = new Map()
  const hamta = (kol, rad) => kalla.celler[talTillKol(kol) + rad]
  const total = -1
  function laggTill(r, k, v) {
    const id = r + ':' + k
    const post = summa.get(id) ?? { antal: 0, summa: 0, minst: Infinity, storst: -Infinity }
    post.antal++
    if (typeof v === 'number') {
      post.summa += v
      post.minst = Math.min(post.minst, v)
      post.storst = Math.max(post.storst, v)
    }
    summa.set(id, post)
  }
  function grupp(lista, cell) {
    const id = nyckel(cell)
    if (!lista.has(id)) lista.set(id, { index: lista.size, v: cell?.v ?? '(tomt)' })
    return lista.get(id).index
  }
  for (let rad = start.rad + 1; rad <= slut.rad; rad++) {
    const a = hamta(gruppKol, rad)
    const b = hamta(axelKol, rad)
    const v = hamta(vardeKol, rad)?.v
    if (!nyckel(a) && !nyckel(b) && (v == null || v === '')) continue
    const r = grupp(rader, a)
    const k = grupp(kolumner, b)
    if (kolumner.size > 500 || (rader.size + 2) * (kolumner.size + 2) > 100_000) {
      throw new Error('För många grupper. Välj högst 500 kolumngrupper och 100 000 resultatrutor.')
    }
    if (funktion !== 'antal' && !Number.isFinite(v)) continue
    laggTill(r, k, v)
    laggTill(total, k, v)
    laggTill(r, total, v)
    laggTill(total, total, v)
  }
  if (!summa.size) throw new Error('Inga värden att räkna på. Välj en talkolumn eller Antal rader.')
  const ordning = new Intl.Collator('sv', { numeric: true })
  function sortera(lista) {
    return [...lista.values()].sort((a, b) => typeof a.v === 'number' && typeof b.v === 'number'
      ? a.v - b.v : ordning.compare(a.v, b.v)).concat({ index: total, v: 'Totalt' })
  }
  const celler = { A1: { v: [hamta(gruppKol, start.rad)?.v, hamta(axelKol, start.rad)?.v].join(' / '), stil: fet } }
  const axel = sortera(kolumner)
  axel.forEach(({ v }, k) => { celler[talTillKol(k + 2) + '1'] = { v, stil: fet } })
  sortera(rader).forEach(({ index: i, v }, r) => {
    celler['A' + (r + 2)] = { v, stil: fet }
    axel.forEach(({ index: j }, k) => {
      const post = summa.get(i + ':' + j)
      if (!post) return
      const cell = { v: funktion === 'medel' ? post.summa / post.antal : post[funktion] }
      if (i === total || j === total) cell.stil = fet
      celler[talTillKol(k + 2) + (r + 2)] = cell
    })
  })
  return { celler, rader: Math.max(100, rader.size + 2), kolumner: Math.max(26, kolumner.size + 2) }
}
