# Varv claude-3 (2026-12-20)

Gren `varv-claude`, arbetsträd `ting-claude`. Andra, oberoende läsningen av
Mail (varv 2 och 5), Meet (varv 3, 4 och 6) och Kalender (varv 3 och 6):
korsgranskning, buggtest i Chrome, jämförelse med etablerade program och nya
funktioner. Kalkylark, Presentationer, Skrivaren, Drive, `web/kontor/meny.js`,
`web/kontor/api.js`, `web/kontor/autosparning.js`, `web/nytt/nytt.json`,
`logg.md`, `ideer.md` och cachenamnet i `web/service-worker.js` är inte rörda.
Inga Origin-kontroller är tillagda på servern.

Idéer: [ideer-claude-3.md](ideer-claude-3.md). Poster till Nytt i ting:
[poster-claude-3.json](poster-claude-3.json) (40 poster, samma format som
`web/nytt/nytt.json`; läggs överst i den filen vid sammanslagningen).

## Upplägg

Tre parallella förgreningar, en per app, var och en med egen demokopia (egen
datakatalog utanför repot, portarna 8295, 8296 och 8294) och avgränsade filer.
Skärmbilder ligger i `var/design-skarmbilder/claude-3/<app>/` (inte
incheckade). Demokopiorna är stoppade. Ingen e-post har skickats utanför ting.

## Att göra vid sammanslagningen

- Höj cachenamnet i `web/service-worker.js`: HTML, JS och CSS för Mail, Meet
  och Kalender är ändrade, `web/kontor/html-sanitering.js` likaså, och nya
  filer har tillkommit (`web/meet/enheter.js`, `web/meet/omrostning.js`,
  `web/kalender/helgdagar.js`, `web/kalender/layout.js`,
  `web/kalender/serie.js`). Kontrollera att de nya filerna kommer med i
  tjänstearbetarens fillistor om apparnas filer räknas upp där.
- Lägg posterna i `poster-claude-3.json` överst i `web/nytt/nytt.json` och kör
  `node --test tests/nytt/format.test.mjs`.
- `server/kontor.mjs` är ändrad i kalender-, mötes- och mailblocken och i
  importlistan; `server/ting.mjs` i webhookblocket (nyckeln kontrolleras före
  taket). Codex Origin-kontroller bör gå ihop utan konflikt, men nya skrivande
  vägar behöver få samma kontroll: `/api/mail/mallar`, `…/angra`,
  `/api/mail/tradar/:trad/stjarna`, `/api/kalender/kalendrar`,
  `/api/moten/:id/omrostning`, `…/rosta`, `…/avsluta-omrostning`.
- `scripts/e2e/wasm-office.mjs` bekräftar nu kalenderimportens
  förhandsgranskning (en rad).

## Ändrade förväntningar i befintliga tester

Inget test är försvagat. Två befintliga kontroller är anpassade därför att
beteendet avsiktligt är ändrat:

- `tests/kalender-api/ics.test.mjs`: `COUNT=4` väntades bli förenklat till ett
  tillfälle. Antalet bevaras nu; två fall som fortfarande ska förenklas är
  tillagda i stället.
- `scripts/e2e/kalender-ics.mjs` och `scripts/e2e/wasm-office.mjs` väntar på
  förhandsgranskningen och bekräftar importen.
- `scripts/e2e-mail.mjs` ersätter anropet om AI-förslag med ett tomt svar.
  Provet berodde annars på om en språkmodell svarade på port 4000 på datorn.

## Slutkontroll (efter att alla tre förgreningarna var klara)

| Kontroll | Resultat |
| --- | --- |
| `node --test 'tests/**/*.test.mjs'` | 496/496, inga överhopp (452 vid start) |
| `e2e:mail`, fem körningar i följd | 89/89 alla fem (33 före varvet) |
| `e2e:meet`, fem körningar i följd | 182/182 alla fem (82 före varvet) |
| `e2e:kalender` | 92/92 (40 före varvet) |
| `e2e:funktioner` (med `e2e-lamna`) | 13/13, avslutskod 0 |
| `e2e:responsiv` | 111/111 |
| `e2e:teman` | 564/564 |
| `e2e:auth` | 14/14 |
| `e2e:nytt` | 59/59 |
| `e2e:wasm` | grön i Kalender-förgreningens andra körning; inte körd om i slutkontrollen |

Slutkontrollen kördes i följd på en maskin utan de andra förgreningarnas last.

**Sporadiskt fel funnet vid incheckningen.** Enhetssviten föll i 7 av 20
körningar på `tests/mail-api/claude3.test.mjs` (”inkommande text med
vinkelparenteser…”) med `ENOTEMPTY` vid städningen. Orsak: testet tog emot ett
brev på en kanal i läget ”AI föreslår”, så servern bad i bakgrunden
språkmodellen på port 4000 om ett förslag och skrev det till datakatalogen
medan testet tog bort den. Två av de nya testerna ställer nu kanalen på
manuellt först (som de äldre testerna gör) och anropar ingen modell. Därefter
21 av 21 körningar gröna, 496/496. Tidsgränser är inte ändrade.

## Frågor till Hugo

1. **Mail:** ska Mail få riktig e-post ut och in? Då behöver Skicka senare och
   Ångra sändning en klocka och väntetid på servern. I dag skickas ett
   schemalagt brev när postlådan nästa gång läses efter tiden.
2. **Mail:** ska `?nyckel=` i webhookadressen tas bort så att bara huvudet
   gäller? Adressen kan hamna i proxyloggar.
3. **Mail:** ska inkommande brev ha ”AI föreslår” som standard? Det ger ett
   modellanrop per brev utan tak.
