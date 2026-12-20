# Bakgrunder i Meet — urskiljning av person och rum

Arbetet gjordes i git-arbetsträdet `ting-meet` på grenen `meet-bakgrund`, mot
en demokopia på port 8313 med egen datakatalog. Den skarpa tjänsten rördes
inte.

## Vad som var fel

`startaBakgrund` i `web/meet/app.js` gjorde ingen urskiljning alls. Den ritade
en suddig eller tonad yta över hela rutan och klippte sedan ut en **fast
ellips** mitt i bilden:

```js
ctx.ellipse(canvas.width / 2, canvas.height * 0.56,
  canvas.width * 0.30, canvas.height * 0.46, 0, 0, Math.PI * 2)
```

Det är en oval stans på en bestämd plats, inte en människa. Satt man vid sidan,
lutade sig fram eller rörde armarna blev det fel.

## Vad plattformen själv kunde erbjuda

Chrome kan på vissa plattformar sudda bakgrunden direkt i mediaspåret. Det
kontrollerades i den Chrome som finns på maskinen:

- **Google Chrome 158.0.8127.88, Linux.**
- `navigator.mediaDevices.getSupportedConstraints()` räknar upp 38 villkor.
  `backgroundBlur` finns **inte** med. Inte heller `eyeGazeCorrection` eller
  `faceFraming`.
- `MediaStreamTrack.getCapabilities()` på ett kameraspår saknar `backgroundBlur`.
- `applyConstraints({ advanced: [{ backgroundBlur: true }] })` kastar inget fel
  (avancerade villkor som inte stöds ignoreras tyst) men `getSettings()` får
  aldrig något `backgroundBlur`-värde.
- Samma resultat med `--enable-blink-features=MediaStreamTrackBackgroundBlur`
  och `--enable-features=MediaFoundationCameraEffects,CameraMicEffects`. Den
  vägen är Windows- och ChromeOS-specifik.
- Däremot finns `MediaStreamTrackProcessor`, `MediaStreamTrackGenerator`,
  `VideoFrame`, `OffscreenCanvas`, WebGL2 och WebGPU.

Slutsats: ingen plattformshjälp att få här. Koden frågar ändå efter den först
(`plattformenKan()` i `web/meet/bakgrundsmotor.js`) och använder den när den
finns, eftersom den ger bäst kvalitet till lägst kostnad på Windows, ChromeOS
och nyare macOS. Där slås den på och ingen egen ritning sker alls.

## Vägen som valdes

Ingen modellfil, inget bibliotek, ingen byggkedja. Urskiljningen är skriven
här och ligger i `web/meet/urskiljning.js`, helt utan DOM-beroenden, så att den
går att pröva utan webbläsare.

Den väger samman tre ledtrådar per bildpunkt, i en upplösning på 160×90:

1. **Bakgrundsmodell över tid.** Löpande medelvärde och varians i Y, Cb och Cr
   per bildpunkt. Uppdateras bara där masken säger bakgrund.
2. **Rörelse**, dels från ruta till ruta, dels ett minne som räcker några
   sekunder bakåt.
3. **Personens färgpalett**, lärd av de bildpunkter som rörelsen och modellen
   redan är säkra på. Den används bara för att växa ut ett område som redan är
   hittat, aldrig för att starta ett nytt, och den får bara bära masken
   omkring nio procent av rutans bredd bort från närmaste frö.

Det som fick allt att lossna var **den gissade bakgrundsplåten**. Rörelsen över
de senaste sekunderna fylls inåt till ett hölje. Bildpunkter innanför höljet
som aldrig har synts som tomt rum får sitt bakgrundsvärde gissat ur de
omgivande kända bildpunkterna, med en bildpyramid (push–pull) och några
utjämningsvarv. Väggen bakom en människa är nästan alltid jämn, och det som är
permanent dolt syns ändå aldrig. Därefter är urskiljningen vanlig subtraktion
mot en bakgrund som finns, också mitt på en orörlig överkropp.

Utan den gissningen fastnade allt i ett moment 22: masken behöver en riktig
bakgrund för att hitta personen, och bakgrunden behöver masken för att veta var
personen inte är. Mätningarna under arbetet gick från 45 % till 65 % i snitt
när pyramidfyllningen kom på plats.

Övriga delar: hysteres med två trösklar, morfologisk öppning och stängning,
ifyllning av det som masken omsluter, bortfiltrering av för små områden,
utjämning över tid och en mjukad kant som dras in en bit vid utritningen.

### Två rumsliga antaganden, båda redovisade

