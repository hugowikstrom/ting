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

## Kontroll

```sh
node --test tests/nytt/format.test.mjs   # formatet: fält, datum, typer, appar, längder, ordning
npm run e2e:nytt                         # sidan i Chrome: poster, filter, sökning, mobil, teman
```

Formattestet fäller filen om ett fält saknas, är felstavat eller för långt.
Kör det efter varje påfyllning. Lägger du till en ny app eller typ ska den in
i `TYPER` eller `APPAR` i `web/nytt/app.js` och i testet.

Ändras `web/nytt/app.js` eller `web/nytt/nytt.css` ska cachenamnet i
`web/service-worker.js` höjas. För enbart nya poster behövs det inte:
tjänstearbetaren hämtar alltid filen från nätet först.