4. **Meet:** den som går in i ett rum när värden inte är där får
   chatthistoriken utan insläpp (följer den gemensamma arbetsytan). Ska
   väntrummet gälla även då?
5. **Meet:** ska ting ha en TURN-server? Utan den når bild och ljud inte fram
   från många företags- och mobilnät.
6. **Meet:** sessionerna ligger i minnet, så en omstart av tjänsten loggar ut
   mötesdeltagare. Rör inloggningen och är därför inte ändrat.
7. **Meet:** ska rum och deras chatt gå att ta bort, och av vem?
8. **Kalender:** ska exporten ange `TZID=Europe/Stockholm` med VTIMEZONE? Rätt
   mot andra program, men ändrar hur redan exporterade filer tolkas.
9. **Kalender:** ska kalendrar kunna vara privata, och ska dolda kalendrar
   räknas när lediga tider föreslås? I dag är alla gemensamma och bara visade
   räknas.
10. Privata brevlådor och utkast är fortsatt en öppen fråga (se `logg.md`).

## Övrigt

- Under felsökningen i Meet kördes ett provskript en gång mot port 8293, en
  demokopia som hör till ett annat arbetsträd (`ting-nytt`). Där skapades ett
  mötesrum med namnet ”Gammal”. Ofarligt, men det ligger kvar i den
  demokatalogen.
- Mail-förgreningens seedning av 400 brev gav 400 förslagsanrop mot den lokala
  språkmodellen på port 4000 (läget ”AI föreslår”). Se fråga 3.

## Genomgång per app

### Mail

Demokopia på port 8295 med egen datakatalog (i sessionens arbetskatalog, utanför repot), Chrome via
playwright-core. Skärmbilder i `var/design-skarmbilder/claude-3/mail/`. Korsläst: `6b78074`, `8e09489`,
`988c32b` och Mail-delarna av `7adf5c1`/`71b95f5`, samt `server/mail.mjs`, `server/inkorg.mjs`,
`web/mail/app.js`, `web/mail/inkorg.js` och `web/kontor/html-sanitering.js` i sin helhet.

**Provat i Chrome:** 408 trådar i inkorgen (400 inkommande brev med å/ä/ö, kinesiska tecken, emoji och
ämnen på 190 tecken utan mellanslag) och en tråd med 61 brev; laddning, rullning, sökning, `j`/`k`/`Enter`/
`r`/`c`/`e`/`/`/Escape; skriva med riktiga tangenttryck i stället för `fill` (det var så radbrytningsfelet
syntes); svara, svara alla och vidarebefordra med citat; inkommande text med `<`, `>`, `&`, skript och
bilder; saneringen med skript, händelseattribut, `javascript:`- och `data:`-länkar, formulär, ramar, svg,
stil och fjärrbilder (en lokal lyssnare på port 8395 fick noll anrop: inga fjärrbilder hämtas); bilaga med
namnet `../../ond "fil".html` och HTML-innehåll (Drive svarar `text/plain`, `nosniff` och ett tvättat
filnamn); webhooken utan nyckel, med fel nyckel och med 130 felaktiga anrop i följd; två konton (nyckeln
visas bara för administratören). Skrivbord 1280 px och telefon 390 px, ljust och mörkt, i ting, Svartvit,
8-bit, Flower Power och Candy för hand; de nya kontrollerna dessutom i alla tio teman i båda lägen på
390 px i e2e (ryms, kontrast minst 4,5, tryckytor).

**Fel (symptom → orsak → rättning → kontroll).** API-kontrollerna i `tests/mail-api/claude3.test.mjs`
föll alla nio före rättningen; webbläsarkontrollerna i `scripts/e2e/mail-claude3.mjs` gav 5 av 15 gröna
mot orättad klient.

