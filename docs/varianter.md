# Webbvarianten och ting lokalt

Webbvarianten kör Node och delar en arbetsyta mellan konton. Den lokala
utgåvan har en användare utan inloggning. Den som har tillgång till samma
webbläsarprofil kan läsa och ändra materialet.

## Kör lokalt

Med Node 24 och npm i projektroten kan du köra följande kommandon.

```sh
npm run wasm                 # bygg och öppna sedan http://127.0.0.1:8299
TING_PORT=8399 npm run wasm  # välj annan port
npm run bygg:wasm            # bygg dist/wasm/ och dist/lokalt/
npm run e2e:wasm             # bygg och testa i Chrome
```

Bygget hämtar låsta paket med npm vid första körningen. För att köra ett
befintligt bygge räcker `node scripts/wasm-server.mjs` eller valfri statisk
webbserver med innehållet i `dist/wasm/` som webbrot. Använd ett eget
ursprung med HTTPS eller lokal loopback. Direktöppning med `file:` fungerar
inte. Låt webbläsaren kontrollera uppdateringar av `/service-worker.js`.

Vid första besöket lagras gränssnittet och Wasm lokalt. Apparna fungerar
sedan även utan nät så länge cachen finns kvar. De valfria filmerna hämtas
från samma statiska webbplats vid uppspelning. Inga externa tjänster behövs.

## Publicera på den vanliga servern

Kör `npm run bygg:wasm` i den version av ting som servern kör. Bygget
skapar två separata kataloger som ignoreras av Git. `dist/wasm/` använder
basen `/` för en egen webbrot. `dist/lokalt/` använder `/lokalt/` för
den vanliga Node-servern. Behåll katalogerna efter bygget.

Starta om Node-tjänsten när serverkoden har ändrats. Bygg på nytt efter
ändringar i webbklienten, serverlogiken eller Wasm-koden. Ett färdigt
bygge ersätter föregående katalog. För att återgå till en tidigare utgåva
kan du bygga om den versionen och starta om motsvarande serverkod.
Exportera data före versionsbyten som ändrar filformat.

Kontrollera i ett privat webbläsarfönster att
[ting lokalt](https://ting.nattviken.com/lokalt/) öppnas utan inloggning.
Länken finns även på inloggningssidan och i kontomenyn och Mer.
Om bygget saknas ger servern HTTP 503 med en bygginstruktion. Den publika
sökvägen serverar bara statiska filer. En direkt nätbegäran till
`/lokalt/api/drive` ska ge 404. Webbläsaren hämtar `quickjs.wasm` som
`application/wasm`. Filmer stöder byteintervall.

Den lokala service workern har scope `/lokalt/`. Webbvariantens worker
lämnar den sökvägen orörd. Lokala appar startar när rätt worker styr
fliken och skickar API-anrop till `/lokalt/api/`. En ny version byter
resurscache men behåller databasen `ting-lokalt:/lokalt/` och egna
visningsval. Den fristående utgåvan behåller databasen `ting-lokalt`.
Samtliga skript på samma ursprung delar webbläsarens säkerhetsgräns.
Olika lagringsnamn förhindrar sammanblandning men ger inget åtkomstskydd
mot annan kod på samma webbplats. Att logga ut från webbvarianten
raderar inte lokala filer.

## Data och flytt

Drive, Skrivaren, Kalkylark, Presentationer, Rita, Kalender, Uppgifter,
Kontakter och Projekt delar lokal lagring. Mail, Meet, delning mellan
användare och AI finns i webbvarianten. Liveuppdateringar mellan flikar
saknas. Redigera en fil i en flik åt gången.

Webbläsaren skiljer på protokoll, värd och port. Byter du till exempel
från 127.0.0.1 till localhost får du en annan arbetsyta. Radering av
webbplatsdata kan ta bort allt. Vänta tills redigeringarna sparats och
välj **Exportera allt** på startsidan. JSON-filen innehåller även
uppladdningar och visningsval. Förvara den skyddat, den är okrypterad.

Spara en kopia av målets data innan du återställer. Stäng övriga ting-flikar,
välj **Importera kopia** och bekräfta att befintligt innehåll ska ersättas.
Använd endast egna, betrodda kopior. Importen kontrollerar format, base64
och JSON-syntax före skrivning. Den validerar inte varje apps datamodell.

## Konstruktion

QuickJS kompilerad till WebAssembly kör samma API och affärslogik som
`server/ting.mjs`. Det gör att även versioner, filformat och kopplingen
till Drive kan återanvändas utan en andra implementation. `wasm/bygg.mjs`
paketerar servermodulerna med små Node-ersättningar i `wasm/node.js`.
Klienten kopieras från `web/` med samma teman och logga. Bygget lägger
till startkod som väntar på att en Service Worker tar över innan
appmodulerna körs. Den fångar lokala API-anrop även för filhämtning.

`wasm/worker.js` kör ett anrop i taget. Vid ändring sparas hela det
virtuella filsystemet i en IndexedDB-transaktion innan klienten får svar.
Vid omstart läses det tillbaka. Binärdata skickas som ArrayBuffer mellan
webbläsaren och QuickJS. Lagring och säkerhetskopior använder fortfarande
base64. Hela samlingen serialiseras vid ändringar. Stora samlingar kan
därför nå minnesgränsen före webbläsarens lagringskvot.

## Licenser

Ting behåller EUPL-1.2. QuickJS, quickjs-emscripten-core,
@jitl/quickjs-wasmfile-release-sync, buffer, base64-js och fflate har
MIT-licens. ieee754 använder BSD-3-Clause. Bygget kopierar licenstexterna
till `licenser/` i båda utgåvorna. esbuild (MIT) används bara vid bygget.
Versionerna finns i `wasm/package-lock.json`.

## Kontroll

Kör `npm run e2e:wasm` med projektets Playwright-hjälp, `CHROME` och
`PLAYWRIGHT_CORE`. Testet använder både en statisk server och en vanlig
ting-server med egna testdata. Det kontrollerar samdrift med inloggning
och Mail samt uppdatering till ett nytt bygge med bevarade filer.

På 1440 och 390 px testas de nio apparna under `/lokalt/`, inklusive
omladdning, radering, temabyte, nätfri start och återställning av hela
arbetsytan i en ny profil. Separata prov omfattar Drive med 20 MiB,
bilder i dokument, DOCX, XLSX, PPTX, vCard, iCalendar, PNG från Rita och
CSV från Projekt. För appar utan egen import används den gemensamma
säkerhetskopian. Skärmbilder sparas i `var/design-skarmbilder/wasm/`.
