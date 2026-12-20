# Varv claude-2 (2026-12-20)

Gren `varv-claude`, arbetsträd `ting-claude`. Andra, oberoende läsningen av
Drive, Skrivaren och Kalkylark efter varv 1 (`58b27ec..7838b95`): korsgranskning,
buggtest i Chrome, jämförelse med andra kontorssviter och nya funktioner.
Uppgifter, Projekt, Kontakter, Meet-testet, den delade autosparningen,
`web/nytt/nytt.json`, `logg.md`, `ideer.md` och cachenamnet i
`web/service-worker.js` är inte rörda.

Idéer: [ideer-claude-2.md](ideer-claude-2.md). Poster till Nytt i ting:
[poster-claude-2.json](poster-claude-2.json) (33 poster, samma format som
`web/nytt/nytt.json`; läggs överst i den filen vid sammanslagningen).

## Upplägg

Tre parallella förgreningar, en per app, var och en med egen demokopia (egen
datakatalog, portarna 8295, 8296 och 8294) och avgränsade filer. Wasm-bygget
skriver till gemensamma `dist/` och kördes därför ett i taget. Skärmbilder
ligger i `var/design-skarmbilder/claude-2/<app>/` (inte incheckade).
Demokopiorna är stoppade.

## Att göra vid sammanslagningen

- Höj cachenamnet i `web/service-worker.js`: JS och CSS för Drive, Skrivaren
  och Kalkylark är ändrade, och nya filer har tillkommit
  (`web/dokument/versioner.js`, `web/ark/motor/funktioner/tillagg.js`).
- Lägg posterna i `poster-claude-2.json` överst i `web/nytt/nytt.json` och kör
  `node --test tests/nytt/format.test.mjs`.
- `server/ting.mjs` är ändrad i dokument-, ark- och Drive-blocken (versioner,
  spargräns, zip). Codex ändringar i andra block bör gå ihop utan konflikt.
- `scripts/e2e-wasm.mjs` anropar tre nya kontroller under `scripts/e2e/`.

## Ändrade förväntningar i befintliga tester

Inget test är försvagat. Två förväntningar är ändrade därför att det gamla
värdet var felet:

- `tests/motor/motor.test.mjs`: `=2^3^2` väntades ge 512. Excel, LibreOffice
  och Google Sheets räknar från vänster och ger 64. Förväntan är 64, och
  `=2^(3^2)` = 512 är tillagd.
- `tests/dokument-api/docx.test.mjs`: en importerad fil väntades heta
  `Importerad.docx`. Titeln är nu `Importerad`, annars heter nästa nedladdning
  `Importerad.docx.docx`.

## Iakttagelser i delade filer som inte är åtgärdade

- `web/kontor/meny.js`: piltangenter går inte in i menyerna och Escape stänger
  dem inte. Gäller alla appar med menyrad.
- Redigeringsytorna saknar roller för skärmläsare: stycken i Skrivaren och
  celler i Kalkylark. Tillgängliga namn på knappar och dialoger är
  kontrollerade, men ingen riktig skärmläsare är provad.
- Temat Svartvits regel för `.rutnat` är skriven för Kalkylark men träffar
  också Drives rutnät. Rättat i `drive.css`; `teman.css` är orörd.
- Dokument sparas vid sidbyte med `sendBeacon` och POST på
  `/api/dokument/:id`. Skyddet mot anrop från andra webbplatser vilar, som för
  övriga skrivande anrop, på kakans `SameSite=Lax`. Origin kontrolleras bara
  på inloggningsrutterna.

## Drive

**Provat i Chrome** mot en demokopia på port 8295 med egen datakatalog, fylld med
mappar i två nivåer, PNG, SVG med skript, PDF, WAV, HTML döpt som text, docx,
xlsx, binärfil, ting-dokument av alla tre slag, ett filnamn på 130 tecken och
ett med emoji. Skrivbord (1280) och telefon (390), ljust och mörkt. Teman
vid genomgången: ting, Svartvit, 8-bit, Candy, LibreOffice, Cartoon och
Flower Power; e2e-kontrollen går igenom alla tio teman × två bredder × ljust
och mörkt (40 lägen). Flöden: alla vyer i sidomenyn, Skapa och Ladda upp,
varje val i radmenyn för mapp, uppladdad fil och ting-dokument,
förhandsvisning av varje filtyp, delningsdialogen och gästsidan `/dela`
utan inloggning, papperskorgen med mapp i mapp, två flikar med gammal
version, tangentbord (Tab-ordning, pilar, Enter, Delete, Ctrl+A,
mellanslag, Escape), dra och släpp av två filer med samma namn, rutnät och
lista. Verklig mängd: 600 filer i en mapp (visas på 0,4 s, markera alla
0,2 s, zip 0,2 s), 5 MB text i förhandsvisningen, 65 MB nekas med 413.
Skärmbilder: `var/design-skarmbilder/claude-2/drive/`.

