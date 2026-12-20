// Placering av tidsatta händelser som krockar i veckovyn. Händelser som
// överlappar delar på dagens bredd i kolumner, så att alla syns och går att
// klicka på. Rena funktioner utan DOM.

// `block` är [{ start, slut }] i minuter från midnatt. Svaret har samma
// ordning och ger varje block { kolumn, kolumner }.
export function placeraBlock(block) {
  const ordning = block
    .map((b, index) => ({ index, start: b.start, slut: Math.max(b.slut, b.start + 1) }))
    .sort((a, b) => a.start - b.start || b.slut - a.slut || a.index - b.index)
  const ut = new Array(block.length)
  let grupp = []
  let gruppSlut = -1
  let kolumnSlut = []

  function avsluta() {
    for (const post of grupp) ut[post.index] = { kolumn: post.kolumn, kolumner: kolumnSlut.length }
    grupp = []
    kolumnSlut = []
  }

  for (const post of ordning) {
    if (grupp.length && post.start >= gruppSlut) avsluta()
    let kolumn = kolumnSlut.findIndex((slut) => slut <= post.start)
    if (kolumn < 0) kolumn = kolumnSlut.length
    kolumnSlut[kolumn] = post.slut
    post.kolumn = kolumn
    grupp.push(post)
    gruppSlut = Math.max(gruppSlut, post.slut)
  }
  avsluta()
  return ut
}
