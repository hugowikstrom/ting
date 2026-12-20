# Webbvarianten och ting lokalt

Webbvarianten kör Node och delar en arbetsyta mellan konton. Den lokala
utgåvan har en användare utan inloggning. Den som har tillgång till samma
webbläsarprofil kan läsa och ändra materialet.

## Kör lokalt

Med Node 24 och npm i projektroten kan du köra följande kommandon.

```sh
npm run wasm                 # bygg och öppna sedan http://127.0.0.1:8299
TING_PORT=8399 npm run wasm  # välj annan port
npm run bygg:wasm            # bygg endast dist/wasm/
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
Vid omstart läses det tillbaka. Använd små arbetsytor. Hela samlingen
serialiseras för varje anrop och binärfiler kodas i base64. Stora filer
kan därför nå minnesgränsen långt före webbläsarens lagringskvot.

## Licenser

Ting behåller EUPL-1.2. QuickJS, quickjs-emscripten-core,
@jitl/quickjs-wasmfile-release-sync, buffer, base64-js och fflate har
MIT-licens. ieee754 använder BSD-3-Clause. Bygget kopierar licenstexterna
till `dist/wasm/licenser/`. esbuild (MIT) används bara vid bygget.
Versionerna finns i `wasm/package-lock.json`.

## Kontroll

Testet använder projektets Playwright-hjälp med `CHROME` och
`PLAYWRIGHT_CORE`. Det mäter ankommande API-anrop på den statiska
servern, testar sparande och omladdning i alla nio appar och läser
tillbaka en export i en ny profil. Skärmbilderna sparas i
`var/design-skarmbilder/wasm/`.
