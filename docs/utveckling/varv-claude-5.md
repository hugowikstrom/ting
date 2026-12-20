# Varv claude-5 — Presentationer, Rita, AI-panelen, kommentarerna

Arbetet gjordes i ett eget git-arbetsträd (`ting-claude`) på grenen
`varv-claude`, mot en demokopia på port 8295 med egen datakatalog. Den
skarpa tjänsten rördes inte.

Uppdraget var fyrdelat: korsgranska en annan agents arbete i de fyra
delarna, leta fel i Chrome mot verklig data, jämföra med andra
kontorssviter och bygga nya funktioner. Jämförelsen ligger i
`ideer-claude-5.md`, posterna till Nytt i ting i `poster-claude-5.json`.

Arbetssättet var genomgående: skriv först en kontroll som visar felet,
rätta sedan, se kontrollen gå igenom. Inget test försvagades för att bli
grönt.

---

## Baslinje

- `node --test 'tests/**/*.test.mjs'` vid start: **558 godkända, 0 fel**.
  De två Drive-tester som `AGENTS.md` säger faller sedan tidigare går
  igenom nu.
- Demokopian seedades med en presentation på 80 bilder (text, punkter,
  former, bilder från Drive, tabell var sjunde bild, övergång var tredje,
  talaranteckningar på alla) och 50 kommentarer, samt en ritning med 500
  former och 100 kopplingar.
- LLM-gatewayen på port 4000 och talservern på 8084 svarade. Inga
  kontroller gjordes beroende av att de svarar.

---

## Fel som hittades och rättades

### Presentatörsvyn visade bilden fel — och var helt ostilad

Två fel på samma ställe, båda med samma orsak: sidans
Content-Security-Policy har `style-src 'self'`.

1. Bilden kopierades till popup-fönstret via `innerHTML = temp.outerHTML`.
   Ett `style`-attribut som kommer in via inklistrad markup blockeras av
   CSP:n. Varje objekt tappade därmed `left`, `top`, `width`, `height`
   och färg, och allt hamnade i övre vänstra hörnet. Rättat med
   `importNode`, som flyttar attributen som attribut.
2. Fönstrets stil låg i ett `<style>`-block som skrevs in som markup —
   också blockerat — och stilmallarna länkades med relativa adresser,
   som inte går att slå upp i ett `about:blank`-fönster. Vyn stod alltså
   helt utan stil: ramarna hade ingen storlek, bilden rann över, klockan
   låg i en klump. Rättat med en egen serverad fil,
   `web/presentation/presentator.css`, och absoluta adresser. Vyn ärver
   nu också huvudfönstrets tema.

Kontroller: `scripts/e2e-presentation.mjs` läser objektens inline-läge i
presentatörsvyn och den beräknade stilen på `.pres-topprad` och
`.pres-ram-nu`. Båda kontrollerna faller om något av felen kommer
tillbaka — kontrollerat genom att tillfälligt återställa `innerHTML`.

### Ny kommentar fick fel avsändare, och åt upp ett ångra-steg

En kommentar visades med avsändaren `ting` i panelen tills sidan laddades
om, trots att servern sparade rätt namn. Dessutom gick kommentarerna via
modellens `ändra()`, så varje kommentar la ett steg i ångra-historiken
och tömde gör om-kön — men ett ångra såg ut att inte göra något alls,
eftersom kommentarerna sedan skrevs över av serverns svar.

Rättat: kommentarsfunktionerna ligger utanför `ändra()`, och panelen
hämtar `/api/autentisering/jag` och använder det namnet på osparade
kommentarer. Kontroller i `tests/presentation/modell.test.mjs`.

### Bildövergångar försvann på väg till pptx

27 av 80 bilder hade en övergång; efter en rundtur ut till pptx och
tillbaka hade ingen av dem kvar den. `skrivPptx` skrev ingen
`<p:transition>` och `lasPptx` läste ingen. Rättat åt båda hållen, med
de tre ting-övergångarna mappade mot standardens motsvarigheter och en
bred inläsningstabell så att även Impress och PowerPoint tolkas rätt.

