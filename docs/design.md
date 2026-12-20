# Designbrief: lyft tings grafik och känsla

## Uppdraget

ting fungerar, men ser ut som en kopia av Googles kontorsappar. Färger, ytor
och typsnitt är hämtade därifrån (se kommentaren överst i `web/stil.css`).
Uppdraget är att ge ting ett eget, sammanhållet uttryck som känns lugnt,
nordiskt och genomarbetat, utan att ändra hur apparna fungerar.

Det är ett arbete med utseende och känsla: färg, typografi, luft, ikoner,
rörelse, tomma lägen och detaljer. Funktioner, API:er och dataformat ska
lämnas orörda.

## Var utseendet bor

| Fil | Innehåll |
| --- | --- |
| `web/stil.css` | Grundlayout, startsida och gemensamma textstilar |
| `web/teman.css` | Grundfärger och typsnitt som CSS-variabler (`--papper`, `--ark`, `--bleck`, `--damp`, `--linje`, `--accent`, `--fel`, `--radie`, `--tecken`, `--granssnitt`), ljust och mörkt läge |
| `web/granssnitt.css` | Gränssnittets variabler (`--g-…`) och gemensamma kontroller: knappar, fält, verktygsrader |
| `web/kontor/skal.css` + `skal.js` | Skalet överst i varje app: logotyp, appväxlare, filmknapp, avatar |
| `web/kontor/kontor.css` | Gemensam sidlayout för apparna |
| `web/kontor/ai.css`, `kommentarer.css`, `personvaljare.css` | Delade paneler |
| `web/kontor/ikoner.svg` | Ikonuppsättningen |
| `web/<app>/<app>.css` | Varje apps egen stil (`web/ark.css` för kalkylarket) |
| `web/index.html` | Startsidan |
| `web/inloggning.html` + `web/inloggning/` | Inloggningssidan |
| `web/ikon-*.png`, `web/manifest.webmanifest` | Appikon och PWA-uppgifter |

Börja i variablerna. Det mesta av apparnas CSS läser färger och typsnitt
därifrån, så en ny palett och typografi slår igenom överallt. Gå sedan app
för app och rätta det som är hårdkodat.

## Riktning

- **Egen identitet.** Bort från Googles blå (`#1a73e8`) och gråskala. Välj en
  palett med en tydlig accentfärg och varma, lugna ytor. Samma palett i ljust
  och mörkt läge, med god kontrast (minst WCAG AA för text).
- **Typografi.** Systemtypsnitt eller typsnitt som läggs i repot under en fri
  licens; inga hämtningar utifrån. Tydlig hierarki med få storlekar.
- **Sammanhållning.** Samma knappar, fält, menyer, dialoger, avstånd och
  hörnradier i alla appar. Det som skiljer apparna åt ska vara innehållet,
  inte kontrollerna.
- **Startsidan och inloggningen** är första intrycket och får mest omsorg.
- **Tomma lägen.** Varje app ska ha ett genomtänkt tomt läge som säger vad man
  kan göra här.
- **Rörelse.** Korta, diskreta övergångar. Respektera
  `prefers-reduced-motion`.
- **Mobil.** Apparna ska gå att använda på en telefon (`npm run
  e2e:responsiv` kontrollerar grunderna).

## Gränser

- Inga beroenden, ingen byggkedja, ingen CDN.
- Behåll id:n, `data-`attribut och klassnamn som kod och tester använder.
- Redigeringsytorna (dokumentsidan, kalkylarkets rutnät, presentationsbilden,
  ritytan) ska återge innehållet troget. Ändra ramen runt dem, inte hur
  användarens innehåll ritas.
- Byts en CSS- eller JS-fil som webbläsaren cachar hårt, höj versionen i
  `web/service-worker.js` (cachenamnet) så att användare får den nya.

## Arbetsgång

1. Starta demokopian med `npm run demo` (se `AGENTS.md` om porten är
   upptagen) och gå igenom alla appar. Konton och lösenord står i README.
