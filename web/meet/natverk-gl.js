// Urskiljningsnätet räknat på grafikkortet, i WebGL2.
//
// Varför WebGL2 och inte WebGPU: WebGPU finns inte i alla webbläsare ännu,
// och ting ska fungera överallt. Kedjan här är skriven så att en WebGPU-
// baksida kan läggas bredvid senare - ops och viktformat är gemensamma, bara
// utförandet skiljer.
//
// LAGRING
//
// En tensor är NHWC, men en textur har bara fyra kanaler. Tensoren läggs
// därför ut som en textur med
//
//   bredd  = W · ceil(C/4)
//   höjd   = H
//
// där texel (x, y) i grupp g håller kanalerna 4g … 4g+3 för bildpunkten
// (x, y). Att gruppen ligger i bredden, inte i höjden, gör att alla fyra
// kanaler för en bildpunkt hämtas med ett enda texelFetch per grupp, och att
// grannar i x ligger bredvid varandra i minnet.
//
// Vikterna ligger i en egen textur, en rad per utkanal, med kärnan utrullad i
// bredden. Ingen uniform-array: en 3×3-kärna över 64 kanaler är 576 tal, och
// uniformtaket räcker inte till.
//
// RÄKNING
//
// Varje op är ett helskärmsdrag med en fragmentshader som räknar fram fyra
// utkanaler åt gången. Mellanresultaten ligger i RGBA32F-texturer; utan
// EXT_color_buffer_float går det inte, och då får processorversionen i
// natverk-cpu.js ta över.
//
// NAMNEN I SHADERKODEN
//
// GLSL ES tar bara ASCII, i identifierare såväl som i kommentarer. Namnen
// inne i shaderkällorna nedan är därför svenska utan prickar - `karna`,
// `lasIn`, `talj` - och kommentarerna i dem skrivna utan å, ä och ö. Resten
// av filen är JavaScript och följer projektets vanliga namngivning.

import { aktivera } from './natverk-cpu.js'

const HÖRNSHADER = `#version 300 es
in vec2 plats;
void main() { gl_Position = vec4(plats, 0.0, 1.0); }
`

// Aktiveringarna som GLSL. Samma uttryck som i natverk-cpu.js; proven kör
// båda sidorna mot varandra, så att de inte kan glida isär.
const AKTIVERING_GLSL = {
  'linjär': 'v',
  relu: 'max(v, vec4(0.0))',
  relu6: 'clamp(v, vec4(0.0), vec4(6.0))',
  hardswish: 'v * clamp(v + 3.0, vec4(0.0), vec4(6.0)) / 6.0',
  sigmoid: 'vec4(1.0) / (vec4(1.0) + exp(-v))',
}

function glslAktivering(namn = 'linjär') {
  const uttryck = AKTIVERING_GLSL[namn]
  if (!uttryck) throw new Error(`Okänd aktivering: ${namn}`)
  return uttryck
}

// Gemensam inledning: hur en tensor läses ur sin textur.
const INLEDNING = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

uniform sampler2D indata;
uniform ivec3 inForm;    // hojd, bredd, kanaler
uniform ivec3 utForm;
uniform ivec2 karna;     // hojd, bredd
uniform ivec2 steg;
uniform ivec2 start;     // hur langt utanfor bilden fonstret borjar
uniform sampler2D vikter;
uniform sampler2D bias;
uniform bool harBias;

out vec4 svar;

int grupper(int kanaler) { return (kanaler + 3) / 4; }

