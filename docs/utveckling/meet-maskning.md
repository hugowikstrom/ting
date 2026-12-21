# Meet: skarpare mask och egna bakgrunder

Arbetet utgick från en önskan: *"meet försök att maska ansiktet så att vi kan
blurra bakgrunden eller ha en bakgrund som vi väljer eller laddar upp"*.

Den här loggen beskriver vad som byggdes, vilka siffror det gav, och vad som
undersöktes men inte byggdes.

## Utgångsläget

`web/meet/urskiljning.js` skiljer person från rum utan modellfil. Den räknar i
160×90 och väger samman en bakgrundsmodell, två färghistogram och
rörelseenergi. Masken skalades sedan rakt upp till dukens storlek med
`drawImage`. Vid 1280 bildpunkters bredd blev varje maskpunkt en fyrkant på
åtta gånger åtta bildpunkter, och kanten runt hår och axlar följde ingenting i
bilden.

`web/meet/bakgrundsmotor.js` ritar om bilden, mäter tiden per ruta och trappar
ned upplösningen när maskinen inte hinner. En vakthund läser
`getVideoPlaybackQuality().totalVideoFrames` på det fångade spåret och stänger
av effekten om inga nya rutor kommer på fyra sekunder. Den byggdes efter en
kapplöpning vid bakgrundsbyten och är orörd här.

## Del 1: det som går utan en inlärd modell

### Kantfilter mot kamerabilden

`web/meet/kantfilter.js` är ett *guidat filter* (He, Sun och Tang, 2010) i
dess snabba form. För varje litet fönster i maskupplösningen anpassas masken
`p` till kamerabildens luma `I` som en rak linje:

```
a = kovarians(I, p) / (varians(I) + eps)
b = medel(p) - a · medel(I)
q = a · I + b
```

Poängen är att `a` och `b` varierar långsamt. De beskriver *sambandet* mellan
ljus och mask, inte masken själv, och går därför att skala upp utan att något
går förlorat. Först därefter sätts den fullstora ledningsbilden in. Masken får
då bildens egna kanter: där ljuset byter i bilden byter masken med.

Det är samma sak som en joint bilateral upsample löser, men med regression i
stället för vikter. Regressionen är billigare och tål brus bättre.

`eps` styr hur hårt masken får följa bilden. Litet `eps` ger skarpare hår men
mer brus; stort `eps` närmar sig en vanlig lådsuddning.

### Tidsutjämning

Varje ruta tröskas för sig, så kanten flimrar mellan rutor. Filtret väger in
föregående rutas mask med en kvadratisk svarskurva:

```
takt = grund + (1 - grund) · min(1, |ändring| / tröskel)²
```

Små ändringar - flimmer - dämpas hårt. Stora ändringar - rörelse - släpps
nästan rakt igenom, så att en snabb rörelse inte ger eftersläp. En rak kurva
provades först; den dämpade flimret för lite innan den började släpa.

Urskiljningen jämnar redan masken över tid i 160×90 (`stigning`/`fallning`).
Det som läggs till här är utjämning av den *förfinade* masken i full
upplösning, och det är en annan sak: den skarpa kanten rör sig mer per ruta än
den grova gjorde, just för att den är skarp.

### Så mättes kvaliteten

`tests/meet/kantmatning.mjs` kör provsekvenserna i `tests/meet/urskiljning-prov.mjs`
i två upplösningar samtidigt: 160×90 som urskiljningen räknar i, och en större
som masken ska ritas ut i. Sanningen hämtas i den större. Tre vägar jämförs:
rak uppskalning, kantfilter utan tidsminne, och kantfilter med.

Hela rutans IoU döljer det som skiljer, eftersom en bildpunkt långt inne i
personen blir rätt med alla tre. Därför mäts också *kantbandet*: bara de
bildpunkter som ligger inom tre steg från den sanna gränsen. Det är där håret
och axlarna sitter.

Mask 160×90 till 320×180, 24 mätta rutor per scen, sju scener:

| metod | IoU % | kantband % | absfel % | flimmer % | ms/ruta |
| --- | --- | --- | --- | --- | --- |
| rak uppskalning | 66,5 | 71,9 | 10,70 | 0,179 | 0 |
| bara kantfilter | 67,1 | 77,3 | 10,14 | 0,197 | 1,6 |
| kantfilter + tid | 67,1 | 77,0 | 10,17 | 0,184 | 1,6 |

Läst rad för rad: kantfiltret flyttar 5,4 enheter av kantbandet från fel till
rätt. Den skarpare kanten rör sig mer mellan rutor, så flimret stiger från
0,179 till 0,197. Tidsutjämningen tar tillbaka 72 % av den ökningen och kostar
0,3 enheter av kantvinsten. Netto: betydligt skarpare kant, i praktiken samma
flimmer som förut.

IoU rör sig lite, och det är väntat. Två av de sju scenerna - `frusen` och
`likvagg` - är fall där urskiljningen inte hittar personen alls. Där hjälper
ingen förfining, och de drar ner snittet för alla tre metoderna lika.

Värdena `radie 3`, `eps 0,002`, `tidsvikt 0,28` och `tidströskel 0,25` är
framsökta med samma skript. Större radie och mindre eps ger skarpare kant men
mer flimmer och högre kostnad; de valda ligger på knäet av den kurvan.

### Så mättes kostnaden

`scripts/prestanda-meet-bakgrund.mjs` kör motorn i Chrome med låtsaskamera och
mäter med och utan förfining omväxlande, i omkastad ordning varannat varv, så
att en tillfällig belastning inte hamnar på bara den ena sidan.

På maskinen som byggde det här, som körde flera tunga jobb samtidigt:

| läge | bilder/s | ms/ruta | varav mask | varav kant |
| --- | --- | --- | --- | --- |
| oskarp, utan kantfilter | 19,9 | 11,46 | 3,96 | — |
| oskarp, med kantfilter | 19,3 | 15,49 | 4,35 | 3,15 |
| skog, utan kantfilter | 19,7 | 9,49 | 4,86 | — |
| skog, med kantfilter | 19,2 | 12,31 | 4,47 | 3,14 |

Kantfiltret kostar drygt 3 ms per ruta av de 41,7 ms som finns vid 24 bilder i
sekunden. Bildfrekvensen sjunker ungefär en halv bild i sekunden.

Att grundnivån är 19,9 och inte 24 är maskinens fortlöpande belastning, inte
effekten: den siffran gäller lika för båda raderna, och det är skillnaden
mellan raderna som säger något.

Förfiningen gjordes först 480 bildpunkter bred och kostade då 7,2 ms. En
uppdelad mätning visade var tiden gick: avläsningen av ledningsbilden
(`drawImage` plus `getImageData`) tog ungefär hälften, själva räkningen
resten, och båda skalar med ytan. Vid 320 bildpunkter föll kostnaden till
3,1 ms medan kantvinsten i stort sett stod kvar. Dessutom skrivs numera bara
alfakanalen per ruta; de tre färgkanalerna är vita och sätts en gång per
storlek.

### På en svagare maskin

Trappan i `bakgrundsmotor.js` har fått en `kantbredd` per steg:

| steg | maskbredd | utbredd | kantbredd |
| --- | --- | --- | --- |
| 0 | 160 | 1280 | 320 |
| 1 | 160 | 960 | 320 |
| 2 | 112 | 640 | 224 |
| 3 | 80 | 480 | 0 |

Nedersta steget har förfiningen av. En maskin som inte hinner tappar alltså
först upplösning, sedan den skarpa kanten, och först därefter hela effekten.
Det är ett billigare steg att falla till än det fanns förut.

Går kantduken inte att förbereda alls - slut på minne, en webbläsare som
vägrar - ritas masken rakt upp som förut. Ett fel där får inte kasta ut ur
`starta` och lämna användaren utan bild.

### Egna bakgrunder

En uppladdad bakgrund är användarens egen data. Den får inte läcka till andra
deltagare, och den ska följa med kontots export.

Ting:s Drive är gemensam för hela kontoret - det finns inget ägarfält och
ingen användare i `driv.lista`. Att lägga bilden där hade gjort den synlig för
alla kollegor. Bakgrunderna fick därför ett eget utrymme:

```
data/moten/bakgrunder/<ägare>/<id>.json   metadata
data/moten/bakgrunder/<ägare>/<id>.png    bilden, som en vanlig fil
```

*Sökvägen bär ägaren.* Varje funktion i `server/motesbakgrunder.mjs` kräver
ägaren som argument, och routen i `server/ting.mjs` hämtar alltid med
`aktuell.id` - aldrig med ett id ur adressen. Ber en deltagare om någon annans
bild letas den i fel katalog och finns inte. Det är ingen kontroll som kan
glömmas bort i en ny kodväg: det finns ingen väg till bilden som inte går
genom ägarens katalog.

Provet `tests/moten-api/bakgrunder.test.mjs` loggar in två konton, låter båda
gå in i samma möte, och ber sedan om den andras bild med dess riktiga id.
Att provet faktiskt biter kontrollerades genom att tillfälligt låta läsningen
leta i alla ägarkataloger: då föll just det provet, och bara det.

Innehållet avgör formatet, inte filnamnet. En HTML-sida som heter `.png` tas
inte emot. Taket är 8 MB och tolv bakgrunder per användare.

Exporten (`/api/export?app=meet`) lägger den egna användarens bakgrunder under
`Meet/bakgrunder/`. Någon annans följer aldrig med.

Bilden skalas och beskärs av samma kod som de inbyggda bakgrunderna: den
täcker rutan utan att förvrängas, och överskottet beskärs centrerat. Kontrollerat
i webbläsare med en avsiktligt bred bild (1200×400 i en 1280×720-ruta); alla
fyra hörn fylldes av bilden.

## Del 2: en inlärd modell

Den enklare metoden blir aldrig bra på hår och glasögon. Riktig kvalitet
kräver ett litet inlärt nät. Modellfilen är *inte* nedladdad - Hugo ska säga
ja eller nej först. Det som byggdes är kedjan omkring den.

### Vad som finns att använda

**MediaPipe SelfieSegmenter, landskapsvarianten.**

| | |
| --- | --- |
| Fil | `selfie_segmenter_landscape.tflite` |
| Storlek | 250 177 byte |
| Licens | Apache License, Version 2.0 |
| In | 1×144×256×3, RGB i [0,0 – 1,0] |
| Ut | 1×144×256×1, mask i [0 – 1] |
| Upphov | Tingbo Hou, Siargey Pisarchyk, Karthik Raveendran, Google, 6 maj 2021 |

Licensen är läst i Googles eget modellkort, som skriver ut `LICENSED UNDER`
och `Apache License, Version 2.0`. Modellkortet beskriver arkitekturen som
"MobileNetV3-like with customized decoder blocks for real-time performance"
och anger uttryckligen videomöten som avsedd användning.

Det finns också en kvadratisk variant, `selfie_segmenter.tflite`, 256×256.
Landskapsvarianten passar en videoruta bättre och är mindre.

Att hämta den: `litert-community/MediaPipe-ImageSegmenter-Selfie-Landscape`
på Hugging Face, som Googles egen dokumentationssida för Image Segmenter
länkar till.

**Arkitekturen, så långt den är känd utan filen.** Första lagret är en
`Conv2D` med kärnan 16×3×3×3 och steg 2, alltså 144×256×3 till 72×128×16, med
hardswish. Mittlagren är djupvis separerade faltningar i MobileNetV3:s form.
Sista lagret är en `Convolution2DTransposeBias` med kärnan 1×2×2×16 och steg
2, följd av en logistisk funktion. Vikterna är f16-kvantiserade och ligger
bakom `Dequantize`-noder.

`Convolution2DTransposeBias` är en egen op som MediaPipe lagt till i TFLite -
den finns inte i standarduppsättningen. För oss spelar det ingen roll: vi
skriver ändå inferensen själva, och den opens matematik är transponerad
faltning plus bias, vilket `konvtranspose` redan gör.