| Symptom | Orsak | Rättning | Kontroll |
| --- | --- | --- | --- |
| Rader som skrevs med Enter flöt ihop i det sparade och skickade brevet (”Rad ettRad två”) | Chrome lägger varje ny rad i en `<div>`; saneringen tog bort taggen utan att sätta en radbrytning. Tidigare prov använde `fill`, som inte ger några `<div>` | Blockelement som inte släpps igenom blir radbrytningar (`web/kontor/html-sanitering.js`); tabellceller skiljs med blanksteg | e2e ”radbrytningar med Enter…”, ”blockelement i ett brev blir egna rader” |
| Inkommande text mellan `<` och `>` försvann: `Lisa <lisa@example.com>`, `x<y`. Samma i snabbsvar | Ren text lagrades rått men visas som HTML | Texten kodas när den tas emot och när ett snabbsvar skickas, och avkodas när den lämnar ting (utdrag, AI-underlag, leverans ut) | API ”inkommande text med vinkelparenteser…”, e2e (2) |
| Utdraget i listan visade `&amp;`, `&lt;`, `&nbsp;` | Taggar togs bort men koderna avkodades inte | `htmlTillText` | API ”utdraget i listan visar tecken…” |
| Sökning på `br`, `href` eller `quot` gav träff i alla formaterade brev; två sökord måste stå intill varandra | Sökningen gick mot rå HTML och som en enda fras | Söker i texten så som den visas; alla ord ska finnas i samma brev, i valfri ordning | API ”sökning letar i texten…” |
| Svara på en tråd där det senaste brevet var mitt eget adresserades till mig själv. Svar och ämne kunde också utgå från ett utkast som låg sist i tråden | Mottagaren var alltid `parent.fran`, och ”senaste” räknade utkast | Eget brev besvaras till dem det skickades till; svar utgår från senaste brev som inte är utkast | e2e ”svar på mitt eget brev…” |
| Stjärnan i listan gick inte att ta bort när ett äldre brev i tråden bar den: klicket stjärnmärkte det senaste brevet i stället | Listan växlade det senaste brevets stjärna, men visade trådens | Ny trådåtgärd `POST /api/mail/tradar/:trad/stjarna`; läsarens knapp följer tråden | API ”stjärnan på en tråd…”, e2e (2) |
| Med hundratals trådar hoppade listan till toppen och blinkade varje gång en tråd öppnades (rullning 18 125 → 0), och efter stjärna, arkivering med mera | Varje omläsning tömde listan och visade laddningsrutan | Omläsning efter en åtgärd i samma vy är tyst och behåller rullningsläget | e2e ”listan står kvar där man var…” |
| `j`/`k` tog omkring 150 ms per tryck med 408 trådar | Hela listan ritades om för varje tangenttryck | Bara markeringens klass flyttas | e2e ”j och k flyttar markeringen utan att rita om listan” |
| Läsaren visade bara datum, och i UTC: ett brev 00.30 den 11 juni stod som 10 juni. Samma i citatraden | `datum.slice(0, 10)` på en UTC-tid | Lokalt datum och klockslag i läsare och citat; årtal i listan för äldre brev | e2e tre kontroller med `Europe/Stockholm` |
| Ett skickat eller mottaget brev kunde skrivas om i efterhand (text, mottagare, datum, mapp) med en vanlig sparning; ett utkast kunde bli ”skickat” utan mottagarkontroll; `skicka` på ett inkorgsbrev flyttade det till Skickat | `{ ...befintlig, ...indata }` utan fältlista | Utkast får ändra innehåll, övriga brev bara märkning (läst, stjärna, etiketter, arkiverad); bara utkast kan skickas | API ”ett skickat eller mottaget brev kan inte skrivas om…” |
| 120 anrop utan nyckel mot webhooken stängde ute den riktiga bryggan i en minut | Taket räknade anrop före nyckelkontrollen | Nyckeln kontrolleras först; taket räknar bara godkända anrop | API ”felaktiga nycklar stänger inte ute bryggan…” |
| Skript och stil inuti `<svg>` visades som text i brevet | Taggnamn i svg har små bokstäver och missade listan | Jämförelsen görs med versaler; `template`, `title`, `noscript` döljs också | e2e ”skript och stil inuti svg…” |
| En lång tråd öppnades vid det första brevet med alla 61 brev utfällda | Ingen hopfällning, ingen rullning | Se nya funktioner | e2e (4) |
| En tråd med hopfällda brev blev 752 px bred på en 390 px skärm (min egen regression under arbetet) | Rutnätskolumn utan `minmax(0, 1fr)` | CSS | e2e ”en lång tråd ryms på bredden på telefon” |
| Läsaren gled in på telefon även med minskad rörelse | Regel saknades | `prefers-reduced-motion` i `mail.css` | ingår i temakontrollen (måtten tas direkt) |
| `e2e:mail` berodde på om en språkmodell svarade på port 4000 på den här datorn: utan giltigt svar ger läsaren 502 och ”inga sidfel” faller | Läsaren ber om AI-förslag för varje tråd som väntar på svar, och varje inkommande brev ber om förslag i bakgrunden | Provet ersätter förslagsanropet med ett tomt svar och ställer inkommande e-post på manuellt | hela `e2e:mail`, 89/89 fyra gånger i följd efter sista ändringen |

**Nya funktioner**

1. **Skicka senare** (störst). Välj en färdig tid eller en egen. Brevet väntar i den nya mappen
   Schemalagt, märkt i text med när det går i väg, och kan avbrytas eller skickas direkt. En ändring av
   brevet avbryter schemat. Fältet `skickas` på ett utkast är ett tillägg; äldre data läses som förut.
   Schemalagda brev skickas när postlådan nästa gång läses efter att tiden har gått (ingen klocka på
   servern behövs så länge postlådan är lokal) och dateras till den valda tiden.
2. **Ångra sändning.** Beskedet efter Skicka har knappen Ångra. Avsändaren kan ta tillbaka brevet till
   utkast i 30 sekunder (servern avgör); brevet öppnas igen med mottagare, ämne och text. Efter sändning
   står man kvar i mappen man var i.
3. **Mallar.** Spara ett brev som mall och lägg in den i nya brev och svar (före signatur och citat).
   `{förnamn}` byts mot mottagarens förnamn. Mallarna delas av kontoret (`mail-mallar.json`, högst 100).
4. **Långa trådar och utskrift.** Lästa brev fälls ihop till en rad; det första, det senaste, de nya och
   sökträffarna står öppna, och läsaren börjar vid det första olästa. Brevet som gav sökträffen är märkt
   med ordet Sökträff och en dubbel ram. Skriv ut skriver hela tråden utan gränssnittet, också från
   webbläsarens meny.
5. **Signatur med flera rader** i en egen dialog (förut ett enradigt fält på högst 120 tecken).

Alla har webbläsarkontroller i `scripts/e2e/mail-claude3.mjs` (anropas från `scripts/e2e-mail.mjs`),
inklusive 390 px och tio teman i ljust och mörkt. I Svartvit bärs schemat av texten ”Skickas …” och en
streckad ram, träffen av ordet och en dubbel ram, hopfällt brev av `aria-expanded` och en egen rad.

**Ändrat i delade filer**

- `server/kontor.mjs`: bara Mail-blocket (vägarna `…/angra`, `/api/mail/mallar`, `…/stjarna`, `skickas`
  i `…/skicka`) och importlistan från `mail.mjs`.