- **Rummet söks inte från rutans underkant** när masken fylls inåt. En människa
  framför en kamera går nästan alltid ända ned i bild, och remsan under henne
  hör till henne. Syns golvet under henne når sökningen ändå dit runt sidorna.
  Det här enda antagandet lyfte snittet från 25 % till 42 %.
- Ingenting annat antar var personen sitter eller vilken form hon har.

### Starten är medvetet försiktig

Första bildrutan förklaras helt och hållet bakgrund. Ingen kan avgöra på en
enda stillbild vad som är ett fönster och vad som är en människa, så modulen
svarar hellre "vet inte" (`tillstånd: 'osäker'`) och renderaren visar då
bara den valda bakgrunden eller en suddig bild. Efter några sekunders normal rörelse är personen ofta hittad,
och färgpaletten håller kvar henne även när hon sitter stilla. Står ingenting
alls att finna efter fyra sekunder säger gränssnittet "Rör dig gärna lite, så
hittar bakgrunden dig".

### Läs in rummet

I bakgrundsvalet finns **Läs in rummet**: en nedräkning på tre sekunder, man
kliver ur bild, och ting sparar hur rummet ser ut tomt. Då blir urskiljningen
ren subtraktion mot en känd bakgrund, och kvaliteten stiger från 65 % till
91 % i snitt. Det är frivilligt och behövs inte för att effekten ska fungera,
men det är den enda vägen till en bra mask för den som sitter blick stilla
eller har kläder i väggens färg.

## Hur bra masken blev, mätt

Provmaterialet (`tests/meet/urskiljning-prov.mjs`) är syntetiska sekvenser med
känd sanning: ett rum med vägg, fönster, bokhylla, tavla och kamerabrus, och
en eller två personer med hår, hud och kläder. Varje ruta ritas i tredubbel
upplösning och skalas ned med lådfilter, så att masken får samma mjuka kanter
att arbeta med som i ett riktigt samtal. 120 rutor per scen, de 24 första
räknas inte men körs.

Måttet är snitt över union (IoU) mellan mask och sanning, i snitt över
sekvensen. "Fast ellips" är den lösning som ersattes, mätt på samma material.

| Sekvens | Fast ellips | Ny, automatiskt | Ny, rummet inläst |
| --- | --- | --- | --- |
| sitter still | 58,5 % | **97,9 %** | 98,6 % |
| rör armarna | 57,0 % | **82,4 %** | 96,6 % |
| lutar sig åt sidan | 45,0 % | **66,9 %** | 95,9 % |
| två personer i bild | 52,5 % | **88,7 %** | 96,4 % |
| skiftande ljus | 58,5 % | **92,4 %** | 94,9 % |
| rör sig inte alls | 58,3 % | 0 % (osäker) | **98,7 %** |
| tröja i väggens ton | 58,5 % | 25,2 % | 57,5 % |
| **snitt** | **55,5 %** | **64,8 %** | **91,2 %** |

Kompletterande siffror för det automatiska läget: andelen av personen som
missas är 0,5 % (sitter still), 4,7 % (armar), 1,1 % (lutar), 2,1 % (två
personer) och 5,0 % (ljus). Andelen bakgrund som läcker in i masken är 0,6 %,
6,6 %, 18,2 %, 6,6 % respektive 1,1 %. Den fasta ellipsen läcker 23–30 % i
samtliga sekvenser. Flimret — hur mycket masken i snitt ändrar sig per
bildruta, i andel av full alfa — ligger på 0,05–0,61 %. Den sämsta enskilda
bildrutan i varje sekvens ligger på 62–97 % i det automatiska läget.

Mätningen körs om med `node tests/meet/matning.mjs`, som skriver tre rader per
scen: automatiskt läge, inläst rum och den fasta ellipsen. Med `--bilder` sparas
en bild per scen under `var/urskiljning/` med kamerabild, sanning och mask
sida vid sida (grönt där masken och sanningen är överens, rött där de inte är
det). De granskades under arbetet.

## Prestanda

Mätt i Chrome 158 på en AMD Ryzen AI 9 HX 470, med en 1280×720-fil som
låtsaskamera. `rutMs` är hela bildrutans eget arbete, `maskMs` den del som är
urskiljningen.

| Upplösning | Läge | Bildrutor/s | Per ruta | Varav mask | Nedtrappning |
| --- | --- | --- | --- | --- | --- |
| 640×360 | oskarp | 30,0 | 10,8 ms | 4,8 ms | nej |
| 640×360 | utbytt bild | 30,0 | 10,2 ms | 4,8 ms | nej |
| 1280×720 | oskarp | 21,2 | 13,0 ms | 4,9 ms | nej |
| 1280×720 | utbytt bild | 20,9 | 9,9 ms | 4,9 ms | nej |

