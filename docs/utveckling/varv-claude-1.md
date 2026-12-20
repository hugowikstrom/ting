# Varv claude-1 (2026-12-20)

Gren `varv-claude`, arbetsträd `ting-claude`. Två delar: sidan Nytt i ting och
en genomgång av Uppgifter, Projekt och Kontakter. Drive, Skrivaren, Kalkylark
och temaväljaren är inte rörda (de hör till ett annat varv).

## Nytt i ting

- Ny sida `/nytt` (`web/nytt.html`, `web/nytt/app.js`, `web/nytt/nytt.css`)
  som läser `web/nytt/nytt.json`. Poster dag för dag, filter på typ och app,
  sökning, filter i adressen, `/` till sökfältet och Escape för att tömma.
- Nås från appväxlaren (och Mer på mobilen) och från skrivbordet. Kräver
  inloggning: utan session ger datafilen 404 och sidan går till inloggningen.
- Formatet står i `docs/utveckling/nytt.md` och vaktas av
  `tests/nytt/format.test.mjs`. `scripts/e2e-nytt.mjs` (`npm run e2e:nytt`,
  med i `kontroll`) provar sidan i Chrome.
- Tjänstearbetaren: cachenamn `ting-skal-v10`. Sidans filer ligger i en egen
  lista som får saknas vid installation, eftersom de kräver inloggning och
  `cache.addAll` annars fäller hela installationen för en utloggad.
- Filmknappen visar skrivbordets film på `/nytt`, som saknar egen film.
- Under arbetet: `page.route` i Playwright fångar inte anrop som
  tjänstearbetaren gör. Felfallen i e2e-skriptet körs därför i en flik med
  `serviceWorkers: 'block'`.

## Upplägg för genomgången

Tre parallella förgreningar, en per app, var och en med egen demokopia (egen
datakatalog och port) och avgränsade filer. Skärmbilder ligger i
`var/design-skarmbilder/claude-1/<app>/` (inte incheckade).

## Iakttagelser i delade filer som inte är åtgärdade

- `web/service-worker.js` / `web/kontor/autosparning.js`: anrop i `pagehide`
  kommer inte fram i Chrome när tjänstearbetaren styr sidan. Två förgreningar
  såg det oberoende av varandra. Rättat för Projekt och kringgått i
  Uppgifter; inte provat i Skrivaren, Presentationer och Drive.
- `web/kontor/besked.js` saknar åtgärdsknapp (hindrar Ångra).
- `server/lagring.mjs`: `initialer()` kan ge en emoji som initial.
- `web/kontor/mobil.css` väljer Kontakters detaljvy på `.katalog-rad.vald`,
  vilket håller kvar en knapp inuti en knapp; samma mönster finns för
  arkivknappen i Uppgifters listrad.
- `web/kontor/mobil.css` har en projektregel (`.projekt-ram .uppgiftsrad`)
  som hör hemma i `projekt.css`.
- `e2e:projekt` saknades i `kontroll`-kedjan; tillagd i det här varvet.

## Uppgifter

**Provat i Chrome** (demokopia på port 8295, egen datakatalog): alla vyer och
funktioner på skrivbord (1280) och telefon (390), ljust och mörkt, i ting,
8-bit, Svartvit, Candy, LibreOffice och Flower Power; e2e-kontrollen går
igenom alla tio teman på 390 px. Kantfall: tomma lägen, långa namn utan
mellanslag, å/ä/ö, emoji, HTML i titlar, dubbelklick, dubbel Enter,
bakåt/framåt, omladdning mitt i en redigering, två flikar, djuplänkar,
ogiltiga adresser, tangentbord, dra-och-släpp, flerval.
Skärmbilder: `var/design-skarmbilder/claude-1/uppgifter/`.

**Fel (symptom → orsak → rättning → kontroll)**

