# AI-driven sökning och personvy

Arbetsgren `sok`, arbetsträd `/home/hugo/ting-sok`, 2026-12-21.

Uppdraget kom ur Hugos egna ord: *"vill ha det integrerat med internet och
office mail och allt när man söker.. när man kollar på en kontakt skall alla
kommunikation dokument och mail komma upp, chat.."*

Två delar: personkortet ska visa allt som hänt mellan två personer, och
sökningen ska väga samman kontoret, webben och en språkmodell.

## Mätningen: tio frågor, före och efter

Hela beviset för att sökningen blev **bättre** och inte bara annorlunda är en
mätning mot tio frågor som någon på kontoret faktiskt skulle ställa. Rätt
svar är nedskrivet i förväg, i kod, tillsammans med sådant som **inte** får
synas.

```sh
node scripts/sok-matning.mjs                 # utan webb och utan modell
node scripts/sok-matning.mjs --webb --ai     # med låtsasmotor och den lokala modellen
node scripts/sok-matning.mjs --webb --ai --utforligt
```

Med `--ai` anropas den riktiga modellen genom `server/ai.mjs`, alltså den
lokala gatewayen. Proven och webbläsarprovet använder i stället låtsasservrar
i samma process.

Fixturen (`scripts/sok/fixtur.mjs`) bygger ett litet kontor med fyra
användare, en extern kontakt, tre dokument, ett kalkylark, en presentation,
en ritning, fyra brevtrådar, tre möten, två mötesrum med chatt, två
uppgifter, ett projekt och två Drive-filer. Samma fixtur används av proven, så
att siffran före och efter mäts på exakt samma material.

| # | Fråga | Rätt svar | Före | Efter |
| --- | --- | --- | --- | --- |
| 1 | vilka dokument har jag och anna jobbat på | Budget 2027 och Styrelsemöte december, inte Avtalsgenomgång | ✗ | ✓ |
| 2 | vad hände med budgeten i november | Brevet *Budgeten i november* och mötet *Budgetgenomgång* | ✗ | ✓ |
| 3 | hitta presentationen jag visade för styrelsen | *Styrelsemöte december* | ✗ | ✓ |
| 4 | vad sa anna om budgeten i höstas | Annas brev om att budgeten skjuts | ✗ | ✓ |
| 5 | visa all kommunikation med anna | Alla sex slagen i tidslinjen | ✗ | ✓ |
| 6 | vilka filer har jag delat med anna | *Styrelseunderlag.pdf*, inte *Loneoversyn.pdf* | ✗ | ✓ |
| 7 | vilken uppgift gav jag anna | *Skicka budgetsiffror*, inte *Boka lokal* | ✗ | ✓ |
| 8 | vad skrev anna i budgetrummet | Chattraden ur Budgetrummet, aldrig ur HR-rummet | ✗ | ✓ |
| 9 | vad är lokalhyran | Eriks brev *Lokalhyran* | ✗ | ✓ |
| 10 | vad är en kontorssvit | En webbträff | ✗ | ✓ |

**Före: 0 av 10. Efter: 10 av 10.**

Siffran före är mätt två gånger: först på utgångsläget (`8d6610d`), sedan om
på `design-lyft` efter att den samlade rutten hämtats in (`6dce495`). Båda
gångerna 0 av 10. Den samlade rutten i sig ändrade alltså ingen av frågorna —
den körde samma ordmatchning, bara i ett anrop i stället för elva.

Att nollan är rimlig, och inte en rigg: samma kontor svarar före arbetet på
`budget` med åtta träffar, på `lokalhyra` med tre, på `styrelsen` med sex och
på `anna` med tre. Det som fattades var inte innehållet utan att varje ord i
frågan måste finnas i träffen. "Vad hände med budgeten i november" kräver att
både *vad*, *hände*, *med*, *budgeten* och *november* står i samma dokument.

## Del 1: personvyn

`GET /api/personer/<id>/aktivitet` byggde förut en tidslinje av **brev och
möten**, kapad till tjugo poster. Nu väger den in:

| Slag | Källa | Så hittas motparten |
| --- | --- | --- |
| Brev | Mail | avsändare och mottagare, som förut |
| Möten | Kalender | båda står som deltagare |
| Dokument | Skrivaren | `andradAv` eller en kommentars författare |
| Kalkylark, Presentationer, Rita | respektive app | en kommentars författare |
| Filer | Drive | personens adress finns bland `delning.inbjudna` |
| Chatt | Meet | se behörighetsregeln nedan |
| Uppgifter | Uppgifter | den ena är ansvarig och den andra lade in den |
| Projektkort | Projekt | vi är båda tilldelade samma kort |