**Fel (symptom → orsak → rättning → kontroll)**

Varv 1:s nya funktioner höll: Markera alla, uppladdningsmålet och
delningsbeskeden gick inte att ha sönder. Felen nedan fanns före varv 1 men
upptäcktes inte då, utom två som varv 1:s ändringar gjorde synligare
(sökvyn och Svartvit).

| Symptom | Orsak | Rättning | Kontroll |
| --- | --- | --- | --- |
| Filer i en mapp som lagts i papperskorgen låg kvar i Sök, Senaste, Stjärnmärkta och Öppnade av mig, gick att hämta, och deras delningslänkar fungerade för utomstående | Bara mappen märktes som kastad; varje vy frågade objektets eget fält | `iKorgen()` följer mapparna uppåt och används av alla listor, hämtning, delning, flyttmål och uppladdning | `tests/drive-api/granskning.test.mjs`, e2e ”filer i en kastad mapp…” |
| ”Radera för alltid” på ett ting-dokument tog bara bort raden i Drive. Dokumentet låg kvar och raden kom tillbaka vid nästa sparning av valfri fil | `raderaPermanent` tog bort länken; `synkaNative` skapade en ny eftersom dokumentet fanns | Dokumentet, kalkylarket eller presentationen tas bort tillsammans med länken; bekräftelsen säger det | `granskning.test.mjs` ”permanent radering av ett ting-dokument…” |
| Ladda ner som zip hoppade tyst över mappar och ting-dokument; bara mappar gav ”Kunde inte paketera” | Servern tog bara uppladdade filer | Mappar följer med med hela innehållet, ting-dokument som docx/xlsx/pptx; antal och utelämnade redovisas | `granskning.test.mjs` ”zip tar med mappar…”, e2e |
| Ett filnamn med `/`, `\` eller `..` (går att ladda upp via API) blev en sökväg i zip-arkivet | Objektnamnet användes rakt av som postnamn | `zipNamn()` byter avgränsare och rena punktnamn | `granskning.test.mjs` ”zip-poster får aldrig sökvägar…” |
| Dubbelklick på Öppna i ting kunde importera samma xlsx/docx två gånger | Två samtidiga `oppna` såg båda att filen inte var importerad | Öppningar av samma fil köas | `granskning.test.mjs` ”två samtidiga öppningar…” |
| Byt namn, flytta, ta bort, kopiera eller mappfärg från en sökning eller från Senaste kastade användaren till filens mapp (eller roten) | Varje åtgärd avslutades med `ladda()` för en mapp | `laddaOm()` läser om den vy som visas | e2e ”namnbyte i sökresultatet behåller sökningen”, ”återställning från papperskorgen stannar…” |
| En fil som laddades upp medan en sökning visades hamnade i den mapp man senast stod i, utan besked | `mapp` låg kvar från förra vyn | Från sök och listvyer hamnar filen i Start och beskedet säger det | e2e ”en fil som laddas upp från en sökning…” |
| Radmenyn (⋯) stängdes aldrig av klick utanför, av Escape eller av en annan rads meny; flera låg öppna ovanpå varandra | `kopplaMeny` hanterar bara `.meny` | Egen stängning i katalogen, fokus tillbaka på knappen vid Escape | e2e tre kontroller om radmenyn |
| På telefon hamnade radmenyns sista val (Flytta, Ta bort) bakom appraden och gick inte att nå; nära nederkanten även på skrivbord | Menyn hänger alltid nedåt | Bottenblad på telefon; på skrivbord öppnas den uppåt eller rullar | e2e temaloopen (”radmenyn går utanför fönstret”, ”bottenblad”) |
| Ljud och video spelade vidare efter att förhandsvisningen stängts | Dialogens innehåll låg kvar i sidan | Innehållet töms när dialogen stängs | e2e ”ljudet tystnar…” |
| Svartvit, mörkt läge, rutnätsvyn: vita kort med vit text (kontrast 1,00) | Temats regel för Kalkylarkets `.rutnat` träffar också Drives rutnät | Drive ärver temats egna värden | e2e kontrast i temaloopen |
| Svartvit: mappradens meny hamnade mitt i listan på telefon | Gråskalefiltret låg på hela raden och blev ram för menyn | Filtret ligger på ikonen | e2e ”mappens radmeny är inte ett bottenblad” |
| Dialogknappar (Stäng, Flytta, Spara, Ladda ner) i mörkt läge: kontrast 3,5 | Webbläsarens grå standardyta med temats ljusa accent | Knapparna får temats yta och kant | mätt före/efter (3,52 → 9,67); temaloopen mäter `#versioner-ny` och `#forhands-ladda-ner` |
| Rutnätsvyn: stjärnan och ⋯ ritades ovanpå varandra | Båda låg i kortets övre högra hörn | Stjärnan får egen plats | e2e ”stjärnan och menyn överlappar inte…” |
| Delningssidan skrev ”det här presentationet”, ”Delad kalkylark”, och fliken hette alltid ”Delad fil” | Texten byggdes med `${typ}et` | Egna former per typ, filens namn i fliktiteln | e2e ”delningssidan böjer orden rätt” |
| Delningssidans inloggningsknapp på telefon: texten överst i en för hög ruta | Länk med knappklass utan centrering | Centrerad | e2e ”inloggningslänken…” |
| Stjärnknapparna hette likadant på alla rader för en skärmläsare och sa inte sitt läge | Fast etikett utan filnamn | Filens namn i etiketten och `aria-pressed` | e2e ”stjärnknappen har filens namn…” |
| Bläddringsknapp med fokus som stängdes av svalde piltangenterna (hittat under eget bygge) | `disabled` på knappen med fokus | `aria-disabled` | e2e ”vänsterpil går tillbaka även från sista filen” |

