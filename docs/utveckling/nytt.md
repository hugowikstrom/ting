# Nytt i ting: så fyller du på sidan

Sidan `/nytt` visar dag för dag vad som har hänt i ting. Allt innehåll ligger
i en enda fil, `web/nytt/nytt.json`. Det finns ingen databas och inget
redigeringsläge: lägg till en post i filen, så syns den nästa gång sidan
laddas.

## Formatet

Filen är en JSON-lista med poster. Senaste dagen står överst.

```json
[
  {
    "datum": "2026-12-20",
    "typ": "funktion",
    "app": "uppgifter",
    "rubrik": "Kort rubrik utan punkt",
    "text": "Två till fyra meningar som förklarar vad användaren märker."
  }
]
```

| Fält | Värde |
| --- | --- |
| `datum` | Dagen då ändringen gjordes, `ÅÅÅÅ-MM-DD`. |
| `typ` | `funktion` (ny funktion), `rattning` (rättat fel), `iakttagelse` (något en genomgång har sett, även sådant som inte är åtgärdat) eller `jamforelse` (jämförelse med en annan kontorssvit). |
| `app` | `ting` för sådant som gäller hela kontoret, annars `drive`, `dokument` (Skrivaren), `ark`, `presentation`, `rita`, `mail`, `meet`, `kalender`, `uppgifter`, `projekt` eller `kontakter`. |
| `rubrik` | Högst 80 tecken. |
| `text` | Högst 600 tecken. |

Alla fem fälten krävs. Inga andra fält används.

## Så skriver du

- Skriv för den som använder ting, inte för den som bygger det. Beskriv vad
  som går att göra nu eller vad som inte längre går fel, inte hur koden
  ändrades. Inga filnamn, funktionsnamn eller incheckningar.
- Svenska, korta meningar, inga utropstecken.
- En post per sak. Slå hellre ihop tio små justeringar av samma slag till en
  post än att lista dem var för sig.
- En iakttagelse får gärna säga att något saknas eller är sämre än hos andra.
  Säg då vad, och gärna vad som vore bättre.
- En jämförelse namnger vad ting jämförts med och vad slutsatsen blev.
- **Skriv aldrig om säkerhetsbrister som inte är rättade.** En rättad brist
  beskrivs kort och utan detaljer som hjälper någon att angripa en äldre
  installation.

## Ordning

Lägg nya poster överst i filen. Inom en dag visas posterna i den ordning de
står, så sätt det viktigaste först. Sidan sorterar själv dagarna med den
senaste överst, så en post som hamnat fel i filen visas ändå under rätt dag.

## Nyhetsmärket

Nytt i ting är en vanlig appruta sist i rutnätet på skrivbordet och en rad i
appväxlaren. När det har kommit poster sedan användarens senaste besök på
`/nytt` visas antalet som en liten ring med siffran i, uppe till höger på
rutan, på raden i appväxlaren och på själva appväxlarknappen i skalet. Märket
syns alltså från vilken app som helst. Vid fler än 99 står det `99+`. Vid noll
visas inget märke alls. Logiken ligger i `web/nytt/marke.js`; skalet sätter
märket och `web/nytt/app.js` nollställer det.

**Vad som räknas.** Posterna bär bara ett datum, inte en tidpunkt. Besöket
sparas därför som den nyaste dagen i listan vid besöket plus hur många poster
den dagen hade då. En post räknas som ny om dess datum är senare än den dagen,
eller om den ligger på samma dag och antalet poster den dagen har vuxit. Så
räknas även poster som läggs till senare samma dag, utan att dagens redan
lästa poster dyker upp igen.

**Första besöket.** Finns ingen sparad tidpunkt räknas allt som läst fram till
nu: den första laddningen efter att märket infördes sparar läget som det är
och visar inget märke. Hela listan ska inte möta en användare som olästa
nyheter.

**Per enhet.** Tidpunkten sparas i `localStorage` under `ting-nytt-besok`. Den
gäller per webbläsare och enhet, följer inte användarkontot och kräver ingen
serveränring. Är lagringen spärrad visas inget märke. Den lokala varianten
under `/lokalt/` har en egen nyckel.

**Skärmläsare.** Siffran är `aria-hidden`; antalet står i stället i etiketten
på länken eller knappen, till exempel ”Nytt i ting, 7 nyheter sedan ditt
senaste besök”. Knappen Mer i mobilraden behåller sitt namn och får antalet
som beskrivning. Märket bärs av form och siffra, inte av färg, och fungerar
därför även i Svartvit.

## Kontroll

```sh
node --test tests/nytt/format.test.mjs   # formatet: fält, datum, typer, appar, längder, ordning
npm run e2e:nytt                         # sidan i Chrome: poster, filter, sökning, märket, mobil, teman
```

Formattestet fäller filen om ett fält saknas, är felstavat eller för långt.
Kör det efter varje påfyllning. Lägger du till en ny app eller typ ska den in
i `TYPER` eller `APPAR` i `web/nytt/app.js` och i testet.

Ändras `web/nytt/app.js`, `web/nytt/marke.js` eller `web/nytt/nytt.css` ska
cachenamnet i `web/service-worker.js` höjas. För enbart nya poster behövs det inte:
tjänstearbetaren hämtar alltid filen från nätet först.