Under rättningen visade det sig att `<p:zoom>` utan attributet `dir`
får LibreOffice Impress att tappa *alla* övergångar i filen, inte bara
den. `dir="in"` skrivs därför alltid.

Kontroller: två nya tester i `tests/pptx/pptx.test.mjs`, plus en verklig
rundtur genom `/usr/bin/soffice`.

### Verktygsraden arbetade bara på ett objekt

Med flera objekt markerade tog `Kopiera`, `Ta bort` och de fyra
djupknapparna bara det senast valda, medan `Delete` tog alla. Rättat så
att alla sex knapparna arbetar på hela markeringen; kopiorna blir den
nya markeringen. Djupknapparna går igenom listan bakifrån eller framifrån
beroende på riktning, annars byter två markerade objekt plats med
varandra.

Samtidigt: att fördela färre än tre objekt jämnt, eller att justera utan
markering, gjorde förut ingenting alls, tyst. Nu kommer ett besked.

Kontroller i `scripts/e2e-rita.mjs`.

### Ett sent söksvar kunde måla över ett nyare

Bilddialogen i Presentationer saknade det kapplöpningsskydd Rita redan
hade: ett långsamt svar på en tidigare sökning kunde komma fram efter ett
snabbare svar på en senare och lägga sig överst. Rättat med en
omgångsräknare för både bild- och mediasökningen. Kontrollen i
`scripts/e2e-presentation.mjs` fördröjer första svaret med 1,5 sekunder.

### Röstknappen låg över kommentarernas skicka-knapp

`.ai-orb` har `z-index: 950` och täckte skicka-knappen i
kommentarspanelen. Syns i `var/design-skarmbilder/claude-5/pres-kommentarer.png`.
Rättat med en regel som döljer röstknappen medan panelen är öppen.

### Ett modellsvar som inte var ett objekt kraschade servern

`extraheraJson` godtog allt som var giltig JSON. Svarade modellen `null`,
ett tal eller en lista kastades ett `TypeError` på nästa rad, som blev
ett intetsägande 502 i stället för ett begripligt besked. Rättat så att
bara ett vanligt objekt godtas. Test i `tests/ai/ai.test.mjs`.

### Trasiga kopplingar vid kopiering av en bild

`kopieraBild` skrev om kopplingarnas id:n men filtrerade inte bort par
där ena änden inte följde med, så kopian kunde få `[undefined, undefined]`
i `kopplingar`. Serverns sanering tog bort dem vid sparning, så felet var
bara kosmetiskt. Rättat ändå.

---

## Kontrollerat utan att hitta fel

- **Serverns sanering.** `saneraFärg` godtar bara `#rrggbb` och
  `rgba(...)`, `saneraTeckensnitt` är vitlistad, elementtyperna är
  vitlistade och `saneraText` tar bort styrtecken. Ett modellsvar med
  `<script>`, `javascript:`-länk och `farg: 'red; background: url(...)'`
  når inte dokumentet: färgen och teckensnittet avvisas, den okända
  elementtypen släpps och bakgrunden tvingas till en hexfärg. Texten
  lagras som text, och duken sätter all text med `textContent` — den kan
  alltså inte bli HTML. Nytt test i `tests/ai/ai.test.mjs`.
- **Vad AI-panelen skickar.** Bara `{ text, app }` — ingenting ur
  dokumentet. Det är rätt grundläge och lämnades orört.
- **Interna feltexter.** `svaraAiFel` lämnar inte ut modellens eller
  tjänstens svar; befintliga tester täcker det.
- **Avbrutna anrop.** `AbortController` används och panelen städar.
  (En kvarstående detalj, se nedan.)
- **Kapplöpning mellan flikar.** Två flikar mot samma ritning ger 409
  åt den som sparar sist, och konflikten skriver inte över disken.
  Täckt av befintliga kontroller.
