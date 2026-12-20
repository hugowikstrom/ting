# Idéer från varv claude-2: Drive, Skrivaren och Kalkylark

Jämförelse med LibreOffice Writer och Calc som förebild för funktionsdjup, och
med Google Docs/Sheets/Drive, Word/Excel/OneDrive, OnlyOffice och Nextcloud.
Underlaget är det som går att läsa i deras offentliga dokumentation och prov
mot LibreOffice på maskinen. Ordnat efter nytta för en vanlig användare, med
egna idéer som de stora inte har. Ingen kod, text, ikon eller utseende är
kopierat. Öppna förslag behöver kontrolleras mot aktuell version innan de
byggs.

## Drive

Jämfört med Google Drive, OneDrive, Nextcloud Files och ONLYOFFICE
DocSpace (LibreOffice har ingen filyta, men dess Start Center och
versionshantering i dokument är förebild för ”senaste” och historik).
Ordnat efter nytta för en vanlig användare. Öppna förslag behöver
kontrolleras mot aktuell version innan de byggs.

### Byggt i varv claude-2
- [x] Versioner av uppladdade filer med återställning (Nextcloud, Google
  Drive ”Hantera versioner”, OneDrive versionshistorik).
- [x] Bakåt/framåt och egna adresser för mappar, vyer och sökningar (öppen
  P2 från varv 1).
- [x] Ladda ner mapp och blandat urval som zip, med ting-dokument som
  docx/xlsx/pptx (öppen P1 från varv 1 om tyst överhoppade objekt).
- [x] Bläddra i förhandsvisningen med piltangenter, mellanslag för snabbtitt.
- [x] Flytta flera markerade på en gång.

### Saknas, störst nytta först
1. **Dra och släpp inom Drive.** Dra en eller flera rader till en mapp
   eller till en brödsmula. Alla fyra jämförda har det; i ting krävs
   Flytta-dialogen. Behöver också ett tangentbordsalternativ (Klipp ut och
   Klistra in för filer).
2. **Miniatyrer.** Bilder, PDF:ens första sida och ting-dokument som
   miniatyr i rutnätet. I dag är alla kort en emoji. Bilder går att göra
   direkt i webbläsaren utan beroenden; PDF kräver mer.
3. **Sök i innehåll och filter.** Sökningen gäller bara namn. Google
   Drive och Nextcloud söker i text och låter en filtrera på typ, ändrad
   och plats. Första steg: filterchips för typ och ”ändrad senaste veckan”
   på namnsökningen, sedan text ur ting-dokument och txt.
4. **Delningslänkar med slutdatum, lösenord och ”bara visa”.** Nextcloud
   och OneDrive har alla tre. I ting gäller länken tills den stängs av.
   Hör ihop med ägarfrågorna nedan.
5. **Gäster ser ting-dokument.** En delad länk till ett dokument visar
   bara namnet. En skrivskyddad visning (samma rendering som utskriften)
   vore första steget; ”Kan redigera” bör döljas tills den betyder något.
6. **Ångra efter Ta bort och Flytta.** Ett besked med knappen Ångra, som i
   Google Drive. `web/kontor/besked.js` saknar åtgärdsknapp (noterat redan
   i varv claude-1).
7. **Töm papperskorgen, och självtömning efter 30 dagar.** I dag raderas
   ett objekt i taget och inget försvinner av sig självt, så lagringen
   växer. Papperskorgen visar inte heller när något kastades eller varifrån.
8. **Detaljpanel.** Plats, skapad, ändrad, storlek med versioner, vem som
   har länk. Samma panel kan visa aktivitet (vem ändrade vad) när
   kontomodellen är bestämd.
9. **Kopiera mappar och ting-dokument.** Kopiera finns bara för uppladdade
   filer. ”Gör en kopia” av ett dokument är vardag i Google Docs.
10. **Ladda upp en hel mapp** (med undermappar) och visa förlopp per fil
    med möjlighet att avbryta. I dag visas bara ”Laddar upp 2/5”.
