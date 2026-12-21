// Sidvy och utskrift. Sidorna delas per block: ett block som inte får plats
// flyttas till nästa sida med hjälp av en spacer. Spacern ändrar bara vyn;
// modellen och DOCX-exporten är opåverkade.
//
// Mät radgränser i Chrome utan att dela redigerbara textnoder. Då lämnas
// markering och ångrahistorik orörda. Först utskriften delar textkopian.

const PT_I_PX = 96 / 72

function px(pt) {
  return Number(pt) * PT_I_PX
}

// Luften mellan två block är den största av det förras luft efter och det
// nästas luft före, inte summan: så lägger både Word och webbläsaren ut dem.
// Pagineringen måste räkna likadant, annars bryter den sidan tidigare än den
// ritade sidan faktiskt tar slut.
function styckeluft(element, kant) {
  return Number.parseFloat(getComputedStyle(element)[kant]) || 0
}

function höjdMedMarginal(element, z) {
  const rekt = element.getBoundingClientRect()
  const stil = getComputedStyle(element)
  const marginal =
    (Number.parseFloat(stil.marginTop) || 0) + (Number.parseFloat(stil.marginBottom) || 0)
  // getComputedStyle anger marginalerna före zoom, rektangeln mäts efter.
  return rekt.height / z + marginal
}

// Fotnoterna hör till den sida där noten står. Listan som redigeraren lägger
// sist i dokumentet delas upp här: varje sida får sina egna noter längst ned,
// och höjden räknas in i sidbrytningen så att texten inte rinner över.
function samlaNoter(rot) {
  const global = rot.querySelector(':scope > .dok-noter')
  if (!global) return null
  // Tidigare utdelade noter tas hem igen så att pagineringen kan räknas om.
  // Sista sidans noter ligger redan kvar i global. Lägg tidigare sidors
  // noter framför dem i sidordning även när layouten räknas om flera gånger.
  const sistaSidansFörsta = global.firstChild
  for (const lista of rot.querySelectorAll('.dok-sidspacer .dok-noter')) {
    while (lista.firstChild) global.insertBefore(lista.firstChild, sistaSidansFörsta)
    lista.remove()
  }
  const poster = [...global.children]
  const ankare = [...rot.querySelectorAll('[data-fotnot]')]
  const perBlock = new Map()
  for (const [index, el] of ankare.entries()) {
    if (!poster[index]) continue
    let block = el
    while (block && block.parentElement !== rot) block = block.parentElement
    if (!block) continue
    if (!perBlock.has(block)) perBlock.set(block, [])
    perBlock.get(block).push(poster[index])
  }
  return { global, perBlock }
}

// Mätningen tvingar fram en omräkning av layouten och görs en gång per
// block i sidbrytningen. Samma uppsättning noter mäts därför bara en gång.
const notMått = new Map()

function notHöjd(global, poster, z) {
  if (!poster.length) return 0
  const nyckel = poster.map((li) => li.dataset.nummer ?? '').join(',')
  if (notMått.has(nyckel)) return notMått.get(nyckel)
  const prov = document.createElement('ol')
  prov.className = global.className
  // Dokumentets egen notstil ligger som inline-stil på listan: utan den
  // mäts höjden i fel grad och sidbrytningen hamnar snett.
  prov.style.cssText = global.style.cssText
  prov.style.visibility = 'hidden'
  prov.append(...poster.map((li) => li.cloneNode(true)))
  global.parentElement.append(prov)
  const höjd = höjdMedMarginal(prov, z)
  prov.remove()
  notMått.set(nyckel, höjd)
  return höjd
}