- `server/ting.mjs`: nio rader i webhookblocket `/api/kanaler/inkommande` (ordningen nyckel/tak). Ingen
  Origin-kontroll tillagd.
- `web/kontor/html-sanitering.js`: används bara av Mail.
- `README.md`: fem rader i API-tabellen för Mail.
- `scripts/e2e-mail.mjs`: stubb för AI-förslag och anropet till de nya kontrollerna.

**Vid sammanslagningen:** höj cachenamnet i `web/service-worker.js`; `web/mail.html`, `web/mail/app.js`,
`web/mail/mail.css` och `web/kontor/html-sanitering.js` är ändrade.

**Iakttaget, inte åtgärdat**

- Bilagans namn, typ och storlek tas från klienten och kontrolleras inte mot Drive. Ett id som inte
  finns godtas (död länk), och ett annat namn än filens kan visas. Kräver att `server/kontor.mjs` får
  tillgång till Drive-objektet, som i dag bara finns i `server/ting.mjs`.
- Kanalnyckeln kan skickas som `?nyckel=` och hamnar då i proxyns åtkomstlogg. Huvudet bör vara enda
  vägen, eller så bör Caddy inte logga frågesträngen för den adressen.
- Den utgående adressen per kanal (bara administratören) får peka på vilken http(s)-adress som helst,
  också interna.
- Varje inkommande brev i läget ”AI föreslår” ger ett modellanrop i bakgrunden. När jag fyllde demot med
  400 brev blev det 400 anrop mot den lokala modellen. En kö eller ett tak per minut behövs före verklig
  trafik.
- Chrome skriver en CSP-varning i konsolen för varje händelseattribut i ett brev som saneras. Inget körs
  (kontrollerat), men konsolen blir brusig med verklig HTML-post.
- Listan hämtar alla trådar i mappen på en gång (285 kB för 408 trådar, 37 ms på servern, omkring 0,7 s
  till färdig sida). Tusentals trådar behöver sidindelning.
- Ångra tar inte tillbaka det inlärda exemplet (`mail-larande.json`) när ett svar ångras.
- Brev som redan sparats med hopslagna rader eller bortfallna `<…>` går inte att återskapa.
- Ett skickat brev hamnar inte i mottagarens inkorg; alla delar samma postlåda. Det är dokumenterat
  beteende och hör till den öppna frågan om privata brevlådor.

**Inte gjort / inte kontrollerat**

- Bara Chrome, huvudlöst. Skärmläsare, Safari och Firefox är inte provade. Utskriften är kontrollerad
  som utskriftsstil och PDF från Chrome, inte på skrivare.
- Skicka senare är inte provat över ett sommartidsskifte i webbläsaren (tiden lagras som absolut tid,
  så risken är liten) och inte med servern avstängd vid sändningstiden annat än i API-testet med låtsad
  klocka.
- AI-förslag, autosvar och ”Kanaler och AI” är lästa i kod och provade i API-testerna, men inte
  genomgångna för hand mot en riktig modell.
- Fortsatt skriven text i två flikar samtidigt täcks av den befintliga kontrollen; jag har inte provat tre
  flikar eller två konton som redigerar samma utkast i samma sekund.
- Ingen riktig e-post har skickats; Mail saknar SMTP-väg och ingen utgående adress var satt i demot.

### Meet

Andra, oberoende läsningen av `ef57a9d`, `57138f0` och `463bdf3` (varv 3, 4 och 6).
Egen demokopia på port 8296 med egen datakatalog, stoppad efter arbetet.
Chrome via playwright-core med låtsaskamera och låtsasmikrofon
(`--use-fake-device-for-media-stream=device-count=2`, så att det finns två
kameror och tre mikrofoner att byta mellan). Skärmbilder i
`var/design-skarmbilder/claude-3/meet/` (inte incheckade).

**Provat i Chrome:** tre deltagare med tre konton (hugo, anna, erik) och två
flikar på samma konto; väntrum med insläpp, nekande, värdens omladdning och
gästens omladdning; deltagare helt utan kamera och mikrofon; skärmdelning av
och på tio gånger med och utan kamera; bakgrund + skärmdelning + lämna; chatt
med HTML, 300 tecken utan mellanslag, å/ä/ö och emoji; bilaga från Drive;
anteckningar till Skrivaren; handuppräckning; tre som går med i samma
ögonblick; samtidig skärmdelning hos två och kamera av/på hos den tredje fem
varv, följt av samtidigt kamerabyte hos två; nätavbrott i fyra sekunder;
serveromstart mitt i mötet; ett möte med 120 statusbyten, 40 chattrader och 24
reaktioner; 1280 och 390 px, ljust och mörkt, temana ting, 8-bit, Svartvit och
Flower Power för hand och alla tio i e2e-matrisen (mötesrummet är alltid
mörkt, så ljust/mörkt påverkar skalet, lobbyn och dialogerna).

**Mätning av läckor** (räknat i sidan: öppna `RTCPeerConnection`, levande
mediespår, öppna `EventSource`, lyssnare på `window`/`document`, DOM-noder)

| Förlopp | Före | Efter |
| --- | --- | --- |
| Start, tre deltagare | 2 anslutningar, 2+2 mediarader, 2 spår, 1 ström, 25 lyssnare | samma |
| En deltagare laddar om fem gånger (mätt hos en annan) | 2 öppna av 7 skapade, 3 rutor, 25 lyssnare | samma |
| Lämna och gå med 20 gånger i samma sida | 2 öppna av 47 skapade, 2 spår, 1 ström, 25 lyssnare | samma |
| Skärmdelning av/på 10 gånger med kamera | 2+2 mediarader | samma |
| Skärmdelning av/på 10 gånger **utan** kamera | mediarader 2 → 11 hos båda parter, femte delningen gav ingen bild | 2 → 2, bild varje gång |
| Långt möte med 184 händelser (mätt hos mottagare) | heap 2 417 → 2 440 KiB, noder +121 (40 chattrader à 3 noder) | 2 507 → 2 536 KiB, samma nodökning |
| Efter Lämna | 0 anslutningar, 0 strömmar, 2 spår (lobbyns förhandsvisning) | samma |

