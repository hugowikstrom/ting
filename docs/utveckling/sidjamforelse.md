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

## Varv: modellen är intagen trots att måttet gick ned

**29 av 51 före, 22 av 51 efter. Måttet gick alltså NED med sju sidor, och
det är avsiktligt.** Sidantalet är oförändrat 51. `node --test` 733 gröna,
`npm run e2e:dokument` 136 gröna.

Läs inte 22 som en försämring. De 29 vilade på att Skrivaren räknade fel på
två håll samtidigt: den summerade styckeluft som förlagan kollapsar, och den
gjorde rubriker, tomma rader, bilder och fotnoter för korta. Felen tog ut
varandra på 29 sidor och gick isär på 22. Nu räknar varje del rätt för sig,
och blockens lägen följer förlagans rader i stället för att råka hamna rätt.

Mätt belägg, alla sex delarna påslagna:

- **Sidorna 5–22 stämmer i en följd** (tidigare 5–26, men med fel mått i
  botten), plus 25, 26, 46 och 51.
- `var/sid/plats.mjs 5`: rubriken står på 0 mot förlagans 0,7, nästa stycke
  på 32,1 mot 32,7, sedan 84 mot 84,7, 167,1 mot 168, 217,1 mot 217,7,
  281,8 mot 282 och 375,9 mot 375,3 — under en bildpunkt hela vägen.
- `var/sid/plats.mjs 2`: försättsbladet lämnar nu ifrån sig precis en tom rad
  till sidan 2, som förlagan. Rubriken Contents har bläckkant på 27,3 mot
  förlagans 27,1, den mindre rubriken på 90,4 mot 88,8.
- Förut låg sidan 20 29,7 px för högt, exakt summan av en saknad tom rad och
  fyra för korta.
- Sidan 27 skiljer två ord, sidan 23 en rad, sidorna 2–4 en rad i
  förteckningen. Närheten på de tre förteckningssidorna är 0,93–0,96.

Delarna kan inte tas in var för sig — det är mätt, inte antaget:

| Steg | Exakta |
| --- | --- |
| Före varvet | 29 av 51 |
| Bara kollapsande styckeluft | 20 av 51 |
| + bildens luft och radruta | 20 av 51 |
| + radfaktor på rubriker och tomma rader | 18 av 51 |
| + noternas radhöjd | 22 av 51 |
| Radfaktor och noter utan kollapsen | 20 av **52** |
| Bara `wrapNone`-formen | 26 av 51 |
| **Alla sex** | **22 av 51** |

### Delarna

1. **Luften mellan två block är den största av det förras luft efter och det
   nästas luft före, inte summan.** CSS kollapsar redan så; det var bara
   pagineringen i `web/dokument/utskrift.js` som summerade. Den drar nu av
   `Math.min(blockets luft före, föregående blocks luft efter)`. Belägg:
   sidan 28 ger 17,7 pt mellan ett stycke med 8 pt efter och en Rubrik 1 med
   18 pt före (summan vore 26), sidan 24 ger 7,95 pt mellan 8 och 6 pt.
2. **Ett rent bildstycke bär styckets luft.** Bildstyckena anger 120 twips
   före och efter. Läsaren förde bara över dem inne i tabellceller, inte i
   brödtexten.
3. **En infogad bild står i en radruta** och får 2,7 px över och 4,8 px
   under: radens halva radmellanrum och nedhänget i brödtextens grad. Mätt på
   sidan 27.
4. **Rubriker och tomma rader räknas om mot snittets radhöjd**, precis som
   stycken. Omräkningen gällde förut bara `typ === 'stycke'` med text, så en
   Rubrik 1 på 16 pt blev 25,6 px mot förlagans 28,1 och en tom rad på 11 pt
   blev 16,9 px mot 19,3.
5. **Noternas rad mäts ur notstilen.** `footnote text` i filen är Arial
   7,5 pt med enkelt radavstånd, alltså 11,5 px per rad. `.dok-noter` i CSS
   ger `line-height: 1.25` och Skrivaren satte 14,4 px, så notblocket blev
   21 px för högt och stal en rad på varje sida med noter.