11. **Ersätt eller behåll båda** när en fil med samma namn laddas upp. Nu
    blir det alltid ”namn (2)”. Med versioner på plats kan svaret bli
    ”spara som ny version”.
12. **Sortering per kolumn och stigande/fallande**, kolumnrubriker i
    listan, och val som minns per mapp.
13. **Förhandsvisning av fler typer:** docx/xlsx/pptx skrivskyddat utan
    att importera, markdown, CSV som tabell, zip-innehåll som lista.
14. **Mappstorlek och ”största filerna”** i Lagring, med knapp till
    versioner som tar plats. Lagringsvyn säger i dag bara fyra kategorier.
15. **Zip i ström.** Arkivet byggs i minnet (tak 256 MB). Strömmande
    skrivning tar bort taket och serverpausen.
16. **Tangentbord:** piltangenter i rutnätet (i dag bara upp/ner), F2 för
    Byt namn, Skift+pil för att markera ett intervall, Skift+klick.
17. **Uppladdning som tål avbrott** (delar som återupptas). Viktigt först
    när filtaket höjs.

### Egna idéer som de stora inte har
- **Vad hänger ihop med den här filen?** Visa i detaljpanelen vilka
  dokument, presentationer, brev och kalenderhändelser som använder eller
  länkar till filen, och varna innan en bild som används i ett dokument
  raderas. ting har allt i samma server och kan svara på det utan index.
- **Version med anledning.** En rad text när en ny version laddas upp
  (”justerat efter styrelsemötet”), och möjlighet att fästa en version så
  att den aldrig gallras. Små föreningar skickar avtal fram och tillbaka
  och behöver veta vilken som är den undertecknade.
- **Delningsöversikt.** En vy ”Delat utåt” som listar allt som har en
  aktiv länk eller inbjudan, med Stäng alla. De stora gömmer det per fil.
- **Papperskorgen som tidsmaskin.** Återställ en hel mapp som den såg ut
  ett visst datum (kräver att flyttar och namnbyten loggas).
- **Mappmall.** Spara en mappstruktur med tomma dokumentmallar (årsmöte:
  kallelse, dagordning, protokoll) och skapa en ny uppsättning med ett
  klick.
- **Paket för arkivet.** ”Ladda ner som zip” med en innehållsförteckning
  i PDF eller text överst: filnamn, datum, kontrollsumma. Användbart för
  bokföring och föreningsarkiv.

### Frågor som kräver ägarens beslut
- Arbetsytan är gemensam: alla inloggade ser, ändrar, delar och raderar
  alla filer, och ser varandras delningslänkar. Ska filer få ägare och
  privata mappar, eller är ting en yta per organisation? Svaret styr
  detaljpanel, aktivitet och delning.
- Ska en delningslänk kunna få slutdatum och lösenord, och ska ”Kan
  redigera” tas bort tills gäster faktiskt kan redigera?
- ”Radera för alltid” på ett ting-dokument tar nu bort dokumentet på
  riktigt (förr kom det tillbaka). Är det rätt, eller ska papperskorgen
  bara gälla Drive-raden?
- Hur länge ska papperskorgen och äldre versioner sparas? Förslag: 30
  dagar respektive tio versioner (dagens gräns).

## Skrivaren – idéer

Jämfört med LibreOffice Writer, Google Docs, Word och OnlyOffice. Ordnat efter nytta för den som skriver.

### Byggt i det här varvet

- **Versionshistorik med återställning** (Docs, Word på webben, OnlyOffice har det; Writer har "Versioner").
- **Ordräkning för dokument och markering, med lästid** (alla fyra har ordräkning; lästid är ovanligare).
- **Ersätt en träff i taget med träffräknare.**
- **Innehållsförteckning och sidnummer som riktiga fält i docx.**
- **Spara min version som kopia vid konflikt.**
- **Tab lägger till tabellrad.**

### Saknas, störst nytta först