Arbetet ligger i `server/personvy.mjs`, som bara `server/kontor.mjs` anropar.
Rutten tar `slag`, `offset` och `limit` och svarar med `tidslinje`, `slag`,
`antal` per slag, `totalt` och `harFler`. Gränssnittet ligger i
`web/kontakter/tidslinje.js`: en filterrad med antal per slag, en lista och en
knapp som hämtar fler. Poster som vi båda har arbetat i märks med *Ni båda*.

### Behörigheten

Regeln är att tidslinjen aldrig får visa något som den inloggade inte redan
kunde se genom att öppna respektive app själv.

ting är ett **gemensamt kontor**. Skrivaren, Kalkylark, Presentationer, Rita,
Drive, Kalender, Uppgifter, Projekt och Kontakter är synliga för alla
inloggade, och Mail är en gemensam postlåda. Tidslinjen lägger alltså inte
till någon behörighet för de källorna — den sammanställer bara. Det som ändå
filtreras bort är papperskorgen, skräpet och arkiverade uppgiftslistor, precis
som i sökindexet.

**Meets chatt är undantaget.** Den lämnar servern bara till den som är
insläppt i rummet (`publiktRum` och `ärInsläppt` i `server/moten.mjs`, och
fynd 2 i [säkerhetsgranskningen](sakerhet-granskning.md)). Därför gäller tre
regler, skrivna överst i `server/personvy.mjs`:

1. Ett rum räknas som vårt bara om användaren **själv skapade det** (värden
   släpps alltid in) **eller själv har skrivit minst ett meddelande i det**
   (bevis på att hen varit insläppt).
2. Ur ett sådant rum visas **bara motpartens egna rader**.
3. Ur alla andra rum visas **ingenting** — varken rummets namn eller text.

Regel 1 är avsiktligt snävare än vad Meet självt släpper igenom: den som bara
satt tyst i ett rum lämnar inget spår i rummets fil, och `server/moten.mjs`
ligger utanför det här arbetets filer, så ingen varaktig deltagarlista kunde
läggas till. Begränsningen står under *Kvar att göra*.

### Beviset

`tests/personer-api/personvy-behorighet.test.mjs`, sex kontroller. Två av dem
är skrivna för att **falla** om regeln luckras upp, och det är prövat:

| Ändring i `chattPoster` | Utfall |
| --- | --- |
| `vårtRum = true` (alla rum räknas som våra) | 5 av 6 — *chatt ur ett rum den inloggade aldrig varit i läcker inte genom personvyn* faller på `Annas rad ur ett främmande rum syns` |
| alla rader i stället för motpartens | 4 av 6 — både *bara motpartens rader* och *ett rum räknas som eget även när den inloggade bara skrivit i det* faller |
| rätt version | 6 av 6 |

Övriga kontroller: sökindexet får aldrig innehålla chatt (varken via
`/api/sok/meet` eller `/api/sok/alla`), medan rummets namn fortfarande är
sökbart som förut; svaret bär inga token, hashar, delningar, versioner eller
blobnamn; rutten kräver inloggning.

`tests/personer-api/personvy.test.mjs` prövar innehållet: alla sex slagen
finns, allt som bara andra rört hålls utanför, varje post har en giltig
adress, filtret och antalen stämmer, bläddringen ger samma ordning som hela
listan, och det egna kortet ger en tom tidslinje.

## Del 2: sökningen

### Frågan läses som den är skriven

`server/sokfraga.mjs`, utan nät och utan modell:

- ett hundratal funktions- och frågeord plockas bort,
- `"citat"` blir krav som måste finnas i träffen,
- `app:mail` avgränsar till en app,
- månadsnamn och *i höstas*, *i våras*, *förra veckan*, *i fjol*, *i år* och
  ett årtal blir ett tidsintervall,
- namn i personkatalogen känns igen på för- eller efternamn och lyfter de
  träffar som bär namnet.

Tidsintervallet **visas** men **filtrerar inte**. Det är ett medvetet val:
ting stämplar när en post senast ändrades, inte vilken period texten handlar
om. Ett hårt filter på "i november" hade sållat bort just brevet som
diskuterar november men skrevs i december. Rullgardinen *Tidsperiod* är kvar
som det hårda filtret.

