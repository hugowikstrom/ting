# Varv claude-4: korsgranskning och nya funktioner i Uppgifter, Projekt, Kontakter och skrivbordet

Gren: `varv-claude` i arbetsträdet `/home/hugo/ting-claude`. Arbetet gjordes
mot en egen demokopia på port 8295 med egen datakatalog; den skarpa tjänsten
på port 8195 rördes inte.

Uppdraget var att korsgranska Codex arbete i Uppgifter, Projekt, Kontakter och
på startsidan, leta fel med verklig data, jämföra med etablerade program och
sedan bygga två till tre nya funktioner per app.

## Så granskades det

En demokopia seedades med data som liknar skarp användning:

- ett projekt med 300 uppgifter i tio beroendekedjor om trettio steg, åtta
  faser och en milstolpe sist i varje kedja,
- 2 000 importerade kontakter med å, ä, ö, emoji och avsiktliga dubbletter,
  samt kontakter med och utan födelsedag,
- återkommande uppgifter över månadsskifte, skottår och sommartidsskifte,
- en post med ett unikt sökord i var och en av de elva apparna, för att pröva
  den globala sökningen.

Proven kördes i Chrome mot demokopian, på 1280 px och 390 px, i ljust och
mörkt läge och i minst tre teman med Svartvit som ett av dem.

## Fel som hittades och rättades

Varje fel fick först en kontroll som visade felet, sedan en rättning, sedan en
grön kontroll.

### 1. Månads- och årsserier drev bakåt för gott (Uppgifter)

En uppgift som upprepades den 31:e varje månad gav kedjan
`2026-01-31 → 2026-02-28 → 2026-03-28 → 2026-04-28 → …`: när februari klämde
datumet till den 28:e räknades alla följande förekomster från det nya datumet.
Samma sak för en årlig uppgift den 29 februari, som efter ett skottår aldrig
kom tillbaka till den 29:e.

Orsaken satt i `nastaUpprepning` i `web/kontor/tid.js`, som räknade från förra
förekomsten. Rättningen ger serien ett ankare — ursprungsdagen — som ligger
kvar så länge serien och förfallodagen är oförändrade, och som flyttas med om
användaren byter datum eller intervall. Ankaret saneras i `server/lagring.mjs`
och sätts i `server/uppgifter.mjs`. Kalenderns `upprepningsinstanser` skickar
aldrig något ankare och påverkas därför inte.

Kontroller: tre nya tester i `tests/uppgifter-api/upprepning.test.mjs`.

### 2. Utskrift kraschade i vyn Födelsedagar (Kontakter)

Varken ett kort eller hela listan gick att skriva ut från Födelsedagar; sidan
gav `Invalid time value` och utskriften avbröts. `skrivUt` skickade hela
personen till `födelsedagsrad` i stället för personens `födelsedag`-objekt, så
datumet blev `undefined`. Rättat, och `födelsedagsrad` tål nu skräp i stället
för att kasta.

Samtidigt hämtar utskriften av hela listan 200 poster per sida i stället för
50: med 2 022 kontakter tog utskriften tidigare 41 anrop och 5,5 sekunder.

Kontroller: två nya i `scripts/e2e-kontakter.mjs`.

### 3. Klardatum sattes aldrig, och fältet öppnades tomt (Projekt)

En uppgift som markerades som klar fick inget klardatum, och en redan klar
uppgift öppnades med tomt datumfält eftersom `visaKlardatum()` anropades före
värdet sattes. Servern stämplar nu dagens datum vid övergången till klar
(`server/projekt.mjs`), men hittar inte på ett datum åt en uppgift som redan
var klar utan ett. Ett rensat datum förblir rensat.

Kontroller: ett nytt test i `tests/projekt-api/api.test.mjs` och två nya i
`scripts/e2e-projekt.mjs`.

### 4. Den lokala servern läste bara ett värde per parameter (WASM-läget)