// Fyra kanaler ur indata. Utanfor bilden ar allt noll, precis som
// utfyllnaden i natverk-cpu.js.
vec4 lasIn(int y, int x, int grupp) {
  if (y < 0 || x < 0 || y >= inForm.x || x >= inForm.y) return vec4(0.0);
  return texelFetch(indata, ivec2(x * grupper(inForm.z) + grupp, y), 0);
}
`

function kompilera(gl, typ, källa) {
  const skuggare = gl.createShader(typ)
  gl.shaderSource(skuggare, källa)
  gl.compileShader(skuggare)
  if (!gl.getShaderParameter(skuggare, gl.COMPILE_STATUS)) {
    const logg = gl.getShaderInfoLog(skuggare)
    gl.deleteShader(skuggare)
    throw new Error(`Shadern gick inte att bygga: ${logg}`)
  }
  return skuggare
}

function länka(gl, fragmentkälla) {
  const program = gl.createProgram()
  const h = kompilera(gl, gl.VERTEX_SHADER, HÖRNSHADER)
  const f = kompilera(gl, gl.FRAGMENT_SHADER, fragmentkälla)
  gl.attachShader(program, h)
  gl.attachShader(program, f)
  gl.bindAttribLocation(program, 0, 'plats')
  gl.linkProgram(program)
  gl.deleteShader(h)
  gl.deleteShader(f)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const logg = gl.getProgramInfoLog(program)
    gl.deleteProgram(program)
    throw new Error(`Programmet gick inte att länka: ${logg}`)
  }
  return program
}

// --- shaders per op ---------------------------------------------------

// Vanlig faltning. Vikten ligger rad per utkanal; i bredden kärnan utrullad
// och inkanalerna i grupper om fyra.
function konvKälla(aktivering) {
  return `${INLEDNING}
void main() {
  ivec2 ut = ivec2(gl_FragCoord.xy);
  int utGrupper = grupper(utForm.z);
  int x = ut.x / utGrupper;
  int grupp = ut.x - x * utGrupper;
  int y = ut.y;
  int inGrupper = grupper(inForm.z);

  vec4 summa = vec4(0.0);
  for (int k = 0; k < 4; k++) {
    int utKanal = grupp * 4 + k;
    if (utKanal >= utForm.z) break;
    float s = 0.0;
    for (int ky = 0; ky < karna.x; ky++) {
      int iy = y * steg.x + ky - start.x;
      for (int kx = 0; kx < karna.y; kx++) {
        int ix = x * steg.y + kx - start.y;
        for (int g = 0; g < inGrupper; g++) {
          vec4 bild = lasIn(iy, ix, g);
          vec4 v = texelFetch(vikter, ivec2((ky * karna.y + kx) * inGrupper + g, utKanal), 0);
          // Kanaler bortom inForm.z ar nollade redan nar texturen fylls,
          // sa det racker med en rak skalarprodukt.
          s += dot(bild, v);
        }
      }
    }
    summa[k] = s;
  }
  if (harBias) summa += texelFetch(bias, ivec2(grupp, 0), 0);
  vec4 v = summa;
  svar = ${glslAktivering(aktivering)};
}
`
}

// Djupvis faltning: kanalen räknas mot sin egen kärna, aldrig mot någon
// annans. Vikten ligger som [kärna, kärna, kanaler], alltså samma
// gruppindelning som tensoren.
function djupkonvKälla(aktivering) {
  return `${INLEDNING}
void main() {
  ivec2 ut = ivec2(gl_FragCoord.xy);
  int utGrupper = grupper(utForm.z);
  int x = ut.x / utGrupper;
  int grupp = ut.x - x * utGrupper;
  int y = ut.y;

  vec4 summa = vec4(0.0);
  for (int ky = 0; ky < karna.x; ky++) {
    int iy = y * steg.x + ky - start.x;
    for (int kx = 0; kx < karna.y; kx++) {
      int ix = x * steg.y + kx - start.y;
      vec4 bild = lasIn(iy, ix, grupp);
      vec4 v = texelFetch(vikter, ivec2((ky * karna.y + kx) * utGrupper + grupp, 0), 0);
      summa += bild * v;
    }
  }
  if (harBias) summa += texelFetch(bias, ivec2(grupp, 0), 0);
  vec4 v = summa;
  svar = ${glslAktivering(aktivering)};
}
`
}

// Transponerad faltning med steg. Räknas utifrån utpunkten: bara de
// inpunkter som faktiskt bidrar besöks, och varje utvärde skrivs en gång.
function konvtransposeKälla(aktivering) {
  return `${INLEDNING}