**Hur vikterna kommer ut.** En `.tflite`-fil är en FlatBuffer. Den innehåller
tensorernas former, operatorerna och vikterna som sammanhängande byteblock.
Att läsa den kräver ingen biblioteksinstallation i ting: omvandlingen är ett
engångsarbete utanför servern, och resultatet checkas in som en viktfil i
vårt eget format. Ingen ny körtidsberoende, ingen CDN, inget skript utifrån.

**Vad som inte duger.** MODNet är Apache 2.0 men dess ONNX-filer är 6,6 MB
kvantiserat och 26 MB i full precision. Det är för tungt att hämta och för
tungt att räkna i en handskriven WebGL-kedja. PP-HumanSeg hittade jag varken
storlek eller licens för med tillräcklig säkerhet för att föreslå den.
Qualcomms ompaketering av samma MediaPipe-modell ligger under deras egen
licens för den körbara modellen och är därför sämre än originalet.

### Vad som är byggt

Hela kedjan utom vikterna.

- `web/meet/vikter.js` - viktformatet. `TINGNAT1`, ett JSON-huvud som räknar
  upp lager och block, och vikterna efter. f32 eller f16; f16 packas upp vid
  läsningen. Licensen står i huvudet: en modell som serveras från ting:s egen
  server ska bära sin licens i filen, inte bara i ett dokument bredvid. En
  skadad fil vägrar läsas i stället för att tolkas som något annat, och ett
  lager vars form inte stämmer med sitt block avvisas.
- `web/meet/natverk-cpu.js` - alla ops på processorn: `konv`, `djupkonv`,
  `konvtranspose`, `uppskala`, `addera`, och aktiveringarna linjär, relu,
  relu6, hardswish och sigmoid. Den är både facit och reserv.
- `web/meet/natverk-gl.js` - samma ops i WebGL2. Tensorerna ligger som
  RGBA32F-texturer med fyra kanaler per texel; vikterna i en egen textur, en
  rad per utkanal. Varje op är ett helskärmsdrag.

Utfyllnaden följer TFLites regel: `ut = ceil(in/steg)`, och den udda
bildpunkten hamnar *efter*, inte före. För modellens egna mått - 144 och 256
med kärna 3 och steg 2 - blir utfyllnaden före noll. Ett nät som fyller ut
symmetriskt ger en mask som sitter en halv bildpunkt fel i varje lager, och
felen staplas. Det finns ett eget prov för just det.

### Så vet vi att matematiken stämmer

Utan modellfil går det ändå att veta.

`tests/meet/natverk.test.mjs` kör varje op med vikter som är små nog att räkna
ut för hand, och jämför med det uträknade talet. En 3×3-faltning med idel
ettor över bilden 1…9 ska ge 45 i mitten och 12 i hörnet. En transponerad
faltning med 2×2-kärna och steg 2 ska kopiera ut varje inpunkt till sin egen
2×2-ruta. Och så vidare, tjugo prov.

`scripts/e2e-natverk.mjs` kör sedan samma handgjorda vikter genom *båda*
sidorna i en riktig webbläsare och jämför bildpunkt för bildpunkt - 39
kontroller, alla gröna, största skillnad under 2·10⁻⁴. Shaders går inte att
stega igenom, och ett fel i en shader ser ut som ett fel i vikterna; den här
jämförelsen är det enda sättet att skilja dem åt. Sista kontrollen kör
modellens egna mått, 144×256×3 till 72×128×16.

Tiderna därifrån säger inget om riktig maskinvara: webbläsartestet kör utan
grafikkort, så WebGL går genom en programvarurenderare.

### Vad som står kvar

- Modellfilen. Hämtas inte förrän Hugo sagt ja.
- Verktyget som läser `.tflite` och skriver vår viktfil. Det går inte att
  skriva färdigt utan en fil att prova mot.
- Mellanlagren. Vi känner första och sista lagret men inte de däremellan; de
  läses ur filen när den finns.
- Kopplingen in i `bakgrundsmotor.js`. Nätet ska ge masken, och kantfiltret
  ska förfina den mot kamerabilden precis som nu - de två ersätter inte
  varandra, de sitter efter varandra. Nätet i 144×256 är fortfarande grövre än
  duken.