6. **En form förankrad med `wrapNone` tar ingen höjd i flödet.** Den ligger
   bakom eller framför texten och hör till sidan den är förankrad i.
   `läsFormer` gav förut bara former med `wrapSquare`, `wrapTight` eller
   `wrapThrough` ett ankare, så försättsbladets adressform blev tre vanliga
   stycken mitt i flödet. Nu märks formen med `utanSvep`, saneringen släpper
   igenom flaggan, textrutan får `data-flyt="form"` och pagineringen hoppar
   över den helt: den får varken ta höjd eller bryta sidan, till skillnad
   från en flytande bild.

## Varv: luften efter sidans sista block klipps av sidkanten

**22 av 51 före, 24 av 51 efter.** Sidantalet är oförändrat 51.
`node --test` 733 gröna, `npm run e2e:dokument` 136 gröna.

Träffar: **5–26 i en följd**, plus 46 och 51. Sidorna 23 och 24 kom tillbaka.

Pagineringen lät ett blocks egen luft efter sig knuffa blocket till nästa
sida. Word gör inte det: luften efter sidans sista block klipps av sidkanten.
Felet var på tiondelar. På sidan 5 slutar stycket "Circularity…" på 754,5 px
och notlistan börjar på 768 px, men styckets 6 px luft efter sig lade
754,5 + 6 + 104 = 864,5 mot textytans 864, så stycket bröts efter fyra av
fem rader. Nu jämförs blockets höjd **utan** sin egen understa marginal mot
sidans botten, medan `kursor` räknas vidare med den.

Det var inte `notHöjd` som räknade fel, som varvet innan gissade:
`notHöjd` kopierar notlistans inline-stil (`prov.style.cssText =
global.style.cssText`) och fick alltså del 5:s radhöjd med sig. Reserven
stämde; det var marginalen under stycket som trängde undan den.

Lägena kontrollerade efter steget: sidan 5 har nu stycket på fem rader med
14,5 px radavstånd, samma som förlagans 655,6 / 670,1 / 684,7 / 699,3 /
713,9. Sidan 2 är oförändrad — försättsbladet lämnar fortfarande ifrån sig
precis en tom rad och förteckningen börjar på 115,8 px.

## Varv: samma regel för förteckningens rader

**24 av 51 före, 27 av 51 efter.** Sidantalet är oförändrat 51.
`node --test` 733 gröna, `npm run e2e:dokument` 136 gröna.

Träffar: **2–26 i en följd**, plus 46 och 51. Förteckningens tre sidor kom
tillbaka.

Rättningen i varvet innan gällde bara block på toppnivå. Förteckningar och
tabeller delas rad för rad i `delbarBehållare`-grenen, och där räknades
radens egen luft efter sig fortfarande mot sidans botten. Förteckningens
trettiofjärde rad på sidan 2 slutar 955,1 px ned i en textyta på 864 + 96 px,
alltså innanför kanten, men radens 6,67 px luft efter sig sköt den till
sidan 3. Nu jämförs också raden utan sin egen understa marginal.

### Förteckningsrubrikens höjd: mätt med bildjämförelse i stället

Förra varvet gick inte att härleda ur `pdftotext -bbox`, eftersom Calibri
inte finns installerat här: glyferna ritas i ett ersättningssnitt, så
bläckkanterna går inte att jämföra mellan Skrivaren och förlagan för just den
rubriken. I stället renderades båda sidorna till 816 × 1056 px (96 dpi,
`pdftoppm -r 96`) och radernas bläckkanter jämfördes rad för rad:

```
avvikelse per rad (ting − förlagan), sidan 2:
-2, 5, 6, 5, 6, 4, 4, 4, 5, 4, 3, 5, 5, 3, 5, 4, 4, 3, 3, 3,
 3, 2, 2, 2, 3, 3, 2, 3, 3, 2, 2, 2, 1, 2, 2, 2, 2
```