// En rad kan innehålla flera typgrader och därmed flera rektanglar.
// Använd mitten av texten för att skilja rader åt. Mät bara vid sidgräns.
function mätRader(el, z) {
  const spann = document.createRange()
  spann.selectNodeContents(el)
  const rader = []
  const topp = el.getBoundingClientRect().top
  const före = parseFloat(getComputedStyle(el).marginTop) || 0
  for (const ruta of spann.getClientRects()) {
    if (!ruta.height) continue
    const mitt = (ruta.top + ruta.bottom) / 2
    if (!rader.length || mitt >= rader.at(-1).botten) {
      rader.push({ topp: ruta.top, botten: ruta.bottom })
    } else {
      rader.at(-1).botten = Math.max(rader.at(-1).botten, ruta.bottom)
    }
  }
  return rader.map((rad, i) => {
    const y = i ? (rader[i - 1].botten + rad.topp) / 2 : topp
    return { y, höjd: i ? före + (y - topp) / z : 0 }
  })
}

// Sök första tecknet på nästa rad i stället för att mäta varje tecken.
function radstart(el, y) {
  const spann = document.createRange()
  const gång = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  let antal = 0
  while (gång.nextNode()) {
    const nod = gång.currentNode
    let låg = 0
    let hög = nod.length
    while (låg < hög) {
      const i = (låg + hög) >> 1
      spann.setStart(nod, i)
      spann.setEnd(nod, i + 1)
      const ruta = spann.getBoundingClientRect()
      if ((ruta.top + ruta.bottom) / 2 < y) låg = i + 1
      else hög = i
    }
    if (låg < nod.length) return antal + låg
    antal += nod.length
  }
  return antal
}

function styckedel(el, start, slut) {
  const del = el.cloneNode(false)
  const gång = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  let antal = 0
  while (gång.nextNode()) {
    const nod = gång.currentNode
    const text = nod.data.slice(Math.max(0, start - antal), Math.max(0, slut - antal))
    if (text) {
      let kopia = document.createTextNode(text)
      for (let p = nod.parentElement; p !== el; p = p.parentElement) {
        const ram = p.cloneNode(false)
        ram.append(kopia)
        kopia = ram
      }
      del.append(kopia)
    }
    antal += nod.length
    if (antal >= slut) break
  }
  if (start) del.style.marginTop = '0'
  if (slut < el.textContent.length) del.style.marginBottom = '0'
  return del
}

// En ensam hänvisning sist i stycket hör alltid till den sista delen.
// Övriga notankare behöver mätas var för sig innan stycket kan delas.
function kanDelaStycke(el) {
  if (el.querySelector('br')) return false
  const ankare = el.querySelectorAll('[data-fotnot]')
  return !ankare.length || (ankare.length === 1 && el.lastChild === ankare[0])
}