Inga läckor i de vanliga förloppen. Den enda växande resursen var
mediaraderna vid delning utan kamera, se tabellen nedan.

**Fel (symptom → orsak → rättning → kontroll).** Serverfelen sågs röda i
`tests/meet/atkomst.test.mjs` (6 av 9 föll mot orättad kod), klientfelen i
`scripts/e2e/meet-fel.mjs` (8 av 15 föll mot orättad klient).

| Symptom | Orsak | Rättning | Kontroll |
| --- | --- | --- | --- |
| Den som väntade i väntrummet, eller nekats, kunde läsa mötets chatt | `GET /api/moten/:id` och rumslistan svarade med hela rumsfilen inklusive `chatt` | `publiktRum()` lämnar bara namn, värd och tider; chatten går bara i händelseströmmen till insläppta | `tests/meet/atkomst` ”rummets publika uppgifter…”, `tests/moten-api/omrostning` ”rummets svar och rumslistan…”, e2e ”den som väntar ser inte chatten” |
| Väntlistan skickades till alla deltagare, inte bara värden | `broadcast(rum, 'vantande')` | `skickaVäntlista()` väljer värdens anslutningar | `tests/meet/atkomst` ”väntlistan skickas bara till värden” |
| Alla som väntade släpptes in när värden laddade om eller tappade nätet ett ögonblick | automatiskt insläpp så fort värdens sista ström stängdes | 15 s frist vid bruten ström och vid sidbyte (`lamna` med `sidbyte: true` från `pagehide`); uttryckligt Lämna släpper in direkt som förut; nya gäster väntar också under fristen | `tests/meet/atkomst` (tre tester om fristen), e2e ”gästen väntar kvar medan värden laddar om” |
| Insläppt gäst kastades tillbaka till väntrummet när händelseströmmen återanslöt eller sidan laddades om | varje ny ström prövades mot väntrummet | insläppta konton minns så länge rummet är aktivt; uttryckligt Lämna eller Neka tar bort det | `tests/meet/atkomst` ”en insläppt deltagare som återansluter…”, e2e ”återanslutningen kräver inget nytt insläpp” |
| Insläppt gäst såg en tom chatt | `insläppt` saknade historik; klienten läste den bara ur `valkommen` | historik, rumsnamn och omröstningar följer med i `insläppt` (också vid automatiskt insläpp) | `tests/meet/atkomst` ”den som släpps in får chatthistoriken…”, e2e ”den insläppta ser chatten…” |
| Skärmdelning utan kamera: efter några omgångar ingen bild, SDP växte för varje delning | `bytVideosspår` letade sändare på `track.kind`; en tömd sändare har inget spår, så `addTrack` lade till en ny mediarad varje gång | `bytSpår()` hittar mediaraden via mottagarens typ, återanvänder sändaren och sätter riktningen | e2e ”upprepad skärmdelning lägger inte till nya mediarader”, ”femte delningen ger fortfarande bild” |
| Mötet stod kvar på ”Återansluter…” för alltid efter serveromstart eller ett felsvar | `EventSource` ger upp vid annat svar än 200; ingen egen återanslutning | nya försök med 1–15 s mellanrum; vid 401 besked om utloggning och knappen Försök igen | e2e ”en stängd händelseström öppnas igen”, ”bilden kommer tillbaka…” |
| Efter en återanslutning som servern inte hunnit märka låg en gammal videoanslutning kvar hos de andra | den ersatta strömmen byttes tyst | servern meddelar först att deltagaren försvann, sedan att den kom tillbaka | `tests/meet/atkomst` ”övriga får veta att en ersatt anslutning försvann…”, e2e ”värden har en enda öppen anslutning…” |
| Deltagare utan mikrofon/kamera visades som påslagen hos alla | status byggde på användarens val, inte på om spåret finns | `sänderMikrofon()`/`sänderKamera()`; knappen visar ”Mikrofon saknas” och försöker öppna enheten igen vid tryck | e2e två kontroller ”utan enheter…” |
| Rutor gick bara att förstora med musklick | klick på en `div` | knappen Fäst/Lossa i varje ruta, `aria-pressed`, fokus följer med | e2e ”varje videoruta har en knapp…”, ”Enter på knappen fäster rutan” |
| I talarläget trycktes de små rutorna ut ur bild | stor ruta med `min-height: 55 %` i en flex-rad utan fast höjd | fast höjd på raden, stor ruta får resten | e2e ”den stora rutan är klart större…”, ”talarvyn ryms på 390 px…” |
| Chatten hoppade till slutet vid varje nytt meddelande | `scrollTop = scrollHeight` vid varje omritning | läget behålls om man inte står vid slutet eller själv skrev | läst kod, provat för hand |
| Handen ritades ovanpå kvalitetspricken | samma hörn | handen flyttad och får mörk platta | skärmbild 17 och 18 |
| Hastighetsgränsernas listor växte med varje klient-id under ett långt möte | `chattTider`/`reaktionTider` rensades bara när rummet tömdes | rensas när deltagaren kopplas bort | läst kod |

