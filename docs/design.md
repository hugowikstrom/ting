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
| `web/stil.css` | Grundfärger och typsnitt som CSS-variabler (`--papper`, `--ark`, `--bleck`, `--damp`, `--linje`, `--accent`, `--fel`, `--radie`, `--tecken`, `--granssnitt`), ljust och mörkt läge |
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