Alla 37 textrader på sidan ligger inom 1–6 px, och avvikelsen minskar neråt:
förteckningen börjar 5 px för lågt och hämtar in ungefär 3 px över sidan.
Felet är alltså litet och ligger överst, i rubrikerna Contents, inte i
raderna. Det är för litet för att gissa en faktor på: `w:line="259"` tolkas
redan som 259/240 = 1,0792 gånger snittets enkla radavstånd
(1,0792 × 1,2207 × 16 pt = 28,1 px), vilket är det Word gör. Nästa gång bör
det mätas med samma bildjämförelse på ett dokument där rubriken står i ett
snitt som finns installerat, så att bläckkanterna går att jämföra.

**Bildjämförelsen är det nya verktyget att använda** när `plats.mjs` inte
räcker: den är oberoende av snittmetrik och visar drift över en hel sida.

## Varv: luften före sidans första block faller också bort

**27 av 51 före, 29 av 51 efter.** Sidantalet är oförändrat 51.
`node --test` 733 gröna, `npm run e2e:dokument` 136 gröna.

Träffar: **2–26 i en följd**, plus 46, 47, 48 och 51. Måttet är nu lika högt
som före hela omläggningen, men med rätt orsaker och med 25 sidor i följd i
stället för utspridda träffar.

Samma regel som för luften efter sidans sista block gäller åt andra hållet:
Word låter inte ett styckes avstånd före skjuta ned texten från sidans
överkant. Sidan 47 visade det tydligt. Rubriken "Cashflow illustrated" bär
24 px luft före sig, och pagineringen räknade in den trots att sidan börjar
där. Utfyllnaden före bildtexten "Accumulated cash flow forecast…" blev
därför 9,76 px i stället för 33,8 px, och bildtexten knuffades till sidan 48
fast den rymdes med 14 px till godo. Förlagan har den på sidan 47, med
bläckkant på 831,3 px.

Rättningen är tvådelad:

- Pagineringen drar av blockets egen luft före när blocket är sidans
  första, och utfyllnaden krymper med samma mått, så det ritade blocket
  börjar där pagineringen räknar med att det börjar.
- Höjden räknas om på nytt efter en sidbrytning i samma varv. Utan det
  ändrade första delen ingenting: rubriken bär `keepNext`, så sidbrytningen
  sker i `hallIhop`-grenen **efter** att höjden redan räknats ut, och den
  gamla höjden med luften kvar användes ändå. Det kostade två mätningar att
  hitta — båda gav 27 av 51 — och syntes bara på utfyllnadens höjd i
  `var/sid/<namn>/dom`.

## Varv: enkelt radavstånd mäts också ur snittet

**29 av 51 före, 29 av 51 efter.** Måttet står still, men lägena går mot
förlagan: summan av närheten över alla 51 sidor går från 43,27 till 43,38,
och sidorna 33, 34 och 35 förbättras (0,776 → 0,802, 0,525 → 0,597,
0,491 → 0,504). Inga sidor blir sämre. Sidantalet är oförändrat 51.
`node --test` 733 gröna, `npm run e2e:dokument` 136 gröna.

Omräkningen gällde bara stycken med radavstånd **över** 1. Ett stycke med
Words "single" fick `line-height: 1`, alltså 14,67 px på 11 pt, men Words
enkla radavstånd är en rad hög i snittet: 11 pt × 1,1499 = 16,86 px. Felet
syntes inte på ensamma rader, eftersom `.dok-stycke` har `min-height:
1.15em`, men varje flerradigt stycke med enkelt radavstånd blev 2,2 px för
kort per rad. Det gäller en stor del av dokumentet: ledningsgruppens
presentationer, tabellerna och listorna.

Mätt på sidan 32 med bildjämförelse: radavståndet i presentationstexten är nu
17 px, samma som förlagans 295 → 312 → 329, mot 14,7 px förut.

### Arials radfaktor: provad igen, fortfarande blockerad