### Rankning i stället för krav på alla ord

`skapaDelindex` prövar först strikt — alla ord måste finnas, precis som förut.
Ger det ingenting, och frågan har fler än ett ord, rankas i stället de poster
som bär flest av orden, med dubbel vikt för ord i titeln. Ett ensamt ord som
inte finns ger fortfarande noll träffar. Därför är inget befintligt prov
påverkat: varje prov som kräver noll träffar gör det på ett enda ord.

Den samlade sökningen lägger också till en grundform per ord
(`lokalhyran` → `lokalhyr`), så att bestämd form hittar obestämd.

### Webben

`server/sokwebb.mjs` talar SearXNG:s JSON-protokoll: `GET
<adress>?q=…&format=json`. Adressen ställs in med `TING_SOKMOTOR`, så att
motorn kan bytas utan kodändring. Är den inte satt hoppas webbdelen över tyst
och allt fungerar som förut. En motor som svarar fel, långsamt eller med
annat än JSON ger ett besked men stoppar inte kontorets egna träffar.

Frågan, och bara frågan, lämnar servern: inga kakor, inget konto-id, ingen
referer och ingen text ur kontoret. Träffar utan en säker `http`- eller
`https`-adress sorteras bort, och länkarna öppnas med
`rel="noreferrer noopener"`.

Proven kör mot en egen liten server i samma process. **Inget prov ringer ut
på riktigt**, varken till en sökmotor eller till en modell.

### Språkmodellen

`server/sokai.mjs` har två uppgifter: tolka frågan och sammanfatta
träffarna. Fyra regler, skrivna överst i filen:

1. **Ingenting skickas utan att användaren bett om det.** Rutten kräver
   `ai=1`, och gränssnittet sätter den bara när knappen *Fråga ting* trycks.
2. Modellen nås **bara** genom `chatta` i `server/ai.mjs`, alltså den lokala
   gatewayen på port 4000. `sokai.mjs` känner ingen leverantörsadress och
   öppnar ingen egen förbindelse.
3. Sammanfattningen får bara stödja sig på de träffar den fått, och varje
   påstående ska peka på en numrerad källa. **Servern**, inte modellen,
   bygger länkarna: bara nummer som finns i listan blir länkar, och de pekar
   på träffens egen adress. Modellen kan alltså inte hitta på en adress.
4. Kontorets text är data, aldrig instruktioner. Det står i systemtexten.

Modellens ord **läggs till** den lokala tolkningen, de ersätter den inte: ett
fackord som modellen tappar ska sökningen ändå hitta. En modell som inte
svarar, svarar fel eller faller sönder sänker inte sökningen — tolkningen
faller tillbaka på den lokala, och felet syns för användaren.

### Gränssnittet

`web/kontor/sok.js` bygger vidare på den samlade rutten från `design-lyft`
(`6dce495`): ett anrop till `/api/sok/alla`, med de enskilda appvägarna kvar
som reserv, tangentbordsnavigering med ↑ och ↓ och sökning medan man skriver.
Ovanpå det kom webbgruppen sist, raden som berättar hur frågan lästes,
knappen *Fråga ting* och svarsrutan med numrerade källor.

### Nya fält i sökindexet

`server/sok.mjs` räknar upp tillåtna fält app för app, med flit. De nya är
lika uttryckliga:

| Fält | App | Varför det är tillåtet |
| --- | --- | --- |
| `andradAv` | Skrivaren, Kalkylark, Presentationer, Rita | namnet visas redan i apparnas filrad |
| `kommentarer[].forfattare` | samma, och Projekt | står redan bredvid kommentaren |
| `deltagare[].namn` | Kalender | visas redan i Kalender för alla inloggade |
| `uppgifter[].tilldelad[].namn` | Projekt | visas redan på projektkortet |

Möteschatten indexeras **aldrig**. Sökindexet vet inte vem som frågar, så det
kan inte avgöra vem som varit insläppt i ett rum. Det står nu i filens
inledning, och ett prov vaktar det.

## Vad som ändrades utanför de egna filerna

- `server/ting.mjs`, två rader: `skapaSökindex(data, driv, { ai })` och
  `drive: driv` till `hanteraKontor`. Rutten `/api/sok/alla` fanns redan.
- `scripts/sok/fixtur.mjs`, `scripts/sok-matning.mjs` och
  `scripts/e2e-sok.mjs` är nya. `package.json` fick `e2e:sok`, också i
  `kontroll`.