void main() {
  ivec2 ut = ivec2(gl_FragCoord.xy);
  int utGrupper = grupper(utForm.z);
  int x = ut.x / utGrupper;
  int grupp = ut.x - x * utGrupper;
  int y = ut.y;
  int inGrupper = grupper(inForm.z);

  vec4 summa = vec4(0.0);
  for (int k = 0; k < 4; k++) {
    int utKanal = grupp * 4 + k;
    if (utKanal >= utForm.z) break;
    float s = 0.0;
    for (int ky = 0; ky < karna.x; ky++) {
      int talj = y + start.x - ky;
      if (talj < 0) continue;
      if (talj - (talj / steg.x) * steg.x != 0) continue;
      int iy = talj / steg.x;
      for (int kx = 0; kx < karna.y; kx++) {
        int taljX = x + start.y - kx;
        if (taljX < 0) continue;
        if (taljX - (taljX / steg.y) * steg.y != 0) continue;
        int ix = taljX / steg.y;
        for (int g = 0; g < inGrupper; g++) {
          vec4 bild = lasIn(iy, ix, g);
          vec4 v = texelFetch(vikter, ivec2((ky * karna.y + kx) * inGrupper + g, utKanal), 0);
          s += dot(bild, v);
        }
      }
    }
    summa[k] = s;
  }
  if (harBias) summa += texelFetch(bias, ivec2(grupp, 0), 0);
  vec4 v = summa;
  svar = ${glslAktivering(aktivering)};
}
`
}

// Linjär uppskalning. Hämtar fyra grannar och väger ihop dem för hand i
// stället för att lita på texturfiltrering: filtrering av flyttalstexturer
// kräver en utökning som inte finns överallt.
function uppskalaKälla(aktivering, hörnJusterad) {
  const skala = hörnJusterad
    ? 'vec2(utForm.x > 1 ? float(inForm.x - 1) / float(utForm.x - 1) : 0.0, ' +
      'utForm.y > 1 ? float(inForm.y - 1) / float(utForm.y - 1) : 0.0)'
    : 'vec2(float(inForm.x) / float(utForm.x), float(inForm.y) / float(utForm.y))'
  const punkt = hörnJusterad ? 'vec2(utPunkt) * s' : '(vec2(utPunkt) + 0.5) * s - 0.5'
  return `${INLEDNING}
void main() {
  ivec2 utPix = ivec2(gl_FragCoord.xy);
  int utGrupper = grupper(utForm.z);
  int x = utPix.x / utGrupper;
  int grupp = utPix.x - x * utGrupper;
  int y = utPix.y;

  vec2 s = ${skala};
  ivec2 utPunkt = ivec2(y, x);
  vec2 p = clamp(${punkt}, vec2(0.0), vec2(float(inForm.x - 1), float(inForm.y - 1)));
  int y0 = int(floor(p.x));
  int x0 = int(floor(p.y));
  int y1 = min(y0 + 1, inForm.x - 1);
  int x1 = min(x0 + 1, inForm.y - 1);
  float wy = p.x - float(y0);
  float wx = p.y - float(x0);

  vec4 a = lasIn(y0, x0, grupp);
  vec4 b = lasIn(y0, x1, grupp);
  vec4 c = lasIn(y1, x0, grupp);
  vec4 d = lasIn(y1, x1, grupp);
  vec4 v = mix(mix(a, b, wx), mix(c, d, wx), wy);
  svar = ${glslAktivering(aktivering)};
}
`
}

// Addition av två lager, för genvägarna i nätet.
function adderaKälla(aktivering) {
  return `${INLEDNING}