2. Ta skärmbilder före, i ljust och mörkt läge och i mobilbredd, och spara
   dem utanför repot.
3. Lägg fram paletten, typografin och ett förslag på startsida och
   inloggning innan resten görs om.
4. Gå app för app. Kör appens webbläsartest efter varje app
   (`npm run e2e:<app>`).
5. Kör `npm run kontroll` sist och ta skärmbilder efter.

## Klart när

- Alla appar delar samma palett, typografi och kontroller.
- Ljust och mörkt läge och mobilbredd ser genomarbetade ut i varje app.
- `npm run kontroll` ger samma resultat som före arbetet.
- Före- och efterbilder finns att visa.

## Teman

De tio temana är ting, Strikt, Candy, Cartoon, Google, Microsoft, LibreOffice,
Flower Power, 8-bit och Svartvit. Flower Power använder varma färger och blommande
vågor. 8-bit har fast teckenbredd, stegade skuggor och en pixelritad vik.
Båda motiven finns i `web/kontor/` och får laddas före inloggning.
Svartvit döljer motiven och använder hårlinjer, understrykningar och omvänt
svart och vitt. Gråskala gäller gränssnittet. Ordmärket och användarens
innehåll i redigeringsytorna behåller sina färger.

Ordmärket `.logga` i `granssnitt.css` är gemensamt för alla teman. Georgia 600,
blått #1a73e8 och röd prick #d93025 blir #8ab4f8 och #ff897f i mörkt läge.

Palettknappen i skalet byter tema direkt. Valet sparas i webbläsaren under
`ting-tema` i localStorage och gäller även startsidan, inloggningen och delade
filer. Det följer inte användarkontot till andra enheter. Ljust och mörkt läge
följer systemets inställning.

Alla HTML-sidor laddar `/teman.js` synkront före stilmallarna. Skriptet sätter
`data-tema` på `html` och väljer ting om värdet saknas, är okänt eller inte går
att läsa. Om lagring är spärrad kan användaren ändå byta tema på den öppna
sidan. Både skriptet och `/teman.css` tillåts före inloggning i `server/auth.mjs`.

### Lägg till ett tema

1. Lägg ett stabilt id med små bokstäver, siffror eller bindestreck och ett visningsnamn i `tingTeman` i
   `web/teman.js`. Skalet bygger menyn från den listan.
2. Lägg till en regel som `[data-tema="dimma"]` i `web/teman.css`. Använd
   samma selektor för mörka färger i `@media (prefers-color-scheme: dark)`.
   Selektorn träffar också färgprovet i menyn. Ange egna hexvärden för
   `--ark`, `--papper`, `--bleck`, `--damp`, `--accent`, `--accent-mjuk`,
   `--linje` och `--linje-stark`. Ange `--accent-mork` för mörka ytor, även
   för mötesrummet som alltid är mörkt.
3. Välj form och täthet. Grundvärdena finns i `:root`. Anpassa exempelvis
   `--granssnitt`, `--tecken`, `--rubrikvikt`, `--radie`, `--knappradie`,
   `--linjebredd`, `--g-shadow-1`, `--g-shadow-2`, `--radluft` och
   `--g-control-h`. Apparna använder gemensamma variabler och kontroller
   från `granssnitt.css`. Håll temaregler utanför själva dokumentet,
   rutnätet, presentationsbilden och ritytan.
4. Sätt motivets färger från `--himmel` till `--strand` eller dölj det med
   `--motiv: none`. Samma värden styr viken på startsidan och inloggningen.
5. Lägg till id:t i `scripts/e2e-teman.mjs`, höj cachenamnet i
   `web/service-worker.js` och kör `npm run e2e:teman`. Testet kontrollerar
   bland annat val, omladdning, färgprov och minst 4,5 i kontrastförhållande
   för grundpalettens textpar. Granska också knappar, fokus, färgade kort
   och redigeringsytor i båda lägena och på smal skärm.