| Symptom | Orsak | Rättning | Kontroll |
| --- | --- | --- | --- |
| Ändring försvann om man genast valde en annan uppgift | fördröjd sparning läste fälten efter bytet | fälten läses av direkt och sparas före bytet | e2e ”en ändring sparas även om man genast väljer…” |
| Ändring försvann vid omladdning inom en halv sekund | inget sparades när sidan lämnades | utkast i fliken som sparas när sidan öppnas igen (+ direkt sändning) | e2e ”en ändring mitt i en redigering sparas vid omladdning” |
| ”Ändrats i en annan flik” efter dubbelklick på kryssruta | två skrivningar med samma version | alla skrivningar går i kö och läser versionen när de står på tur | e2e ”dubbelklick … inget falskt konfliktbesked” |
| Lång titel utan mellanslag gjorde listan 1100 px för bred; rader hamnade under panelen | rutnätskolumn utan `minmax(0, 1fr)` | CSS | e2e ”ett långt namn … spränger inte listan” |
| Nästa tillfälle dubblerades när en återkommande uppgift bockades av igen | ingen koppling till den redan skapade | `nastaId` på uppgiften, ägs av servern | `tests/uppgifter-api/upprepning.test.mjs` |
| Delmoment försvann på nästa tillfälle | kopian fick `delmoment: []` | kopieras obockade med nya id:n | samma testfil |
| Intervall/slutdatum i upprepning nollställdes vid redigering | panelen skickade bara `{typ}` | befintlig upprepning behålls om typen är densamma | e2e ”upprepningens intervall och slutdatum behålls…” |
| Snabbtillägg i I dag hamnade i arkiverad lista och syntes inte | `listor[0]` oavsett arkiv | första icke arkiverade | e2e ”snabbtillägget hoppar över arkiverade listor” |
| ”i dag” och ”i morgon” (särskrivet) tolkades inte; `\b` räknar inte å/ä/ö | reguljära uttryck | ny modul `web/uppgifter/snabbdatum.js` | `tests/uppgifter/snabbdatum.test.mjs` + e2e |
| Fokus hoppade till sidans början efter avbockning med tangentbord; listan blinkade och tappade rullning | listan tömdes och byggdes om med laddningsruta | tyst omläsning, fokus återställs | e2e ”fokus stannar i listan…” |
| Slutförda fälldes ihop vid varje ändring | `open = false` vid varje omritning | läget sparas | e2e ”Slutförda förblir utfälld…” |
| Omladdning gav alltid I dag; bakåt på mobil lämnade appen | ingen adress/historik | `?vy=`/`?uppgift=` + pushState | e2e ”omladdning behåller vyn…”, ”bakåtknappen stänger…” |
| Dubbel Enter kunde ge två uppgifter | ingen spärr under sparning | spärr | provat för hand |
| Nätfel vid arkivering/ny lista/borttagning gav ohanterat fel | saknad try/catch | besked | läst kod |

Dessutom: ett tomt titelfält ger nu besked och återställs i stället för att
tyst blockera sparning av övriga fält; flerval gör en omläsning i stället för
en per uppgift; servern läser varje ansvarig en gång per listning; död kod
borttagen (`jag` hämtades men användes inte, nu används den).

**Nya funktioner:** Tilldelade mig; byt namn/arkivera/ta bort lista från
listhuvudet; fler datumfraser; adress och historik; omläsning vid fokus;
Escape stänger uppgiften.

**Iakttaget i delade filer (inte rört)**

- `web/service-worker.js`: så länge tjänstearbetaren har en `fetch`-lyssnare
  når `fetch(..., { keepalive: true })` och `navigator.sendBeacon` från
  `pagehide` aldrig servern i Chrome 158 (prövat: utan tjänstearbetare kommer
  de fram). Alla appar som vill spara när sidan lämnas berörs. Uppgifter
  kringgår det med ett utkast i `sessionStorage`.
- `web/kontor/besked.js` saknar åtgärdsknapp, vilket hindrar ”Ångra”.
- `web/kontor/mobil.css`: på 390 px tar Uppgifters navigering mycket höjd;
  jag lade listorna på en svepbar rad i appens egen CSS.

**Inte gjort / inte kontrollerat**

- Arkivknappen i listraden är en knapp inuti en knapp (ogiltig HTML, fungerar men är otydlig för skärmläsare). Listhuvudets knapp är nu huvudvägen.
- Påminnelser är fortfarande bara ett besked i öppen flik.
- En uppgift som får nytt datum ligger kvar i I dag/Kommande tills vyn läses om (avsiktligt medan den redigeras).
- Dra-och-släpp på riktig pekskärm och skärmläsare är inte provade. Safari och Firefox är inte provade.
- Stängs fliken helt (inte omladdning) inom en halv sekund efter en ändring kan ändringen gå förlorad, se tjänstearbetaren ovan.

## Projekt

Demokopia på port 8296 med egen datakatalog. Chrome via playwright-core, skrivbord 1280 px och telefon
390 px, ljust och mörkt, temana ting, 8-bit, Svartvit, Candy, Microsoft, LibreOffice och Flower Power.
Skärmbilder i `var/design-skarmbilder/claude-1/projekt/` (01–11 före, 20–31 efter).

### Prövat

Tom lista, nytt projekt med dubbelklick (en dialog, bra), långa namn med å/ä/ö och emoji i projekt,
fas och uppgift, zoom vecka och månad, dialogen, tangentbord på staplar, omladdning direkt efter en
ändring, bakåtknappen, två flikar med öppen dialog, beroenden i cirkel, slutdatum år 2226 och 9999,
trasiga sparningar mot API:t, ogiltigt id, fel metod, tryck på stapel med finger.

