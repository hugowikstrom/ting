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

## Varv: hela luftmodellen mätt i ett steg

**29 av 51 före, 29 av 51 efter.** Varvet gav ingen ändring i koden: hela
luftmodellen byggdes, mättes och togs tillbaka. Resultatet är ändå underlaget
för nästa varv, för nu är det mätt var gränsen går.

Modellen består av fem delar, alla hämtade ur mätningar mot `forlaga.pdf`:

1. Luften mellan två block är den största av det förras luft efter och det
   nästas luft före, inte summan. Pagineringen i `web/dokument/utskrift.js`
   drar nu av `Math.min(blockets luft före, föregående blocks luft efter)`.
   CSS kollapsar redan så, så det är bara pagineringen som räknade fel.
2. Bildstycket bär styckets luft (`server/docx/las.mjs`).
3. En infogad bild står i en radruta och får 2,7 px över och 4,8 px under.
4. Rubriker och tomma rader räknas om med snittets radfaktor, precis som
   stycken. Förut gällde omräkningen bara `typ === 'stycke'` med text, så en
   Rubrik 1 på 16 pt blev 25,6 px i stället för förlagans 28,1 px, och en tom
   rad på 11 pt blev 16,9 px i stället för 19,3 px.
5. Noternas rad mäts ur notstilens snitt. Stilen `footnote text` i filen är
   Arial 7,5 pt med enkelt radavstånd, alltså 11,5 px per rad; `.dok-noter`
   i CSS ger 1,25 och Skrivaren satte 14,4 px.

### Vad mätningen visade

| Steg | Exakta sidor |
| --- | --- |
| Nuläget (incheckat) | 29 av 51 |
| 1 ensam | 20 av 51 |
| 1 + 2 + 3 | 20 av 51 |
| 1 + 2 + 3 + 4 | 18 av 51 |
| 1 + 2 + 3 + 4 + 5 | **22 av 51** |
| 4 + 5 utan 1 | 20 av **52** |

Sidantalet höll sig på 51 i alla steg utom det sista.

Måttet blev lägre, men sidorna ligger mycket närmare förlagan. Med hela
modellen stämmer **sidorna 5–22 i en följd** samt 25, 26, 46 och 51, och
blockens lägen följer förlagans rader på mindre än en bildpunkt. Jämför
`var/sid/plats.mjs 5`: rubriken står på 0 mot förlagans 0,7, nästa stycke på
32,1 mot 32,7, sedan 84 mot 84,7, 167,1 mot 168, 217,1 mot 217,7, 281,8 mot
282 och 375,9 mot 375,3. Samma sak på sidan 20, där nuläget i stället ligger
29,7 px för högt — exakt summan av en saknad tom rad (19,4 px) och fyra tomma
rader som är 2,5 px för korta.

Med dagens incheckade modell stämmer fler sidor, men av fel skäl: den
summerade luften kompenserar för de saknade bildhöjderna och de för korta
tomma raderna. Därför faller måttet när en del i taget rättas.

### Varför modellen ändå inte kan tas in än

Försättsbladet. Med rätt radhöjd på de tomma raderna blir sidan 1:s flöde 885
px mot textytans 864, så en tom rad rinner över till sidan 2 — vilket är
precis vad förlagan gör (dess sida 2 börjar med en tom rad före rubriken
Contents). Men Skrivaren lägger dessutom tre textrader i flödet som i filen
står inne i en ritform: formen är förankrad med `wrapNone`, och sådana former
tar ingen höjd i Words flöde. `läsFormer` i `server/docx/las.mjs` lägger
textrutans stycken i flödet och ger dem bara ett ankare när formen har
`wrapSquare`, `wrapTight` eller `wrapThrough`. Att lägga till `wrapNone` i den
listan mättes till 22 av 51, oförändrat: blocken blir en flytande textruta men
pagineringen räknar ändå dess höjd, eftersom textrutan inte bär `data-flyt`.
Därmed svämmar försättsbladet över med tre rader i stället för en, och
förteckningens sidor 2, 3 och 4 faller.

### Försättsbladet: orsaken är hittad och mätt

En form förankrad med `wrapNone` ligger bakom eller framför texten och tar
ingen höjd i Words flöde. `läsFormer` i `server/docx/las.mjs` gav förut bara
former med `wrapSquare`, `wrapTight` eller `wrapThrough` ett ankare, så
försättsbladets adressform blev tre vanliga stycken i flödet. Rättningen är
tre rader: läsaren märker formen med `utanSvep`, saneringen i
`server/dokument.mjs` släpper igenom flaggan, `redigerare.js` sätter
`data-flyt="form"` på textrutan och pagineringen hoppar över den helt — den
får varken ta höjd eller bryta sidan, till skillnad från en flytande bild.

Med den rättningen och hela luftmodellen börjar sidan 2 på rubriken Contents,
precis som förlagan, och sidorna 2–4 ligger på 0,93–0,96 i närhet i stället
för att vara helt förskjutna. Måttet stannade ändå på 22 av 51, eftersom
antalet tomma rader som rinner över till sidan 2 inte är rätt: förlagan börjar
sin sida 2 med omkring 88 px tomrum före rubriken, Skrivaren med 0.

**Rättningen kan inte tas in ensam.** Mätt för sig, utan luftmodellen, ger
den **26 av 51**: de tre adressraderna i flödet är i dag just det som knuffar
rätt antal rader till sidan 2, så förteckningens tre sidor faller när de
försvinner. Den hör alltså ihop med resten av modellen och togs tillbaka.

### Ordningen för nästa varv

1. Ta in alla sex delarna i ett steg — luftmodellens fem plus
   `wrapNone`-formen — och mät. Delarna håller varandra uppe: var och en för
   sig mäter sämre, vilket är belagt ovan.
2. Räkna ut hur många tomma rader förlagan lämnar till sidan 2. Rubriken
   Contents har sin bläckkant på 92,3 px där, vilket svarar mot omkring fyra
   tomma rader. Stämmer det inte med Skrivarens 42 tomma stycken på
   försättsbladet är de tomma radernas grad fel läst: kontrollera
   `stycketeckenGrad` mot `w:rPr` i styckets `w:pPr` för blocken 0–16 mot
   20–47.
3. Sidan 23 saknar en rad och sidan 27 två ord med hela modellen påslagen.
   Det är finjustering av bildens radruta, inte en ny orsak.