**Granskat utan fel**

- Delningslänkar: en token ger bara sitt eget objekt; mappar och
  ting-dokument lämnar bara namn och typ; ersatt, avstängd och återkallad
  token slutar gälla direkt; en inbjudan kan inte återkallas via en annan
  fils adress; POST/PUT/DELETE nekas; objektets id fungerar inte som token.
- Uppladdat aktivt innehåll: HTML serveras som `text/plain`, SVG som bilaga,
  båda med `nosniff` och CSP, inloggad och via delningslänk, även för HEAD
  och Range.
- Sökvägar: filnamn används aldrig som sökväg på servern (befintligt test);
  nedladdningsnamn rensas i `Content-Disposition`.
- Stjärna, öppnad och delning saknar versionskontroll. Det spelar roll i ett
  fall: två flikar som båda klickar på stjärnan släcker den. Inte ändrat.

**Nya funktioner**

- **Bakåt och framåt.** Varje vy har en adress (`?mapp=`, `?vy=`, `?q=`).
  Webbläsarens Bakåt/Framåt går mapp för mapp och ut ur en sökning i ett
  steg; omladdning och bokmärken stannar i vyn. En adress till en borttagen
  mapp leder till Start.
- **Versioner av uppladdade filer.** Versioner… i radmenyn: ladda upp nytt
  innehåll utan att byta namn, plats eller delningslänk, hämta äldre
  versioner, återställ en äldre (den ersatta sparas). Tio äldre versioner
  sparas, den äldsta gallras. Versionerna räknas i lagringen och tas bort
  med filen. Objekt från före funktionen läses som version 1.
  `tests/drive-api/versioner.test.mjs`.
- **Zip av mappar och blandade urval.** Ladda ner som zip på en mapp eller
  på ett urval med mappar och ting-dokument. Tak 256 MB och 2 000 filer med
  begripligt besked.
- **Bläddra i förhandsvisningen.** Vänster/högerpil eller knapparna går
  till föregående/nästa fil i vyn (”3 av 12”). Mellanslag på en rad öppnar
  förhandsvisningen.
- **Flytta flera.** Flytta… i markeringsraden.

Alla fem finns i e2e för Drive (80 kontroller), i temaloopen (40 lägen) och i
wasm-kontrollen `scripts/e2e/wasm-drive-claude2.mjs` (1440 och 390 px, även
efter omstart av den lokala workern).

**Gränser och inte kontrollerat**

- Zip byggs i serverns minne och komprimeras synkront; ett urval nära taket
  låser servern i några sekunder. Bör strömmas om stora mappar blir vanliga.
- 60 MB-uppladdning via gränssnittet gick inte att prova med Playwright
  (tak 50 MB för buffertar); 65 MB via API nekas korrekt.
- Riktig skärmläsare är inte provad, bara roller, etiketter och fokus.
- Pekdragning, riktig telefon och Safari är inte provade.
- Dokument som använder en bild ur Drive går sönder om bilden raderas för
  alltid; ingen varning finns.
- `server/index.mjs` fick en rad (`TING_DRIVE_ZIPTAK`), utanför mina filer.


**Tillägg vid sammanslagningen.** Öppna i ting på en trasig eller orimligt
djupt nästlad docx gav internt fel (500) genom Drives importväg, fast samma
fil gav ett besked genom Skrivarens import. Drive ger nu 400 med ”Kunde inte
läsa filen” för docx, pptx och xlsx. Kontroll: `tests/drive-api/granskning.test.mjs`
”en trasig eller orimligt djup docx…”, som föll med status 500 före rättningen.

## Skrivaren

### Vad som provades