1. **Klistra in med formatering** från webben, Word och Writer (fetstil, länkar, rubriker, listor, tabeller), med Ctrl+Shift+V för ren text. I dag blir allt ren text.
2. **Spåra ändringar och förslagsläge.** Det som oftast avgör om ett kontor kan lämna Word.
3. **Riktiga fotnoter och slutnoter**, som följer med i docx.
4. **Samtidig redigering i samma stycke.** I dag vinner den som sparar först; nästa steg är sammanslagning per block så att två personer kan skriva i olika stycken utan konflikt.
5. **Jämför två versioner** sida vid sida med tillägg och strykningar markerade – bygger på versionshistoriken.
6. **Träffen markerad i själva dokumentet** medan Sök och ersätt är öppen, och sökning som inte skiljer på é skrivet på olika sätt.
7. **Sidhuvud och sidfot med fält** (sidnummer, datum, titel) som man placerar själv, och annorlunda första sida.
8. **Flera stycken, listor och bilder i en tabellcell**, samt att dra i cellgränser och sortera rader.
9. **Export till PDF och ODT direkt från servern**, och import av ODT och RTF.
10. **Stavningskontroll på svenska med egen ordlista** och språk per stycke.
11. **Kommentarer som trådar** med svar, omnämnanden och avisering i Mail.
12. **Bildtext, figur- och tabellnumrering med korsreferenser.**
13. **Spalter, avsnitt med egen orientering och sidbrytning före rubrik.**
14. **Mallar** (brev, protokoll, rapport) och egna mallar i Drive.
15. **Disposition som går att dra i** för att flytta hela avsnitt.
16. **Piltangenter i menyerna** och roller för skärmläsare på redigeringsytans stycken och celler.
17. **Dokumentegenskaper** (författare, nyckelord) som följer med i docx.

### Egna idéer

- **Tidslinje i versionshistoriken**: dra i ett reglage och se dokumentet växa fram.
- **"Vad har hänt sedan jag var här sist"**: när ett delat dokument öppnas visas ändringarna sedan förra besöket.
- **Lästid och läsbarhetsindex (LIX)** i Ordräkning – LIX är ett svenskt mått som ingen av de fyra visar.
- **Mötesprotokoll från Kalender**: skapa dokument med deltagare och dagordning ifyllda från en händelse.
- **Lås ett stycke** medan någon annan skriver i det, som ett enkelt steg mot samtidig redigering.
- **Signeringsrad och PDF/A** för protokoll och avtal.

## Kalkylark

Jämfört med LibreOffice Calc, Google Sheets, Excel och OnlyOffice, ordnat
efter nytta för den som använder ting. ✅ = byggt i varv claude-2.

### Störst nytta

1. **Omräkning bara av det som berörs.** Alla fyra har en beroendegraf och
   räknar om de celler som beror på ändringen. ting räknar om allt och
   kopierar hela arbetsboken för varje ångringssteg: drygt en sekund per
   inmatning vid 60 000 celler. Med en graf och ångringssteg som bara
   sparar det ändrade blir stora ark lika snabba som små, och resten av
   listan blir möjlig i stor skala.
2. ✅ **Sammanställning.** De andra har pivottabeller. ting har nu en enkel
   variant: grupp, värde och räknesätt till ett eget blad med levande
   formler. Nästa steg: två nivåer (rader och kolumner), flera värden,
   filter, och att nya grupper dyker upp av sig själva.
3. **Formler som fyller flera celler** (FILTER, SORT, UNIQUE, SEQUENCE,
   TRANSPOSE, XLOOKUP med område). Sheets och Excel bygger numera hela
   arbetssätt på dem. Kräver att en formel kan äga ett område.
4. **Samtidig redigering cell för cell.** Sheets och OnlyOffice låter två
   personer skriva i samma ark. ting upptäcker konflikten men den som
   sparar sist förlorar sin ändring. Första steget: slå ihop ändringar i
   olika celler i stället för att avvisa hela sparningen.
5. ✅ **xlsx utan förluster i det vanliga.** Villkor, listor, dolda rader
   och kolumner, skydd och utskriftsområde följer med. Kvar: kommentarer,
   diagram, autofilter, ikoner och datastaplar, cellformat för enskilda
   tecken.