export function paginera({ rot, sida, sidhuvud = null, sidfot = null, zoom = 1 }) {
  // Noterna hämtas hem ur föregående omgångs spacers innan de tas bort.
  notMått.clear()
  const noter = samlaNoter(rot)
  for (const gammal of rot.querySelectorAll('.dok-sidspacer')) gammal.remove()

  // CSS-zoom skalar getBoundingClientRect; räkna om till layoutpixlar så att
  // sidbrytningen blir densamma oavsett visningszoom.
  const z = Number(zoom) > 0 ? Number(zoom) : 1
  const sidhöjd = px(sida.hojd)
  const marginal = sida.marginal
  // Sidhuvud och sidfot ligger i marginalen, som i Word, inte i textytan.
  // Räknas hela deras höjd bort från varje sida blir sidorna några rader
  // korta och dokumentet får fler sidor än originalet. Bara den del som
  // inte ryms i marginalen tar plats från texten.
  const iMarginal = (el, marginalpx) => {
    const höjd = (el?.getBoundingClientRect().height ?? 0) / z
    // Bandet sitter 34 % ned i marginalen; resten är det utrymme det har.
    return Math.max(0, höjd - Math.max(0, marginalpx * 0.66))
  }
  const tillgänglig =
    sidhöjd -
    px(marginal.topp) -
    px(marginal.botten) -
    iMarginal(sidhuvud, px(marginal.topp)) -
    iMarginal(sidfot, px(marginal.botten))

  if (!Number.isFinite(tillgänglig) || tillgänglig <= 100) return 1

  let kursor = 0
  let föregåendeBotten = 0
  // Luften före sidans första block faller bort, precis som luften efter
  // dess sista: Word låter inte ett styckes avstånd skjuta ned texten från
  // sidans överkant. Utfyllnaden krymper med samma mått, så det ritade
  // blocket börjar där pagineringen räknar med att det börjar.
  let förstPåSidan = true
  let sidnoter = []
  // Hur långt ned på sidan en flytande bild når. Texten löper bredvid den,
  // så sidans verkliga botten är den av de två som ligger lägst.
  let flytSlut = 0

  function läggNoter(spacer) {
    if (!sidnoter.length) return
    const lista = noter.global.cloneNode(false)
    lista.classList.add('dok-noter-sida')
    lista.append(...sidnoter)
    spacer.append(lista)
    sidnoter = []
  }

  const lägg = (före) => {
    const spacer = document.createElement('div')
    spacer.className = 'dok-sidspacer'
    spacer.setAttribute('aria-hidden', 'true')
    const reserv = noter ? notHöjd(noter.global, sidnoter, z) : 0
    const toppluft = före && !före.classList.contains('dok-sidbrytning')
      ? styckeluft(före, 'marginTop') : 0
    spacer.style.height =
      `${Math.max(0, tillgänglig - Math.max(kursor, flytSlut) - reserv - toppluft)}px`
    läggNoter(spacer)
    rot.insertBefore(spacer, före)
    kursor = 0
    flytSlut = 0
    föregåendeBotten = 0
    förstPåSidan = true
    sidnoter = []
  }

  for (const barn of [...rot.children]) {
    if (barn.classList.contains('dok-sidspacer')) continue
    if (noter && barn === noter.global) continue
    // En hård sidbrytning avslutar sidan. Utan det räknar sidbrytningen
    // vidare som om sidan fortsatte, och utskriften får sidor som svämmar
    // över pappret.
    if (barn.classList.contains('dok-sidbrytning')) {
      if (kursor > 0 || flytSlut > 0 || sidnoter.length) lägg(barn)
      kursor = 0
      flytSlut = 0
      förstPåSidan = true
      continue
    }
    // En flytande bild ligger bredvid texten och tar ingen egen höjd i
    // flödet; räknas den som ett block blir sidan för tidigt full. Den
    // måste ändå rymmas på sidan, annars sticker den ut under sidfoten.
    if (barn.dataset?.flyt) {
      // En form utan textsvep är ritad över sidan på sin egen plats. Den
      // hör till sidan den är förankrad i och får varken ta höjd i flödet
      // eller bryta sidan, till skillnad från en flytande bild.
      if (barn.dataset.flyt === 'form') continue
      const flytHöjd = höjdMedMarginal(barn, z)
      if (kursor > 0 && kursor + flytHöjd > tillgänglig) lägg(barn)
      flytSlut = Math.max(flytSlut, kursor + flytHöjd)
      continue
    }
    const egenTopp = styckeluft(barn, 'marginTop')
    // Räknas om på nytt efter en sidbrytning i samma varv: blocket blir då
    // sidans första och tappar sin luft före.
    const höjdHär = () => höjdMedMarginal(barn, z) -
      (förstPåSidan ? egenTopp : Math.min(egenTopp, föregåendeBotten))
    const blockHöjd = höjdHär()
    const egnaNoter = noter?.perBlock.get(barn) ?? []
    const reserv = noter ? notHöjd(noter.global, [...sidnoter, ...egnaNoter], z) : 0

    // Flytta en sammanhängande kedja tillsammans om den ryms på en
    // sida. En för stor kedja får brytas, så att det inte blir tomsidor.
    if (barn.dataset.hallIhop && kursor > 0) {
      let höjd = blockHöjd
      let sista = barn
      while (sista.dataset.hallIhop && sista.nextElementSibling && höjd <= tillgänglig) {
        sista = sista.nextElementSibling
        if (sista.matches('.dok-sidbrytning, .dok-noter')) break
        // Rubriken behöver inledningen av nästa stycke på samma sida.
        // Mät enskilda rader först när hela stycket inte får plats.
        const hel = höjdMedMarginal(sista, z)
        if (kursor + höjd + hel + reserv > tillgänglig && sista.matches('.dok-stycke') &&
            !sista.dataset.hallIhop && kanDelaStycke(sista) && flytSlut <= kursor) {
          const rader = mätRader(sista, z)
          const min = sista.dataset.ensamRad ? 1 : 2
          höjd += rader.length >= 2 * min ? rader[min].höjd : hel
        } else höjd += hel
      }
      if (höjd <= tillgänglig && kursor + höjd + reserv > tillgänglig) lägg(barn)
    }

    // Mät och dela text med bibehållna format. En tidigare fotnot
    // tar bara plats på den första sidan av ett delat stycke.
    if (barn.matches('.dok-stycke') && kursor + blockHöjd + reserv > tillgänglig &&
        flytSlut <= kursor && kanDelaStycke(barn)) {
      const rader = mätRader(barn, z)
      const min = barn.dataset.ensamRad ? 1 : 2
      let start = 0
      let efter = barn
      const tidigare = sidnoter.length ? notHöjd(noter.global, sidnoter, z) : 0
      const sista = egnaNoter.length ? notHöjd(noter.global, egnaNoter, z) : 0
      const utrymme = () => tillgänglig - (sidnoter.length ? reserv : sista)
      while (rader.length - start >= 2 * min && kursor + blockHöjd - rader[start].höjd > utrymme()) {
        let slut = start + min
        const ryms = i => kursor + rader[i].höjd - rader[start].höjd <= tillgänglig - (sidnoter.length ? tidigare : 0) + 0.1
        if (!ryms(slut)) {
          if (!kursor) break
          lägg(barn)
          continue
        }
        while (slut < rader.length - min && ryms(slut + 1)) slut++
        const markör = spacerFör(rot, 0)
        markör.dataset.radstart = String(radstart(barn, rader[slut].y))
        markör.style.position = 'relative'
        markör.style.top = `${rader[slut].höjd - blockHöjd}px`
        // Skärmstycket är odelat. Lägg dess notlista under texten
        // så att den inte täcker de sista redigerbara raderna.
        if (sidnoter.length) {
          markör.style.top = '0'
          markör.style.height = tidigare + 'px'
          läggNoter(markör)
        }
        efter.after(markör)
        efter = markör
        start = slut
        kursor = 0
        flytSlut = 0
      }
      if (start) {
        sidnoter.push(...egnaNoter)
        kursor = blockHöjd - rader[start].höjd
        föregåendeBotten = styckeluft(barn, 'marginBottom')
        förstPåSidan = false
        continue
      }
    }

    // Ett dokument kan sluta med en tabell och flera tomma stycken.
    // Om bara tomraderna skulle hamna på en ny sida, flytta med tabellen
    // när hela avslutningen ryms där. Behåll alla redigerbara rader.
    if (barn.matches('.dok-tabell-block') && kursor > 0 && kursor + blockHöjd <= tillgänglig &&
        !barn.previousElementSibling?.dataset.hallIhop && !reserv && !flytSlut) {
      let slut = blockHöjd
      let nästa = barn.nextElementSibling
      while (nästa?.matches('.dok-stycke:empty') && slut <= tillgänglig) {
        slut += höjdMedMarginal(nästa, z)
        nästa = nästa.nextElementSibling
      }
      if ((!nästa || nästa === noter?.global) && slut <= tillgänglig && kursor + slut > tillgänglig) lägg(barn)
    }

    // Långa innehållsförteckningar och tabeller delas rad för rad, som i
    // Word. Utan det flyttas hela blocket till nästa sida och lämnar en
    // halvtom sida efter sig — eller rinner ut under sidan om det är längre
    // än en sida.
    const rader = delbarBehållare(barn)
    if (rader && blockHöjd + kursor > tillgänglig) {
      const ram = höjdMedMarginal(barn, z) - rader.getBoundingClientRect().height / z
      const radlista = [...rader.children].filter((rad) =>
        rad.tagName !== 'COLGROUP' && !rad.classList.contains('dok-sidspacer'))
      const första = radlista[0] ? höjdMedMarginal(radlista[0], z) : 0
      // Ryms inte ens ramen och första raden: bryt sidan före blocket i
      // stället för att inleda med en tom del.
      if (kursor > 0 && kursor + ram + första > tillgänglig) lägg(barn)
      kursor += ram
      let påSidan = 0
      for (const rad of radlista) {
        const radHöjd = höjdMedMarginal(rad, z)
        // Också här klipps radens egen luft efter sig av sidkanten: en rad
        // som slutar precis vid nederkanten hör till sidan.
        const radUtanBotten = radHöjd - styckeluft(rad, 'marginBottom')
        if (påSidan > 0 && kursor + radUtanBotten > tillgänglig) {
          rader.insertBefore(spacerFör(rader, tillgänglig - kursor), rad)
          kursor = ram
          påSidan = 0
        }
        kursor += radHöjd
        påSidan += 1
      }
      sidnoter.push(...egnaNoter)
      föregåendeBotten = styckeluft(barn, 'marginBottom')
      förstPåSidan = false
      continue
    }

    // Luften efter sidans sista block klipps av sidkanten: den knuffar
    // ingenting till nästa sida. Word räknar likadant, så ett stycke som
    // slutar precis vid textytans nederkant stannar kvar på sidan.
    const utanEgenBotten = höjdHär() - styckeluft(barn, 'marginBottom')
    const botten = Math.max(kursor + utanEgenBotten, flytSlut) + reserv
    if (kursor > 0 && botten > tillgänglig && utanEgenBotten <= tillgänglig) {
      lägg(barn)
    }

    kursor += höjdHär()
    föregåendeBotten = styckeluft(barn, 'marginBottom')
    förstPåSidan = false
    sidnoter.push(...egnaNoter)
  }

  return rot.querySelectorAll('.dok-sidspacer').length + 1
}