- **Varv 1:s ändringar, korsgranskade.** Sök och ersätt över formatgränser (emoji, ß, tabellceller, sidhuvud, överlappande träffar, tom ersättning), förhandsvisning av träff, köade sparningar, versionskonflikt mellan två flikar, varningen vid omladdning och sparningen när sidan lämnas med tjänstearbetaren aktiv.
- **Serversidan.** Validering vid sparning, docx-import av fientliga filer (entiteter, externa länkar och bilder, 100 000 stycken, 20 000 nästlade element), escaping vid export, filnamn vid nedladdning.
- **I Chrome via playwright-core** mot en demokopia: alla menykommandon på skrivbord, 390 px, ljust och mörkt, tabeller (Enter, Tab, inklistring), ångra och gör om i kedjor om 25 steg i webbläsaren och 80 slumpade steg × 40 frön i modellen, två flikar, nätavbrott, tangentbord, tillgängliga namn på alla knappar, utskrift till PDF från mörkt läge.
- **LibreOffice 24 åt båda håll.** En fil skriven i Writer (rubriker, länk, fotnot, listor, sammanfogade celler, bild, sidhuvud, sidfot med sidnummer) importerades; ett ting-dokument exporterades, öppnades i Writer, gjordes till PDF och sparades om till docx som lästes tillbaka.
- **Wasm-varianten** under /lokalt/ på 1440 och 390 px med Skrivarens nya kontroll inkopplad.

### Fel som hittades

| Symptom | Orsak | Rättning | Kontroll |
|---|---|---|---|
| Rubriker från LibreOffice blev alla Rubrik 1 och fick påhittade nummer | Importen blandade ihop rubriknivå och listnivå och räknade nummer även när stilen saknar numrering | Nivåerna hålls isär; inga nummer när formatet är "none" | `tests/docx`: LibreOffice-rubriknivåer |
| Sidnummer i sidfoten blev siffran 1 på varje sida efter import | Fältet PAGE lästes som vanlig text | Fält tolkas; sidnummer slås på i dokumentet | `tests/docx`: sidnummer som fält |
| Innehållsförteckningen försvann vid export | Blocktypen skrevs inte till docx | Skrivs som riktig förteckning med fält; Words och LibreOffices förteckningar läses tillbaka | `tests/docx`: innehållsförteckning tur och retur |
| Sidnummer saknades i exporterad fil | "Visa sidnummer" exporterades inte | Sidfot med fälten PAGE och NUMPAGES | `tests/docx` |
| Ny numrerad lista fortsatte på 3 i Word och LibreOffice | Alla listor delade numrering | Varje lista börjar om | `tests/docx` + LibreOffice-körning |
| Checklistor blev vanliga stycken efter tur och retur | Importen kände inte igen rutorna | Följd av stycken med ☐/☑ blir checklista | `tests/docx` |
| Dokumentets egna stilar och länkstil saknades i exporten | Fast stilmall skrevs alltid | Dokumentets stilar och länkstilen skrivs | `tests/docx` |
| Lista från LibreOffice delades i flera listor | Omstartad numrering lästes som ny lista | Samma abstrakta numrering hålls ihop | `tests/docx` |
| Innehåll i innehållskontroller (w:sdt) försvann vid import | Blocknivåns omslag lästes inte | Omslagen packas upp | `tests/docx` |
| Nedladdad fil tappade å, ä och ö ("rsrapport.docx") | Filnamnet rensades till ASCII | Namnet skickas med full teckenuppsättning | `tests/dokument-api`: filnamn |
| Importerat dokument hette "Rapport.docx" och laddades ner som "Rapport.docx.docx" | Titeln togs från filnamnet med ändelse | Ändelsen tas bort | `tests/dokument-api`, e2e |
| Tabeller över 500 rader kapades tyst vid sparning och import | Fast radtak i saneringen | Radtaket borta; celltaket ger tydligt fel i stället | `tests/dokument-api`: lång tabell |
| Ctrl+Z i sökfältet ångrade dokumentet bakom dialogen | Kortkommandot fångades för hela sidan | Textfält sköter sin egen ångring | e2e |
| Innehållsförteckningen visade gamla rubriker tills något annat ritades om | Förteckningen ritades bara vid strukturändring | Uppdateras medan man skriver; raderna är knappar som leder till rubriken | e2e |
| Inklistring över en markering tog bort fetstil och länkar i hela stycket | Stycket byggdes om som ren text | Bara de markerade tecknen ersätts, i ett ångra-steg | modelltest + e2e |
| Markerad text gick inte att läsa i mörkt läge, inte heller text i färgade celler | Ljust bläck på ljus yta | Bläcket väljs efter ytans ljushet; egen textfärg rörs inte | e2e i 40 varianter |
| En ändring strax före sidbyte gick förlorad | Sista sparningen avbryts under tjänstearbetaren | Sparningen lämnas till webbläsaren med sendBeacon (dokument under ca 60 kB) | e2e + wasm-kontroll |
| Vid konflikt fanns bara "Ladda om", som kastar den egna texten | Ingen väg att behålla sin version | "Spara min version som kopia" | e2e |
| Ångra efter en kommentar gjorde ingenting synligt | Kommentarer saknades i ångra-bilden | De ingår nu | modelltest |
| Tab i tabellens sista cell hoppade in i nästa tabell eller gjorde inget | Sökningen efter nästa cell gick över hela dokumentet | Tab håller sig i tabellen och lägger till en rad | e2e |
| Utskrift använde alltid A4 med fasta marginaler | Sidans säkerhetspolicy stoppade stilregeln med sidstorleken | Reglerna sätts på ett sätt som policyn tillåter | e2e |
| Innehållsförteckningen blev mörk platta med oläslig text vid utskrift från mörkt läge; sidbrytningens markering skrevs ut | Plattan tog gränssnittets färger; markeringen doldes inte | Papperets egna färger gäller i utskrift; markeringen skrivs inte ut | e2e |
| Dialogknappar svårlästa i mörkt läge (kontrast 3,5:1) | Knapparna hade webbläsarens grå standardyta | Egen yta och kant | e2e i 40 varianter |