`RADFAKTOR.Arial` står på 1,145 men snittets sanna värde är
1,1499 ((1854 + 434 + 67) / 2048). Provad på nytt efter rättningarna ovan:
**29 av 51 blir 26 av 51** (och tidigare i varvet 27 av 51 → 24 av 51), och förteckningens tre sidor faller igen.
Orsaken är försättsbladet och den är räknad: dess 42 tomma stycken är
Title 12 pt och Normal 11 pt, alla Arial. Med 1,145 fyller 40 Title-rader
842,8 px och nästa rad hamnar på 861,4 px — innanför textytans 864 px, så
precis en tom rad rinner över till sidan 2. Med 1,1499 blir samma rader
846,4 px och nästa hamnar på 865,8 px, alltså 1,8 px utanför: två tomma
rader rinner över, förteckningen börjar 21 px för lågt och sidorna 2–4
faller. Marginalen är alltså under två bildpunkter på 42 rader.

Faktorn kan inte tas in förrän försättsbladets radhöjder är belagda med
oberoende mätning. Bläckkanterna duger inte: försättsbladet har ingen
utvinnbar text i förlagan, och rubrikerna på sidan 2 är satta i Calibri,
som inte finns installerat här.

### Sidorna 27–45: förlagans radbrytning, inte vår layout

Sidan 27 skiljer två ord ("clears an") och sidan 49 ett ("land"). Båda
undersöktes med bildjämförelse, och båda har **samma radantal och samma
radlägen** som förlagan: sidan 49 ligger inom 0–3 px på alla 38 textrader,
sidan 27 inom 2 px. Det är alltså inte sidhöjden som skiljer utan var raden
bryts inne i ett stycke.

Mätt på det stycke som delas mellan sidorna 27 och 28, rad 4:

- Förlagan: 15 ord, 502 px bläck, raden spänner 121–757 px. Mellanrummen blir
  9,6 px, alltså 2,35 gånger ett vanligt mellanslag (4,08 px på Arial 11 pt).
- Skrivaren: 16 ord, 555 px bläck, samma 121–757 px. Mellanrummen blir
  5,4 px, 1,3 gånger.

De femton gemensamma ordens bläck är 502 px mot 505 px — **0,6 % isär**, så
teckenbredderna stämmer. Skillnaden är att förlagan bryter raden före
"channel." trots att ordet ryms: med det ordet är radens naturliga bredd
613 px mot textytans 637 px. Förlagan sträcker i stället mellanrummen.

Det är inte ett undantag. Mellanrummens sträckning på förlagans sidor 26 och
27, rad för rad, ligger mellan 0,89 och 7,51 gånger ett vanligt mellanslag.
Google Dokument bryter alltså genomgående tidigare än en rak radfyllare, och
det går inte att efterlikna utan samma radbrytare.

Att sidorna 5–26 ändå stämmer beror på att måttet jämför **ordmängden per
sida**: bryts sidan mellan två stycken spelar det ingen roll var raderna
inne i styckena går. Felet syns först när ett stycke delas av en sidbrytning,
som mellan sidorna 27 och 28. Därifrån förskjuts resten av blocket fram till
nästa hårda sidbrytning.

## Varv: den flytande bilden står där Word förankrar den

**29 av 51 före, 29 av 51 efter.** Måttet står still, men lägena stämmer.
Sidantalet 51. `node --test` 733 gröna, `npm run e2e:dokument` 136 gröna.

En bild med textomflöde flöt ut mot högermarginalen i stället för att stå på
sitt `wp:posOffset`, och `distL` mot texten nollades. Porträttet på sidan 32
hamnade därför på 644–758 px i stället för förlagans 613–727, och
textspalten bredvid blev 523 px i stället för 480.

`läsBild` i `server/docx/las.mjs` räknar nu ut två mått ur `wp:anchor`:
`kant`, avståndet ut till spaltens kant (spaltbredden minus `posOffset` minus
bildens bredd för en högerflytande bild), och `lucka`, `distL`/`distR` mot
texten. Saneringen släpper igenom dem och `redigerare.js` sätter dem som
bildens yttre och inre marginal. Porträttet på sidan 32 ligger nu på
433–724 px mot förlagans 725, och presentationstexten bryter på **sex rader,
precis som förlagan** (blockhöjd 100,78 px mot 83,98 förut, alltså 6 rader
mot 5).

Måttet ändras inte och närheten står still på 43,38 — sidorna 31–34 hänger
på radbrytningen, inte på spalten. Rättningen tas ändå in: den är mätt mot
förlagan och gör ritningen rätt.