Bildfrekvensen på 720p bestäms av källan (låtsaskameran ger drygt 20 rutor i
sekunden från filen), inte av ritandet: det egna arbetet tar 10–13 ms av
33 ms, alltså omkring en tredjedel.

Två optimeringar gjorde den skillnaden:

- **Oskärpan ritas i kvartsstorlek** och skalas upp igen. Samma resultat för
  ögat, en fjärdedels yta att sudda. Oskarp 720p gick från 45,7 ms till
  30,5 ms per ruta.
- **Allt komponeras på en enda duk** i tre drag — kamerabilden, masken som
  klipper med `destination-in`, bakgrunden som läggs under med
  `destination-over` — i stället för att först klippa ut personen på en egen
  duk. 30,5 ms till 13,0 ms.

Urskiljningen själv, mätt i Node utan webbläsare
(`tests/meet/matning.mjs`-materialet):

| Maskupplösning | Per ruta | Rutor/s |
| --- | --- | --- |
| 96×54 | 1,9 ms | 520 |
| 160×90 | 5,8 ms | 171 |
| 192×108 | 8,8 ms | 114 |
| 256×144 | 15,6 ms | 64 |

Morfologin var först den dyraste delen (en tredjedel av all tid). Den gör nu
tidigt avbrott i svepet — vid en etta för utvidgning, vid en nolla för
krympning — eftersom masken bara är noll eller ett.

### Nedtrappning

Motorn mäter varje bildruta och trappar ned i fyra steg: 160/1280 →
160/960 → 112/640 → 80/480 (maskbredd/utbredd). Den trappar bara ned när
bildfrekvensen faktiskt är under 22 **och** det egna ritandet tar mer än
60 % av tiden — tar ritandet 15 ms men kameran ändå ger 30 rutor i sekunden är
allt som det ska. Första mätperioden räknas inte. Vid sista steget stoppas
motorn och Meet återställer kameraspåret i både förhandsvisning och samtal.

En separat video läser dukens utspår. Var 500:e millisekund kontrolleras att
antalet mottagna rutor ökar. Efter fyra sekunder utan framsteg med kameran
på sker samma återgång. Användaren får veta att rummet kan synas igen.
Tidsgränsen förutsätter att webbläsaren kör sidans tidtagare. Den mäter
lokal videoproduktion och kan inte upptäcka avbrott längre ut i nätet.

## Gränssnittet

- **Lobbyn** har en rad med Ingen, Oskarp, Kontor, Himmel och Skog. Valet syns
  direkt i förhandsvisningen och följer med in i mötet.
- **I mötet** öppnar Bakgrund-knappen samma fem lägen, plus oskärpans styrka
  (Lätt, Mellan, Kraftig) och Läs in rummet. Efter inläsning finns även Glöm rumsbilden. En statusrad säger vad som
  händer: "Läser in rummet…", "Hittar dig inte - rör dig gärna lite.",
  "Bakgrunden är urskild." eller "Rummet är inläst."
- Valet sparas i webbläsaren under `ting-meet-bakgrund` och gäller nästa möte.
  Är lagringen spärrad gäller det den här gången.
- Bakgrundsbilderna är egna, ritade som SVG i `web/meet/bakgrunder/`: ett
  kontor med varm vägg, hylla, växt och tavla; en himmel med mjuka moln; en
  granskog i dimma. Inga bilder utifrån, ingen upphovsrätt att reda ut.
- Går urskiljningen inte att köra — för gammal webbläsare utan
  `captureStream`, eller en maskin som inte hinner — sägs det med ord och
  kameran fortsätter utan effekt. Masken ritas aldrig ut medan tillståndet är
  osäkert, så bilden blir aldrig trasig.

## Kontroller

- `tests/meet/urskiljning.test.mjs` — 16 enhetstester utan webbläsare: maskens
  storlek och värdeområde, tydligt fel vid fel rutstorlek, tomt rum ger tom
  mask, en orörlig person erkänns som osäker i stället för gissad, inläst rum
  ger IoU över 85 % i fem sekvenser och över 85 % med skiftande ljus,
  automatiskt läge klarar sina gränser, kanten är mjukare än sin egen kontur,
  flimret under 2 %, båda personerna hittas när två sitter i bild,
  `nollställ` börjar om, en människa som går ur bild lämnar inget spår, samt
  `maskstorlek`, `maskTillRGBA` och själva jämförelsefunktionen.