De åtta första raderna samt filnamnet rör kod från före varv 1. Ctrl+Z i sökfältet och förlusten vid sidbyte rör varv 1:s ändringar (dialogen respektive sparningen vid pagehide); övrigt är äldre fel.

### Nya funktioner

1. **Versionshistorik** (Arkiv → Versionshistorik). Servern sparar läget som skrivs över, högst en gång per tio minuter och högst 50 versioner per dokument. Versioner kan namnges, förhandsvisas och återställas; läget före en återställning sparas alltid.
2. **Ordräkning** (Verktyg → Ordräkning, Ctrl+Shift+C eller klick på ordräknaren): ord, tecken med och utan blanksteg, stycken och lästid för dokumentet och för markeringen. Statusraden visar "2 av 10 ord" när text är markerad.
3. **Ersätt en träff i taget** med räknare ("Träff 2 av 7") och Ctrl+H för dialogen.
4. Mindre: innehållsförteckning och sidnummer som överlever docx tur och retur, klickbar förteckning, "Spara min version som kopia", Tab som lägger till tabellrad.

### Jämförelsen med LibreOffice

Efter rättningarna öppnar Writer ett exporterat dokument med förteckning, blå understrukna länkar, listor som börjar om på 1 och "Sida 1 av 2" i sidfoten, och samma innehåll kommer tillbaka efter att Writer sparat om filen. Åt andra hållet behålls rubriknivåer, länk, sammanfogade celler, bild, sidhuvud och sidfot.

### Gränser

- Fotnoter importeras som upphöjd siffra och ett avsnitt "Fotnoter" sist; riktiga fotnoter finns inte.
- Vattenstämpel, zebrarandig tabell, rubrikrad och bildtext följer inte med i docx.
- Versionshistoriken sparar inte automatiskt för dokument över 4 MB, och texten i en version finns kvar även om den senare tagits bort ur dokumentet.
- sendBeacon räcker till dokument under ca 60 kB; större dokument skyddas av varningen vid omladdning.
- En tabellcell med flera stycken slås ihop till ett när cellen redigeras.
- Sökningen skiljer på förkomponerade och sammansatta tecken (é skrivet på två sätt).
- Menyerna går inte att stega i med piltangenter (delad kod i web/kontor/meny.js, inte ändrad).
- En docx med 20 000 nästlade element ger ett internt fel i stället för ett tydligt besked.

## Kalkylark

Varv claude-2, 2026-12-20. Allt nedan är kört i arbetsträdet `ting-claude`
mot egna kopior av data (demokopia på port 8294 och tillfälliga
testservrar). Den skarpa tjänsten är inte rörd.

### Vad som provades

- **Formelmotorn** i Node: cirklar, kedjor på 3 000–50 000 celler, kedjor
  över blad, stora områden, division med noll, svenska och engelska namn,
  decimalkomma, potenser, logiska värden med parenteser, område som
  cellresultat, namngivna områden.
- **Modellen** i Node: ångra/gör om, fel mitt i en ändring, minne för
  ångringshistorik i stora ark, inklistring (citerad text, utanför bladets
  storlek, 12 000 värden), bladskydd kommando för kommando.
- **Servern**: validering vid sparning (prototypnycklar, okända fält, för
  många celler), fientlig xlsx (XML-entiteter, jättelik dimension, cell
  utanför gränserna, regler över hela bladet, 5 000 regler, externa länkar),
  export med tecken som bryter XML.
- **Chrome** (playwright-core, skrivbord 1280 px och mobil 390 px, ljust och
  mörkt): alla 58 menykommandon som inte lämnar sidan, stor xlsx-import,
  inklistring av 12 000 celler, 60 steg ångra och gör om, två flikar med
  samma ark, tangentbordsnavigering, skärmläsarnamn, fem teman med färgskala.