Mindre: förhandsvisningens 640×360 följde med in i mötet, nu ber mötet kameran
om 1280×720; väntrummet döljer knappar som inte går att använda före insläppet
och har `role="status"`; mobilens knapprad överst i mötet rullar i sidled i
stället för att stapla tre rader; felraden i mötet (röd text på mörkröd botten)
har nu mörk text på vit botten.

**Granskat utan fel:** klient-id går inte att överta från ett annat konto (403
på ström och åtgärder); en väntande kan inte chatta, signalera, släppa in eller
neka (410/403); utan inloggning 401 på allt; chatt och rumsnamn skrivs med
`textContent` (ingen HTML tolkas); anteckningarna till Skrivaren byggs som
textblock; samtidiga erbjudanden vid omförhandling (alla tre anslutningar
`stable/connected` och rörlig bild efter fem varv krockar).

**Nya funktioner**

1. **Val av enheter** (`web/meet/enheter.js`): mikrofon, kamera och högtalare
   i lobbyn och i dialogen Enheter under mötet. Bytet sker med `replaceTrack`
   utan ny förhandling; valet sparas i `localStorage` (`ting-meet-enheter`); en
   urkopplad enhet ersätts och ger besked; en sparad enhet som saknas faller
   tillbaka till förvalet.
2. **Talarvy, markering av den som talar och fästa rutor:** ljudnivån räknas ur
   mottagarens samlade ljudenergi (missar inte korta ljud). Ram + ordet
   ”Talar”. Ordning för stor bild: fäst ruta, skärmdelning, senaste talare.
3. **Omröstningar** (`web/meet/omrostning.js`, `server/moten.mjs`): fråga, 2–8
   alternativ, ett eller flera val, en röst per konto (även i två flikar),
   ändra/ta tillbaka, bara startaren eller värden avslutar, resultatet skrivs i
   chatten. Sparas i rummets fil (`omrostningar`, högst 20; äldre rumsfiler
   läses som förut). Vem som röstat på vad lämnar aldrig servern.
4. **Talkö:** servern stämplar när handen räcktes upp; plats visas i lista och
   på ruta.

Kontroller: `scripts/e2e/meet-funktioner.mjs` (83 kontroller, varav 40 är
matrisen tio teman × ljust/mörkt × 1280/390 med sidspill, läsbarhet ≥ 4,5,
text som bär betydelsen i Svartvit och 44 px tryckytor),
`tests/moten-api/omrostning.test.mjs` (3) och `tests/meet/atkomst.test.mjs` (10).

**Ändrade delade filer:** `server/kontor.mjs` (Meet-blocket: `publiktRum`, tre
nya åtgärder i vägmönstret, `sidbyte`), `README.md` (tre rader i API-tabellen).
`scripts/e2e-meet.mjs` startar Chrome med två låtsaskameror och anropar de två
nya hjälpfilerna. Cachenamnet i tjänstearbetaren är inte rört; `web/meet/`
har två nya filer (`enheter.js`, `omrostning.js`) och ändrad `app.js`,
`peer.js`, `meet.css`, `meet.html`, så cachen behöver höjas vid sammanslagningen.

**Ändrat beteende att känna till:** den som själv väljer Lämna och går med igen
medan värden är kvar får vänta på insläpp (som förut); den som laddar om eller
tappar nätet behöver inte det. `pagehide` skickar `sidbyte: true`.

**Inte gjort / inte kontrollerat**

- Ingen TURN-server: bakom symmetrisk NAT når bilden inte fram. Allt är provat
  på samma maskin med låtsasenheter; fysiska kameror, headset som dras ur på
  riktigt, olika nät, Safari och Firefox är inte provade.
- Serveromstart loggar ut alla (sessionerna ligger i minnet). Mötet säger nu
  till, men återanslutning efter ny inloggning i en annan flik är bara provad
  via knappen i e2e:s simulerade avbrott, inte efter en verklig omstart.
- Värdens frist gäller också om `pagehide`-anropet aldrig når servern (då
  stängs strömmen i stället). Inte provat på iOS.
- Högtalarval finns bara där webbläsaren har `setSinkId`.
- Mötet har ingen gräns för antal deltagare eller strömmar per konto, och den
  som går in när värden inte är där får chatthistoriken utan insläpp (följer
  den gemensamma arbetsytan; fråga till ägaren).
- `MEET_DEMO=1`-läget i e2e-skriptet (fast port 8297) är inte kört.
- Bilagans namn i chatten kommer från klienten och kontrolleras inte mot Drive.

**Iakttaget i delade filer (inte rört)**

- `web/kontor/mobil.css` rad 115 och `meet.css` sätter båda
  `.kontroll-popover` till `position: fixed` på mobil med olika `bottom`.
- `web/kontor/besked.js`: beskedet lägger sig över mötets knapprad på 390 px.
- `server/auth.mjs`: sessioner i minnet gör att varje omstart av tjänsten
  bryter pågående möten för alla utan betrodd enhet.

### Kalender

Egen demokopia på port 8294 med egen datakatalog, stoppad efter arbetet.

#### Provat

- **Korsgranskning av Codex ändringar** (189874c, c4bf964, kalenderdelen av
  71b95f5, f25ca38): duplicera, upprepningsintervall, hitta lediga tider,
  avboka tillfällen och ICS lästa rad för rad och provade mot en demokopia.
- **Servern i andra tidszoner**: kalendertesterna körda med `TZ=UTC`,
  `Pacific/Auckland`, `America/New_York` och `Asia/Kolkata` – gröna i alla.
- **Webbläsaren i andra tidszoner** (Auckland, New York, Kolkata): skapa
  flerdagars heldag över sommartidsbytet 29 mars 2026, klick i veckovyn den
  natten, markering av i dag.
