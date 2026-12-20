# Ordmärket på plats

Arbetsträd `ting-logga`, grenen `logga-pa-plats`.

Uppdraget: loggan ska stå på exakt samma ställe, i samma typsnitt, storlek,
färg och med samma prick över i:et, på varje sida i ting. Startsidans logga
är facit.

## Mätningen

Varje sida mättes i webbläsaren med `getBoundingClientRect()` och
`getComputedStyle()` i alla tio teman, i ljust och mörkt läge och i bredderna
1440, 1024, 768 och 390 px — 18 sidor gånger 80 lägen. Utöver de elva apparna,
startsidan, Nytt i ting, inloggningen och delningssidan mättes också Skrivaren,
Kalkylark och Presentationer med en öppen fil, eftersom toppraden ser annorlunda
ut i arbetsläge.

### Före

Siffrorna är temat ting i ljust läge: loggans x, y och storlek.

| Sida | 1440 px | 390 px | Övrigt |
| --- | --- | --- | --- |
| Startsidan | 57,6 / 16,5 / 25,6 px | 10 / 16,5 / 25,6 px | Indraget var `4vw` och följde alltså fönsterbredden |
| Drive, Mail, Meet, Kalender, Uppgifter, Projekt, Kontakter, Nytt, Skrivaren, Presentationer, Rita | 16 / 11,5 / 20,8 px | 10 / 6 / 20,8 px | Fyra femtedelar av startsidans storlek |
| Kalkylark | 16 / 10 / 20,8 px (texten 22 / 12) | 10 / 6 / 20,8 px | `ark.css` la på `padding: 2px 6px` och rundade hörn |
| Kalendern på smal skärm | — | 8 / 8 / 20,8 px | Egen utfyllnad på 8 px |
| Delad fil | 16 / 0 / 20,8 px | 10 / 6 / 20,8 px | Toppraden var inte flexrad: loggan låg i kant mot överkanten |
| Öppen fil på telefon | — | dold | `mobil.css` dolde loggan i arbetsläge |

Sammanfattat fanns tre storlekar (30 px på inloggningskortet, 25,6 px på
startsidan, 20,8 px i apparna), tre indrag (4vw, 16 px, 10 px, 8 px) och sex
olika höjdlägen, plus en app med egen utfyllnad och egna hörn och ett läge där
loggan försvann helt.

Två saker i uppdragsbeskrivningen stämde inte med koden. `.fx`-regeln med
`Georgia, 'Times New Roman', serif` i `ark.css` gäller formelfältets fx-märke,
inte loggan. Och ingen JavaScript-fil bygger någon logga: `skal.js`,
`mail/app.js`, `meet/app.js` och `inloggning/app.js` innehåller bara ord som
`loggaUt` och `inloggad`. Loggan står som ren HTML på varje sida, med samma
markering överallt.

### Orsaken till storleksskillnaden

`.logga` sa `1.3rem`, men startsidans logga är en `h1` och träffades av
`.topp h1 { font-size: 1.6rem }` i `stil.css`, som har högre specificitet.
Startsidans 25,6 px var alltså en bieffekt, inte ett beslut. Eftersom
startsidan är facit är 1,6 rem nu loggans storlek överallt, och `.topp h1`
träffar inte längre loggan.

### Efter

Samma mätning, 18 sidor gånger 80 lägen: **noll avvikelser** mot startsidan.
Loggan står på x = 16 px i varje sida och varje bredd, med samma storlek
(25,6 px), vikt (600), färg, radhöjd och prick. Höjdläget är 7,5 px i de
teman som har 48 px hög topprad, och följer toppradens höjd i de teman som
valt en annan: 4,5 px i Strikt (42 px), 7 px i 8-bit (48 px med 2 px linje),
10,5 px i Flower Power (54 px) och 11,5 px i Candy och Cartoon (56 px).
Inom ett tema står loggan på exakt samma ställe på alla sidor.

## Vad som ändrades

- `web/granssnitt.css` — loggan finns nu på ett enda ställe och styrs av fyra
  variabler: `--logga-storlek`, `--logga-band`, `--logga-indrag` och
  `--logga-mitt`. Delen nollställer allt som en app kan ha råkat lägga på
  (utfyllnad, ram, hörn, bakgrund, skugga, spärr, versaler) och sätter ett
  eget band med fast höjd som hänger i toppradens överkant i stället för att
  centreras i dess innehåll. Då står loggan still även när raden växer eller
  bryts till flera rader. Toppraden `.topp, .topprad` är flexrad här, så
  delningssidan — som inte laddar `kontor.css` — får samma rad som apparna.
  På smal skärm får loggans ruta samma 44 × 44 px tumgrepp som övriga
  kontroller, på varje sida och även där loggan inte är en länk. Rutan växer
  nedåt och åt höger; glyferna står kvar på sin plats.