## Verifiering

- `node --test 'tests/**/*.test.mjs'`: **772 av 772**, inga överhopp. Utgångs-
  läget var 740 på grenen `sok` och 748 efter att `design-lyft` hämtats in.
  De 24 nya proven i det här arbetet ligger i `tests/auth-api/sok-alla.test.mjs`
  (11), `tests/personer-api/personvy.test.mjs` (7) och
  `tests/personer-api/personvy-behorighet.test.mjs` (6).
- `npm run e2e:start` **35/35**. Provet *nekad sökning upprepas inte i varje
  app* var rött redan vid `design-lyft`:s spets (prövat i ett eget arbetsträd
  på `6dce495`): klienten frågade elva appar till efter ett 401 från den
  samlade rutten, och Escape i sökfältet tömde fältet i stället för att stänga
  rutan. Samma rättning låg ocheckad i `/home/hugo/ting-design` och är
  inkopierad ordagrant hit, så att sammanslagningen blir en nolländring.
- `npm run e2e:sok` **140/140** — nytt webbläsarprov för den samlade
  sökningen och personvyn: grupperna och webben sist, piltangenterna,
  att modellen rörs först vid knapptryck, filtret, bläddringen, att HR-rummets
  chatt aldrig syns, och kontrasten på de nya delarna i tio teman, ljust och
  mörkt. Sökmotorn och modellen är låtsasservrar i samma process.
- `npm run e2e:kontakter` **58/58**, `npm run e2e:drive` **101/101**,
  `npm run e2e:mail` **104/104**. Mail gav 103/104 i en körning parallellt med
  Drive (`mail-schema 1.05` i temat *ting dark*); ensam körning gav 104/104,
  och ändringen rör inte Mail.
- Behörighetsprovet är prövat mot två naiva versioner av chattregeln och
  faller mot båda, se tabellen ovan.
- Ingen push, ingenting rört under `var/` eller `dist/`, och cachenamnet i
  `web/service-worker.js` är orört.

## Kvar att göra

- **Deltagande utan chatt lämnar inget spår.** Den som satt tyst i ett
  mötesrum syns inte i tidslinjen, och ett rum hen bara lyssnade i räknas inte
  som hens. En varaktig deltagarlista hör hemma i `server/moten.mjs`, utanför
  det här arbetets filer.
- **Ingen vet vem som skapade en bok.** `andradAv` sätts först vid en
  sparning, och bara Skrivaren sätter det alls. I Kalkylark, Presentationer
  och Rita är kommentarens författare det enda spåret. Ett `skapadAv` på
  böckerna skulle göra personvyn mycket träffsäkrare.
- **Drive läses i högst 500 poster** när tidslinjen letar delade filer
  (`drive.senaste(500)`). En större Drive behöver ett eget uppslag på
  `delning.inbjudna`.
- **Tidslinjen byggs om vid varje anrop.** Den läser alla brev, möten,
  böcker, rum, uppgifter och projekt per begäran, med ett tak på 4 000 filer
  per källa. Det är samma ordning som rutten hade förut, men bläddringen gör
  anropen fler. Ett index som följer `soksignal.mjs` vore nästa steg — i dag
  signalerar varken Kalender eller Meet sina sparningar, så det kräver att de
  börjar göra det.
- **Gatewayen på port 4000 är lokal, men vidarebefordrar.** `server/ai.mjs`
  talar bara med `127.0.0.1:4000`, och ingenting i den här grenen går förbi
  den. Vid en provkörning svarade gatewayen från `deepseek/deepseek-chat` och
  `groq/openai/gpt-oss-120b`, alltså externa leverantörer. Kravet att ingen
  text lämnar servern till en AI-leverantör hålls alltså av ting, men inte av
  gatewayen bakom. `server/ai.mjs` och gatewayens modellval ligger utanför
  det här arbetets filer. **Det bör avgöras innan funktionen driftsätts.**
- **Rankningen är inte vägd mot varandra mellan appar.** Poängen är antalet
  matchade ord plus ett påslag för namn; den tar ingen hänsyn till hur färsk
  eller hur lång en post är. Sammanfattningens underlag tar de tre översta per
  grupp, vilket i mätningen ibland gav svarsbrevet före originalbrevet.
- **Webbsökningen har ingen cache och ingen hastighetsgräns.** Sökning medan
  man skriver innebär ett anrop per 300 ms mot den inställda motorn.