- **Sommartid**: 29 mars och 25 oktober 2026, 28 mars 2027; serier över
  bytet, händelse 02:30 den natt klockan hoppar.
- **Midnatt**: händelser som slutar 00:00, går över dygnsgräns, tre dygn.
- **ICS från andra program**: handskrivna men realistiska filer i stil med
  Outlook, Google, Apple och Thunderbird (VTIMEZONE, Windows-zonnamn,
  BYDAY, BYSETPOS, COUNT, UNTIL, EXDATE, RECURRENCE-ID, DURATION, VALARM,
  vikta rader, BOM, citerade parametrar) samt en fientlig fil.
- **Mängd**: 30+ händelser samma dag, 600 händelser i en månad (laddning
  0,8–0,9 s per vy, sökning 0,3 s), filer på 2–3 MB.
- **Två flikar**: dela en serie i den ena och spara hela i den andra – den
  andra får "Händelsen har ändrats" och inget skrivs över.
- **Utkast**: lämna sidan med öppen dialog i läget "det här och följande" –
  titel, omfattning, datum och veckodagar återställs.
- **Dra och släpp**, tangentbord (genvägar, fokus, Escape), utskrift
  (PDF granskad), 390 px och skrivbord, ljust och mörkt, tio teman.
- **Lokala varianten (wasm)**: kalendrar, förhandsgranskad import, ändring
  av ett tillfälle och omladdning.

Skärmbilder: `var/design-skarmbilder/claude-3/kalender/` (73 filer, granskade).

#### Fel

| Symptom | Orsak | Rättning | Kontroll |
|---|---|---|---|
| Tidsatta möten från Outlook importerades inte alls | Tidszoner med Windows-namn kändes inte igen och posten hoppades över | Tabell från Windows-namn till IANA; citerade parametrar läses rätt | `ics-andra-program` "Outlook"; e2e "Outlook-filen med Windows-tidszoner…" |
| Veckoserier från Google och Outlook blev ett enda tillfälle | Varje RRULE med BYDAY, COUNT, BYSETPOS, BYMONTHDAY eller WKST förenklades bort | Serier kan nu ha veckodagar, månadsregel och antal; reglerna översätts | `ics-andra-program` "Google", "Thunderbird", "Outlook" |
| Flyttat tillfälle syntes dubbelt efter import; inställda möten kom med | RECURRENCE-ID och STATUS:CANCELLED lästes inte | Tillfället blir undantag i serien plus egen händelse; inställda hoppas över med skäl | `ics-andra-program` "Google", "Outlook" |
| Fel längd på importerade händelser från Apple; heldag på två dagar blev en | DURATION lästes inte | DURATION tolkas | `ics-andra-program` "Apple" |
| Rå HTML i beskrivningen efter import | DESCRIPTION togs som den var | HTML görs om till text | `ics-andra-program` "Google" |
| En serie med många EXDATE försvann tyst vid import | Dubbletter räknades mot gränsen 365 och hela posten avvisades | Dubbletter tas bort först; skälet visas i förhandsgranskningen | `ics-andra-program` "fientliga…" |
| Stora eller trasiga filer tog upp till nio sekunder att läsa | En tidszonsformaterare skapades per värde; inga gränser för antal undantag och poster | Formaterarna återanvänds; gränser på 5000 poster, 1000 undantag per post och 8000 tecken HTML | `ics-andra-program` "tiotusentals undantag…" (röd: 9,4 s; grön: 30 ms) |
| Avbokat tillfälle kom tillbaka när serien drogs till en annan dag | Undantag var fasta datum och följde inte serien | Undantag och veckodagar flyttas per ordningsnummer | `serier-kalendrar` test 1 (sågs röd i sond) |
| Krockande möten låg ovanpå varandra i veckan; det undre gick inte att klicka | Alla block fick full bredd | Kolumnindelning av överlappande block | e2e "krockande händelser…" ×2 (röd→grön), `layout-helgdagar` |
| Möte över midnatt stod sist nästa dag med starttid, ofta gömt under "+fler" | Sortering på starttid utan hänsyn till fortsättning | Fortsättningar först, utan klockslag | e2e "fortsättning över midnatt…" (röd→grön) |
| "+N fler"-rutan fick inte fokus och stängdes inte med Escape | Saknades | Fokus, stängknapp, Escape; stängs när en händelse öppnas | e2e "listan med fler händelser…" (röd→grön) |
| Slutdatum och sluttid stod kvar när starten ändrades | Ingen koppling mellan fälten | Längden behålls när starten flyttas | e2e "slutdatum följer…", "sluttid följer över midnatt" (röd i sond) |
| Påminnelser kom bara för den period som visades | Påminnelser räknades på visade händelser | Läses separat för i dag och två dagar framåt | e2e "påminnelse i annan månad" (röd i sond) |
| Sökfältet hittade bara i visad månad | Filtrerade vyn | Sökning ett år bakåt och två år framåt | e2e "sökningen hittar en händelse i en annan månad…" |
| Helgdagar bara röda (osynligt i Svartvit); färgval hette hex-koder | Färg som enda bärare | Namn utskrivet, understrykning i Svartvit, färgnamn och bock | e2e "helgdagen har sitt namn…", "den valda färgen har ett namn…", `layout-helgdagar` |
| På telefon visade månaden bara "08:0…" | Klockslaget tog hela chipet | Klockslaget döljs under 700 px | e2e "på telefonen visar månaden titeln…" |
| Sidspill 6–30 px i vecka och dag vid 1280 px; rubrik och "I dag" bröts | Verktygsraden för full | Exportera, Importera och Skriv ut i sidopanelen på skrivbord | e2e temamatrisen (inget sidspill) |
| Import i lokala varianten gav internt fel (mitt eget, upptäckt av e2e:wasm) | Saknad frågeparameter är `undefined` där, inte `null` | `?? null` | `npm run e2e:wasm` |

