# ting — vägledning för kodagenter

ting är ett europeiskt kontor på webben: Drive, Skrivaren (dokument),
Kalkylark, Presentationer, Rita, Mail, Meet, Kalender, Uppgifter, Projekt och
Kontakter i en och samma server. Svara och skriv på svenska; identifierare i
koden är svenska.

## Så är projektet uppbyggt

- `server/*.mjs` — Node-server utan beroenden. Ingen byggkedja, inga ramverk.
- `web/` — statiska sidor. En `web/<app>.html` per app med kod och stil i
  `web/<app>/`. Delade delar ligger i `web/kontor/` (skalet överst, menyer,
  dialoger, AI-panel, kommentarer).
- `data/` — skarpa data (ligger utanför git). **Rör aldrig den katalogen.**
- `tests/` — Nodes testkörare. `scripts/e2e-*.mjs` — webbläsartester.
- `docs/design.md` — designbriefen: läs den före allt arbete med utseendet.

## Köra och kontrollera

```sh
npm run demo            # seedad demokopia på http://127.0.0.1:8198, egen datakatalog
TING_PORT=8297 npm run demo   # annan port, om 8198 är upptagen av en annan tjänst
npm test                # enhets- och API-tester
npm run e2e:auth        # webbläsartest, finns ett per app (se package.json)
npm run kontroll        # allt ovan i följd
```

Arbeta mot demokopian. Den skarpa tjänsten kör från samma
arbetskatalog på port 8195 och serverar `web/` direkt från disk: en sparad
ändring i `web/` syns alltså genast för riktiga användare på
ting.nattviken.com. Gör därför större designarbete på en egen gren eller i ett
eget git-arbetsträd, och slå ihop först när det är kontrollerat.

Två tester i Drive faller sedan tidigare ("MIME avgörs av innehållet…" och
"endast säkra typer visas inline"); övriga ska gå igenom.

## Regler

- Inga nya beroenden, ingen byggkedja, inga externa typsnitt eller skript
  (ingen CDN). Allt ska fungera från den egna servern.
- Ändra inte id:n, `data-`attribut eller klassnamn som JavaScript och tester
  använder utan att uppdatera dem. Sök i `web/`, `scripts/` och `tests/` först.
- Ljust och mörkt läge ska fungera (`prefers-color-scheme`).
- Gränssnittstext är på svenska, kort och utan utropstecken.
- Hemligheter (lösenord, nycklar, e-postinställningar) hör inte hemma i kod,
  git eller loggar.
- Checka in och pusha bara när Hugo ber om det.