- **Minnet i ritytan.** 500 former plus 100 kopplingar, upprepade
  markeringar, flyttar och ångra gav inga kvarglömda lyssnare och inga
  sidfel.

---

## Nya funktioner

### Rita: formbibliotek

Sex nya former ur flödesschemat — romb, hexagon, parallellogram,
processteg, plus och dubbelpil — ritade med samma `clip-path`-teknik som
triangeln och stjärnan. De skrivs som riktiga pptx-former (`diamond`,
`hexagon`, `parallelogram`, `chevron`, `mathPlus`, `leftRightArrow`) och
läses tillbaka, så de överlever vägen till PowerPoint och Impress.
Formerna finns i både Rita och Presentationer.

Paletten når man från verktygsraden och från Infoga-menyn. Varje ruta
ritas med dukens egna klasser, så paletten visar exakt den form som
infogas, och är fylld hela vägen: `clip-path` klipper bort en ram, så
formen måste gå att läsa på sin egen yta — vilket den gör också i
Svartvit.

### Rita: rutnät med fäste

10, 20 eller 40 punkter, ritat bakom innehållet med ett `::before` som
inte fångar klick. Objekt fäster mot rutorna vid både flytt och
storleksändring; stödlinjer och de andra objekten tar fortfarande över
när de ligger närmare. Rutnätet fäster *alltid*, inte bara inom
sexpunktersmarginalen — annars hamnar objekten mellan rutorna och
rutnätet blir meningslöst. Valet sparas i webbläsaren, inte i ritningen:
det är ett arbetsläge, inte innehåll. Presentationer skickar inget
rutnät och fäster som förut.

### Rita: SVG-export

`web/rita/svg.js` skriver riktiga figurer — `rect`, `ellipse`, `polygon`,
`line`, `path` och `text` — i stället för att rastrera HTML som
PNG-exporten gör. Kopplingslinjer, grupper, frihandsstreck, rotationer,
gradienter och inbäddade bilder (som data-URL:er) följer med. Filen går
att öppna och redigera i andra ritprogram.

Radbrytningen är det svåra: SVG bryter inte text. Lösningen är att rita
en kopia av sidan utanför synfältet och mäta var webbläsaren faktiskt
bröt varje rad, ord för ord med `Range.getClientRects()`. Texten bryts
därför där den bryts på duken. Kopian städas bort efteråt — vilket
kontrollen också läser.

Export av testritningen med 500 former gav 72 kB SVG med taggarna
`svg, rect, line, text, ellipse, polygon` och inget `foreignObject`.

### Presentationer: utskrift med valbar layout

Den gamla handouten gav alltid sex bilder per sida utan anteckningar. Nu
väljs 1, 2, 4 eller 6 bilder per sida, med eller utan talaranteckningar.
En bild per sida skrivs ut liggande, resten stående, och ingen ram delas
av en sidbrytning. Varje ram har ett bildnummer.

Pappersformatet skrivs med `insertRule` i det redan inlästa arket: `@page`
går varken att styra med en klass eller ett `style`-attribut, och en egen
`<style>`-tagg blockeras av CSP:n.

Förhandsvisningen öppnade förut dialogen *efter* att alla bilder ritats,
så med 80 bilder hände ingenting synligt på flera sekunder. Nu öppnas
dialogen först och bilderna ritas i omgångar om åtta med besked om hur
långt det gått, och ett nytt layoutval avbryter en pågående omgång.
Mätt på demokopian: 80 bilder ritade på 107 ms, längsta lucka mellan
animationsrutor 21 ms — gränssnittet låser sig alltså inte.

Miniatyrens skala räknas ur den plats rutnätet faktiskt har, så
förhandsvisningen aldrig spränger dialogen. På smal skärm läggs den i en
spalt.

### Presentationer: klocka med paus och måltid

Presentatörsvyns klocka gick bara framåt. Nu finns paus, nollställning,
en måltid i minuter med tid kvar och övertid, och en egen klocka för hur
länge den aktuella bilden varit uppe. Paus och övertid märks ut med text
och ram, inte bara färg.