Upptäckt när `npm run e2e:wasm` kördes efter att urvalsexporten byggts.
`wasm/karna.js` lade frågesträngens parametrar i en `Map`. En `Map` saknar
`getAll` och kan bara hålla ett värde per namn, så `?id=a&id=b` gav ett
undantag i stället för en fil, och `#exportera-alla` i Kontakter slutade
fungera lokalt. Parametrarna hanteras nu av en egen klass som behåller alla
värden och stöder `get`, `getAll`, `has` och iterering.

Kontroll: `scripts/e2e/wasm-office.mjs` exporterar nu också ett urval med två
`id` i frågesträngen och räknar korten i svaret.

## Vad som prövades och visade sig vara i ordning

Det här hittades inga fel i, och det är värt att skriva ned så att nästa varv
inte gör om samma arbete:

- **Kapplöpningar.** Två konton som samtidigt ändrar samma uppgift, bockar av
  samma återkommande uppgift, ändrar samma projekt eller slår ihop samma
  kontakter ger 200 och 409 — aldrig två svar som båda lyckas. Den avbockade
  återkommande uppgiften gav exakt två förekomster, inte tre.
- **Papperskorgen läcker inte.** En borttagen kontakt med unika värden i namn,
  anteckning, telefon och grupp syns inte i personsökningen, grupplistan,
  födelsedagarna, kontaktlistan, vCard-exporten eller vid direktläsning.
- **Sammanslagning tappar inga fält.** Avvikande värden hamnar i anteckningen,
  ett tredje telefonnummer listas, etiketter slås ihop.
- **Global sökning.** Med en post per app hittades exakt elva träffar fördelade
  över alla elva apparna, i både `ting`/1280 px och `svartvit`/390 px.
- **Beläggningsräkningen** i uppföljningen räknar överlapp rätt, inklusive
  gemensam slut- och startdag.
- **Prestanda.** Projektet med 300 uppgifter laddar på 252 ms och ritar 290
  staplar, 290 pilar och 300 listrader utan sidspill. Katalogen med 2 022
  kontakter svarar på 122–170 ms.

En iakttagelse som inte rättades: `beräknaKritiskLinje` mäter varaktighet, inte
planens datum, och ser därför inte luckorna i tidsplanen. Semantiken lämnades
orörd eftersom befintliga tester bygger på den. I stället byggdes marginalen,
som räknar på datumen och svarar på samma fråga ärligare. Båda visas nu.

En andra iakttagelse: Uppgifter har inga underuppgifter i flera nivåer, bara
ett platt `delmoment`-fält. Beskrivningen av tidigare varv stämmer inte på den
punkten.

## Nya funktioner

### Uppgifter

- **Etiketter.** Fria ord på en uppgift, högst tio, sanerade och utan
  dubbletter. Filterraden visar alla etiketter i arbetsytan; flera valda
  etiketter smalnar av urvalet. Etiketter ingår i serverns `q`-sökning och
  har en egen `etikett`-parameter. Nytt API: `GET /api/uppgifter/etiketter`.
- **Klockslag på förfallodagen.** `forfallerTid` i formatet `TT:MM`, bara när
  det finns ett förfallodatum. Styr sorteringen inom en dag och när en
  påminnelse samma dag blir aktuell. Snabbtillägget tolkar "kl 14",
  "klockan 9.30" och "kl. 07:05"; ett tal utan `kl` tolkas inte som en tid.
- **Egna vyer.** Ett urval av vy, etiketter, prioritet, fritext och sortering
  sparas i webbläsaren per konto, med namn, och går att ta bort.

### Projekt

- **Marginal.** `beräknaMarginal` i `web/projekt/kritisklinje.js` räknar, per
  uppgift, hur många dagar den kan dra över innan projektets sista dag
  flyttar sig: glappet fram till närmaste efterföljare plus efterföljarens
  egen marginal, eller avståndet till projektets sista dag för den som saknar
  efterföljare. Vid en cykel ges en tom karta, som den kritiska linjen.
  Visas som egen kolumn och förklaras i uppgiftsdialogen.