### Fel och rättningar

Varje fel fick först en kontroll som föll, sedan rättningen.

| Symptom | Orsak | Rättning | Kontroll |
| --- | --- | --- | --- |
| Ändring borta efter omedelbar omladdning eller länk | Autosparningen väntar 700 ms; anropet som skickas vid `pagehide` avbryts av Chrome, också med `keepalive` när tjänstearbetaren styr sidan | `sendBeacon` när sidan lämnas; servern tar emot POST på `/api/projekt/:id` med samma versionskontroll som PUT | e2e "en ändring överlever…" (2), `tests/projekt-api` |
| Öppen dialog försvann när någon annan sparade | `window.location.reload()` vid varje fjärrsparning | Ny version hämtas in i den öppna sidan utan omladdning; egen sparning väntas in så att den inte ser ut som någon annans | e2e "en öppen dialog överlever…" (2) |
| Rader smalare än listan, kolumner i otakt, rader 12 px ovanför staplarna | `button` utan bredd, ram och typsnitt; listans och schemats huvud olika höga | CSS: full bredd, gemensam huvudhöjd | e2e tre layoutkontroller |
| Projekt med årtal 9999 gick inte att öppna | En DOM-nod per dag, miljontals | Schemat ritar högst tre år och säger till; dialogen stoppar längre uppgifter | e2e "datum långt fram…" (4) |
| Kritisk linje försvann | Beroenden i cirkel gick att välja | Spärrade val i dialogen; servern bryter cirklar | e2e, `tests/projekt/sanera` |
| Enter på stapel gjorde inget | Öppning bara på `pointerup` | `click` utan pekare öppnar; fokus återställs efter omritning | e2e |
| Klar med 0 % | Fälten oberoende | Kopplade i dialogen | e2e (3) |
| Formler i CSV | Inget skydd | Apostrof före `= + - @`, citat vid semikolon; egen modul `csv.js` | `tests/projekt/csv` |
| Sparning med `uppgifter` som text tömde projektet | `{...befintlig, ...indata}` utan formkontroll | Fält som inte är listor ignoreras | `tests/projekt/sanera`, `tests/projekt-api` |
| Uppgift kunde peka på fas som inte finns | Bara id-formen kontrollerades | Kontroll mot projektets faser | `tests/projekt/sanera` |
| Tomt projekt utan vägledning | Inget tomt läge | Kort med förklaring och knappar | e2e (2) |

Mindre: långa fasnamn kortas med punkter, datum radbryts inte i 8-bit, "Ta bort" i projektlistan kan
inte tryckas två gånger, ett borttaget projekt i adressen leder till listan, månadens namn följer med
vid rullning, raderna i schemat är 48 px på telefon så att 44 px höga staplar inte går in i varandra.

### Nya funktioner

1. Projektets läge: `web/projekt/lage.js` (rena funktioner, delas med servern), rad ovanför schemat,
   märkning av försenat i lista och schema, läge och mätare i projektlistan.
2. Tangentbord och Idag: pilar flyttar en dag, skift ändrar slutdatum, knappen Idag, schemat öppnas
   vid dagens datum.

### Inte gjort

- Kritisk linje i Svartvit, fasfärger som följer temat, kontrast på ej påbörjade staplar i mörkt läge.
- CSV med semikolon för svenskt Excel (ändrar ett format andra kan förlita sig på; behöver beslut).
- Riktig Chrome med inloggad profil och skärmläsare är inte provade; allt är kört i huvudlös Chrome.
- Dra med finger på en riktig telefon är inte provat, bara tryck i emulerad pekskärm.
- `sendBeacon` är provad vid omladdning och länk, inte vid stängd flik eller på iOS.

## Kontakter

**Provat i Chrome** (playwright-core, demokopia på port 8298 med egen datakatalog): lista, sök, filter, grupper, favoriter, ny/redigera/ta bort, import (.csv, .vcf) och export, på 1280 px och 390 px, ljust och mörkt, i ting, 8-bit, Svartvit, Candy och Flower Power. Kantfall: tomt sökresultat, mycket långt namn med å/ä/ö och emoji, dubbelklick på Spara och Visa fler, bakåtknapp, omladdning, två flikar (samtidig ändring och borttagning), tangentbord genom formuläret och listan. Skärmbilder i `var/design-skarmbilder/claude-1/kontakter/`.

**Fel och rättningar** (kontroll inom parentes; alla skrevs och sågs röda före rättningen)