// Block som får delas mitt itu vid en sidgräns, och behållaren vars barn
// delningen går på.
function delbarBehållare(el) {
  if (!el.classList) return null
  if (el.classList.contains('dok-toc')) return el.querySelector('.dok-toc-lista')
  if (el.classList.contains('dok-tabell-block')) return el.querySelector('.dok-tabell')
  return null
}

// En tabell kan inte bära ett div-mellanrum: där blir spacern en egen rad
// som spänner över alla kolumner.
function spacerFör(behållare, höjd) {
  const plats = Math.max(0, höjd)
  if (behållare.tagName !== 'TABLE') {
    const spacer = document.createElement('div')
    spacer.className = 'dok-sidspacer'
    spacer.setAttribute('aria-hidden', 'true')
    spacer.style.height = `${plats}px`
    return spacer
  }
  const rad = document.createElement('tr')
  rad.className = 'dok-sidspacer'
  rad.setAttribute('aria-hidden', 'true')
  const cell = document.createElement('td')
  const kolumner = Math.max(1, ...[...behållare.rows].map((r) => r.cells.length))
  cell.colSpan = kolumner
  cell.style.height = `${plats}px`
  cell.style.border = '0'
  cell.style.padding = '0'
  rad.append(cell)
  return rad
}

function mm(pt) {
  return (Number(pt) * 25.4) / 72
}