- **LibreOffice Calc** åt båda håll (se nedan).
- **Den lokala varianten** under `/lokalt/`: alla nyheter, 1440 och 390 px.

### Fel som hittades

Varv 1:s ändringar (sök och ersätt, sparkö):

| Symptom | Orsak | Rättning | Kontroll |
| --- | --- | --- | --- |
| Ersätt i ett belopp som visas "1 234 567,89" eller "1 234,50 kr" gjorde om talet till text; summor slutade räkna med cellen. | Ersättningen skriver tillbaka den visade texten, och inmatningen förstod inte tusentalsavgränsare eller valuta. | Inmatning och inklistring tolkar tal så som de visas på svenska: mellanrum som tusentalsavgränsare, kr/€, procent, klockslag. | `tests/modell`: elva format skrivs tillbaka och förblir samma tal; e2e: ersätt 234→999 i ett belopp, summan stämmer. |
| "Ersätt alla" svarade "Inga träffar" när träffarna stod i formler, även med "Sök i formler" ikryssat. "Ersätt" hoppade tyst vidare. | Formler hoppas över (rimligt) men utan besked. | Antalet orörda träffar i formler och på skyddade blad redovisas. | e2e: "3 träffar i formler lämnades orörda." |
| Ladda ner som .xlsx efter en misslyckad sparning gav en fil utan de senaste ändringarna, utan besked. | Filen byggs av det sparade; utfallet av sparningen kontrollerades bara för konflikt. | Nedladdningen avbryts med besked om sparningen inte gick igenom. | Läst och provad för hand; ingen automatisk kontroll (se gränser). |
| Ett fel mitt i en sammansatt ändring lämnade halva ändringen kvar och ett ångringssteg som inte motsvarade något. | Transaktionen avslutades som om den lyckats. | Yttersta transaktionen återställer ögonblicksbilden och tar bort steget. | `tests/modell`: kast i transaktion. |

Övriga fel:

| Symptom | Orsak | Rättning | Kontroll |
| --- | --- | --- | --- |
| Färgskala försvann när arket sparades och laddades om. | Servern kände inte regeltypen och släppte den. | Regeltypen och dess två färger sparas; även ≥, ≤ och ≠. | `tests/ark-api`, e2e (omladdning), wasm. |
| Ett ark som gick att importera gick inte att spara om det var stort: sparningen avvisades. | Samma gräns (8 MiB) för uppladdad fil och sparad arbetsbok, fast arbetsboken är flera gånger större än filen. | Egen gräns för sparning (64 MiB) och ett gemensamt celltak med tydligt besked. | `tests/ark-api`: 24 000 celler, 9 MiB arbetsbok sparas. |
| Belopp i kronor tappade formatet i LibreOffice (och Excel vill reparera filen). | Enheten skrevs utan citattecken i formatkoden, vilket är ogiltigt. | Enheter citeras i filen och läses tillbaka till tings form. | `tests/xlsx`; LibreOffice tur och retur. |
| Svenska Excel-filer visade "1 234,50 $kr41D". | Språk- och valutaklamrar i formatkoden (`[$kr-41D]`) tolkades som text. | Symbolen visas, språkkoden inte; ISO-datum från andra program blir tings datumformat. | `tests/xlsx`, `tests/motor`. |
| Villkorsstyrd formatering, listor (datavalidering), dolda rader, bladskydd och utskriftsområde försvann vid export och import. Dolda kolumner blev 20 px breda. Utskriftsområdet dök upp som namngivet område. | Läsaren och skrivaren hanterade bara celler, format, frysning och sammanfogning. | Alla sex läses och skrivs. | `tests/xlsx` (tur och retur), `tests/ark-api` (hela vägen), LibreOffice. |
| Djupa formelkedjor gav `#NAME?` (3 000 led) eller kraschade omräkningen (50 000 led). | Rekursiv utvärdering slog i anropsstacken; felet fångades som okänt namn. | Djupgräns med omstart från den djupa cellen; cirklar längre än gränsen upptäcks. | `tests/motor`: 20 000 led, två blad, lång cirkel. |
| `=2^3^2` gav 512. Excel, LibreOffice och Sheets ger 64. | Potens var högerassociativ. | Vänsterassociativ. Den gamla testförväntan (512) var fel och är ändrad, se nedan. | `tests/motor`. |
| `=A1:A3` lade ett objekt i cellen; `=A1:A3*2` och `=Namn*2` gav `#VALUE!`. | Område där ett värde väntas hanterades inte. | Värdet på formelns rad eller i dess kolumn väljs, som i Excel och LibreOffice; annars `#VALUE!`. | `tests/motor`; LibreOffice-jämförelsen. |
| `=TRUE()` och `=SANT()` gav fel. | Tolken väntade sig namn utan parentes. | Båda formerna godtas. | `tests/motor`. |
| Äldre funktionsnamn saknades: STDEV, VAR, MODE, RANK, PERCENTILE, QUARTILE m.fl. och svenska AVRUNDA. | Bara de nya namnen fanns. | Alias tillagda. | `tests/motor`. |
| Skyddat blad gick ändå att sortera, klistra special i, kommentera, validera och ge villkor; klipp ut och klistra in tystnade utan besked. | Kontrollen fanns bara i vissa kommandon. | Alla skrivande kommandon kontrollerar skyddet och säger varför. | `tests/modell`, e2e. |
| Inklistring nedanför bladets sista rad gav celler som inte syntes. | Bladet växte inte. | Bladet växer med innehållet. | `tests/modell`; Chrome: 2 000 rader i ett blad på 1 000. |
| En inklistrad cell med radbrytning delades på två rader. | Citattecken i urklippstext tolkades inte. | Citerade celler tolkas, med dubblade citattecken. | `tests/modell`, e2e. |
| Kopiera till andra program gav formler (`=SUM(…)`) i stället för värden; mellan två flikar försvann formaten. | Urklippet hade bara formeltext. | Text = det som syns; dessutom en tabell för ordbehandlare som bär formler och format till ting i en annan flik. | e2e: kopiera, klistra i annan flik. |
| Mörkaste cellen i en färgskala var oläslig (kontrast 2,05). | Textfärgen följde inte bakgrunden. | Skalan väljer ljus eller mörk text när användaren inte valt egen. | e2e: kontrast ≥ 4,5 i hela skalan. |
| Ett ark med en färgskala över hela bladet (vanligt i filer där regeln gäller hela kolumner) låste fliken. | Lägsta och högsta värde räknades över hela området vid varje omritning. | Räknas över bladets celler, en gång per ändring. | e2e: ritat på under 8 s (uppmätt 0,2 s; förut ingen bild efter 12 s). |
| Ångringshistoriken kunde hålla hundra kopior av ett stort ark. | Fast tak på 100 steg oavsett storlek. | Taket krymper med arkets storlek (aldrig under fem steg). | `tests/modell`. |
| Sju dialoger saknade namn för skärmläsare. | Rubriken var inte kopplad till dialogen. | Kopplad. | Chrome: inga namnlösa dialoger, knappar eller fält. |