| Symptom | Orsak | Rättning |
| --- | --- | --- |
| .vcf saknade extra telefon, adress, födelsedag, grupp; import tappade även anteckning | `genereraVCard`/`tolkaVCardText` kände bara sex fält | TEL×2, ADR, BDAY, CATEGORIES, NOTE åt båda håll, `item1.`-prefix och `\N` (tests/personer-api/genomgang.test.mjs, två tester) |
| CSV med BOM eller semikolon: alla rader hoppades över | rubriken lästes som `\ufeffnamn`; bara komma som skiljetecken | BOM tas bort, skiljetecken väljs ur rubrikraden, fler kolumner och för-/efternamn (samma fil) |
| Exportera alla gav högst 200 personer | gick via sökningen med `limit: 200` | `listaAllaPersoner` (samma fil) |
| Import av 230 rader tog 6 s | hela katalogen lästes från disk två gånger per rad | upptagna adresser läses en gång; 0,3 s |
| Sök på telefonnummer gav inget | bara namn, e-post, företag, titel jämfördes | fler fält, sifferjämförelse för nummer (API-test + e2e) |
| "banan" gick att spara som födelsedag | bara längdbegränsning | `giltigFodelsedag`, 400 vid fel; gamla ogiltiga värden töms i stället för att låsa posten (API-test) |
| Alla nya kontakter blev blå (#1a73e8) | formuläret skickade alltid färgväljarens standardvärde | färg skickas bara om användaren valt en (e2e) |
| Grupp syntes inte hos kontakten | fältet saknades i detaljvyn | tillagt (e2e) |
| Trasigt tecken (halv emoji) i bokstavsskenan | `namn[0]` på ett surrogatpar | `bokstavFör`, emoji/siffror under # sist (e2e) |
| Bakåtknappen lämnade Kontakter; omladdning tappade vald person | valet fanns bara i minnet | `?person=<id>` med pushState/popstate, direktlänk även till personer utanför första sidan, besked om personen är borta (e2e, också mobil) |
| Sent söksvar skrev över nyare | ingen ordningskontroll | löpnummer per läsning (e2e med fördröjd rutt) |
| Dubbelklick på Visa fler gav dubbletter | två parallella hämtningar med samma offset | spärr + dubblettfilter (e2e) |
| Stjärnmarkering fällde ihop listan till 50 rader | hela listan lästes om | raden uppdateras på plats, rullningsläget behålls, spärr mot dubbelklick, felhantering (e2e) |
| Ändring i annan flik: formuläret fastnade på "Kontakten har ändrats" | versionen uppdaterades aldrig | förklarande besked, version från svaret, spara igen eller avbryt (e2e) |
| Borttagen i annan flik: "Hittades inte" och formuläret kvar; nätfel gav ohanterat fel | 404 behandlades som fel, inget try/catch | 404 räknas som borttagen, felbesked vid nätfel (e2e) |
| Antal visades som "50+ personer" | `totalt` från servern användes inte | "50 av 230 personer" (e2e) |
| Ingen pilnavigering, otydligt fokus i listan | saknades | pilar, Home/End, fokusram (e2e) |
| Texten i "Nytt mail", "Exportera .vcf", "Exportera alla" satt upptill i knappen; stjärnorna stod ojämnt | länkar utan centrering; textkolumnen fyllde inte raden | CSS i kontakter.css (skärmbild) |

**Nya funktioner**: Födelsedagar (vy + `GET /api/personer/fodelsedagar?idag=&dagar=`, 29 februari firas den 28 andra år), Kopiera-knappar, länk till person. Kontroller i `scripts/e2e-kontakter.mjs` inklusive 390 px (sidspill, 44 px tryckytor) och kontrast ≥ 4,5 i alla tio teman, ljust och mörkt.

**Inte gjort / inte kontrollerat**
- Kontakt utan e-post, dubblettsammanslagning, papperskorg, utkast i formuläret: se idélistan.
- Stjärnknappen ligger i radens `<button>` (knapp i knapp, ogiltig HTML). Fungerar i Chrome med mus och tangentbord, men bör göras om till en rad med två syskonknappar; kräver ändring i den delade mobil-CSS:en som väljer på `.katalog-rad`.
- Initialerna kan bli en emoji (delad `server/lagring.mjs`, inte rörd).
- Bara Chrome är provad. Skärmläsare är inte provad.
- Rättningarnas e2e-kontroller sågs röda mot orättad klient (första körningen 15/28 gröna; kapplöpningarna dessutom visade separat mot ursprunglig `app.js`: fel sökträff, 98 rader varav 74 unika, 50 rader efter stjärnmarkering). Kontrollerna för de nya funktionerna skrevs före koden men kördes första gången när klienten redan var ändrad.