- `web/stil.css` — `.topp h1` träffar inte loggan längre, och skrivbordets
  topprad har samma höjd och samma indrag som apparnas.
- `web/ark.css` — bort med `padding`, `border-radius` och hovringsfärg på
  loggan, och med en egen utfyllnad på toppraden.
- `web/kontor/kontor.css` — toppradens höjd, indrag, mellanrum och ram kommer
  från `granssnitt.css`; dubbletten är borta.
- `web/kontor/mobil.css` — samma indrag som på skrivbordet, och loggan döljs
  inte längre i arbetsläge.
- `web/kalender/kalender.css` — kalendern behåller sin luft nedåt men inte
  sitt eget indrag.
- `web/kontor/skal.js` — bakåtknappen på telefon läggs bredvid loggan i
  stället för före den.
- `web/inloggning/inloggning.css` — kortets ordmärke använder samma del, med
  eget band.

## Val som gjordes

**Mobilen.** Loggan står kvar i överkanten även på 390 px, på samma x (16 px),
samma y och i samma storlek som på skrivbordet. Den får plats: bakåtknappen
ligger bredvid den i stället för före den, och raden bryts som förut när
innehållet inte ryms. Loggans ruta blir 44 × 44 px på smal skärm, som alla
andra kontroller, men eftersom rutan växer nedåt och åt höger står bokstäverna
kvar på exakt samma ställe som på skrivbordet.

**Teman.** Loggan har samma typsnitt, storlek, vikt, färg och prick i alla tio
teman, inklusive 8-bit och Flower Power som annars har egen typografi, och
inget tema filtrerar eller tonar den. Höjdläget följer temats egen topprad:
ett tema som valt en lägre eller högre rad får loggan centrerad i den. Att
låsa höjdläget till ett och samma tal i alla teman skulle lägga loggan
märkbart ovanför mitten i Candy, Cartoon och Flower Power, och de teman som
valt en tätare rad skulle tvingas bli högre.

**Inloggningen.** Kortets ordmärke är sidans mittpunkt och står kvar där, i
30 px. Det är samma del som i toppraden — samma typsnitt, vikt, färg och
prick — bara större. Att flytta det till en topprad hade tömt det första
intrycket på sitt enda motiv vid sidan av viken.

**Georgia.** Kedjan är `Georgia, "Iowan Old Style", "Liberation Serif",
"Tinos", serif`. Alla fyra namngivna snitten har ett tvåvånings-g: Georgia
och Iowan Old Style finns på Windows, macOS och iOS, Liberation Serif på de
flesta Linux-system och Tinos på ChromeOS. Sista utvägen `serif` är Noto
Serif eller DejaVu Serif på de system som saknar de övriga, och båda har
tvåvånings-g. Liberation Serif, Tinos, DejaVu Serif, Noto Serif och `serif`
är provade genom att ritas upp här; Georgia och Iowan Old Style finns inte på
den här maskinen och är bedömda efter hur snitten ser ut, inte provade.
Inga typsnittsfiler har lagts till: inget av de fria snitt som
är metrikkompatibla med Georgia (Gelasio) finns i repot, och ett nytt
typsnitt är ett eget beslut om licens och vikt som hör hemma hos Hugo.

## Bilder

Skärmbilder av toppraden före och efter ligger i
`var/design-skarmbilder/logga/` (utanför git): startsidan, Drive, Kalkylark,
Mail, Kalendern, en delad fil och inloggningen i temana ting, 8-bit och
Flower Power, plus mobilbredd för varje sida och en bild på ett öppet
dokument på telefon, där bakåtknappen står bredvid loggan.

## Testet

`npm run e2e:logga` (`scripts/e2e-logga.mjs`) går igenom alla sidor i alla tio
teman, i ljust och mörkt läge och i fyra bredder. Startsidans logga mäts
först och granskas för sig (Georgia 600, blått, röd prick, samma stil i alla
teman, samma plats i alla bredder). Varje annan sida jämförs sedan mot den,
fält för fält: x, y, bredd, höjd, glyfernas ruta, typsnitt, storlek, vikt,
lutning, spärr, radhöjd, versaler, färg, skugga, utfyllnad, hörn, i-rutan och
pricken — innehåll, storlek, färg, toning och läge över baslinjen. Minsta
skillnad fäller testet. Inloggningssidan jämförs på allt utom storlek och
plats, som är medvetet egna. Testet ingår i `npm run kontroll`.

Provat: med en regel som flyttar loggan 8 px och krymper den i Kalkylark
faller sex kontroller och testet går rött. En regel i en app som försöker
sätta utfyllnad eller storlek på loggan utan högre specificitet har numera
ingen verkan alls, eftersom den gemensamma delen laddas sist och sätter
värdena själv.