**En ändrad testförväntan.** `tests/motor/motor.test.mjs` väntade sig att
`=2^3^2` är 512. Det är en avvikelse från alla tre kalkylprogrammen, inte
ett krav, och förväntan är ändrad till 64 med `=2^(3^2)` = 512 som
komplement. Ägaren bör veta att ett test ändrades, inte bara lades till.

### Nya funktioner

1. **Sammanställning** (Data → Sammanställning…). Väljer tabellen runt
   markören, föreslår grupp- och värdekolumn och lägger resultatet på ett
   nytt blad med en rad per grupp, summa/antal/medel/störst/minst och en
   totalrad. Raderna är formler mot källan, så de räknas om när tabellen
   ändras. Hela bladet är ett ångringssteg.
2. **Ta bort dubbletter** (Data → Ta bort dubbletter…). Jämför hela rader i
   området, behåller den första, flyttar upp resten och säger hur många som
   togs bort. Formler flyttas med rätt referenser.
3. **Sök i alla blad** i Sök och ersätt: byter blad vid träff, säger var
   träffen finns och ersätter över alla blad i ett ångringssteg.
4. **Nya kalkylfunktioner**: SUBTOTAL/DELSUMMA (räknar bara synliga rader i
   ett filter), DATEDIF, EVEN/JÄMN, ODD/UDDA, CEILING.MATH, FLOOR.MATH,
   COUNTUNIQUE/ANTALUNIKA, AVERAGEA, MAXA, MINA.
5. **xlsx med mer kvar**: villkor, listor, dolda rader och kolumner, skydd
   och utskriftsområde följer med ut och in.

Kontroller: `npm run e2e` (72 kontroller, varav 39 nya) kör flödena på
skrivbord och 390 px, mäter kontrast och placering för de nya dialogerna i
alla tio teman i ljust och mörkt läge, och provar xlsx tur och retur.
`scripts/e2e/wasm-ark-claude2.mjs` kör samma nyheter i den lokala varianten.

### LibreOffice Calc, värde för värde

**ting → xlsx → LibreOffice (räknar om och sparar) → ting.** 2 042 celler
varav 431 formler med 26 olika funktioner (bl.a. SUBTOTAL 9/109/103, SUMIFS,
COUNTIFS, AVERAGEIFS, DATEDIF, VLOOKUP, INDEX/MATCH, STDEV, RANK,
SUMPRODUCT, formel mot namngivet område, formel mellan blad):
**0 avvikelser**. Efter resan fanns kvar: frysning (1 rad, 1 kolumn),
sammanfogning, dolda rader 5–6, dold kolumn F, bladskydd, alla fem
villkorsregler inklusive färgskalan med sina färger, listan i 400 celler,
formaten kr/datum/procent, kolumnbredder, radhöjd och det namngivna området.
Före rättningarna: 1 avvikelse (namngivet område i uttryck) och beloppens
format borta.