- `tests/meet/urskiljning-prov.mjs` — provmaterialet. Hjälpfil, inget test.
- `tests/meet/matning.mjs` — mätningen, körs för hand.
- `scripts/e2e-meet.mjs` — fjorton nya webbläsarkontroller: styrkeval syns bara
  för oskarp bakgrund och markeras, varje utbytt bakgrund ger ett levande
  spår, Läs in rummet fungerar under mötet, ritandet håller sig under 40 ms
  per ruta, valet sparas, Ingen lämnar kameraspåret orört, valet går att göra
  och träffa på 390 px, och lobbyns val minns sig över en omladdning.

Inget test försvagades för att bli grönt. Kontrollen "kanten är mjuk, inte
hackig" skrevs om när den föll: den mätte mjuka bildpunkter mot maskens yta,
vilket beror på hur stor personen är i bild, och mäter nu mjuka bildpunkter
mot konturens längd, vilket är det den vill veta.

## Resultat

- `node --test 'tests/**/*.test.mjs'`: **635 godkända, 0 fel** (619 vid start).
- `npm run e2e:meet`: **198/198**, kört tre gånger.
- `npm run e2e:teman`: 564/564.
- `npm run e2e:responsiv`: 117/117.
- `npm run e2e:funktioner`: alla fyra appar och konflikt godkända.
- `npm run e2e:auth`: 14/14.

## Var kvaliteten inte räcker

- **Den som inte rör sig alls**, från första bildrutan och framåt, hittas inte
  i det automatiska läget. Masken blir tom och tillståndet osäkert, och
  bara den valda bakgrunden eller en suddig bild visas. Det är inte ett fel som går att
  rätta utan att gissa: en orörlig människa och en tavla på väggen ser
  likadana ut för en modellfri metod. Läs in rummet löser det helt (98,7 %).
- **Kläder i väggens ton** (25,2 % automatiskt, 57,5 % med inläst rum). När
  tröjan har samma ljusstyrka och samma färgton som väggen bakom finns det
  ingen skillnad att mäta. Här skulle en inlärd modell hjälpa; se nedan.
- **Stora rörelser åt sidan** lämnar ett spår på en till två sekunder där
  personen nyss var, om bakgrunden där är mönstrad — en bokhylla eller ett
  fönster. Den gissade plåten hinner inte rättas förrän kandidatmodellen byter
  in det verkliga värdet. Det syns som en mjuk skugga som försvinner av sig
  själv. Läckaget i sekvensen "lutar sig åt sidan" är 18,2 %, mot 1,2 % med
  inläst rum.
- **Hålfyllningen fyller armhålan.** Räcker man upp en arm blir kilen mellan
  armen och kroppen ifylld, eftersom den omsluts av masken. Det är priset för
  att överkroppen fylls igen inuti, och nettot är tydligt positivt.
- **Första sekunderna** kan personen saknas i bild när Meet letar efter
  konturen. I läget Oskarp suddas då hela bilden. Vid ett verkligt driftstopp
  slås effekten däremot av och rummet syns. Effekten är inget insynsskydd.

## Om en inlärd modell ska läggas in

Ingen modellfil har lagts in. Det skulle lyfta de två svåra fallen ovan
betydligt — bildsegmentering av människor är precis vad sådana modeller gör
bra — men det kräver ett beslut om licens och om vad som får checkas in, och
det beslutet är Hugos.

Det som skulle behövas, om svaret blir ja:

- **Modell.** En liten segmenteringsmodell för människor av typen
  MediaPipe Selfie Segmentation eller en MobileNetV3-baserad U-Net. Under
  Apache 2.0 i Googles fall, vilket är förenligt med ting:s EUPL-1.2, men
  licensen måste läsas och den vidareförmedlade filens ursprung kontrolleras.
  Jag har **inte** hämtat eller granskat någon modellfil inom det här arbetet.
- **Storlek.** Den sortens modell ligger på omkring 250 kB till 1,5 MB i
  vikter, beroende på upplösning och kvantisering. Den måste serveras från
  ting, inte från en CDN, och skulle behöva läggas i `web/meet/` och i
  service-workerns valfria lista.
- **Hur den skulle köras.** Utan bibliotek: vikterna läses som en binärfil och
  inferensen skrivs som WebGL2-shaders (faltningar som fragment-shaders mot
  texturer) eller WebGPU-compute. Det är ett eget arbete i storleksordningen
  tusen rader, och det måste falla tillbaka på den nuvarande metoden när
  WebGL2 saknas eller är för långsamt.
- **Vad det skulle ge.** De två svåra fallen skulle bli jämförbara med det
  inlästa rummet, och inläsningen skulle bli onödig. De fem vanliga fallen är
  redan 67–98 % automatiskt och 95–99 % med inläst rum, så vinsten där är
  mindre.

Tills vidare är rekommendationen: använd Läs in rummet när bakgrunden är
viktig. Det kostar tre sekunder och ger en mask som håller.