Inga fel hittade i: servern under andra tidszoner, webbläsare i andra
tidszoner (datum sparas som valt), skadliga ICS-värden (visas som text),
två flikar, 600 händelser.

#### Nya funktioner

1. **Serier på riktigt** (den större): flera veckodagar, n:te eller sista
   veckodagen i månaden, antal tillfällen, serien i klartext i dialogen, och
   val av omfattning när ett tillfälle öppnas – hela serien, bara det här
   eller det här och alla följande. Nya valfria fält `antal`, `veckodagar`,
   `manadsregel`; gamla händelser läses oförändrade.
2. **Flera gemensamma kalendrar**: skapa, byt namn och färg, ta bort, visa
   och dölj (per webbläsare). Varje kalender har färg och kantmönster.
   Lediga tider räknar bara visade kalendrar och säger när en heldag upptar
   dagen. Lagras i `data/kalender/_kalendrar.json`; händelser i en borttagen
   kalender visas i Arbetsytan utan omskrivning.
3. **Förhandsgranskad import**: lista med ny, finns redan eller hoppas över
   med skäl; välj poster och målkalender; dubbletter är inte förkryssade.
4. Mindre: dagvy (D), sökning i hela kalendern, helgdagsnamn, utskrift.

Varje funktion har webbläsarkontroll på skrivbord och 390 px. Tema-
kontrollen går igenom tio teman × ljust/mörkt × två bredder för
kalenderlista, seriefält och importdialog: kontrast ≥ 4,5, tryckytor ≥ 44
px på telefon, fyra skilda kantmönster, bock och fet text på vald veckodag,
inget sidspill.

#### Kontroller (sista körningen)

- `node --test 'tests/**/*.test.mjs'`: 496 av 496 (452 vid start; 22 av de
  nya är Kalenderns, övriga de andra forkarnas).
- `node scripts/e2e-kalender.mjs`: 92 av 92, tre gånger i rad, och en
  fjärde gång efter sista serverändringen (40 vid start).
- `npm run e2e:wasm`: grön (efter rättningen ovan; första körningen föll).
- `node scripts/e2e-responsiv.mjs` 111 av 111, `node scripts/e2e-teman.mjs`
  564 av 564, `npm run e2e:funktioner` utan fel i utskriften.

#### Ändrat i filer jag inte skapat

- `server/kontor.mjs` (delad): bara kalenderblocket – import med
  `granska`/`valj`/`kalender`, vägar för kalendrar, `omfattning` vid PUT.
- `scripts/e2e/wasm-office.mjs` (delad): en rad som bekräftar importen.
- `scripts/e2e/kalender-ics.mjs`: väntar på förhandsgranskningen och
  bekräftar; en ny kontroll.
- `tests/kalender-api/ics.test.mjs`: **ändrad förväntan**. `COUNT=4`
  väntades bli förenklad; nu bevaras antalet. Kontrollen skärptes med två
  fall som fortfarande ska förenklas (`FREQ=HOURLY`, `BYDAY` med
  `BYSETPOS` på flera dagar).
- `README.md`: API-tabellen och Kalenderns begränsningar.
- `scripts/e2e-kalender.mjs`, `web/kalender.html`, `web/kalender/app.js`,
  `web/kalender/kalender.css`, `server/kalender.mjs`.
- `var/skarmbilder/e2e-kalender.png` skrivs om av e2e-körningen.

Nya: `web/kalender/{serie,helgdagar,layout}.js`,
`scripts/e2e/kalender-claude3.mjs`, fyra testfiler och
`tests/fixtures/kalender/`.

#### Inte gjort, inte kontrollerat

- Flerdagarshändelser ritas fortfarande som ett kort per dag.
- Exporten skriver tider utan tidszon (fråga nedan).
- Serier angivna i UTC eller annan zon än svensk förenklas vid import;
  `COUNT` över 1000 blir serie utan slut; månadsserie från den 29–31 tar
  sista dagen i korta månader (RFC hoppar över månaden).
- "I dag" och påminnelser följer webbläsarens zon, händelserna svensk tid.
  I Auckland är i dag-markeringen därför en dag före svensk kalender delar
  av dygnet.
- Uppgifter ingår inte i sökningen.
- Ett ändrat tillfälle är inte länkat till serien; ändras serien senare
  följer det inte med.
- ICS-filerna är handskrivna efter programmens format, inte exporterade ur
  programmen.
- Systemaviseringar (Notification) är inte provade i Chrome, bara rutan i
  sidan.
- Mycket avlägsna år (9999) i månadsvyn är inte åtgärdat.
- Inget av detta är driftsatt; skarpa tjänsten är orörd.

#### Iakttagelser i delade filer

- Mobilregeln som gör alla knappar 44 px höga gör också månadens chips 44
  px höga på telefon, så en dag rymmer få händelser. Regeln ligger i den
  delade stilen och är inte ändrad.
- Den lokala varianten ger `undefined` i stället för `null` för saknade
  frågeparametrar. Det kan drabba fler vägar som jämför med `null`.

#### Frågor till ägaren

1. Ska exporten ange `TZID=Europe/Stockholm` med VTIMEZONE? Det är rätt mot
   andra program men ändrar hur filen tolkas av den som i dag läser tiderna
   som lokala.
2. Ska kalendrar kunna vara privata? I dag är alla gemensamma, i linje med
   delningsmodellen.
3. Ska dolda kalendrar räknas när lediga tider föreslås? Nu räknas bara de
   som visas.