### Ordningen för nästa varv

Läget: **29 av 51**, sidorna 2–26 i en följd plus 46, 47, 48 och 51.
Sidantalet 51. Kvar är 27–45 och 49–50.

1. **Sidorna 27–45 och 49–50 går inte att rätta med layout.** De hänger på
   att förlagan bryter rader tidigare än en rak radfyllare och sträcker
   mellanrummen i stället; beläggen står i avsnittet ovan. Lägg ingen tid
   där förrän någon vill bygga om radbrytaren.
2. **Försättsbladets radhöjder** låser Arials faktor 1,1499, som är det
   sanna värdet ((1854 + 434 + 67) / 2048). Marginalen är under två
   bildpunkter på 42 tomma rader, och förlagans försättsblad har ingen
   utvinnbar text att mäta mot. Vägen dit är ett eget provdokument med samma
   struktur i ett snitt som finns installerat — inte fler mätförsök på
   förlagan.
3. **Förteckningsrubriken Contents** på sidan 2 är 2,6 px för hög. Den
   kostar ingenting i dag: sidorna 2–4 stämmer ändå. Mät den i ett snitt som
   finns installerat om den någon gång börjar kosta något.

## Verktygen

- `var/sid/mat.mjs <namn>` — importerar DOCX:en, skriver ut den och sparar
  `rapport.json`, en PNG per sida (816 × 1056 px), sidtexterna och en
  DOM-dump per block i `var/sid/<namn>/`.
- `var/sid/mat.py` — jämförelsen mot förlagan. Huvudmåttet är ordmängden per
  sida; `narhet` är andelen gemensamma ordförekomster och är det som visar
  små förbättringar när måttet står still.
- `var/sid/plats.mjs <sidnr…>` — blockens lägen på en utskriftssida jämte
  förlagans radlägen ur `pdftotext -bbox`.
- `var/sid/svep.mjs <variantfil>` — flera layoutvarianter i en session.

### Bildjämförelse — börja här

`pdftotext -bbox` räcker inte när ett snitt saknas lokalt: glyferna ritas då
i ett ersättningssnitt och bläckkanterna går inte att jämföra. Tre
mätförsök på förteckningsrubriken gick i stå på det innan jämförelsen
gjordes på bild i stället. Gör så här direkt:

```sh
pdftoppm -f 32 -l 32 -r 96 -gray -png var/forlaga/forlaga.pdf var/sid/bild/s
```

`-r 96` ger exakt 816 × 1056 px, samma som `var/sid/<namn>/<sida>.png`, så
bilderna går att jämföra bildpunkt för bildpunkt utan skalning. Textytan
börjar på y = 96 och x = 120.

Tre avläsningar räcker långt:

1. **Radernas bläckkanter.** Gå igenom bildraderna, notera var varje
   sammanhängande bläckband börjar och slutar, släng band tunnare än 4 px
   (punktutfyllnad och liknande) och ställ listorna bredvid varandra. Det ger
   avvikelsen per rad och visar om felet sitter överst, växer neråt eller är
   jämnt fördelat. Sidan 2 gav 1–6 px, sidan 49 gav 0–3 px: så vet man att
   sidhöjden är rätt och att felet ligger i radbrytningen.
2. **Radens vänster- och högerkant.** Samma spalt i båda betyder samma
   textbredd. Det avfärdade spaltbredden som orsak på sidorna 27 och 32.
3. **Ord och mellanrum på en rad.** Slå ihop bläcksegment med glapp på högst
   3 px till ord, summera ordens bredd och dela resten på antalet mellanrum.
   Ett vanligt mellanslag är 4,08 px på Arial 11 pt. Det var den här
   avläsningen som visade att förlagan sträcker mellanrummen 2,35 gånger och
   bryter raden före ett ord som ryms — alltså att sidorna 27–45 inte är
   vårt fel.

Beskär och läs raden som bild när siffrorna inte räcker: `Image.crop` på
båda sidorna och titta på dem. Det var så radbrytningen till slut gick att
se, och så skillnaden mellan förlagans runda porträtt och Skrivarens
fyrkantiga blev uppenbar.