uniform sampler2D andra;
void main() {
  ivec2 ut = ivec2(gl_FragCoord.xy);
  vec4 v = texelFetch(indata, ut, 0) + texelFetch(andra, ut, 0);
  svar = ${glslAktivering(aktivering)};
}
`
}

function aktiveringKälla(aktivering) {
  return `${INLEDNING}
void main() {
  vec4 v = texelFetch(indata, ivec2(gl_FragCoord.xy), 0);
  svar = ${glslAktivering(aktivering)};
}
`
}

export const KÄLLOR = {
  konv: konvKälla,
  djupkonv: djupkonvKälla,
  konvtranspose: konvtransposeKälla,
  uppskala: uppskalaKälla,
  addera: adderaKälla,
  aktivering: aktiveringKälla,
}

// --- texturer ---------------------------------------------------------

export function grupper(kanaler) {
  return Math.ceil(kanaler / 4)
}

// En NHWC-tensor packad till den texturform shadern väntar sig.
export function tillTextur(data, höjd, bredd, kanaler) {
  const g = grupper(kanaler)
  const ut = new Float32Array(höjd * bredd * g * 4)
  for (let y = 0; y < höjd; y++) {
    for (let x = 0; x < bredd; x++) {
      for (let c = 0; c < kanaler; c++) {
        const grupp = (c / 4) | 0
        ut[((y * bredd * g) + x * g + grupp) * 4 + (c % 4)] = data[(y * bredd + x) * kanaler + c]
      }
    }
  }
  return { data: ut, bredd: bredd * g, höjd }
}

// Och tillbaka.
export function frånTextur(data, höjd, bredd, kanaler) {
  const g = grupper(kanaler)
  const ut = new Float32Array(höjd * bredd * kanaler)
  for (let y = 0; y < höjd; y++) {
    for (let x = 0; x < bredd; x++) {
      for (let c = 0; c < kanaler; c++) {
        const grupp = (c / 4) | 0
        ut[(y * bredd + x) * kanaler + c] =
          data[((y * bredd * g) + x * g + grupp) * 4 + (c % 4)]
      }
    }
  }
  return ut
}

// Vikter till textur. En rad per utkanal; i bredden kärnan utrullad och
// inkanalerna i grupper om fyra. Kanaler bortom antalet lämnas som noll, så
// att shadern kan ta hela skalärprodukten utan att räkna kanter.
export function viktTextur(vikt, { kärna, in: kIn, ut: kUt }) {
  const g = grupper(kIn)
  const bredd = kärna * kärna * g
  const ut = new Float32Array(kUt * bredd * 4)
  for (let k = 0; k < kUt; k++) {
    for (let ky = 0; ky < kärna; ky++) {
      for (let kx = 0; kx < kärna; kx++) {
        for (let c = 0; c < kIn; c++) {
          const grupp = (c / 4) | 0
          const kol = (ky * kärna + kx) * g + grupp
          ut[(k * bredd + kol) * 4 + (c % 4)] = vikt[((k * kärna + ky) * kärna + kx) * kIn + c]
        }
      }
    }
  }
  return { data: ut, bredd, höjd: kUt }
}

// Djupvis vikt: [kärna, kärna, kanaler] blir en rad, kärnan utrullad i
// bredden med samma gruppindelning som tensoren.
export function djupViktTextur(vikt, { kärna, in: kanaler }) {
  const g = grupper(kanaler)
  const bredd = kärna * kärna * g
  const ut = new Float32Array(bredd * 4)
  for (let ky = 0; ky < kärna; ky++) {
    for (let kx = 0; kx < kärna; kx++) {
      for (let c = 0; c < kanaler; c++) {
        const grupp = (c / 4) | 0
        ut[((ky * kärna + kx) * g + grupp) * 4 + (c % 4)] = vikt[(ky * kärna + kx) * kanaler + c]
      }
    }
  }
  return { data: ut, bredd, höjd: 1 }
}

export function biasTextur(bias, kanaler) {
  const g = grupper(kanaler)
  const ut = new Float32Array(g * 4)
  for (let c = 0; c < kanaler; c++) ut[c] = bias[c]
  return { data: ut, bredd: g, höjd: 1 }
}

// --- körningen --------------------------------------------------------

export function harStöd(gl) {
  return Boolean(gl) && Boolean(gl.getExtension('EXT_color_buffer_float'))
}

export function sammaUt(in_, steg) {
  return Math.ceil(in_ / steg)
}

export function sammaStart(in_, ut, kärna, steg) {
  return Math.floor(Math.max(0, (ut - 1) * steg + kärna - in_) / 2)
}

export function skapaGLNät(gl) {
  if (!harStöd(gl)) {
    throw new Error('WebGL2 utan flyttalsmål räcker inte för nätet')
  }
  const program = new Map()
  const texturer = []
  const ramar = []

  // En triangel som täcker hela rutan. Två trianglar ritar samma yta men med
  // en söm i diagonalen; en enda räcker och är billigare.
  const buffert = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buffert)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const vao = gl.createVertexArray()
  gl.bindVertexArray(vao)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  gl.bindVertexArray(null)

  function hämtaProgram(typ, aktivering, extra = '') {
    const nyckel = `${typ}|${aktivering}|${extra}`
    let p = program.get(nyckel)
    if (!p) {
      const bygg = KÄLLOR[typ]
      if (!bygg) throw new Error(`Okänt lager: ${typ}`)
      p = länka(gl, bygg(aktivering, extra === 'hörn'))
      program.set(nyckel, p)
    }
    return p
  }

  function skapaTextur({ data, bredd, höjd }) {
    const t = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, bredd, höjd, 0, gl.RGBA, gl.FLOAT, data ?? null)
    texturer.push(t)
    return { textur: t, bredd, höjd }
  }

  function skapaRam(mål) {
    const ram = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, ram)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, mål.textur, 0)
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER)
    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error(`Målbufferten duger inte: 0x${status.toString(16)}`)
    }
    ramar.push(ram)
    return ram
  }

  // Kör ett lager och lämnar tillbaka måltensoren.
  function drag(typ, { aktivering = 'linjär', inTextur, inForm, utForm, kärna = [1, 1],
    steg = [1, 1], start = [0, 0], vikter = null, bias = null, andra = null,
    hörnJusterad = false }) {
    const p = hämtaProgram(typ, aktivering, hörnJusterad ? 'hörn' : '')
    const mål = skapaTextur({
      data: null,
      bredd: utForm[1] * grupper(utForm[2]),
      höjd: utForm[0],
    })
    const ram = skapaRam(mål)
    gl.useProgram(p)
    gl.bindVertexArray(vao)
    gl.viewport(0, 0, mål.bredd, mål.höjd)

    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, inTextur.textur)
    gl.uniform1i(gl.getUniformLocation(p, 'indata'), 0)
    if (vikter) {
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_2D, vikter.textur)
      gl.uniform1i(gl.getUniformLocation(p, 'vikter'), 1)
    }
    if (bias) {
      gl.activeTexture(gl.TEXTURE2)
      gl.bindTexture(gl.TEXTURE_2D, bias.textur)
      gl.uniform1i(gl.getUniformLocation(p, 'bias'), 2)
    }
    if (andra) {
      gl.activeTexture(gl.TEXTURE3)
      gl.bindTexture(gl.TEXTURE_2D, andra.textur)
      gl.uniform1i(gl.getUniformLocation(p, 'andra'), 3)
    }
    gl.uniform1i(gl.getUniformLocation(p, 'harBias'), bias ? 1 : 0)
    gl.uniform3i(gl.getUniformLocation(p, 'inForm'), inForm[0], inForm[1], inForm[2])
    gl.uniform3i(gl.getUniformLocation(p, 'utForm'), utForm[0], utForm[1], utForm[2])
    gl.uniform2i(gl.getUniformLocation(p, 'karna'), kärna[0], kärna[1])
    gl.uniform2i(gl.getUniformLocation(p, 'steg'), steg[0], steg[1])
    gl.uniform2i(gl.getUniformLocation(p, 'start'), start[0], start[1])

    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.bindVertexArray(null)
    return { textur: mål, ram, form: utForm }
  }

  function läsUt({ textur, ram, form }) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, ram)
    const rå = new Float32Array(textur.bredd * textur.höjd * 4)
    gl.readPixels(0, 0, textur.bredd, textur.höjd, gl.RGBA, gl.FLOAT, rå)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    return frånTextur(rå, form[0], form[1], form[2])
  }

  function frigör() {
    for (const t of texturer) gl.deleteTexture(t)
    for (const r of ramar) gl.deleteFramebuffer(r)
    for (const p of program.values()) gl.deleteProgram(p)
    gl.deleteBuffer(buffert)
    gl.deleteVertexArray(vao)
    texturer.length = 0
    ramar.length = 0
    program.clear()
  }

  // Kör ett helt nät ur en läst viktfil.
  function kör(modell, indata) {
    const inTextur = skapaTextur(tillTextur(
      indata.data, indata.höjd, indata.bredd, indata.kanaler))
    let aktuell = {
      textur: inTextur,
      ram: null,
      form: [indata.höjd, indata.bredd, indata.kanaler],
    }
    const mellanlager = []
    for (const lager of modell.lager) {
      const [h, b, c] = aktuell.form
      const vikt = lager.vikt === undefined ? null : modell.block[lager.vikt]
      const biasData = lager.bias === undefined || lager.bias === null
        ? null : modell.block[lager.bias]
      let utForm
      let val = { inTextur: aktuell.textur, inForm: aktuell.form, aktivering: lager.aktivering }
      if (lager.typ === 'konv' || lager.typ === 'djupkonv') {
        const steg = lager.steg ?? 1
        const utH = sammaUt(h, steg)
        const utB = sammaUt(b, steg)
        const utC = lager.typ === 'konv' ? lager.ut : c
        utForm = [utH, utB, utC]
        val = {
          ...val,
          kärna: [lager.kärna, lager.kärna],
          steg: [steg, steg],
          start: [
            sammaStart(h, utH, lager.kärna, steg),
            sammaStart(b, utB, lager.kärna, steg),
          ],
          vikter: skapaTextur(lager.typ === 'konv'
            ? viktTextur(vikt, lager)
            : djupViktTextur(vikt, { kärna: lager.kärna, in: c })),
          bias: biasData ? skapaTextur(biasTextur(biasData, utC)) : null,
        }
      } else if (lager.typ === 'konvtranspose') {
        const steg = lager.steg ?? 2
        utForm = [h * steg, b * steg, lager.ut]
        const kant = Math.floor(Math.max(0, lager.kärna - steg) / 2)
        val = {
          ...val,
          kärna: [lager.kärna, lager.kärna],
          steg: [steg, steg],
          start: [kant, kant],
          vikter: skapaTextur(viktTextur(vikt, lager)),
          bias: biasData ? skapaTextur(biasTextur(biasData, lager.ut)) : null,
        }
      } else if (lager.typ === 'uppskala') {
        utForm = [lager.höjd, lager.bredd, c]
        val = { ...val, hörnJusterad: Boolean(lager.hörnJusterad) }
      } else if (lager.typ === 'addera') {
        utForm = aktuell.form
        val = { ...val, andra: mellanlager[lager.från].textur }
      } else if (lager.typ === 'aktivering') {
        utForm = aktuell.form
      } else {
        throw new Error(`Okänt lager: ${lager.typ}`)
      }
      aktuell = drag(lager.typ, { ...val, utForm })
      mellanlager.push(aktuell)
    }
    const data = läsUt(aktuell)
    return { höjd: aktuell.form[0], bredd: aktuell.form[1], kanaler: aktuell.form[2], data }
  }

  return { drag, läsUt, skapaTextur, kör, frigör, aktivera }
}