Tidtagningen ligger i `web/presentation/tidtagning.js`, fri från DOM och
fönster, med en injicerad klocka. Sju tester i
`tests/presentation/tidtagning.test.mjs` täcker paus, upprepad paus,
nollställning av en pausad klocka, bildbyte, måltid och orimliga mål —
just de fall som är lätta att få subtilt fel när tiden mäts med en
räknare som tickar en gång i sekunden.

### Kommentarer: trådar, omnämnanden och ett märke

- **Trådar.** En kommentar kan besvaras. Trådarna är en nivå djupa:
  serverns sanering normaliserar ett svar på ett svar upp till roten och
  gör ett svar på något som inte finns kvar till en vanlig kommentar.
  Löses en tråd löses hela tråden; tas roten bort följer svaren med.
- **Omnämnanden.** `@` följt av ett namn föreslår personer ur
  `/api/personer` medan man skriver, och namnet märks ut i tråden med
  både fetstil och ram — inte bara färg.
- **Märke och filter.** Knappen Kommentar visar antalet öppna
  kommentarer som nämner en själv i en liten ring, och listan går att
  filtrera på Alla, Öppna, Lösta och Nämner mig.

All text sätts med `textContent`; omnämnandet byggs som ett element, så
ingen kommentar kan skriva HTML in i panelen.

Funktionerna finns i Presentationer och Rita. Skrivaren, Kalkylark och
Projekt använder samma modul men deras filer låg utanför det här varvet —
se `ideer-claude-5.md`.

### AI-panelen: valbart mål och frågehistorik

Modellen gissade själv vad som skulle skapas, och gissade ibland fel.
Målet går nu att låsa till dokument, kalkylark, presentation, ritning,
kalenderhändelse, uppgifter, mejlutkast, kontakt eller projekt. Valet
skickas med både text- och talvägen, servern validerar det mot en
vitlista, och systemprompten får veta vad användaren valt så att
innehållet får rätt form.

Panelen minns också de tio senaste frågorna, bara i den egna webbläsaren.
Listan visas inte förrän man frågat något och går att rensa.

---

## Mätningar på demokopian

Chrome, 1280×800, mot en presentation med 80 bilder och en ritning med
500 former och 100 kopplingar.

| Åtgärd | Tid |
| --- | --- |
| Första bilden ritad, 80-bildersdokument | 339 ms |
| 20 × PageDown | 461 ms |
| Utskriftsvy, 80 bilder | 107 ms, längsta lucka 21 ms |
| Ritning med 500 former ritad | 330–430 ms |
| Ctrl+A på 500 objekt | 579 ms |
| Piltangentsflytt av 500 objekt | 838 ms |
| Ångra flytten | 905 ms |
| pptx-export, 80 bilder | 188 ms, 192 kB |
| SVG-export, 500 former | 72 kB |

Inga sidfel i något av proven.

### pptx genom LibreOffice Impress

ting-export → Impress → sparad som pptx i Impress → inläst i ting igen:
**80 → 80 bilder, 332 → 332 element, 80 → 80 bildobjekt, 12 → 12
tabeller, 80 → 80 talaranteckningar, texterna identiska.** Efter
rättningen överlever `toning` och `glid` rundturen; `zoom` tappas av
Impress men skrivs korrekt och läses av ting och PowerPoint.

---

## Skärmbilder

I `var/design-skarmbilder/claude-5/`. Alla granskade.

`nytt-rita-formpalett.png`, `nytt-rita-formpalett-svartvit-morkt.png`,
`nytt-rita-formpalett-mobil-svartvit.png`, `nytt-rita-rutnat.png`,
`nytt-rita-rutnat-8bit.png`, `nytt-pres-utskrift-6.png`,
`nytt-pres-utskrift-1.png`, `nytt-pres-utskrift-svartvit.png`,
`nytt-pres-utskrift-mobil.png`, `nytt-pres-presentatorsvy.png`,
`nytt-pres-presentatorsvy-pausad.png`, `nytt-ai-panel.png`,
`nytt-ai-panel-svartvit-morkt.png`, `nytt-ai-panel-mobil.png`, samt
proven från genomgången: `pres-80-skrivbord.png`, `pres-handout.png`,
`pres-kommentarer.png`, `rita-500-skrivbord.png`,
`rita-markera-alla.png`, `ai-panel-fel.png` och mobilvyerna i tre teman.