6. **Tabeller som begrepp** (Excel "Formatera som tabell", Sheets
   "Tabeller"): rubrikrad som fastnar, filterknappar i rubrikerna,
   randiga rader, summarad, och formler som hänvisar till kolumnnamn.
7. **Filterknappar i rubrikraden och sortering på flera kolumner.** I dag
   filtreras en kolumn i taget via menyn och sortering sker på en kolumn.
8. ✅ **Ta bort dubbletter.** Nästa: "Text till kolumner" och "Rensa
   blanksteg", som hör till samma städverktyg i de andra programmen.
9. **Autofyll som känner igen mönster**: veckodagar, månader, datum med
   steg, och Excels "snabbfyllning" som gissar från ett exempel.
10. **Diagram**: fler typer (staplade, punkt, kombinerat), dataetiketter,
    axeltitlar, och att diagrammet följer med i xlsx.

### Tydlig nytta

11. ✅ **Sök i alla blad.** Nästa: reguljära uttryck, sök i markering, och
    en träfflista att bläddra i som i LibreOffice.
12. ✅ **Delsummor som följer filtret** (SUBTOTAL/DELSUMMA). Nästa: en
    statusrad som visar summa, medel och antal för det markerade, som alla
    fyra har.
13. **Summor som ärver format.** `=SUM` av belopp i kronor visas som tal
    utan enhet; de andra tar formatet från operanderna.
14. **Villkor med formel, ikoner och datastaplar**, och en lista över
    bladets regler där de kan ändras och ordnas om.
15. **Datavalidering av fler slag**: tal inom intervall, datum, textlängd,
    lista hämtad från ett område, med eget felmeddelande.
16. **Namngivna områden med hanterare**, och hopp till namn från namnrutan.
17. **Klistra in special fullt ut**: transponera, bara formler, räkna
    (addera/multiplicera), hoppa över tomma.
18. **Frysta rutor och utskrift**: upprepa rubrikrader på varje sida,
    sidbrytningsvy, anpassa till en sida på bredden.
19. **Kommentarer som trådar** med namn och tid (Sheets, Excel 365), och
    att de följer med i xlsx.
20. **Tangentbord i menyerna** och **cellinnehåll för skärmläsare**
    (roller och namn på cellerna, uppläsning vid förflyttning).

### Egna idéer, bortom att komma ikapp

- **Fråga arket.** ting har redan en AI-ruta. Låt den svara på "vilken
  region sålde mest i mars" genom att bygga en sammanställning som går att
  granska och ångra, inte genom att svara med en siffra utan härledning.
- **Sammanställning som följer med.** En sammanställning som minns sin
  källa och sina val, visar när källan fått nya grupper och bygger om sig
  med ett tryck. Enklare än en pivottabell, men aldrig inaktuell.
- **Förklara cellen.** Ett sidofält som visar vilka celler värdet kommer
  från, steg för steg, med talen utskrivna. De andra har "spåra
  överordnade" med pilar; en läsbar förklaring är lättare att följa.
- **Ark som formulär.** Ett blad med rubrikrad kan redan delas via länk i
  ting. Låt länken visa ett formulär där varje svar blir en rad.
- **Versioner per cell.** "Vem ändrade den här cellen och när" direkt från
  cellens meny, byggt på versionerna som Drive nu sparar.
- **Koppling till resten av kontoret**: en tabell i Skrivaren som är ett
  område i ett kalkylark och uppdateras när arket ändras; uppgifter och
  kalenderhändelser som rader.
- **Enheter som förstås.** `12 kr * 3 st` håller reda på enheten och
  varnar när kronor läggs ihop med procent.

### Inte värt att kopiera

- Makron och skriptspråk: stor yta, stor risk, liten nytta för ett litet
  kontor.
- Hundratals sällan använda funktioner för statistik och teknik: bättre att
  lägga till dem när en importerad fil faktiskt behöver dem (importen kan
  rapportera vilka som saknas).