**LibreOffice → xlsx → ting.** Fil på 516 kB med 3 blad, 63 512 celler och
15 096 formler. 12 formler skiljer: 6 är LibreOffices egna `#NAME?` för
funktioner som min testfil namngav fel i ODF (MAXIFS, TEXTJOIN, IFS,
SWITCH); ting räknar dem. 3 är verkliga skillnader som lämnats, där ting
gör som Excel: `MODE` med flera typvärden (LibreOffice minsta, ting första),
`LEN("åäö🌲")` (4 mot 5) och `"a"="A"` (LibreOffice skiljer på skiftläge i
den inställningen). Före rättningarna var avvikelserna 21 och importen
tappade de två villkorsreglerna och listan i 6 000 celler.

### Stor xlsx i Chrome

| Mått | Värde |
| --- | --- |
| Import av 516 kB (63 512 celler) till första rutnätet | 2,9 s |
| Ändra en cell tills skärmen visar nya värden | 1,3 s |
| Sparning (arbetsbok 2,91 MiB) klar efter inmatningen | 2,6 s |
| Ångra | 1,4 s |
| Export tillbaka till xlsx (479 kB) | 0,7 s |
| Klistra in 12 000 celler | 0,16 s |
| JS-minne i fliken | 65 MB |

Sidfel under alla prov: inga.

### Gränser och sådant som inte är åtgärdat

- **Varje ändring räknar om hela arbetsboken** och kopierar den till
  ångringshistoriken. Vid 60 000 celler tar en inmatning drygt en sekund.
  Det är den största bristen jämfört med de andra programmen och kräver en
  beroendegraf (se idélistan).
- **Två flikar**: den som sparar sist får en konflikt och måste ladda om;
  det den just skrev går förlorat. Ett utkast som inte är bekräftat skyddas
  mot tyst omladdning, men inte mot konflikten.
- **Skärmläsare**: rutnätet har rollen `grid` men cellerna saknar roller och
  namn. Namnrutan och formelfältet fungerar, men cellinnehåll läses inte upp
  vid förflyttning.
- **Menyerna med tangentbord**: Enter öppnar, men piltangenter går inte in i
  menyn och Escape stänger den inte. Koden är gemensam för kontoret och
  ligger utanför kalkylarkets filer.
- Importtaket är 200 000 celler (samma som exporten). Större filer avvisas
  med besked i stället för att importeras och sedan inte kunna laddas ner.
- Listor med kommatecken i värdena, eller längre än 255 tecken, kan inte
  skrivas till xlsx och utelämnas vid export.
- Villkor av andra slag än tings (ikoner, datastaplar, formelvillkor) läses
  inte från xlsx. Kommentarer, diagram och autofilter följer inte med i
  filen åt något håll.
- Sök och ersätt går även i dolda och bortfiltrerade rader. Helradsområden
  (`=SUM(1:1)`) stöds inte. `TEXT()` förstår inte svenska formatmönster.
- En summa av belopp ärver inte beloppens format (visar 1875, inte
  1 875,00 kr).
- Nedladdning efter misslyckad sparning är rättad men har ingen automatisk
  kontroll: felet kräver ett sparfel mitt i ett flöde.
- Prov i riktig Excel, Google Sheets och OnlyOffice är inte gjorda; bara
  LibreOffice finns på maskinen. Jämförelsen med de tre bygger på hur de
  är kända att fungera.

## Avslutande kontroll efter sammanslagningen

Körd i följd i arbetsträdet med alla tre apparnas ändringar och de tre nya
wasm-kontrollerna inkopplade:

| Kontroll | Resultat |
| --- | --- |
| `node --test 'tests/**/*.test.mjs'` | 425/425 (341 vid start), inget överhoppat |
| `npm run e2e` (Kalkylark) | 72/72 (33 vid start) |
| `npm run e2e:drive` | 80/80 (34 vid start) |
| `npm run e2e:dokument` | 95/95 (60 vid start) |
| `npm run e2e:funktioner` | 13/13 |
| `npm run e2e:mus` | 12/12 |
| `npm run e2e:responsiv` | 111/111 |
| `npm run e2e:teman` | 439/439 |
| `npm run e2e:auth` | 14/14 |
| `npm run e2e:wasm` | grön, fristående och under `/lokalt/` vid 1440 och 390 px |

Övriga e2e-skript (Presentationer, Rita, Mail, Meet, Kalender, Uppgifter,
Projekt, Kontakter, Nytt, AI) är inte körda i det här varvet. Ingen push och
ingen driftsättning.