// Sidans storlek och marginaler skiljer sig mellan dokument och måste sättas
// från skript. Sidans säkerhetspolicy (style-src 'self') stoppar ett
// <style>-element, så reglerna läggs i ett stilark som byggs här.
let sidstil = null

function sättSidstil(css) {
  if (!sidstil) {
    if (!css) return
    sidstil = new CSSStyleSheet()
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sidstil]
  }
  sidstil.replaceSync(css)
}

export function skrivUt(sida = null) {
  const rot = document.querySelector('#dok-innehall')
  const sidhuvud = document.querySelector('#sidhuvud')
  const sidfot = document.querySelector('#sidfot')
  if (!rot) {
    window.print()
    return
  }

  // Sidbrytningarna ligger som spacers i skärmvyn. Dela upp dem i egna
  // papperssidor och upprepa sidhuvud/sidfot på varje sida — webbläsarens
  // utskrift kan inte repetera dem själv.
  // En sida är innehållet fram till nästa sidbrytning eller spacer. Noterna
  // som pagineringen lagt i spacern hör till sidan som just tog slut.
  const sidor = [{ innehåll: [], noter: null }]
  const nySida = (spacer) => {
    const sist = sidor[sidor.length - 1]
    const lista = spacer?.querySelector('.dok-noter')
    if (lista) sist.noter = lista.cloneNode(true)
    if (sist.innehåll.length) sidor.push({ innehåll: [], noter: null })
  }
  // Ett block som pagineringen delat inuti sig (en lång innehållsförteckning)
  // blir flera block, ett per sida, med samma ram omkring.
  function* enheter(el) {
    let markör = el.nextElementSibling
    if (markör?.dataset.radstart) {
      let start = 0
      while (markör?.dataset.radstart) {
        const slut = Number(markör.dataset.radstart)
        yield styckedel(el, start, slut)
        yield markör
        start = slut
        markör = markör.nextElementSibling
      }
      yield styckedel(el, start, el.textContent.length)
      return
    }
    const rader = delbarBehållare(el)
    const inre = rader ? [...rader.querySelectorAll(':scope > .dok-sidspacer')] : []
    if (!inre.length) { yield el.cloneNode(true); return }
    let del = null
    // En tabell behöver sin kolumnuppställning i varje del, annars byter
    // kolumnerna bredd mitt i tabellen.
    const colgroup = rader.querySelector(':scope > colgroup')
    const ny = () => {
      del = el.cloneNode(false)
      const behållare = rader.cloneNode(false)
      if (colgroup) behållare.append(colgroup.cloneNode(true))
      del.append(behållare)
      return behållare
    }
    let behållare = ny()
    for (const rad of rader.children) {
      if (rad.tagName === 'COLGROUP') continue
      if (rad.classList.contains('dok-sidspacer')) {
        // En del utan rader är ingen sida: den ger bara ett tomt block.
        // Sidbrytningen gäller ändå — den får bara inte tappas bort.
        if (behållare.querySelector('tr, .dok-toc-rad')) yield del
        yield 'sidbrytning'
        behållare = ny()
        continue
      }
      behållare.append(rad.cloneNode(true))
    }
    yield del
  }

  for (const barn of rot.children) {
    if (barn.dataset.radstart) continue
    if (barn.classList.contains('dok-sidbrytning')) { nySida(null); continue }
    if (barn.classList.contains('dok-sidspacer')) { nySida(barn); continue }
    if (barn.classList.contains('dok-noter')) {
      sidor[sidor.length - 1].noter = barn.cloneNode(true)
      continue
    }
    for (const del of enheter(barn)) {
      if (del === 'sidbrytning') nySida(null)
      else if (del.dataset.radstart) nySida(del)
      else sidor[sidor.length - 1].innehåll.push(del)
    }
  }

  const box = document.createElement('div')
  box.id = 'dok-utskrift'
  const visaSidnummer = Boolean(sida?.visaSidnummer)
  const vattenstämpel = String(sida?.vattenstampel ?? '').trim()

  // Sidhuvud och sidfot klonas med allt: justering, färgband, typsnitt och
  // sidnummerfält. Tidigare togs bara deras råa text med, så ett band eller
  // ett högerställt sidnummer försvann i utskriften.
  const klona = (källa, klass) => {
    if (!källa || !källa.textContent.trim()) return null
    const el = document.createElement('div')
    el.className = klass
    for (const barn of källa.children) el.append(barn.cloneNode(true))
    if (!el.children.length) el.textContent = källa.textContent
    return el
  }

  const fyllSidnummer = (el, sidnr, antal) => {
    for (const fält of el.querySelectorAll('[data-sidnummer]')) {
      fält.textContent = String(fält.dataset.sidnummer === 'antal' ? antal : sidnr)
    }
  }

  const harEgetFält = Boolean(sidfot?.querySelector('[data-sidnummer]'))

  sidor.forEach((post, sidIndex) => {
    const sidaEl = document.createElement('section')
    sidaEl.className = 'dok-utskrift-sida'
    const huvud = klona(sidhuvud, 'dok-utskrift-sidhuvud')
    if (huvud) {
      fyllSidnummer(huvud, sidIndex + 1, sidor.length)
      sidaEl.append(huvud)
    }
    if (vattenstämpel) {
      const vatten = document.createElement('div')
      vatten.className = 'dok-utskrift-vattenstampel'
      vatten.textContent = vattenstämpel
      sidaEl.append(vatten)
    }
    const mitt = document.createElement('div')
    mitt.className = 'dok-utskrift-innehall'
    for (const nod of post.innehåll) mitt.append(nod)
    if (post.noter) mitt.append(post.noter)
    sidaEl.append(mitt)

    const fot = klona(sidfot, 'dok-utskrift-sidfot')
    if (fot) fyllSidnummer(fot, sidIndex + 1, sidor.length)
    // Ett dokument utan eget sidnummerfält får tings egen numrering.
    if (visaSidnummer && !harEgetFält) {
      const rad = document.createElement('div')
      rad.className = 'dok-utskrift-sidnummer'
      rad.textContent = `Sida ${sidIndex + 1} av ${sidor.length}`
      if (fot) fot.append(rad)
      else {
        const egen = document.createElement('div')
        egen.className = 'dok-utskrift-sidfot'
        egen.append(rad)
        sidaEl.append(egen)
      }
    }
    if (fot) sidaEl.append(fot)
    box.append(sidaEl)
  })

  document.querySelector('#dok-utskrift')?.remove()
  sättSidstil('')
  if (sida) {
    const bredd = mm(sida.bredd)
    const höjd = mm(sida.hojd)
    const m = sida.marginal ?? {}
    sättSidstil(`
      @page { size: ${bredd.toFixed(2)}mm ${höjd.toFixed(2)}mm; margin: 0; }
      @media print {
        .dok-utskrift-sida {
          width: ${bredd.toFixed(2)}mm;
          /* Fast höjd: en sida som växer några bildpunkter över papperet
             ger en nästan tom extrasida i PDF:en. */
          height: ${höjd.toFixed(2)}mm;
          min-height: ${höjd.toFixed(2)}mm;
          overflow: hidden;
          padding: ${mm(m.topp ?? 72).toFixed(2)}mm ${mm(m.hoger ?? 72).toFixed(2)}mm
            ${mm(m.botten ?? 72).toFixed(2)}mm ${mm(m.vanster ?? 72).toFixed(2)}mm;
          /* Sidhuvud och sidfot följer dokumentets marginaler, inte ett
             fast mått: annars hamnar de i fel kolumn på brett papper. */
          --dok-utskrift-vanster: ${mm(m.vanster ?? 72).toFixed(2)}mm;
          --dok-utskrift-hoger: ${mm(m.hoger ?? 72).toFixed(2)}mm;
          --dok-utskrift-huvud: ${(mm(m.topp ?? 72) * 0.34).toFixed(2)}mm;
          --dok-utskrift-fot: ${(mm(m.botten ?? 72) * 0.34).toFixed(2)}mm;
          --dok-margin-left: ${mm(m.vanster ?? 72).toFixed(2)}mm;
          --dok-margin-right: ${mm(m.hoger ?? 72).toFixed(2)}mm;
        }
      }
    `)
  }
  document.body.append(box)
  document.body.classList.add('dok-utskrift-aktiv')
  const rensa = () => {
    box.remove()
    sättSidstil('')
    document.body.classList.remove('dok-utskrift-aktiv')
  }
  window.addEventListener('afterprint', rensa, { once: true })
  window.print()
  setTimeout(rensa, 3000)
}