Granskningen av bilderna gav tre egna rättningar: formpaletten låg i en
spalt och formerna gick inte att läsa (dialogen ärvde
`max-width: min(36rem, 92vw)`, och `clip-path` klippte bort ramen),
utskriftsvyn klipptes på samma sätt, och presentatörsvyns topprad
klipptes vid smal bredd.

---

## Kvar att titta på

- **`stoppaInspelning()` i `web/kontor/ai.js`:** kastar `rec.stop()`
  stoppas inte `stream`-spåren, och mikrofonen kan bli kvar påslagen.
  Smalt fall; inte rättat.
- **odp går inte att läsa in.** Importvägen kör bara `lasPptx`. Den som
  kommer från LibreOffice Impress måste spara om i pptx först. Se
  `ideer-claude-5.md`.
- **Kommentarernas nya funktioner nådde inte Skrivaren, Kalkylark och
  Projekt**, eftersom de apparnas filer låg utanför varvets omfattning.
  Koden är delad, så det är bara att koppla in.
- **Vem som får läsa och lösa en kommentar** följer att hela arbetsytan
  är gemensam för alla inloggade. Det är en öppen fråga hos ägaren och
  lämnades orörd.

---

## Kontroller som kördes

Allt kört i följd efter sista ändringen, på grenen `varv-claude`.

| Kontroll | Resultat |
| --- | --- |
| `node --test 'tests/**/*.test.mjs'` | 581 godkända, 0 fel (558 vid start) |
| `npm run e2e:presentation` × 3 | 101/101, 101/101, 101/101 |
| `npm run e2e:rita` × 3 | 84/84, 84/84, 84/84 |
| `npm run e2e:ai` | 72/72 |
| `npm run e2e:mus` | 12/12 |
| `npm run e2e:funktioner` | 13/13 |
| `npm run e2e:responsiv` | 117/117 |
| `npm run e2e:teman` | 564/564 |
| `npm run e2e:auth` | 14/14 |
| `npm run e2e:nytt` | 74/74 |
| `npm run e2e:wasm` | godkänt (skriptet skriver ingen slutsumma) |

De 23 nya enhetstesterna fördelar sig på kommentarernas trådar (4),
modellens kommentarshantering (4), tidtagningen (7), pptx-övergångar och
de nya formerna (3), formbibliotekets sanering (2) och AI-vägen (3).

`e2e:presentation` och `e2e:rita` kördes tre gånger var för att visa att
de nya kontrollerna är stabila. Ingen tidsgräns höjdes; den enda skörhet
som dök upp — att en rutnätsfästning flyttade geometri som en senare
kontroll läste — löstes genom att lämna tillbaka geometrin med ett
ångra, inte genom att vänta längre.

## Berör pptx-inläsningen och bildens uppritning

Varvet rörde två ställen som senare lades utanför gränsen, innan den
gränsen sattes. Noterat här för samordning vid sammanslagningen:

- `server/pptx/las.mjs` — `läsÖvergång` med tabellen `ÖVERGÅNG_FRÅN_OOXML`
  och fältet `övergång` i `läsSlide` (rättningen av bildövergångar), samt
  sex rader i formtolkningen som mappar `diamond`, `hexagon`,
  `parallelogram`, `chevron`, `mathPlus` och `leftRightArrow`.
- `web/presentation/presentation.css` — sex nya `.p-form-*`-regler med
  `clip-path` för formbibliotekets former. Inga befintliga regler för
  text, färg eller indrag ändrades.