- **Filter.** Fritext, fas, läge, egna uppgifter och "utan marginal". Lista
  och schema följer samma urval; tomma faser faller bort ur ett urval.
- **Tavla.** Tre kolumner efter läge, med dra-och-släpp på mus och en meny på
  varje kort för pekskärm och tangentbord. Kolumnerna ligger under varandra
  på telefon. Bara den synliga vyn ritas, så tavlan är snabb också i ett
  projekt med 300 uppgifter (159 ms).

### Kontakter

- **Företagsvy.** `GET /api/personer/foretag` ger företagen med antal, störst
  först; stavningsvarianter räknas som ett företag och den vanligaste
  stavningen vinner, med versal som skiljedomare vid lika. `GET /api/personer`
  tar en `foretag`-parameter.
- **Markera flera.** Kryssrutor på raderna, med export av urvalet som vCard
  (`GET /api/personer/vcard?id=…`), gruppsättning och borttagning i ett svep.
  Ändringarna körs en i taget eftersom servern är versionsstyrd, och det som
  misslyckas räknas och redovisas.
- **Tidslinje.** `GET /api/personer/:id/aktivitet` ger nu också de tjugo
  senaste breven och mötena mellan den inloggade och personen. Riktningen
  skrivs i ord: Skickat, Mottaget, Möte.

### Skrivbordet

- **Veckoöversikt.** Möten, uppgifter som förfaller och födelsedagar de
  närmaste sju dagarna, dag för dag med I dag och I morgon överst. Varje
  källa läses för sig, så att resten visas om en faller bort. Visas inte alls
  när det inte finns något att visa.
- **Genvägar som går att rensa.** Ett kryss per rad och en knapp som rensar
  hela listan över senast öppnade.

## Teman och mobil

Ingen av de nya delarna bär betydelse i färg ensam:

- vald etikett har tjockare ram och fetare text, inte bara en fylld yta,
- "ingen marginal" skrivs i ord, med fet stil och understrykning,
- tavlans kort skriver "Försenad" och "Ingen marginal" i ord,
- veckoöversiktens slag står i ord och skiljs dessutom åt av ramens form
  (heldragen, streckad, dubbel bredd),
- markerad kontaktrad har både fylld yta och en kant till vänster.

Varje ny del har en kontroll som mäter det här i Svartvit, och en som mäter
att 390 px inte spränger sidan.

## Kontroller

| Kontroll | Före | Efter |
| --- | --- | --- |
| `node --test 'tests/**/*.test.mjs'` | 508 gröna | 526 gröna |
| `npm run e2e:uppgifter` | 100 | 111 |
| `npm run e2e:projekt` | 93 | 114 |
| `npm run e2e:kontakter` | 33 av 36 | 48 |
| `npm run e2e:start` | fanns inte | 14 |
| `npm run e2e:funktioner` | 13 | 13 |
| `npm run e2e:responsiv` | 117 | 117 |
| `npm run e2e:teman` | 564 | 564 |
| `npm run e2e:auth` | 14 | 14 |
| `npm run e2e:nytt` | 74 | 74 |
| `npm run e2e:wasm` | grönt | grönt |

`e2e:uppgifter`, `e2e:projekt` och `e2e:kontakter` kördes tre gånger var med
samma resultat varje gång.

Nya testfiler: `tests/uppgifter-api/etiketter.test.mjs`,
`tests/projekt/marginal.test.mjs`, `tests/personer-api/foretag.test.mjs`.
Nytt skript: `scripts/e2e-start.mjs`, inlagt i `npm run kontroll`.

## Kvar att göra

Se `ideer-claude-4.md`. De tre tyngsta: arbetskalender med arbetsdagar i
Projekt, underuppgifter i flera nivåer i Uppgifter och CardDAV i Kontakter.
Kontakt utan e-postadress är blockerad i det här varvet eftersom den berör
Mail och Kalender, som arbetades på parallellt.
