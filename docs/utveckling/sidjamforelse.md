# Sidjämförelse: affärsplanen sida för sida

Målet är att Skrivarens utskrift av ägarens affärsplan ska visa samma
innehåll på varje sida som förlagan. Underlaget ligger utanför git i
`var/forlaga/` (`affarsplan.docx` och `forlaga.pdf`, 51 sidor).

## Så mäts det

Allt ligger i `var/sid/` (ocheckat).

- `var/sid/mat.mjs <namn>` importerar DOCX:en på en egen testserver, skriver
  ut den i Chrome, sparar varje sidas text och en bild per sida i
  `var/sid/<namn>/` och kör `var/sid/mat.py`.
- `var/sid/mat.py` jämför sida för sida mot `forlaga.pdf`. Huvudmåttet
  **exakta** är detsamma som i varv 19–21: samma uppsättning bokstavsord med
  samma antal förekomster per sida, utan ordning, siffror och skiljetecken.
  Rapporten skriver också närhet (andel gemensamma ordförekomster),
  bildlikhet per sida och vilka ord som saknas eller är extra. Allt sparas i
  `<namn>/rapport.json`.
- `var/sid/svep.mjs <variantfil>` importerar dokumentet en gång och mäter
  flera layoutvarianter i samma session. Varje variant laddar om sidan först,
  så en variant inte smittar nästa. Den siffran stämmer med `mat.mjs`.
- `var/sid/plats.mjs <sidnr…>` visar var varje block hamnar på en
  utskriftssida och var förlagans rader står, båda i bildpunkter från
  textytans topp. Förlagans rader kommer ur `pdftotext -bbox`.

Sida 1 kan aldrig bli en träff: förlagans försättsblad innehåller ingen
utvinnbar text, bara sidnumret. Taket för måttet är alltså 50.

## Varv: innehållsförteckningen

**26 av 51 före, 29 av 51 efter.** Sidantalet är oförändrat 51 (50
mellanrum). `node --test 'tests/**/*.test.mjs'` 733 gröna,
`npm run e2e:dokument` 136 gröna.

Träffar före: 5–26, 30, 46, 47, 51. Efter: **2, 3, 4**, 5–26, 30, 46, 47, 51.

Förlagan är utskriven ur Google Dokument (`Skia/PDF … Google Docs Renderer`),
inte ur Word. Radavstånd, styckeluft och tabbstopp följer ändå Words modell i
filen.

### Orsaker som är rättade

1. **Förteckningens rader hade fel höjd och ingen egen luft.** Fältets
   stycken i DOCX:en är direktformaterade: de har varken `pStyle` eller
   stilnamn, så nivån syns bara på indraget (220 twips per nivå). Läsaren
   letade nivå i stilnamnet, hittade ingen och lade alla tabbstopp på nivå 1.
   Luften per nivå lästes inte alls. I förlagan är raden 14,55 pt hög och
   nivå 1 och 3 har 5 pt efter sig medan nivå 2 har 0. Skrivaren gav i
   stället alla rader 20,3 px och 2 px mellanrum. `läsFörteckningsrad` i
   `server/docx/las.mjs` läser nu nivå ur indraget och sparar luft och
   radavstånd per nivå; saneringen i `server/dokument.mjs` släpper igenom
   dem; `fyllFörteckning` i `web/dokument/redigerare.js` sätter radhöjd och
   luft per rad och låter listan ärva brödtextens snitt och grad i stället
   för sidans grundsnitt.
2. **En rubrik utan text gav en rad i förteckningen.** Dokumentet har en tom
   rubrik på nivå 3 mellan OPEX och Power consumption. Words frysta fält
   hoppar över den; Skrivaren skrev "(tom rubrik)". Med den borta har
   förteckningen 86 rader, lika många som förlagan.
3. **Calibri räknades inte om.** Rubriken Contents är satt i Calibri med egen
   grad. Omräkningen från Words radavstånd till CSS gällde bara Arial och
   Tahoma, och bara stycken där ingen rad bar egen grad. Calibri har nu sin
   faktor (1,2207) och omräkningen gäller också när raderna bär både eget
   snitt och en gemensam egen grad. Då hamnar den stora rubriken Contents på
   sidan 2, som i förlagan.

### Orsaker som är hittade men inte rättade

- **Luften mellan stycken läggs ihop, men förlagan tar det största.**
  Mätt i `forlaga.pdf`: ett stycke med 8 pt efter sig följt av Rubrik 1 med
  18 pt före ger 17,7 pt på sidan 28 och 17,7 pt igen på sidan 24 mellan
  brödtext och Rubrik 3 (8 pt efter, 6 pt före ger 7,95 pt). Skrivaren
  summerar i stället, både i `höjdMedMarginal` och i modellen, och får 26
  respektive 14 pt. Att bara byta till största värdet mättes till **20 av
  51** — sämre, eftersom andra mått i dag kompenserar. Ändringen är
  återtagen.
- **Bildstycken tappar sin luft.** Bildstyckena i dokumentet anger 120 twips
  före och efter (några 30, 20 eller 240). Läsaren för inte över dem till
  bildblocket. Att göra det mättes till **20 av 52** — både sämre och ett
  sidantal för mycket. Återtagen. Samma försök gjordes och återtogs i varv
  21. Det hänger ihop med punkten ovan: med summerad luft blir 6 + 8 pt för
  mycket, med största värdet blir 8 pt nära förlagans 9,6 pt.
- **En infogad bild tar mer plats än sin höjd.** Mätt mellan bildens underkant
  och nästa radruta på sidan 27: cirka 2 pt över bilden och 3,6 pt under den,
  utöver bildens egna 299 respektive 282 px. Det är radboxens halva
  radmellanrum och nedhänget i brödtextens grad. Skrivaren räknar bilden som
  exakt sin höjd.
- **Styckets egen grad står kvar i radboxen.** När alla rader i ett stycke
  bär en mindre grad än stilen (bildtexterna på 9 pt i ett stycke på 11 pt)
  blir radboxen för hög, eftersom elementet behåller stilens grad. Att sätta
  elementets grad efter raderna mättes till **26 av 51** — sämre, eftersom
  det samtidigt gör rubriken Contents kortare och flyttar en rad i
  förteckningen. Återtagen.

### Det som står kvar

Felen ligger nu i fyra block: sidorna 27–29, 31–45, 48–50 och försättsbladet.
Varje block ligger mellan hårda sidbrytningar, så de kan rättas var för sig.
Den gemensamma orsaken verkar vara luftmodellen: förlagan tar det största av
föregående styckes luft efter och nästa styckes luft före, medan Skrivaren
lägger ihop dem. En rättning måste tas in tillsammans med bildstyckenas luft
och radboxen runt en infogad bild, annars blir helheten sämre. Nästa varv bör
bygga en modell för hela kedjan och mäta den i ett steg med
`var/sid/svep.mjs`, inte en bit i taget.
