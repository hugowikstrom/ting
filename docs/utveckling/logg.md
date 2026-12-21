# Utvecklingslogg

Turordningen är Drive, Skrivaren, Kalkylark, Presentationer, Rita, Mail, Meet, Kalender, Uppgifter, Projekt, Kontakter, startsidan/skalet/inloggningen. Ta tre per varv och börja om efter skalet. Uppdatera även [idélistan](ideer.md).

## Frågor till Hugo

Varv 23. Inga nya beslut behövs. Delning, registrering, CardDAV, TURN, extern e-post och modellfilen i Meet är oförändrade.

Varv 22. Inga nya beslut behövs. Delning, registrering, CardDAV, TURN, extern e-post och modellfilen i Meet är oförändrade.

Varv 21. Inga nya frågor. Delning, registrering, CardDAV, TURN, extern e-post och modellfil är oförändrade.

Varv 20. Inga nya frågor. Delning, registrering, CardDAV, TURN, extern e-post och modellfil i Meet är oförändrade.

Varv 19. Inga nya frågor. Delningsmodell, registreringspolicy, CardDAV, TURN och modellfilen i Meet är oförändrade.

Varv 18. Inga nya frågor. Underlaget för sidmätningen är nu tillgängligt. De fem öppna ägarfrågorna är oförändrade.

Varv 17. Inga nya vägval. Delning, registreringspolicy, CardDAV och TURN ligger kvar hos ägaren. För kontroll av sidmålet behövs en testkopia av affärsplanen och gärna förlagans PDF utanför skarpa data.

Varv 16. Inga nya beslut behövs. Delningsmodell, registreringspolicy, CardDAV och TURN kvarstår hos ägaren.

Varv 15. Inga nya beslut behövs. Delningsmodell, registrering, CardDAV och TURN ligger kvar hos ägaren.

Varv 14. Inga nya beslut behövs. Tidigare frågor om delning, registrering, CardDAV och TURN kvarstår.

Varv 13. Inga nya beslut behövs. Delning, registreringspolicy, CardDAV och TURN ligger kvar hos ägaren.

Varv 12. Inga nya beslut behövs. Delning, registreringspolicy, CardDAV och TURN ligger kvar hos ägaren.

Varv 11. Inga nya frågor. Delning, registreringspolicy och TURN ligger kvar hos ägaren.

Tidigare frågor från parallellvarvet gäller delning, permanent radering och hur länge papperskorg och versioner ska sparas. Se [idélistan](ideer.md#frågor-som-kräver-ägarens-beslut). Delningsmodell och registrering ligger kvar hos ägaren. Inga nya beslut behövs för varv 8.

Ska Mail fortsätta vara en gemensam brevlåda även för utkast, eller ska det finnas privata brevlådor eller privata utkast? Varv 5 behöll den dokumenterade delningen. Privata brev kräver ett beslut också om befintliga brev och Drive-bilagor.

## 2026-12-21 · Varv 23 · Drive, Skrivaren och Kalkylark

**Nästa trio är Presentationer, Rita och Mail.** Börja med att öppna och redigera AI-utkast i Presentationer, prova långa rubriker, radbrytning och export. Granska stora ritningar och långsamma trådbyten med ett påbörjat svar. Se [idélistan](ideer.md).

### Ändringar och kontroller

- Utgångsläget var 8d6610d med påbörjade ändringar för både detta varv och parallellt sökarbete. Återanvände de relevanta delarna. Testkopian i `var/design-kontroll/v23` har grenens egna versioner av sökfilerna och testerna. Det separata sökarbetet i bland annat server/drive.mjs och de befintliga skärmbilderna är kvar utanför incheckningarna.
- Drive läser metadata sexton åt gången med bibehållen ordning. Ett trasigt ark kunde radera länkar vid omstart. Nu kontrolleras att filen saknas. Massval kontrollerar antal, unika id och versioner på den öppna sidan. Markera sidan och Avmarkera sidan behåller andra sidors val. Kontroller med oläsbart ark, ersatt fil, 205 träffar och tangentbord.
- Skrivaren och Kalkylark har titelfilter och sortering med svensk talordning. Dubbelklick kunde skapa två filer. Listorna visar fel vid avbruten borttagning och Skrivaren kan försöka läsa igen. Skrivaren räknar enkla latinska tecken direkt och använder grafem för bland annat emoji. Ark bygger färre mellanlistor, återanvänder högst 64 talformat och utelämnar indrag i sparad JSON. Äldre filer läses som förut.
- Uppgifter väntar med layout av rader utanför vyn vid långa listor. Kalender och Uppgifter återanvänder datumformat. De nya proven för tal och datum gav 200 skapade formaterare vardera före ändring och högst två efteråt. Lagringen använder redan en fil per objekt och begränsade läsomgångar. Inget belägg för att byta lagringsformat. Hela arbetsboken skrivs fortfarande vid sparning. Skrivtid och belastning vid samtidiga ändringar behöver en egen mätning.
- Chrome mot demokopia 8297 vid 390 och 1280 px i ljust och mörkt med Ting, Candy och Svartvit. Bland annat 5 MiB i Drive, tom sökning, långa namn, åäö och emoji, dubbelklick, ångra/gör om, direkt omladdning, andra fliken och bakåt. Separata titelprov med simulerade listor i 40 kombinationer per app. Demoprocessen stoppades. Syntetiska objekt kan finnas kvar i data-demo. Urval av flöden, ingen fullständig kombination av varje funktion och kantfall.
- SVG identifierades rätt men tilläts tidigare i direktvisning. Rättat i varv 1 med bilaga vid direktöppning. Båda oförändrade Drive-proven ingår i slutkörningen. Svartvits färgprov redan rättade och verifierade i båda lägen. Elva poster på /nytt och cache v56.

### Lastprov

Median av tre före och tre efter i Chrome 158 utan fönster, 1440 × 900. Ny kontext per app, tjänstearbetare av, varmt brevindex, egen server per omgång. FCP är första målning med innehåll. Öppen mäts från navigering tills innehållsvillkoret uppfylls plus två bildrutor. Sökning mäts från inmatning av Norrsken till verifierad träff plus två bildrutor, inklusive eventuell fördröjning i sökfältet. JS är använd V8-heap före sökning i MiB. Processminne, DOM och grafik ingår inte. Blockering är medianen av längsta uppmätta arbete på huvudtråden under öppning och sökning. Noll betyder inget registrerat arbete på minst 50 ms.

| App | FCP ms | Öppen ms | Sök ms | JS MiB | Blockering ms |
|---|---:|---:|---:|---:|---:|
| Drive | 116 → 100 | 1 831 → 844 | 309 → 302 | 3 → 3 | 0 → 0 |
| Mail | 112 → 108 | 374 → 384 | 260 → 260 | 2 → 2 | 0 → 0 |
| Kalkylark | 104 → 108 | 1 073 → 958 | 2 576 → 356 | 49 → 41 | 2 515 → 552 |
| Skrivaren | 84 → 84 | 754 → 674 | 36 → 41 | 4 → 4 | 284 → 322 |
| Kalender | 108 → 92 | 352 → 322 | 296 → 303 | 3 → 3 | 0 → 0 |
| Uppgifter | 92 → 96 | 463 → 391 | 44 → 42 | 4 → 4 | 137 → 91 |
| Kontakter | 80 → 80 | 200 → 201 | 277 → 268 | 3 → 3 | 0 → 0 |

- 10 000 textfiler på cirka 4 KiB i 100 mappar, tio nivåer. Första 100 av 3 000 filer i djup mapp, första 50 brev respektive kontakter, arktitel, 200 räknade sidor, fylld kalender och alla uppgifter. 5 000 brev med Drive-bilagor, 2 000 händelser, 1 000 uppgifter och 500 kontakter utöver demofröet. Arket har 2 000 × 50 celler med 2 000 SUM-formler och träff i AW2000. Öppning i listapparna avser själva listan.
- 42/42 klara. Under uppvärmning överskreds 15 s när växlingsutrymmet var fullt. Ingen permanent hängning i slutprovet. Tolka små skillnader försiktigt. Arkets söktid minskade 86 procent och Drives öppningstid 54 procent. Långa blockeringar kvar i Ark och Skrivaren. Mät även utan andra tunga jobb. Skript, instruktioner, rådata och isolerad lastkopia ligger lokalt i `var/last23/`, utanför Git.

### AI-panelen

- Port 4000 har en extern reservväg. Text går direkt till samma lokala Qwen på 127.0.0.1 port 8080. Omdirigering och extern reservväg saknas. Nya kanaler i Mail börjar manuellt. Tidigare aktiva val för kanaler och det äldre direktläget för röst och fritext finns kvar.
- I de nya flödena visas underlaget före anrop och ett redigerbart förslag före sparning. Sammanfattning blir ett nytt dokument. Brevsvar öppnas osänt. Uppgifter hämtas ur dokument, inklistrade anteckningar eller synlig möteschatt. Endast rader från underlaget erbjuds automatiskt. Uppgifter läggs i första aktiva listan eller i en ny lista. En presentationsrad ger en bild med rubrik och text. Högst 50 000 tecken och 20 uppgifter eller bilder. Längre dokument kräver ett urval.
- Lokal modell provad med syntetisk text för alla fyra åtgärder. Modellen tog med en fråga som uppgift och gjorde ett ogrundat åtagande. Instruktionerna skärptes. Träffsäkerheten är inte säkerställd. Chrome använde simulerade svar och riktig sparning. Omprov av återöppnad möteschatt gick från rött till grönt. Panelens tre dokumentförslag ryms i 40 kombinationer vardera. Svarsutkast och chatt provade på 390 px i mörkt läge.

### Slutkontroll

- Samtliga 21 webbläsarkommandon gröna. Drive 104/104, Skrivaren 136/136, Kalkylark 109/109, AI 93/93, teman 875/875, Nytt 74/74. Wasm klarade lokal omstart och 20 MiB. Testkopians 533 spårade kod- och testfiler jämfördes med incheckningen. Inga avvikelser.
- Fyra nya kontroller återskapade felen på 8d6610d och gick igenom efter rättning. Första npm test gav 744/747 vid hög last. Välkomstmeddelandet i dokumentströmmen uteblev, ett kalenderanrop gav ECONNRESET och tidsgränsen för stora ICS-filer överskreds. Hela omprovet med `taskset -c 0 npm test` gav **747/747**, noll överhoppade, oförändrade krav. Loggar i `var/design-kontroll/v23/`.
- Backlog default hade åtta öppna uppgifter, inga pågående, minnen eller dokument. Varvets beslut finns här och i idélistan. Ordinarie index är skrivskyddat även vid git reset. Kontrollera med `GIT_INDEX_FILE="$PWD/var/design-kontroll/v23/index" git status`. När ordinarie index är skrivbart igen, kontrollera först andra agenters ändringar och synka med `git reset HEAD -- .`. Inget under var/ incheckat, ingen push.

## 2026-12-21 · Varv 22 · Projekt, Kontakter och startsidan med skalet och inloggningen

**Nästa trio är Drive, Skrivaren och Kalkylark.** Börja med stora urval vid samtidiga ändringar och fokus efter omritning. Stäm av pågående sidjämförelse innan någon rör utskrift, redigerare eller DOCX. Den här genomgången omfattade också Uppgifter och tangentbord i alla elva appar.

### Projekt och Uppgifter

- Målet var att kunna planera och rapportera utan att skriva om planen. Under Uppföljning finns en lägesrapport med läge, baslinje, avvikelser, kritisk linje, marginal och klickbara krockar. Skriv ut eller öppna ett redigerbart utkast i Mail. Inget skickas automatiskt. Utskriften i Chrome innehöll första och sista av 200 provuppgifter i båda lägen. Öppna Uppföljning för att skriva ut.
- Jämför med andra projekt hämtar på begäran öppna bokningar via den befintliga projektlistan. Vid läsfel avbryts jämförelsen. Länkarna går till respektive projekt. Uppgifter från andra projekt förs inte över till rapport eller brev. Samma kopplade uppgift räknas inte som en extern krock med sig själv. Överlapp räknas per datum inklusive änddagarna, inga milstolpar eller klara kort. Personer matchas på e-post, annars id. Ändrad adress kan därför påverka träffar.
- Återblicken visar upp till 30 kortändringar på sju dygn. Servern beräknar ändringarna vid sparning, behåller högst 1 000 och filtrerar även vid läsning. Inga borttagna titlar eller namn lagras i historiken. Nuvarande titel används. Ingen äldre historik återskapas. Ett startdatum kunde hamna på gårdagen efter lokal midnatt. Härledd status vid 100 procent saknade klardatum och äldre klienter kunde radera utfallet. Röda prov före rättning.
- Uppgifter visar vilka följduppgifter som blir möjliga och vad som fortfarande blockerar övriga. Alt + pil upp eller ned i Egen ordning använder samma omordning som dragning och behåller fokus. Val av en ensam ansvarig tappade fokus när sökfältet doldes. Förslagslistan saknade namn. Båda felen reproducerade i Chrome.

### Kontakter

- Visa organisation finns på kontaktkort och i företagsvyn. Avdelning följer med CSV och vCard. Chef är en lokal relation mellan kontakter på samma företag. Kontrollen av cirklar sker i serverns skrivkö. Vid sammanslagning eller byte av företag kan en chef behöva väljas på nytt. En saknad chef visas i trädet. Ett gruppbyte ska fortfarande fungera om chefen hamnat i papperskorgen.
- Sök efter en avdelning i flerpersonsväljaren i Mail, Kalender eller Projekt. Hela avdelningen förutsätter minst två personer. Företag och arbetsytans konton hålls isär. Högst 50 personer per val, adresser som saknas redovisas i Mail. Samma adress kunde väljas två gånger när den först skrivits in manuellt. Kontrollen föll före rättning. Separat granskning av kontaktändringarna pekade på omkoppling vid sammanslagning som nästa förbättring.

### Skalet och tangentbordet

- Fokus till huvudinnehållet utan extra steg i bakåthistoriken. 31 dialoger får namn från rubriken. Tab ut stänger menyn. Efter Ny mapp och Escape hamnade fokus tidigare på sidans kropp. En första lösning fångade även pilar efter musklick i Rita. Felet upprepades vid separat körning. Återgång till menyrubriken gäller nu tangentbordsval och Skift + pilar lämnas till redigeraren.
- Meet visade omvänt öppetläge för bakgrunder och reaktioner. Nu finns namngivna knappgrupper med pilar, Home, End, Escape och fokus tillbaka. I Kalkylark initieras etiketten för datavalidering redan när sidan startar. Fördröjd modulhämtning i Flytta återskapade en synlig men overksam filknapp. Filvalet är nu inaktivt tills lyssnarna finns.
- Tillgänglighetsprovet i temakörningen mäter fokus i alla tio teman. Responsivitetstestet läser Chromes tillgänglighetsträd, går igenom 27 menyrubriker och provar dialogernas synliga kontroller med Tab, pilar och Escape. Radiogrupper har ett gemensamt tabbstopp. Dialoger öppnas även direkt för strukturprovet, så det täcker inte varje väg till dem eller alla dynamiska tillstånd. Fortsätt med skärmläsare, verklig zoom, pekskärm och tillfälliga paneler.
- Drive-felen var redan rättade i varv 1. MIME identifieras från innehållet, SVG finns inte längre bland typerna för direktvisning. Testerna kräver fortfarande bilaga. Svartvits färgprov och föräldrarnas filter var redan rättade och verifierades i båda lägen. Cache v55 och tretton nya poster i Nytt i ting. Källor och prioriteringar finns i [idélistan](ideer.md).

### Kontroller och leverans

- Chrome på demokopian 8297 med två flikar, bakåt, omladdning, långa namn, åäö och emoji, tomma sökträffar och projektjämförelse vid 1440 och 390 px i ting, Candy och Svartvit, ljust och mörkt. Två skapade demoprojekt togs bort efter provet. Apparnas isolerade tester täcker också stora filer, snabba klick, ångra och gör om samt samtidiga ändringar. Ingen fullständig korsning av varje kantfall och tema. Demoprocessen stoppad.
- Drives filmeny saknade pilar och End, låg kvar efter Tab ut och tappade fokus efter Byt namn. Sex röda kontroller vid 390 och 1440 px, sedan gröna. Rita 99/99 efter rättningen av menyraden. Drive 101/101, Projekt 146/146, Kontakter 58/58, startsidan 32/32, teman 875/875 och loggan 73/73. Ingen ändring av ordmärkets placering eller snitt.
- Vid belastning läste Uppgifter-provet listan redan när konfliktbeskedet kom, innan det efterföljande nätanropet var klart. Omprov 246/246. Provet väntar nu in båda resultaten inom samma tidsgräns. Mail fick ett enstaka avvikande kontrastvärde för Schemalagt i mörkt ting. Samma kontroll gick igenom vid separat körning utan ändring. Följ upp färgövergångarna på föräldraelement om det återkommer.
- Backlog default för ting avser huvudträdet. Åtta öppna uppgifter, inga pågående, minnen eller dokument. Varvets plan och beslut finns här och i idélistan. De öppna ägarfrågorna är oförändrade. Inget i de undantagna delarna av Skrivaren ändrat.
- Alla 21 webbläsarkommandon i package.json gick igenom inklusive Wasm. Efter omprov Mail 104/104, Uppgifter 246/246 även med båda villkoren, responsivitet 441/441 och Nytt 74/74. Slutlig npm test 740/740, inklusive de båda Drive-proven. Loggar och lokala bilder i var/design-kontroll/v22. Genererade ändringar i spårade testbilder återställda.
- Incheckat lokalt på design-lyft utan push. Ordinarie index är skrivskyddat även vid git reset. Kontrollera med `GIT_INDEX_FILE="$PWD/var/design-kontroll/v22/index" git status`. Ordinarie status kan visa omvända ändringar som är en följd av det gamla indexet. Kontrollera eventuella andra ändringar innan det synkas med `git reset HEAD -- .` när skrivskyddet har släppt.

## 2026-12-21 · Varv 21 · Meet, Kalender och Uppgifter

**Nästa trio är Projekt, Kontakter och startsidan/skalet/inloggningen.** Prova först importen via Flytta på mobil under last. Kontrollera om filvalet kan komma före att sidan registrerat lyssnaren. För Projekt, prova omplanering efter beroenden. För Kontakter, gå igenom dubbletter efter import. Bevara inloggningsbeteendet.

### Meet

- Första prioritet var att få obruten bild och rätta granskningens fynd. I en upprepad serie bakgrundsbyten i Chrome på 8297 passerade väntan på bredd, nästa avläsning visade 0 och strax därpå 1280 med samma ström-id. Motorn ritade fortfarande. Tidigare kunde knappen visa nytt läge medan WebRTC ännu bytte spår. Väntan kunde då godkänna den gamla bilden direkt, trots taket 15 sekunder. En ny MediaStream för samma spår nollställde sedan förhandsvisningen. Inga belägg för att alla tidigare fall berodde på svält i ritslingan.
- Nu behålls förhandsvisningen mellan effekter. Provet väntar på rätt spår och bild, kontrollerar även nya rutor hos motparten och kräver tillbaka exakt ursprungskameran. Lobbyn hade samma kapplöpning. Dess effektspår följer nu också avstängd kamera.
- Separat prov med fungerande kamera och en duk utan nya rutor. Vakthunden läser utgående video var 500 ms och återställer efter fyra sekunder utan framsteg med kameran på. Sista nedtrappningen gör samma sak. Både sändning och egen bild återställs. Knappen slocknar och statusraden varnar om att bilden visas utan effekt. Vid osäker mask syns i stället bara vald bakgrund eller helbildsoskärpa. Röda prov före ändring med röd testkamera, stannad duk, trög ritning och kamera 2 × 720. Maskhöjd högst 320.
- Nytt val Glöm rumsbilden. Oberoende granskning hittade även gammal mask vid kamerabyte och utebliven effekt efter skärmdelning. Båda reproducerades och rättades. Effekten förbereds före videosändning vid mötesstart.
- Insläpp gäller under deltagande. Vid strömavbrott får sista fliken 15 sekunders frist, uttryckligt avsked återkallar fristen även om det kommer senare. Gemensamma gränser per konto och rum under tio sekunder för 20 mediaändringar, 80 signalenheter om 8 KiB och 15 röster. Högst sex nya omröstningar per minut. Spara rum får bara ändra sanerat namn. Sju nya serverprov föll före rättning.
- Kvar att mäta på riktiga enheter är låst skärm, långvarig last, webbläsarens egen oskärpa, nya nätverksavbrott och stora möten. Vakthunden behöver en körbar händelseslinga och kan inte upptäcka alla nätfel. Ett besked vid kollision mellan klient-id kvarstår från granskningen.

### Övriga appar och svarshuvuden

- Kalender söker även deltagarnamn och adresser och normaliserar Unicode. Uppgifter kan spara filter för Kan påbörjas och Väntar på andra. Ändrad sortering avmarkerar egen vy och filtrerade rader kan inte dras om så att dolda rader förlorar sin ordning. Tre fel bekräftade före rättning.
- Webhook kräver HTTP-huvud. Byt äldre bryggor före uppdatering enligt README. Caddy-mallen filtrerar nyckeln och låter serverns Referrer-Policy gälla. Verifierad med caddy adapt, inte installerad. Även omdirigering och offlinefel får hänvisningsskydd. COOP och CORP same-origin. Trusted Types enbart i rapportläge eftersom befintliga redigerare använder strängar. Inga externa rapporter. Länkar normaliseras mot sidans bas och kalenderns svarsrutt kontrollerar id. Ingen ändring av skarp drift eller inloggning.
- De gamla Drive-felen var redan åtgärdade. MIME avgörs av innehållet och SVG identifieras men får inte visas direkt. Svartvits färgprov redan rättade och gröna i båda lägen. Nio poster i Nytt i ting, cache v54.

### Affärsplanen

- Behöll **26 av 51**. Bildstyckena vid 27 anger sex punkters luft både före och efter. Läsaren överförde avstånden till bilder bara i tabeller. Ett utökat DOCX-prov föll och gick sedan igenom med gemensam hantering. Men full jämförelse med var/v20/mat.mjs gav 52 sidor och 17 träffar, första avvikelse redan vid 22. Försöket är återtaget. Prova gemensam marginalberäkning för angränsande block, rubriker och bilder innan ändringen tas in. Kontrollera 22–24 och 27–29 mot PDF inklusive noternas höjd. Lokal patch med prov finns i var/design-kontroll/v21/bildluft.patch. Mät med originalskriptet, snabbprovet probe.mjs utan utskriftsläge tappar ordgränser.

### Kontroller och leverans

- Alla 21 webbläsarkommandon i package.json passerade, inklusive Wasm. Chrome med låtsaskameror på demokopian 8297 och separata testservrar. Meet 204/204 på demo och efter skärpt mobilkontroll 205/205 på egen testserver. Kalender 103/103, Uppgifter 231/231, Nytt 74/74, teman 637/637. Startsidan fick timeout vid vCard-val och passerade sedan 31/31 utan ändring. Orsaken ännu okänd.
- Skrivbord och 390 px, ljust och mörkt, bland annat ting, Candy och Svartvit. Provade bland annat tomma lägen, långa namn, emoji, tangentbord, två flikar, bakåt, omladdning, delning och större filer. Ingen fysisk telefon eller fullständig korsning av alla funktioner, teman och kantfall. Demoprocessen stoppad, testobjekt kan finnas kvar i demokopian.
- Första npm test gav 732/733. Vid 00.29 i Stockholm väntade Projekt-provet fortfarande gårdagens UTC-datum medan servern korrekt sparade lokalt klardatum. Rättade bara testets referensdatum. Samma strikta jämförelse i Stockholm och New York.
- Slutlig npm test **733/733** inklusive båda Drive-proven. Loggar, mätningar och separat index i var/design-kontroll/v21. Projektet ting i Backlog default hade åtta öppna uppgifter, inga pågående, minnen eller dokument. Varvets beslut och nästa steg finns i arbetskopians logg och idélista.
- Ordinarie index är skrivskyddat även vid git reset. Kontrollera med `GIT_INDEX_FILE="$PWD/var/design-kontroll/v21/index" git status`. När ordinarie index är skrivbart igen, kontrollera först andra eventuella ändringar och synka med `git reset HEAD -- .`. Inget under var är incheckat i varvet. Ingen push.

## 2026-12-20 · Varv 20 · Presentationer, Rita, Mail och Skrivaren

**Nästa trio är Meet, Kalender och Uppgifter.** Börja med flerpartssamtal när nätet bryts, återkommande möten över tidsomställning och samtidiga ändringar i uppgiftslistor. Ägarfrågorna ligger kvar. Vid nästa pass med Skrivaren, börja med 27–28.

Målet var att kunna fortsätta arbeta med importerade filer, brev och utskrifter i ting. Tre parallella appgenomgångar, en oberoende kontroll av Mail och Rita och gemensam slutkörning. Backlog default för ting hade åtta öppna uppgifter, inga pågående, minnen eller dokument. Varvets uppgifter, källor och prioriteringar finns i [idélistan](ideer.md). Bara designträdet. Inga ändrade ägarbeslut.

### Affärsplanen

- **11 → 26 av 51** med samma antal förekomster av varje bokstavsord per sida som i PDF. Fullträff på 5–26, 30, 46, 47 och 51. Behöll samtliga elva. Oförändrat mått från varv 19, utan ordning, siffror och skiljetecken. Detta mäter inte identisk grafik eller rätt belopp. Ägarens `node var/matsidor.mjs` gav 50 mellanrum och 51 sidor.
- Kör från roten med `TMPDIR="$PWD/var/v20/tmp" node var/v20/mat.mjs nyttprov`. Jämför privata var/v19/slutlig-rapport och var/v20/slut-rapport. Underlag, Chrome-bilder, mellanprov och skript ligger utanför Git. Varje rad i rapporten anger saknade och extra ord samt flyttade fraser.
- Vid 11–12 var de direktformaterade Tahoma-raderna för korta på höjden. PDF visade ungefär 15,25 punkter för 11 punkter med 115 % radavstånd. Korrigerad radfaktor och uppskattad bredd för ersättningssnittet. Detta rättade även 14 och 17–22. Exponenter ökade radhöjden vid 15–16. Listor fick för stor grundgrad och överflödig luft vid 23–24. Nu 24 träffar i mellanprovet ett.
- Vid 26 flyttades ett helt stycke med fotnot. Nu kan det delas om enda hänvisningen står sist. Noten följer sista delen. Delning ensam gav 23 träffar, flera senare sidor försköts. Arial närmare förlagans radmått (ca 14,5 punkter vid samma grad och avstånd) gav 26. Nya Chrome-kontroller för radmått, exponent, lista och not föll före rättning och passerade efter. Måtten är uppskattningar och kan skilja sig på andra datorer.
- Kvar i ordning. Sida 1 saknar jämförbar PDF-text. På 2–4 stämmer inte förteckningens rubriker och radmått. Vid 27–29 hamnar mer text före bytet än i förlagan runt två bilder, noter och en tabell. På 31–32 hamnar inledningen till en personpresentation för sent. Från 33 till 42 går text och tabellrader över allt tidigare, vid 43–45 går delar över senare. På 48–50 ryms några rader för mycket. För dessa återstår att isolera orsakerna. Ingen särskild regel för filen eller ett sidnummer har införts.

### Genomgång och funktioner

- Mail fick ämnesvillkor och stjärnor i regler, brevexport som eml och genvägar till import och mbox i zip. Import följer svarshuvuden även med ändrat ämne, tar med mottagare, kopia och bilagor. Avbruten uppladdning kunde lämna lösa bilagor. De flyttas till papperskorgen. En oberoende kontroll med elva bilagor visade att gränsen tio var osynlig. Nu varnar förhandsgranskningen. Signaturer, automatiska utkast, svar till alla och vidarebefordran med bilagor fanns och provades. Ovanliga MIME-varianter, full HTML och ofullständiga svarskedjor återstår. Ingen extern e-post.
- Presentationer fick stegvis objektanimering, övergången Svep utöver de tre befintliga och Visa urval i bildsorteraren. Utskrift med anteckningar kunde stanna på första sidan. Felet reproducerades och flersidig PDF verifierades i Chrome. Grupper läses tillbaka redigerbart via Drive. Lager, kopplingar och animeringar använder tillägg som andra program kan kasta. Avancerade diagram, SmartArt och externa tidslinjer är inte förlustfria. Dolda lager utelämnas i PPTX.
- Rita och Presentationer har tre nya mellanlager och hörnfästen. ODG fick rättade roterade linjer, kopplingar och bättre formatering. Verklig omsparning i Draw bevarade bland annat lager, lås, toning och koppling i provet. Draw kan välja annan fästpunkt på en romb. SVG tar bara med synliga objekt.
- Båda gamla Drive-proven gäller SVG. Servern identifierar filtypen men visar den inte direkt. Felet var redan rättat, inga ändrade testkrav. Svartvits färgprov redan rättade och verifierade i båda lägena.

### Kontroller

- Egen demo på port 8297 startad och stoppad. Chrome i 390 och 1280 px, ljust och mörkt, ting, Candy och Svartvit. Bland annat långa namn, åäö och emoji, dubbelklick, ångra/gör om, två flikar, bakåt, tangentbord och omladdning. Även separata testservrar för nya funktioner. Demoobjekt kan ligga kvar. Ingen fysisk telefon och ingen heltäckande kombination av varje funktion och kantfall.
- Alla 21 webbläsarkommandon gick igenom inklusive Wasm. Första gemensamma körningen av Mail gav ett kontrastfel på schemamärket i mörkt ting. Kunde inte bekräfta det i omprovet, samma kontrastkrav passerade. Bevaka vid temabyte. Slutresultat Mail 103/103 inklusive 5 MiB och elva bilagor i förhandsgranskning, Presentationer 132/132, Rita 99/99, Skrivaren 136/136, Nytt 74/74 och Meet 198/198 på första försöket. Se var/v20/svit tillsammans med var/v20/sluttest. Sist npm test 710/710 inklusive de båda MIME-proven. Cachen v52. Inga ändringar i skarpa data, ingen push eller driftsättning.
- Ordinarie index är skrivskyddat. Kontrollera med `GIT_INDEX_FILE="$PWD/var/v20/index" git status`. När ordinarie index är skrivbart igen, kontrollera först andra eventuella ändringar och synka med `git reset HEAD -- .`. Inget under var är incheckat i varvet.

## 2026-12-20 · Varv 19 · Drive, Skrivaren, Kalkylark samt Rita och Presentationer

**Nästa trio är Presentationer, Rita och Mail.** De två första fick ett extra pass i varv 19. Börja med extern omsparning av grupper och kopplingar samt stora bilagor i Mail. För Skrivaren är nästa avvikelse efter sidan 10 övergången 11–12. Även förteckningen behöver undersökas.

### Sidbyten och utskrift

- Mål för den som läser eller skriver ut en importerad affärsplan var samma innehåll per sida och fortsatt 51 sidor. Lokal mätning med ägarens DOCX och PDF. Kör från roten med `TMPDIR="$PWD/var/v19/tmp" node var/v19/mat.mjs nyttprov`. Skriptet importerar på separat testserver, fångar varje utskriftssektion i Chrome och kör mat.py med pdftotext, pdftoppm och Pillow. Bilder och rapporter är privata, inget i var är incheckat.
- Jämför `var/v19/fore-rapport` med `var/v19/slutlig-rapport`. Båda har 51 sidor. **2 → 11 sidor** med exakt samma uppsättning bokstavsord och antal förekomster oberoende av ordning och skiftläge. Före 5 och 51. Efter 5–10, 13, 25, 46, 47 och 51. Tal och skiljetecken ingår inte i ordmåttet. Separat kontroll av alfanumeriska ord på dessa elva gav bara skillnader i sidnummer och fotnotsnumrering. Försättsbladet gav enbart sidnummer i PDF-texten och räknas inte som en träff.
- Varje rad i rapporten visar även bildlikhet, sidstarter, unika femordsfraser som flyttat mellan sidor (ting → PDF) och ordskillnader. Bildmåttet är ett minus medelabsolut gråskillnad delad med summan av båda bildernas genomsnittliga svärta efter nedskalning och utjämning. Sida 6 gick från 0,677 till 0,731, sida 7 från 0,609 till 0,844. Ingen garanti för identisk placering. På sida 9 har texten i tabellkolumnerna olika läsordning. Inget anspråk på full visuell överensstämmelse.
- En rubrik drog med sig hela nästa stycke och föregående fotnot hindrade radbrytning inom stycket. Noterna kunde också byta ordning vid ny paginering. Nya Chrome-prov föll före och passerade efter rättning. Nu ryms rubrik och inledande rader tillsammans. Tillåt ensam rad styr skyddet för ett stycke.
- Bilder i tabellceller saknades i vyn och kunde försvinna vid redigering. Små grader fick för höga rader. Bildstyckets avstånd försvann vid importen, vilket visade sig avgörande vid 7–8. Provat före och efter. Vid ny DOCX-import används mindre extra luft runt tabeller och bilder och en uppskattad radfaktor 1,13 för enhetlig Arial med proportionellt avstånd över ett. Äldre dokument behåller sina tidigare layoutinställningar. Ändra inte originalet för att återskapa provet. Kontrollera gärna fler typsnitt, zoomnivåer, redigering av blandade bild- och textceller och noternas skärmplacering. I skärmvyn ligger noten under hela det redigerbara stycket, vid utskrift på rätt sida.

### Övriga appar

- Drive fick Namn Ö–A på hela listan, testat med 205 sökträffar och omladdning. De båda gamla MIME-proven passerar oförändrade. Felet före varv 1 var att SVG fick visas direkt. Filtypen känns fortfarande igen och servern skickar bilaga. Färgproven i Svartvit redan rättade och verifierade i ljust och mörkt.
- Kalkylark fick egna färgformler, intervall och egna villkor för dataverifiering, felbesked och målsökning. Namngivna områden fanns. Oberoende granskning fann att intern inklistring kunde ta bort regeln. Rättat även för specialinklistring och autofyll. Calc → ting → Calc omfattade två blad, namngivet område, villkor, verifiering och fem diagramtyper. Utseende, placering, avancerade typer och serier över flera blad är inte förlustfria. Ingen körning i Excel.
- Presentationer fick objektlista, kopplingar vid flytt och låsbart eller dolt underlag. Hjälplinjer vid flytt rättade. PPTX-export har grupper i flera nivåer, prov öppnat med Impress. Kopplingar blir linjer och återimport löser upp grupper.
- Rita fick val av fästpunkt samt SVG-import och ODG-export. Bilder i undergrupper följer med i SVG. Egna oförändrade exporter kan återställa redigeringsdata. Draw öppnade och sparade om prov med former, underlag och koppling. Testa fler externa filer, grupprotation, textformat och gradienter. Fler lager och fästpunkter redan under nyritning återstår. Inkscape jämfört via handbok. Se idélistan för källor och prioriteringar.

### Kontroll och överlämning

- Egen demo på 8297 stoppad. Provobjekt kan finnas kvar i demokopian. Chrome i 390 och 1280 px, ljust och mörkt, minst ting, Candy och Svartvit. Bland annat långt namn, 5 MB textfil, sökning, historik, åäö och emoji, två flikar, redigering, ångra/gör om, omladdning och tangentbord. Inte alla funktioner med varje kantfall i varje kombination. Ingen fysisk mobil.
- Alla 21 webbläsarkommandon i package.json gröna inklusive Wasm och Meet (198/198 på första försöket). Omprov efter senare ändringar i Skrivaren 132/132, Rita 90/90, Nytt 74/74. Sist npm test 703/703. Cachen v51. Ingen push eller driftsättning.
- Ordinarie index är skrivskyddat även vid git reset. Använd `GIT_INDEX_FILE="$PWD/var/v19/index" git status` för det synkade separata indexet. När ordinarie index är skrivbart igen, kontrollera först andra eventuella ändringar och synka med `git reset HEAD -- .`. Inga filer i var ingår i incheckningarna.

## 2026-12-20 · Varv 18 · Skrivaren, Projekt, startsidan, skalet och inloggningen

**Nästa trio är Drive, Skrivaren och Kalkylark.** Börja med stora filer och samtidig redigering i Drive, sidövergången 6–7 i Skrivaren och stora urval vid samtidiga strukturändringar i Kalkylark. Kontakter gick igenom i varv 17. Särskilda beställningen för varv 18 ersatte ordinarie tur.

### Mål och underlag

Få rätt sidantal för ett verkligt Word-dokument utan att tappa innehåll, göra projektens beroenden användbara i vardagen och göra det lättare att komma in och hitta rätt på telefon och med tangentbord. Krav var 51 sidor med ägarens skript, fungerande arbetsflöden i Chrome, bibehållen logga och gröna testsviter. Två separata genomföranden för Projekt och skalet, en oberoende granskning av bland annat utskriftskopian. Backlog default hade åtta öppna uppgifter, inga pågående, minnen eller dokument. Varvets prioriteringar och källor ligger i [idélistan](ideer.md). Endast designträdet.

### Skrivaren

- Före på 8871d3a gav `node var/matsidor.mjs` **53 sidor, 52 spacers**. Efter rättning och efter slutlig ändring av sluttabellen gav samma kommando **51 sidor, 50 spacers**. Skriptet läser från ting-docx. Kontrollerade med cmp att DOCX där är byte för byte identisk med den skrivskyddade filen i designträdet. Separat import av den lokala kopian och utskrift från Chrome gav 51 sidor enligt pdfinfo, inga tomma innehållssektioner, förteckning på 2–4 och samtliga 14 tabellrader på 51. Inga ändringar av underlaget.
- De två extra sidorna uppstod redan vid försättsbladet. Sida 1 innehöll bara tomrader, textrutan flyttade till sida 2 och adressen till sida 3 före förteckningen. De 40 tomma titelstyckena hade w:pPr/w:rPr/w:sz=24, alltså 12 pt. Titelstilens 28 pt gav 42,92 px i stället för 18,39 px per rad. Nu bevaras stycketecknets grad vid import, sparning och DOCX-export. Den används för tomma stycken. Chrome kunde lämna en falsk radbrytning efter sista raderade tecknet. Även det är rättat. Inga filnamnsregler, borttagna stycken eller ändrade sidmått.
- keepNext tillämpades redan i paginera via data-hall-ihop. En kedja flyttas om den ryms på nästa sida. Den var inte förklaringen till sidantalet. Nu finns **Håll ihop med nästa** i verktygsraden. Rubriker går också att frikoppla. Sidvillkor, tomrader och radering provades med syntetiska exempel. Före rättning föll både DOCX-provet och försättsbladsprovet i Chrome.
- Vid oberoende kontroll hade sida 51 fortfarande bara en tom rad, tidigare sida 53. Sluttabellen får nu följa med om bara tomma stycken skulle hamna på nästa sida och hela avslutningen ryms där. Kontrollen föll före rättningen och gick igenom efter. Sidantalet motsvarar förlagan, inte varje radbyte. Efter sidhuvudet börjar brödtexten likadant på sida 5 och 6. Sida 7 börjar längre in i texten och sida 50 har mindre text än i PDF. Prova fram cellernas grad, radavstånd och marginaler tillsammans. Enbart cellernas radavstånd i ett lokalt försök gav 52 sidor. Även exakta ankarpositioner och konturer återstår.
- Sex andra DOCX-filer mot LibreOffice Writer med npm run jamfor:dokument-visuell gav samma avrundade SSIM som i varv 17, snitt 0,9621 och lägst 0,9119. Äldre prov för sidbrytning har fortfarande två sidor mot Writers tre.

### Projekt

- Beroendepilar i schema, milstolpar och beläggning fanns. Belastning räknar överlappande öppna arbeten per person, inga timskattningar. Tavlan visar nu milstolpar och vilka öppna kort man väntar på även utanför filtret.
- Egna vyer sparar sökning, fas, status, Mina och schema eller tavla per projekt och konto i denna webbläsare. En uppgiftskoppling sparar bara id. Kortets dialog hämtar aktuell titel, förfallodatum och status från Uppgifter. Originalet öppnas i egen flik. Bortkoppling raderar inget och projektstatus är självständig. Äldre klienter kan fortsätta spara utan att länken tappas.
- Raderad fas lämnade en tom lista tills nästa omritning. Mina kunde bli tomt vid sent kontosvar. Båda har nya Chrome-prov. Fortsätt med fältvisa konflikter, återställbara lokala utkast och uppskattade timmar.

### Startsidan, skalet och inloggningen

- Veckan dolde allt efter 30 poster och kunde tyst sakna källor. Nu går hela veckan att visa och bortfall anges per källa. Fillistor har laddningsbesked, appar kan öppnas direkt, gemensamma moduler förladdas. Fokus på en genväg behålls när listan uppdateras.
- App-, konto- och temamenyer öppnas med piltangent och kan sökas med begynnelsebokstav. Namn på fråga och bekräftelse, kontroll av knappnamn i menyer, sökning, film och AI, samt Escape efter tidigare bekräftelse. Två förklaringar vid inloggning, oförändrat inloggningsbeteende. Svartvits färgprov var redan rättade och verifierades på nytt. Ingen ändring av loggan.
- Första innehållsmålning lokalt utan service worker i fyra navigeringar per omgång. Start 48–56 före och 40–72 ms efter, inloggning 56–92 före och 48–88 ms efter. Ingen säker tidsvinst. Inget sidspill. Nästa prov bör gälla långsam anslutning och riktig skärmläsare.

### Verifiering

- Chrome mot egen demo på 8297. Skrivaren och Projekt i tio teman × 390 och 1280 px × ljust och mörkt, inklusive omladdning. Inloggning, sökning och appväxlare i ting, 8-bit och Svartvit vid samma bredder och lägen. Övriga Chrome-prov omfattar bland annat tomlägen, långa namn, åäö och emoji, stora filer, flera flikar, versionskonflikter, tangentbord, historik, ångra och gör om. Inte varje funktion ihop med varje kantfall, dubbelklick och tema. Ingen fysisk telefon eller riktig skärmläsare.
- Alla 21 webbläsarkommandon i package.json gick igenom, inklusive Wasm med 20 MiB, mobil, omstart och offline. Efter sista ändringarna kördes Skrivaren och Nytt igen. Skrivaren 124/124, Projekt 141/141, start 31/31, auth 15/15, teman 637/637, logga 73/73, Nytt 74/74 och Drive 100/100. Sist npm test 693/693, inga överhopp. De två äldre Drive-proven är redan rättade sedan varv 1. SVG identifieras utifrån innehållet och levereras som bilaga vid direktöppning. Båda proven gick igenom utan ändring.
- Tolv poster på /nytt och skalcache v50. Egen demo stoppad, provdata kan finnas kvar i demokopian. Inga ändringar av delningsmodell, registreringspolicy, CardDAV, TURN eller modellfil i Meet. Ingen push eller driftsättning.
- Lokala provresultat och separat index i `var/design-kontroll/v18`. Mätverktyget var ospårat och har fått en egen ignoreringsregel. Inget under var/ är incheckat i varvet. Git blockerade index.lock och HEAD.lock i arbetsträdets skrivskyddade Git-katalog. Incheckningar med separat index och atomisk uppdatering av design-lyft. Kontrollera med `GIT_INDEX_FILE="$PWD/var/design-kontroll/v18/index" git status`. Ordinarie index visar gamla skillnader tills det går att skriva igen. Kontrollera eventuella nya ändringar innan `git reset HEAD -- .`.

## 2026-12-20 · Varv 17 · Kalender, Uppgifter, Skrivaren och Kontakter

**Nästa trio är Projekt, Kontakter och startsidan/skalet/inloggningen.** Prioritera samtidiga projektändringar, kontaktsammanslagning med två vCard-original och tangentbord i skalet. Meet stod på tur men var reserverat för ett parallellt arbete. Ta upp återanslutningen när den filgränsen är hävd.

### Mål och underlag

Få ett möte från inbjudan till svar, visa vad som behöver göras först, bevara kontaktkort och komma närmare Words sidindelning. Kraven var att kunna följa flödena i Chrome, läsa tillbaka sparade filer och undvika försämring för befintliga dokument. Separata deluppdrag för Skrivaren, Uppgifter och Kontakter, med en andra granskning av kalenderkoden. Backlog default hade åtta öppna uppgifter, inga pågående, minnen eller dokument. Prioritering och jämförelselänkar i [idélistan](ideer.md). Endast designträdet. Inga ändringar av inloggning, delning, CardDAV, TURN eller de reserverade Meet-filerna.

### Resultat och kvarstående arbete

- **Kalender.** Vanlig export saknade mötesfunktion. Separata REQUEST och REPLY går nu via filer med UID, SEQUENCE, ORGANIZER och ATTENDEE. Vidarebefordrade inbjudningar kan öppnas. Svar innehåller inte lokala anteckningar. Arrangören granskar avsändaren och väljer svaret aktivt. Okänd gäst eller fel version godtas inte. CANCEL kunde skapa en ny händelse och hoppas nu över. Ändringar och avbokningar av enstaka tillfällen fungerar redan lokalt. Automatiska utskick, uppdatering av tidigare importerade möten, svar per tillfälle och tidzonssäker export återstår. Fri/upptagen visar kända bokningar i ting för flera personer. Systemnotiser kräver öppen kalenderflik och tillstånd. En ny påminnelse inom en minut efter senaste läsningen kunde utebli. Reproducerad med fast klocka och simulerad notismottagare, nu uppdateras listan vid ändringar.
- **Uppgifter.** Beroenden per förekomst. Cirklar, för tidig avbockning och borttagning av en föregångare stoppas. Sökning missade delmoment och olika Unicode-former. Daterade uppgifter i kalendern och flera nivåer av underuppgifter fanns redan. Datum per delmoment och återkommande beroenden kvarstår.
- **Kontakter.** Grupputskick i Till med synliga adresser, högst 50, samlad dubblettvy och befintlig jämförelse och sammanslagning. Sökning på delord fanns. vCard tappade foto, okända fält och visningsnamn när N kom före FN. Texten BEGIN:VCARD mitt i ett fält kunde dela kortet. Oredigerade fält sparas nu och inbäddade rasterfoton visas. Ändrade fält normaliseras. Andra kortets extrafält följer ännu inte med vid sammanslagning.
- **Skrivaren.** Rektangulärt textomflöde kring ankrade textrutor, högerställda tabbstopp och utfyllnad per nivå i innehållsförteckningen. keepNext och widowControl läses och skrivs. Vanliga stycken kan delas radvis. Zoom påverkade marginalerna och manuella sidbyten räknades dubbelt i förteckningen. Tester med DOCX och utskriftskopia i Chrome. Exakta fria positioner och konturer, listor och radvis delning med noter eller aktivt omflöde återstår. Affärsplanen fanns inte tillgänglig i designträdet. Förändringen från 53 till 51 sidor är inte uppmätt. Jämförde samma sex DOCX-filer mot LibreOffice Writer före (a8f12be) och efter med npm run jamfor:dokument-visuell. Identiska resultat per fil, SSIM i snitt 0,9621 och lägst 0,9119. Sidbrytningsprovet har fortsatt två sidor mot Writers tre.
- **Drive och Presentationer.** Snabb omladdning vid ODP-öppning gav ett sidfel på ett tomt svar. Nu visas listan och ett besked. De äldre Drive-proven gäller SVG. Typen identifieras från innehållet men filen skickas som bilaga vid direktöppning sedan varv 1. Ingen ändring av de proven. Svartvits färgprov redan rättade och verifierade i båda lägen. Skalcache v48 och 14 poster på /nytt.

### Verifiering

- Chrome mot egen demo på 8297. Kalenderns inbjudan, svar och tidsförslag samt Skrivarens layoutprov i tio teman, ljust och mörkt, 390 och 1280 px. Uppgifter och Kontakter i ting, Candy och Svartvit vid samma bredder och lägen. Isolerade Chrome-prov omfattar bland annat samtidiga flikar, ångra, omladdning, historik, tangentbord, stora filer och nätfel. Ingen fullständig manuell genomgång av varje kombination av funktion och kantfall. Inga externa kalenderprogram öppnades. Libical läste båda mötesfilerna utan fel och godkände regelkontrollen. Ingen verklig e-post skickad och inga notiser verifierade på en fysisk telefon.
- Alla 21 webbläsarkommandon i package.json gröna efter omprov. Kalender 99/99, Uppgifter 217/217, Skrivaren 119/119, Kontakter 55/55, Drive 100/100, Presentationer 118/118, Nytt 74/74 och teman 564/564. Först kvotfel i temporära filer, därefter egen TMPDIR i designträdet. I Nytt väntar provet på färgövergången. I Wasm kunde testen börja innan Drive var färdig, nu inväntas tomvyn. Även 20 MiB, omstart, mobil och offline gick igenom. Sist npm test 675/675 inklusive båda äldre Drive-proven. Inga överhopp.
- Egen demo stoppad. Provdata kan finnas kvar i demokopian. Ingen push eller driftsättning. Ordinarie index är skrivskyddat även vid `git reset HEAD -- .`. Incheckningar med separat index och atomisk uppdatering av design-lyft. Kontrollera med `GIT_INDEX_FILE="$PWD/var/design-kontroll/v17/index" git status`. Kontrollera först eventuella nya ändringar och synka ordinarie index med `git reset HEAD -- .` när det är skrivbart igen. Lokala provresultat i `var/design-kontroll/v17`.

## 2026-12-20 · Varv 16 · Filimport och samtidiga strukturändringar

**Nästa trio är Meet, Kalender och Uppgifter.** Kontrollera först vilka filer som fortfarande ägs av parallella arbeten. Börja med återanslutning i Meet, samtidiga flyttar av återkommande händelser och offlineändringar i underuppgifter. Inga ändringar av TURN eller delningsmodell.

### Mål och avgränsning

Presentationer, Rita och Mail stod på tur. Kalkylark och Projekt tillkom. Målet var att användare ska kunna fortsätta redigera importerade filer och arbeta samtidigt även vid nätavbrott. Kontrollerna jämför innehåll före och efter export, provar filer sparade av LibreOffice och läser tillbaka den gemensamma versionen efter samtidiga ändringar. De största riskerna var förlorat mallarv och celladresser som byter betydelse. Tre deluppdrag för PPTX, OpenDocument och Kalkylark, med separat granskning av Kalkylark och Projekt. Backlog default för ting pekar på huvudträdet och hade åtta öppna uppgifter, inga pågående, minnen eller dokument. Varvets prioriteringar och källor ligger i [idélistan](ideer.md). Endast arbete i designträdet. Inga ändringar i de undantagna appfilerna, inloggningen eller skarpa data. Skalcache v46 och elva poster på /nytt.

### Resultat

- **Presentationer.** Egna PPTX-paket prövar arv från layout och bildbakgrund, överstyrning per nivå, teckenlistor, numrering, avstängda punkter, mjuka radbrytningar, avstånd före och efter stycken, radavstånd, versaler, kapitäler, krympning och bildmasker. Även nollmarginaler och procent med procenttecken. Vid export skrivs de effektiva värdena på objekten. Mallkopplingen blir därmed inte redigerbar som en gemensam mall. Ovanliga nummersystem visas med siffror och andra masknamn än de tio som ritas kan visas rektangulärt. Ingen tillgång till den verkliga investerarpresentationen i uppdraget.
- **Presentationer och Rita.** Öppna ODP och ODG direkt, i Drive eller genom import. Tidigare gav Drive en enda textruta per ODP-sida. Nu läses sidmått, många stilar, text, figurer, grupper och inbäddade rasterbilder som separata objekt. Bland annat sneda linjer, kurvor i Draw och talaranteckningar. Upprepad öppning från Drive återanvänder arbetskopian. Ritningen listas i Rita medan originalet ligger kvar i Drive. Begränsat stöd för ovanliga former, sammansatta banor, komplexa transformationer och inbäddade objekt. ODP-exporten är fortfarande förenklad. ODG-export ingick inte.
- **Mail.** Spara och återanvänd sökord, bilagefilter, datum och lässtatus i aktuell mapp. Lokalt per konto i webbläsaren, endast i minnet om identiteten saknas. Ett fördröjt svar kunde ersätta de senaste träffarna i bilageväljaren. Reproducerat före rättning. Nu ignoreras gamla svar och nätfel hanteras.
- **Kalkylark.** Identifiera blad även efter namnbyte. Spela om samtidiga rad- och kolumnändringar på kopior, flytta formler och jämför cellvärden mot gemensam bas. Köade kopior behåller basen. Testerna hittade fel vid referenser från nya blad, tappat svar efter lyckad infogning, byte av aktivt blad vid fjärrnamnbyte och borttagning trots ny cell under bekräftelsen. Alla fyra reproducerade och rättade. När samma position får två infogningar kommer serverns först. Vid överlappande borttagningar, olika cellvärden, otydligt bladursprung eller otillräcklig historik (64 steg per blad) förklaras konflikten och kopia erbjuds. En arkflik behöver vara öppen för att lösa köade versionskonflikter med formelmotorn. Annars väntar kön. Ångrahistoriken börjar om när hela boken ersätts.
- **Projekt.** Sammanför fasbyte och övriga ändringar på samma uppgift även under öppen dialog. Olika fasval visas tillsammans. Borttagna beroenden ger ett besked och utkastet finns kvar. Bekräftelse av fasradering avbryts om fasen eller medlemskapet ändrats under tiden. Prov före och efter rättning med uppgift som flyttas in under bekräftelsen. Andra motstridiga kortändringar kräver fortfarande manuell jämförelse. Hämta JSON-kopian innan fliken stängs.

### Verifiering

- Chrome mot egen demo på 8297. ODP och ODG sparade i Impress respektive Draw. I både Rita och Presentationer kontrollerades text, sned linje och laddad bild före och efter omladdning. Mail återläste sparad sökning efter dubbelklick och omladdning. 390 och 1280 px, ljust och mörkt, ting, Candy och Svartvit. Även långa titlar, åäö, emoji, tangentbord, ångra/gör om i titelfält och bakåt. Inte en fullständig provning av varje menyval och stor fil i varje kombination.
- Kalkylark i tre flikar med Hugo, Anna och Erik, 60 000 celler, avbrott, ångra, samtidiga infogningar och ändrad cell. Även stängd och återöppnad lokal kopia mot ändrad serverbok i de isolerade offlineproven på mobil och skrivbord. Projekt i tre flikar med mobil utan nät, namnbyte, fasbyte och avvikande tredje val. Oberoende granskning av Kalkylark provade också 800 par av radsekvenser, varav 622 sammanfördes och 178 gav konflikt.
- Alla 21 webbläsarkommandon i package.json gröna inklusive Wasm, logga och omprov. Bland annat Presentationer 118/118, Rita 85/85 efter kompletterat SVG-prov, Drive 99/99, Projekt 132/132, Mail 98/98, Kalkylark 104/104 plus import och tre flikar, Nytt 74/74 och teman 564/564. Svartvits färgprov redan rättade och verifierade i båda lägen. TING_TEST_LO=1 node --test tests/import/odf-grafik.test.mjs gav 6/6 med LibreOffice. Sist npm test 653/653, inga överhopp. Båda gamla Drive-proven gröna utan teständring. SVG identifierades rätt men tilläts tidigare vid direktvisning. Sedan varv 1 skickas SVG som bilaga.
- Demoprocessen stoppad, provdata finns kvar i demokopian. Ingen push eller driftsättning. Resultat, skärmbilder och separat Git-index i `var/design-kontroll/v16`. Ordinarie index är skrivskyddat även vid `git reset HEAD -- .`. Grenen uppdaterades atomiskt. Kontrollera med `GIT_INDEX_FILE="$PWD/var/design-kontroll/v16/index" git status`. Kontrollera först eventuella nya ändringar och synka ordinarie index med `git reset HEAD -- .` när det är skrivbart igen.

## 2026-12-20 · Varv 15 · Arbeta tillsammans samtidigt

**Nästa ordinarie trio är Presentationer, Rita och Mail.** Börja med två flikar som ändrar olika bilder, objekt och utkast. Kontrollera vilka filer parallella arbeten fortfarande äger. [Idélistan](ideer.md) innehåller också kvarvarande samarbetsfrågor för detta varv.

### Mål och avgränsning

Drive, Skrivaren och Kalkylark stod på tur. Projekt tillkom enligt uppdraget. Målet var att deltagare skulle kunna ändra olika celler och uppgifter utan att förlora data, se varandra och ångra egna steg. Tre avgränsade arbeten med Projekt, ODS och kommentarer/mikrofon samt gemensam integration och oberoende granskning av bland annat Kalkylark och Projekt. Backlog default hade inga minnen, dokument eller pågående uppgifter för ting. Profilen hör till huvudträdet. Varvets beslut och verifiering finns i denna logg i design-lyft.

Inga ändringar i undantagna filer eller toppradens HTML. Skrivaren fick ett filter genom den delade panelen. Inloggning, delningsmodell, registrering, CardDAV, TURN och formatet på befintliga data är oförändrade. Skalcache v43. Elva poster på /nytt.

### Resultat och rättningar

- **Kalkylark.** Nya värden, borttagningar och omräknade följdceller skickas normalt som cellbyten efter 350 ms paus. Servern kontrollerar versionen och cellerna i samma kö som helsparning och borttagning. Små ändringar går direkt över befintlig SSE. Fliken hämtar aktuell bok vid versionshopp och försöker foga ihop oberoende ändringar efter 409. Vid krock visas bland annat celladressen när den kan identifieras och valet att spara en kopia. Markeringar är tillfälliga och visar personfärg och namn. Ny anslutning får aktuell version och markeringar. En gammal anslutnings stängning får inte koppla bort en ny.
- **Historik.** Förr laddades sidan om eller historiken tömdes. Nu uppdateras även äldre ögonblicksbilder med andras celler. Rött följt av grönt för ångra efter inklistring och ändrad stil, olika fältordning efter sparat trådsvar och formelns omräknade värde. Chrome reproducerade att Enter i en orörd cell kunde skriva tillbaka gammal text. Oförändrad inmatning sparas inte längre. Andra celler kan uppdateras även under ett utkast. Mobilens initialer låg över sökknappen. Kontrollen av utrymmet passerar efter ändringen.
- **Projekt.** Vid 409 jämför klienten den bekräftade planen med egna ändringar och tillämpar dem per id på senaste serverplanen. Datum och status i samma uppgift hålls ihop. Konflikter ger förklaring och JSON-kopia. Uppgiftsdialogerna syns med initialer på tavla och i listan. Ångra och Gör om omfattar 50 egna plansteg per flik. Rättat bland annat missad ändring vid återanslutning, falsk krock vid ändrad fältordning, gränsen för kommentarer, föråldrad dialog och kvarvarande klardatum efter kortflytt.
- **Kalkylark och Projekt.** Trådar, omnämnanden, filter och märken är nu inkopplade. Filterbyten bevarar svar och en borttagen tråd lämnar oskickat svar i kommentarsfältet. **Skrivaren** och övriga appar med panelen har Mina inlägg. Skrivaren använder ännu fristående kommentarer. **Drive** kan kopiera en intern länk till en mapp, ett dokument, en presentation eller ett ark utan att ändra behörigheter.
- **ODS.** Direktimport av blad, värden och enkla lokala formler. Testat även efter omsparning i LibreOffice, med 12 gånger 2 som gav 24 och summa 27. Felaktig fil visade tidigare inget fel på startvyn och bladflikar skymdes vid 390 px. Långa mellanrum och textgränsen 32 767 provade före och efter rättning. Datum och tid blir text. Övriga formler behöver ett sparat resultat. Stilar och diagram följer inte med.
- **AI-panelen.** Om inspelarens stopp kastar frigörs mikrofonens spår och användaren får besked. Simulerat fel i Chrome gav 72/73 före och 73/73 efter.

### Verifiering

- Chrome på demokopian 8297. Tre separata demokonton Hugo, Anna och Erik med tjänstearbetare tillåten, 60 000 fyllda celler i 20 kolumner plus tre nya celler. 1280 px ting ljust, 390 px Svartvit mörkt och sen anslutning i Candy mörkt. I sista demokörningen tog skapande, öppning av två flikar och synlig områdesmarkering 1 963 ms. Två samtidiga inmatningar till synliga värden hos båda tog 1 527 ms. Tredje flikens start inklusive kontroll av ångra och gör om tog 2 481 ms. Under 2 011 ms avbrott i tredje fliken ändrade alla tre olika celler. Efter 842 ms online visade alla rätt värden. Läst tillbaka 60 003 celler och 44, 55, 33 i A1–C1. Elva observerade PUT-kroppar inklusive omförsök var 67–71 byte. Det måttet utesluter svar, huvuden och övrig trafik. Ett 409-svar kan innehålla hela arket. Enstaka mätning på lokal server, ingen kapacitetsgaranti.
- Separat seedad Projekt-demo med tre personer. Två samtidiga kortdrag syntes hos båda efter 943 ms. Sen deltagare såg planen. Efter 1,2 s nätavbrott och en samtidig flytt i annan flik innehöll version 5 alla fyra flyttar. Även samtidig tangentbordsflytt i schemat och kort på tavlan mot 8297. Kontrollerat markeringar i båda apparna och ODS-import i alla tio teman, båda lägen, 390 och 1280 px. Drive och Skrivaren i tolv kombinationer per app med bland annat tom sökning, bakåt, tangentbord, långt namn med åäö och emoji, dubbelklick, 5 MB textfil, kommentarutkast, två flikar, ångra, gör om och avbruten omladdning.
- Alla 20 webbläsarkommandon i package.json gröna inklusive Wasm. Bland annat Kalkylark 104/104 plus ODS och trefliksprovet, Projekt 129/129, Drive 95/95, Skrivaren 99/99, separat kommentarprov 29/29, Nytt 74/74 och teman 564/564. Omprov efter de sista ändringarna i Kalkylark och Nytt. Sist npm test 631/631, noll överhoppade. Båda gamla Drive-proven kontrollerade oförändrade. MIME avgörs av innehållet och SVG är borttagen från listan för direktvisning sedan varv 1. Förhandsvisning som bild fungerar. Svartvits färgprov redan rättade och verifierade i ljust och mörkt läge.

### Återstår

Ingen fullständig manuell genomgång av varje kommando i alla kombinationer. Prova långa avbrott, mycket många deltagare och en köad lokal kopia som ska samsas med nya serverändringar. Arbeta utan nät använder fortfarande hela kopior och egen konfliktkö. Vid normalt nätavbrott behöver fliken hållas öppen tills sparningen bekräftats. Struktur, nya gemensamma format och kommentarändringar kan kräva helsparning, starta om cellhistoriken eller ge konflikt. Servern skriver fortfarande hela JSON-filen på disk. Projekt skickar hela planen. Titlar och kommentarer ingår inte i planens ångra. Två personer med samma visningsnamn går inte att särskilja i filtret Mina inlägg.

Egen demo på 8297 stoppad. Provobjekt kan finnas kvar i demokopian. Ingen push eller driftsättning. Resultat, lokala skärmbilder och separat index i `var/design-kontroll/v15`. Ordinarie index är skrivskyddat även vid `git reset HEAD -- .`. Incheckningarna gjordes med separat index och atomisk uppdatering av design-lyft. Kontrollera med `GIT_INDEX_FILE="$PWD/var/design-kontroll/v15/index" git status`. När ordinarie index är skrivbart igen, kontrollera först andra eventuella ändringar och synka med `git reset HEAD -- .`.

## 2026-12-20 · Varv 14 · Ta med kontoret och arbeta utan nät

**Nästa trio är Drive, Skrivaren och Kalkylark.** Börja med stora flyttar, bilder och formatering samt lokala kopior vid platsbrist. Se [idélistan](ideer.md). Backlog-profilen ting pekade på huvudträdet och saknade minnesposter och dokument. Plan, beslut och resultat för design-lyft finns här.

### Vad som ändrats

Projekt, Kontakter och startsidan stod på tur. Målet var att kontorets medlemmar ska kunna byta tjänst och fortsätta redigera vid avbrott. Tre parallella arbeten med gemensam integration och korsgranskning. Konton, delningsmodell, registrering, CardDAV och TURN är oförändrade. Inga ändringar i de undantagna webbmodulerna. Tio poster på /nytt. Skalcache v41.

- **Startsidan** länkar till /flytta. En app i taget eller hela kontoret med Innehåll.md. Drives kö och arbetstråd bygger zip. Läs [export och återläsning](../export.md) om ODT/DOCX, ODS/XLSX, ODP/PPTX, SVG, vCard, ICS, mbox och JSON. En administratör får också original för återläsning med `node scripts/aterlas-kontor.mjs ting-alla.zip var/aterlast` till en ny katalog. Återläsning sker avsiktligt utanför webbappen. Det undviker att ett uppladdat arkiv kan ersätta en levande arbetsyta.
- **Import** av uppackade mappar och enstaka filer. Granskningen är skrivfri. Servern jämför innehåll och dubblettbeslut igen innan den sparar. Originalbrev med bilagor och kontorspaket finns i Drive. Mail visar läskopior med datum, avsändare och ämne. Prover med egna exempel enligt formatbeskrivningar, inga verkliga kontoarkiv från externa leverantörer.
- **Projekt** hämtar öppet projekt med beroenden, baslinje och kommentarer som JSON. **Kontakter** hämtar markerade rader som CSV med samma fältskydd som projektets CSV. Efter gruppbyte förblev Markera alla avstängd. Vid läsfel gick det att behandla dolda rader från förra urvalet. Båda felen reproducerades och rättades.
- **Skrivaren, Kalkylark, Uppgifter och Kalender** kan förberedas via Arbeta utan nät på egen enhet. Öppna först önskade filer och vyer med nät. Startsidan erbjuder genvägar till lokala kopior vid avbrott. Kontoavgränsad kö med versionskontroll. Dokument och ark kan räddas via den vanliga konfliktknappen. Vid andra krockar kan lokal JSON hämtas och ändringarna behöver föras in för hand. Se [README](../../README.md).

### Granskning och kontroll

- Rött följt av grönt för bland annat kalenderlistan, osynliga Drive-filer, namn som kolliderar efter förkortning, läsbar brevtext, stora och borttagna bilagor, oönskad Drive-synkning vid granskning och radstatus vid delvis genomförd import. Första Wasm-provet föll när den lokala startsidan bytte ut ingressen och webbappen försökte visa länken som då saknades. Länken aktiveras nu bara i webbvarianten. Hela Wasm-omprovet grönt.
- Chrome med egen demo på 8297. Skrivbord 1280 och mobil 390, ljust och mörkt i ting, Candy och Svartvit med bland annat sökning, långa namn, åäö, emoji, tangentbord, bakåt och omladdning. Projekt-JSON, kontakt-CSV, apphämtning och granskning provade i alla tio teman i båda lägen och bredder. Ett första försök på skrivbord fick timeout efter de 20 mobilfallen. Omprov av samtliga 20 skrivbordsfall grönt.
- Slutlig hämtning av elva appar och hela demokontoret via Chrome. Återläst i tom katalog. 347 JSON- och binärfiler lika, 15 mötesrum lika i alla offentliga fält. Nio listanrop mot återläst server gav 200. Tidigare körning på annan demostart hade 348 respektive 14. Konton, möteschattar, omröstningar, delningslänkar, kanalnycklar och genererade index är avsiktligt undantagna. Separat enhetstest med seedad demo plus alla inbyggda filtyper. LibreOffice öppnade ODT, ODP och ODS och räknade 12 gånger 2 till 24.
- Frånkopplad Chrome på skrivbord och 390 px i mörkt Svartvit. Köade dokumenttext, cellvärde, titlar, uppgift och händelse. Stängde fliken, öppnade från startsidan utan nät och kontrollerade serverresultatet efter återanslutning. Ändrade samma uppgift efter nytt avbrott utan dubblett. Samtidig ändring i Skrivaren gav två bevarade versioner. Skriptet ingår i e2e:funktioner.
- Alla 20 webbläsarskript gröna inklusive omprov. Mail fick timeout vid omladdning under parallell körning, sedan 95/95 enskilt. Projekt 119/119, Kontakter 53/53, Start 18/18, Nytt 74/74, teman 564/564 inklusive färgproven i Svartvit. Sist npm test 593/593, inget överhoppat. Båda äldre Drive-proven gröna. SVG identifieras av innehållet och levereras som bilaga vid direktöppning sedan varv 1. Ingen ändring av de proven.

### Återstår

Ingen garanti för helt förlustfri flytt av en installation. Arkivet är en innehållskopia utan gemensam låsning under samtidig redigering. Användar-id:n behöver motsvarande konton i mottagande miljö. Utbytesformaten förenklar särskilt ODF och SVG. Importen har 32 MiB per omgång, 500 filer och 2 000 poster. Exporten har normalt 256 MiB arbetsdata. Större kontor behöver uppdelning. Ingen automatisk ångra för ett helt importparti.

Lokalt arbete kräver lagringsutrymme och en öppen flik vid synkning. Nya dokument och ark, serier, Meet och borttagning kräver nät. Återstår att prova full enhetslagring, utgången session med kö, verkliga arkiv från flera leverantörer och långvarig samtidig redigering. Inte varje befintligt kommando eller varje kombination av kantfall i alla teman har gåtts igenom manuellt i demokopian.

Egen demo stoppad. Ingen driftsättning eller push. Loggar och separat index i `var/design-kontroll/v14`. Ordinarie Git-index är monterat skrivskyddat. Även `git reset HEAD -- .` nekades vid index.lock. Kontrollera med `GIT_INDEX_FILE="$PWD/var/design-kontroll/v14/index" git status`. När ordinarie index är skrivbart igen, kontrollera först om andra ändringar tillkommit och synka sedan indexet med `git reset HEAD -- .`.

## 2026-12-20 · Varv 13 · Hitta saker

**Nästa ordinarie trio är Projekt, Kontakter och startsidan/skalet/inloggningen.** Börja med fler träffar per app, prov av stora blandade arbetsytor och snabb sökning i kontaktens aktivitet. Se [idélistan](ideer.md). Backlog-profilen pekar på huvudträdet. Varvets plan och resultat ligger här i design-lyft.

### Vad som ändrats

Målet var att en inloggad användare ska hitta innehåll, komma direkt till träffen och kunna jämföra data i Kalkylark. De tre uttryckliga uppdragen kombinerades med den ordinarie trion Meet, Kalender och Uppgifter. Arbetet gick parallellt med en separat granskning. Inloggning och delning är oförändrade. Inga ändringar i de undantagna webbmodulerna. Tio poster på /nytt och skalcache v39.

- **Mail** skriver nu även till ett lokalt SQLite-index med FTS5 och trigram. JSON är fortfarande originalformatet. Se README om Node 24, åtkomst och återuppbyggnad. Fritext, filter, trådordning och sidgräns avgörs i indexet. Utdrag hämtas ur sidans sista brev per tråd. Provet med två rader läste först tolv filer och läser nu två. Vid parallella anrop från två kontor i samma process kunde en databas stängas för tidigt. Även bytet av aktivt index går nu genom kön. Prov med extern leverans under första bygget, redigering, omstart, radering, HTML och sammansatta Unicode-tecken.
- **Sök i ting** går via inloggat API per app. Serverns gemensamma sökindex byggs per källa vid första frågan. Sparande och borttagning markerar berörda poster så att de läses om före nästa svar. Mail använder sin beständiga databas och Drive sitt befintliga register. Övriga källor har ett omvänt index med treteckensföljder i minnet. Sökningen bevarar å, ä och ö, normaliserar Unicode och versaler samt tar bort några vanliga svenska ändelser. Det ger också delordsträffar. Flera ord måste finnas i samma objekt. Utdraget markerar första sökordet. Tidsfiltret gäller ändringstid eller brevets datum.
- Sökbara fält omfattar dokumenttext, tabeller, cellvärden, formler, bildtexter i presentationer, talaranteckningar, ritningstext, kommentarer, brevtext, uppgiftsanteckningar, projekt och deras uppgifter samt kontaktanteckningar. Navigation till bland annat cell, bild, kommentar, projektuppgift, kalenderhändelse och brev. Presentationer använder befintligt stöd i sessionStorage. Skrivaren markerar träffar inom en textnod. Vid delat ord över formateringsgräns kan hoppet utebli även om indexet hittar ordet.
- Bara gemensamma fält för inloggade. Kontroll av utloggad sökning, historik, kontofält, papperskorg och radering med varmt index. Granskningen fann att arkiverade uppgifter dök upp och att sammanhängande siffror inte hittade telefonnummer med mellanslag. Båda proven gick från rött till grönt. Vid ny delningsmodell behöver urvalet omprövas. Lokal Wasm behåller sin tidigare sökning.
- **Kalkylark** hade en enkel sammanställning, visst stöd för områdesnamn i formler och tre diagramtyper. Ny pivot med ett radfält, ett kolumnfält, summa, antal, medel, min eller max och totaler från källraderna. Data → Pivottabell på resultatbladet uppdaterar manuellt och ersätter bladet med varning och ångra. Även dolda rader ingår. Högst 500 kolumngrupper och 100 000 resultatrutor. Pivotinställningarna finns i ting, ännu inte i XLSX. Områdesnamn tål olika skiftläge, följer rad- och kolumnändringar och går att ta bort eller hoppa till via namnrutan. Diagram har fått yta, ring, byte av typ och upp till åtta namngivna serier ur markeringen. Cirkel och ring visar positiva tal från första serien. Dialogen begränsas till 5 000 rader och 100 kolumner. För stora äldre diagram visas besked. Bladskydd och gränsen 50 diagram kontrolleras nu direkt.
- **Meet** söker efter rumsnamn bland de 20 senaste i lobbyn. **Kalender** öppnar vald händelse från en sökträff och ger ett återställt utkast företräde. **Uppgifter** hittar ord i underuppgifter på alla nivåer.

### Mätningar

Node 24.22.3, isolerade syntetiska arbetsytor, tid i serverfunktionerna utan nätverk eller rendering. Kör `node scripts/prestanda-mail.mjs` och `node scripts/prestanda-sok.mjs`. En mätserie, tiderna varierar med maskinlast.

| Mail, 20 000 trådar med ett HTML-brev om 2 080 tecken vardera | ms | Lästa original |
| --- | ---: | ---: |
| Första indexbygget och första sidan | 6 791,9 | 20 050 |
| Ny process, befintligt index, varm diskcache | 457,2 | 50 |
| Andra sidan | 28,3 | 50 |
| höStens Åmål, 20 000 träffar | 89,5 | 50 |
| Andra söksidan | 88,7 | 50 |
| färdplan, 20 träffar | 4,2 | 20 |
| apelsin, ingen träff | 0,9 | 0 |

Index 132 038 656 byte. Kallstart jämför metadata för alla filer. Den läser bara ändrade original och sidans brev när indexet finns. Ett eller två tecken kräver genomgång av indextexten. Första migreringen kräver läsning av hela brevlådan. Kontaktens aktivitetsvy kan fortfarande läsa alla brev.

**Gemensamt index med 10 000 uppgifter** och cirka 500 tecken anteckning per post. Första sökning inklusive indexering 1 090,2 ms. Hundra olika sökningar med unik träff gav median 0,032 ms och p95 0,061 ms. Vanligt ord i alla poster 7,34 ms. Ändrad post 0,65 ms inklusive omläsning, gamla ordet borta. Mät även stora blandade dokument och minnesåtgång nästa gång. Indexet utanför Mail förutsätter en skrivande serverprocess. Starta om vid extern återläsning.

### Verifiering och kvarstående arbete

- 20/20 webbläsarskript gröna, även Wasm och responsivitet. Bland annat Kalkylark 104/104, Mail 95/95, Meet 184/184, Kalender 93/93, Uppgifter 195/195, Nytt 74/74 och teman 564/564. Temaprovet följer nu även innehållsträffar i Chrome vid 390 och 1280 px. Svartvits färgprov redan rättade och verifierade i båda lägen. Sist `npm test` 581/581, inga överhopp. Båda tidigare Drive-proven gröna. SVG identifieras av innehållet och laddas ned vid direktöppning sedan varv 1.
- Demo 8297 med inloggning. `node scripts/prova-hitta.mjs` med TING_DEMOLOSEN i miljön gav 72/72 sökprov i ting, 8-bit och Svartvit, ljust och mörkt, 390 och 1280 px. Meet kördes också mot demot med simulerade medier, 184/184. Meet-provet skapar provrum och dokument. Kalkylark 36 dialogprov i demot samt sparad pivot med total 60, egna provark borttagna. Egen demoprocess stoppad.
- De isolerade sviterna täcker bland annat tangentbord, två flikar, omladdning, bakåt, dubbelklick, ångra och stora filer. Alla funktioner och kantfall har inte spelats igenom i varje kombination mot demot. Ingen fysisk telefon eller skärmläsare. Fortsätt med detta och med gränsen tio synliga träffar per app. Uppladdade Drive-filer söks på namn, ingen OCR.
- Körloggar och separat Git-index i `var/design-kontroll/v13`. Ordinarie index och HEAD.lock är skrivskyddade, även för `git reset HEAD -- .`. Kontrollera med `GIT_INDEX_FILE="$PWD/var/design-kontroll/v13/index" git status`. När det ordinarie indexet är skrivbart igen, kontrollera att ingen har lagt till egna ändringar och synka det med `git reset HEAD -- .`. Ingen push eller driftsättning.

## 2026-12-20 · Varv 12 · Drive, Mail, Uppgifter, Kontakter och tillgänglighet

**Nästa varv** enligt ordinarie tur efter Presentationer, Rita och Mail är Meet, Kalender och Uppgifter. Stäm av det parallella arbetet med Presentationer och Rita. Börja med att prova dialoger och redigeringsflöden hela vägen med tangentbord och skärmläsare. Se [idélistan](ideer.md). Backlog-profilen pekar på huvudträdet, därför är denna logg och listan underlag för nästa agent.

### Omfattning och stora listor

Varvets fyra uttryckliga uppdrag styrde funktionerna. Presentationer och Rita ingick i tillgänglighetsproven. Ingen ändring i de undantagna appfilerna, inloggningen, delningsmodellen, registreringspolicyn, CardDAV eller TURN. Arbetet gjordes i design-lyft, med separata provservrar och den inloggade demokopian på 8297. Ingen produktionsleverans.

Kör `node scripts/prestanda-listor.mjs 2`. Isolerad server, 20 000 små filer i en mapp, 20 000 brev i lika många trådar. Chrome 1280 × 800 i ny kontext per vy. Tid till bildrutan efter att första raden fått mått. Kall avser första öppning i processen, varm en senare öppning. Byte gäller okomprimerat listsvar. Andra sidan mättes från Node inklusive JSON-tolkning med varm server och offset i Mail.

| Vy | Kall / varm (ms) | Byte | Rader | Andra sidan (ms) |
| --- | ---: | ---: | ---: | ---: |
| Drive lista | 1 383 / 165 | 41 020 | 100 | 39,4 |
| Drive rutnät | – / 145 och 168 | 41 020 | 100 | samma API |
| Mail | 991 / 160 | 37 613 | 50 | 8,7 |

Rullningens 95:e percentil låg på 16,7–16,8 ms. En tidigare mätning under parallell testlast gav 2 072 ms och 41 032 byte i Drive samt 2 445 ms i Mail vid första öppningen. Resultaten visar stor variation vid kallstart. Varv 11 använde mindre provmängder.

- **Drive** sorterar på servern med id som sista skiljetecken och skickar begärd sida. Sökningen stannade vid 200. Nytt prov fick först 200 i stället för 100 och når nu även fil 205. Chrome skapar riktiga filer och provar pilar, flerval, rutnät, sista sidan och namnbyte som lämnar sökningen. En sådan fil kunde annars ligga kvar osynligt i massvalet. Markera alla begär en separat kompakt lista över id, förälder och version. Vanlig bläddring läser från metadata i minnet och sorterar om vid varje fråga. Samtidiga ändringar kan flytta sidgränsen. Äldre filväljare och papperskorgen använder fortfarande egna osidade svar.
- **Mail** bygger ett index över brevhuvuden vid första läsningen i processen. Vid bläddring läses bara sidans brev för utdrag. Datum och tråd-id ersätter löpnummer i klienten. En radering mellan anrop kunde ge en lucka. Prov med lika datum, borttagning och nytt brev, J/K över sidgränsen, Enter, stjärna, läst, oläst och sökning. Sena filsignaler kunde orsaka fem läsförsök för tre rader. Nu kontrolleras att en borttagen fil verkligen har återkommit innan den läses. Sidproven gröna 20 gånger i följd. Kallstart, ny sökning i brödtext och drift utan filbevakning kan kräva genomgång av hela brevlådan. Kontaktens aktivitetsvy kan också läsa hela brevlådan.
- **Uppgifter** lagrar ett träd i den befintliga uppgiftsfilen. Varje delmoment har eget id och foralderId. Högst 50 noder, ingen tyst trunkering. Vikning, avbockning uppåt och nedåt, omflyttning av barn vid borttagning, nya id för upprepade träd och avvisning av cirklar eller saknade föräldrar. Äldre rader får null vid läsning och skrivs först vid sparning. `node scripts/prova-uppgifter-migrering.mjs` provade fyra kopierade demouppgifter med tom lista och fyra med tillagda äldre rader. Alla fält bevarades efter sparning och borttagning av nya föräldrafält med hänsyn till version, ändringstid samt standardvärden för etiketter och tid. Omvänd kontroll gäller tidigare platta listor. Äldre kod kan förlora nya relationer om den sparar trädet. Ta kopia före återgång. Barn har ännu inte egna datum eller ansvariga.
- **Kontakter** kan sparas och importeras med enbart namn. Kalender kan välja en telefonkontakt. Mail förklarar varför Till och Kopia behöver en adress, även servern kontrollerar detta. Användarprofilens krav kvarstår. Upprepad import utan adress kan ge dubbletter. En provkontakt finns kvar i demokopian. Chrome mot 8297 gav 120/120 delprov i Kontakter, Kalender och Mail vid 390 och 1280 px i tio teman och båda lägen.

### Tillgänglighet per app

Kör `node scripts/prova-tillganglighet.mjs` mot 8297 med demots lösenord i miljövariabeln TING_DEMOLOSEN. Kör också med `--redigera` och `--tangenter`. Alla elva ingångar och fem öppna arbetsytor mättes med reducerad rörelse, 1280 × 800, 640 × 400 och 390 × 800 i tio teman, ljust och mörkt. 640 × 400 simulerar utrymmet vid 200 % zoom. Det är inte ett prov med webbläsarens zoomreglage. Antal nedan gäller kontrollerade textförekomster, inklusive upprepningar. Kontrastgräns 4,5 eller 3 för stor text. Ogenomskinliga RGB-ytor med direkt text, utan logotyp, genomskinliga färglager, bakgrundsbilder eller ritad grafik. CSS-övergångar behövde avslutas före avläsning för att inte blanda två teman.

Dessutom provades sidspill, namn för vanliga kontroller i Chromes tillgänglighetsträd och 15 tabbsteg per bredd med kontroll av kontur eller skugga. Tabbstegen är ett urval i grundtemat. Knappar i Drive, Mail och Uppgifter samt datumfält i Kalender saknade ibland båda fokusmarkeringarna. Gemensam kontur tillagd. Ingen kvarvarande avvikelse i det uppmätta urvalet. Ingångarna mättes om efter rättning, arbetsytorna mättes före den sista förstärkningen av fokus. Tab och Enter utan mus öppnade de fem arbetsytorna och ytterligare tolv prov gjordes i 390 och 1280 px.

| App | Textprov ingång / arbetsyta | Övrigt faktiskt provat | Avgränsning |
| --- | ---: | --- | --- |
| Drive | 22 540 | Ny, pilbyte, Ctrl+A, fel vid namnbyte kopplat till fält | Alla radmenyer ej genomgångna utan mus |
| Skrivaren | 4 300 / 1 170 | Öppna dokument, samtidiga ändringar i två flikar | Dokumentets egen läsordning ej granskad |
| Kalkylark | 5 060 / 2 966 | Öppna ark, befintliga cell- och dialogprov | Rutnätets uppläsning ej provad |
| Presentationer | 4 180 / 1 740 | Öppna presentation | Bildinnehåll och talarvy ej fullständigt granskade |
| Rita | 2 380 / 1 440 | Öppna ritning | Tangentbord för alla ritverktyg återstår |
| Mail | 4 900 | Skriv, mottagarfel, J och K | Hela flödet med bilaga ej provat utan mus |
| Meet | 1 660 | Tom möteskod gav inget svar. Nu besked och fokus på kodfältet | Kontrast på rörlig video ej mätt |
| Kalender | 3 120 | Skapa, felaktigt slutdatum får fokus och beskrivning | Kontrollen för sluttid även läst i kod |
| Uppgifter | 1 566 | Ny uppgift, vikning med Enter, avbockning med mellanslag | Fullständig uppläsning av trädet återstår |
| Projekt | 1 300 / 3 640 | Öppna projekt, för lång uppgift ger fokus och besked vid slutdatum | Färgkontrast i alla schemastaplar ej mätt |
| Kontakter | 4 760 | Ny kontakt, dubblettadress får fokus och beskrivning | Alla steg i importdialogen ej provade utan mus |

Detta är en delgranskning mot WCAG 2.2 AA. Gemensamma regler för minskad rörelse och tvingade färger lästes i CSS. Appspecifika animationer, alla roller och felvägar, fokus som skyms av fasta paneler, verklig zoom, skärmläsare och fullständig tangentbordsanvändning i varje huvudflöde återstår. Kantfall som långa namn, åäö och emoji, dubbelklick, tomma lägen, samtidiga flikar, omladdning, historik, stora filer och ångra/gör om täcks i olika urval i skripten. Ingen komplett kombination av alla kantfall i varje app.

### Slutkontroll

Alla 20 webbläsarskript i package.json gick igenom inklusive omprov. Skrivaren föll först när B sparade före A. Provet styr nu ordningen på nätanropen och kräver att B ser konflikten via händelseströmmen före sin egen sparning. 99/99. Wasm föll först på ordningen mellan ett.txt och Lokalt dokument. QuickJS saknar Intl och använder nu Chromes svenska numeriska jämförelse. Hela lokala omprovet grönt inklusive 20 MiB, omstart och förhandsvisning. Drive 93/93, Mail 95/95, Meet 184/184, Uppgifter 184/184 inklusive vikning och bibehållet fokus i 40 kombinationer, Kontakter 50/50, Nytt 74/74 och teman 564/564. Första enhetskörningen föll på sena signaler i Mail. Sist npm test 566/566, inga överhopp. De två ursprungliga Drive-proven var redan rättade i varv 1. SVG identifieras av innehållet men visas inte direkt vid hämtning. Svartvit behåller färgproven i båda lägen. Åtta nya poster på /nytt, skalcache v38.

Lokala körloggar finns i var/design-kontroll/v12. Statusfilen avser första omgången. Se även dok2, wasm2, mail2, meet2, uppgifter2, sluttest, matt2, aa3, red och tab2. Egen demo stoppad. Incheckat med separat index i samma katalog eftersom ordinarie index är monterat skrivskyddat. Vid nästa session med skrivbart index, kontrollera först att inga andra ändringar har tillkommit och kör git reset HEAD -- . för att synka indexet med grenen. Det lämnar arbetsfilerna orörda.

## 2026-12-20 · Varv 11 · Drive, Mail och Kalkylark

**Nästa varv** enligt ordinarie tur efter Kalkylark är Presentationer, Rita och Mail. Stäm av det parallella arbetet med Presentationer och Rita först. Följ upp sena avbrott, en stabil sidmarkör för Mail och tomma listsvar i Skrivaren. Frågan om Mail-klienten från varv 10 är besvarad med ja. Inga nya ägarbeslut krävs.

### Avgränsning och underlag

Målet var att snabbare kunna öppna stora mappar och inkorgar, kunna fortsätta efter ett skrivfel och få samma besked om kritiska uppgifter i Projekt. Inloggning, delning, registrering, TURN och produktionsdata lämnades orörda. Backlog-profilen gäller huvudträdet. Uppföljningen ligger här och i [idélistan](ideer.md). Parallellvarvets logg och idéer för Uppgifter, Projekt, Kontakter och skrivbordet är infogade sist i respektive fil. De beskriver läget då. Nytt i ting har tio nya poster och skalcachen är v37.

### Första raden i Chrome

Kör `node scripts/prestanda-listor.mjs` i isolerad testserver, 1280 × 800. Tid från navigering till bildrutan efter att en rad hade mått. Första körningen före och första efter. Byte avser okomprimerat svar för listan, inte all trafik. Samma maskin med varierande parallell last.

| Vy | Antal | Tid före → efter (ms) | Byte före → efter | Rader före → efter |
| --- | ---: | ---: | ---: | ---: |
| Drive lista | 5 000 | 2 231 → 662 | 2 014 508 → 2 014 522 | 5 000 → 100 |
| Mail | 2 000 | 1 080 → 339 | 1 496 905 → 37 491 | 2 000 → 50 |

Rullningens 95:e percentil gick från 16,8 till 16,7 ms i Drive och låg kvar på 16,7 ms i Mail över 60 bildintervall med olika lång rullsträcka. Två ytterligare nystartade prov gav 665 och 906 ms för Drive och 366 och 434 ms för Mail. Rutnätet efter listan tog 207, 207 och 261 ms, då hade servern redan läst in mappen. En andra listöppning med varm server tog 222 ms. Ingen separat mätning av rutnät före ändringen.

### Genomgång och återställning

- **Drive.** Välj intervall om 100 objekt i lista och rutnät. Piltangenter korsar sidgränsen. Markera alla gäller hela mängden. En svensk namnjämförare återanvänds. Servern skickar fortfarande hela resultatet. Tidigare kunde ett misslyckat namnbyte synas som genomfört i minnet och samtidiga skrivningar krocka. Nu köas ändringar och namn publiceras efter lyckad skrivning. Enter bekräftar dialogen. Prov med skrivvägran, nytt försök, samtidig stjärna och namnbyte, oläsbar metadata vid start och synlig varning. Skadade objekt kräver återställning av administratör.
- **Mail.** Visa fler eller J läser nästa sida. Sökning görs i hela mappen. Arkiv samlar arkiverade trådar och kan återföra dem. Prov med 2 000 trådar omfattade J/K över sidgränsen, Enter, läst, stjärna, oläst och sökning. Separat prov av ny leverans under omläsning över 200 trådar, flerval och avdubblering. Trasig utkastfil och avbrott lämnar brevet öppet för nytt försök. Hela brevlådan läses fortfarande på servern för varje sida. En borttagning mellan två sidfrågor kan ge en lucka fram till omläsning.
- **Kalkylark.** Ett tomt svar kunde kvittera en sparning. En skadad fil fick samma besked som en saknad. Nu finns återförsök vid öppning, listning och sparning. Listprovet räknade rader innan svaret kom. Det provar nu även tomt svar och väntar på riktig rad efter nytt försök. Vid sparfel går det att hämta en .tingark-kopia och importera som nytt ark. En första höjning för alla nya ark bröt ett befintligt 413-test. Vanligt skapande behåller 8 MiB. Endast import med format=tingark tillåter samma 64 MiB som sparning. Prov med trasig fil, bevarat innehåll och återimport av drygt 9 MB inklusive formel, åäö, emoji och sista långa cellen. Kopian måste hämtas före stängning.
- **Omstart.** `node scripts/prova-omstart.mjs` avslutar i varje fall en egen serverprocess vid filbytet efter temporär skrivning. Chrome utan tjänstearbetare visar felet med inmatningen kvar. Samma port och testkatalog, nytt försök i samma flik och omladdning bekräftade cellvärde, utkastämne och mappnamn. Kördes två gånger. Avser de tre beställda apparna och dessa skrivvägar. Det täcker inte varje skrivväg i hela sviten, verkligt strömavbrott, avbrott efter filbytet före svar, skador i giltig JSON med fel fält eller stängning av fliken under avbrottet. Flerstegsskrivningar i Drive behöver egna prov.
- **Projekt.** Dubbel ram betyder noll dagars marginal till planens sista kalenderdag. Den gamla summan av arbetslängder kunde välja en lång tidig gren trots väntetid. Filtret, listan och schemat delar nu samma marginaler. En uppgift ärver minsta marginalen hos efterföljarna med respektive lediga dagar tillagda. Milstolpar på slutdagen räknas också. En slinga, även ett självberoende, ger okänd marginal och inga kritiska markeringar. Uppdaterade milstolpsprovet och schemaprovet och lade till en längre tidig gren mot en kort senare. Inga lagrade datum ändras. Ingen automatisk omplanering eller arbetskalender.

### Kontroller

Chrome mot demokopian på 8297 med inloggning. 390 och 1280 px, ljust och mörkt, alla tio teman för sidbyten i Drive, Arkiv i Mail och visning av Kalkylarks räddningsknapp. Nedladdning i Svartvit i alla fyra kombinationer. Vid upprepad hämtning i samma flik uteblev den elfte nedladdningen i två försök. Orsaken är inte fastställd. Övriga flöden provades i urval. Bland annat 102 undermappar med långa namn, sökning och bakåt, ångra/gör om, två flikar, avbruten omladdning i cell och dubbelklick vid sparning av ett långt utkast. Demoprocessen stoppad, provdata finns kvar i demokopian.

Samtliga 20 webbläsarskript i package.json gick igenom, inklusive start och Wasm. Drive 90/90, Mail 95/95, Kalkylark 83/83, Projekt 114/114, Nytt 74/74 och teman 564/564. Mailprovet behöver hämta fler sidor för äldre brev och rulla fram Arkiv i mobilens mapprad. Efter rättningen av storleksgränsen kördes arkets API-prov och hela Kalkylarks webbläsarprov om. Sist npm test 562/562 utan överhopp. Lokala körloggar finns i var/design-kontroll/v11, slutlig enhetskörning i test2.

De två äldre Drive-proven gäller SVG. De kände igen filinnehållet men direktvisning tilläts felaktigt före varv 1. Servern skickar numera SVG som bilaga. Ingen ändring av dessa prov eller MIME-koden. Svartvit behåller färgprovens färger även i mörkt läge.

Git använder separat index i `var/design-kontroll/v11/index` eftersom ordinarie index för arbetsträdet är skrivskyddat. Vanligt `git reset --mixed HEAD` kunde inte skriva index.lock. När indexet blir skrivbart, kontrollera först om andra ändringar tillkommit. Nya genererade e2e-bilder ignoreras. Tidigare bilder är bevarade. Ingen push eller driftsättning.

## 2026-12-20 · Varv 10 · Startsidan, skalet, AI-panelen och kommentarerna

**Nästa varv** börjar med Drive, Skrivaren och Kalkylark enligt turordningen. Stäm av parallellarbetet för Uppgifter, Projekt, Kontakter och startsidan, särskilt vid sammanslagning av Nytt, loggen och cacheversionen. Prioritera stora Drive-mappar och ett tomt svar vid öppning av Skrivarens lista. Följ upp anslutningen av Mails klient till sidvis hämtning när filgränsen tillåter det.

### Avgränsning och resultat

- Ändrat de delade AI- och kommentarpanelerna, AI-servern och de gemensamma serverdelarna samt tester, mätverktyg, Nytt, cache och dokumentation. Startsidan och skalet provades men deras egna filer lämnades orörda. Inga nya fristående funktioner där. Inga ändringar av inloggning, registrering, delningsmodell eller TURN. Backlog-profilen pekar på huvudträdet. [Idélistan](ideer.md) och denna logg bär varvet.
- Tre redigerbara textmallar i AI-panelen, för mötesprotokoll, uppgifter och mejlutkast. Mallen läggs före texten. Mikrofonen skickar en separat ljuduppgift. Två snabba klick kunde begära mikrofonen två gånger. Nu släpps även en mikrofon som beviljas efter stängning. Stängning avbryter fördröjt sidbyte men kan inte återkalla något som redan skapats på servern. Interna felsvar från taligenkänning och språkmodell visas inte för användaren.
- Sök och statusfilter för kommentarer i tre redigerare. Escape stänger panelen. En stängd panel bygger inte längre om listan vid varje ändring. Tidigare kunde en lång kommentar kapas mitt i en emoji och text kunde försvinna utan öppen fil. Panelen behåller nu texten vid fel och varnar före omladdning. Gränserna är 200 kommentarer och 2 000 UTF-16-enheter per kommentar. Bekräftad omladdning raderar fortfarande oskickad text.
- Meet tillåter fyra samtidiga strömmar per konto över flikar, sessioner och rum. Femte fick 200 före ändringen och får nu 429. Testat återlämning av plats och separat konto. Lobbybesked i Chrome på 390 px i mörkt läge. När ett rum försvinner under anslutning avslutas strömmen utan försök att skriva ett andra HTTP-svar. Om sista platsen tas efter att lobbyn öppnats kan klienten visa ett allmänt återanslutningsbesked.
- **Mail återstår delvis.** Gemensamma routern stöder `limit` (1–200) och `offset` med totalt antal och besked om fler. Sökning och sortering görs före uppdelning. Vid 2 000 trådar gav första 50 i API 37 491 byte av 1 496 905. Klienten hämtar och ritar fortfarande alla rader. Servern läser ännu hela brevlådan vid varje sökning. I Chrome fungerade J/K mellan rad 50 och 51, Enter, lästmarkering och sökning efter ett brev utanför första sidan i den befintliga klienten.

### Skala i Chrome

`node scripts/prestanda-listor.mjs` i isolerad testserver, 1280 × 800. Första mätningen före och första efter. Första målning av innehåll (FCP) kan visa bara skalet. Första rad är tiden från navigering till bildrutan efter att en rad hade mått. Rullning är 95:e percentilen av 60 bildintervall i millisekunder.

| Vy | Antal | FCP före → efter, ms | Första rad före → efter, ms | Rullning före → efter, ms |
| --- | ---: | ---: | ---: | ---: |
| Mail | 2 000 | 88 → 92 | 1 042 → 972 | 16,7 → 16,7 |
| Drive | 5 000 | 68 → 64 | 2 172 → 2 208 | 16,8 → 33,2 |
| Kalender månad | 2 000 | 72 → 68 | 440 → 348 | 16,8 → 16,7 |
| Kalender agenda | 2 000 | 76 → 68 | 554 → 485 | 16,7 → 16,7 |
| Uppgifter | 3 000 | 72 → 68 | 562 → 488 | 16,7 → 16,8 |
| Kontakter | 5 000 | 64 → 52 | 558 → 417 | 16,7 → 16,7 |

Gemensamma listor läser högst 16 filer åt gången per listning i stället för en. Vid ytterligare två efterprov tog första raden 325/320 ms i månadsvyn, 426/469 ms i agendan, 430/441 ms för Uppgifter, 402/392 ms för Kontakter och 932/1 036 ms för Mail. Drive använder egen läsning och varierade mellan 1 796 och 2 208 ms med 16,8–33,3 ms vid rullning. Där kvarstår 5 000 renderade rader. Kalender månad hade bara 36 px rullning, därför mättes även agendan. Kontakter visar 50 rader åt gången. Delad maskin, inga säkra slutsatser av små tidsskillnader.

### Minne och lagring

- Första timmen med befintlig server, sex läsvägar och 42 372 anrop. Efter 10, 30 och 60 minuter var JavaScript-heap efter skräpinsamling 12,14 / 12,52 / 12,44 MiB. Processminne (RSS) 164,30 / 207,61 / 235,55 MiB med topp 264,80 MiB.
- Andra provet med `node --expose-gc scripts/prestanda-last.mjs`, 55 522 anrop under 3 600 sekunder. Sex läsvägar, upprepad kontaktsparning och öppning och stängning av mötesström. Efter 10, 30 och 60 minuter var heap 13,75 / 14,01 / 14,14 MiB och RSS 322,31 / 244,21 / 237,35 MiB med topp 340,31 MiB. Samtliga 61 stickprov hade en request-lyssnare och fem aktiva resurser. Inget tydligt läckage i provet. Skrivköer tar bort avslutade poster och mötesräknaren töms när sista strömmen stängs.
- Båda proven använde en inloggad session och samma process för klient och server. De överlappade varandra och webbläsarproven. Andra startades före den sista avgränsningen av felhanteringen. Siffrorna visar olika lastfall och går inte att använda för att påstå lägre minnesåtgång. Prova framöver många samtidiga konton och mät sessionsantal och kölängder separat.

- Framkallad ENOSPC vid skapande i elva appar och via AI ger HTTP 507. Prov med halvskriven fil i gemensam lagring, avbrott i barnprocess precis före namnbyte och fortsatt sparning av nästa version. Skriver till temporär fil, tömmer till disk och byter namn. Städar efter fångat skrivfel. Ett plötsligt processavbrott kan lämna en ignorerad temporärfil.
- Skrivaren, Kalkylark, Presentationer, Rita och Projekt gav 400 på skadad fil. Nu 500 vid läsning och sparförsök, innehållet kvar. Klientens trasiga JSON ger fortfarande 400. Trasiga appdata i Mail, Kontakter, Uppgifter, Meet och Kalender ger besked i API i stället för ofullständig lista. Två gamla tester upptäckte att den generella läsaren först ändrats för brett. Reservbeteendet utanför appdata återställt, alla gamla tester oförändrade.
- Kvar är skadade metadata i Drive, giltig JSON med fel fält, fel under flerstegssparning, verklig diskkvot, strömavbrott och kontroll av varje apps felbesked och återförsök i gränssnittet. Provet av processavbrott gäller gemensam JSON-skrivning, inte ett fullständigt omstartsprov i varje app.

### Kontroll

- Chrome mot demo 8297. 390 och 1280 px, ljust och mörkt, ting, 8-bit och Svartvit. Provat temabyte, appväxling, sökning, fästa filer, Nytt, bakåt, ångra/gör om i textfält, tom och lång AI-text, svenska tecken, emoji, dubbelklick, två flikar och omladdning. Oskickad kommentar låg kvar efter avbruten omladdning. Ljudprov med simulerad mikrofon och tjänstesvar. Ingen verklig språkmodell eller transkribering. Demot stoppat, porten ledig. Testobjekt kan finnas kvar i demot. Ingen fullständig kombination av alla menyval, filstorlekar och lägen.
- Mallar och kommentarfilter i 40 kombinationer i Chrome. Första körningen av Skrivaren fick ett tomt svar i `visaStart` på rad 351 i web/dokument/app.js. Isolerat omprov och full omkörning 99/99. Felet ligger utanför varvets filer. Följ upp med ett kontrollerat tomt listsvar.
- Slutkörning 19/19 webbläsarskript inklusive Wasm. AI 67/67, Mail 89/89, Meet 182/182, Nytt 74/74 och teman 564/564 inklusive färgproven i Svartvit. Sist npm test 540/540, inga överhopp. Båda gamla Drive-proven gröna. SVG identifierades rätt men tilläts tidigare vid direktvisning. Sedan varv 1 skickas SVG som bilaga. Åtta poster i Nytt, cache v35.
- Provloggar i `var/design-kontroll/v10/prov`. Ordinarie index och HEAD.lock är skrivskyddade vid git reset. Kontrollera med `GIT_INDEX_FILE="$PWD/var/design-kontroll/v10/index" git status` tills ordinarie index kan läsas om från HEAD. Ingen push eller driftsättning.

## 2026-12-20 · Varv 9 · Drive, Skrivaren, Rita, Kalkylark och mobil

**Nästa varv** börjar med Uppgifter, Projekt och Kontakter om parallellvarvet för Mail, Meet och Kalender är integrerat. Kontrollera båda grenarnas poster för Nytt, cacheversion och logg vid sammanslagning. Fortsätt med fysisk Android-telefon enligt [mobilprotokollet](../varianter-mobil.md). Inga nya ägarfrågor. Delning, registrering och inloggning orörda. Backlog-profilen pekar på huvudträdet, så loggen och [idélistan](ideer.md) bär arbetet här.

### Drive

- Paketering körs i separat arbetstråd med ett aktivt och två väntande jobb. Ett fjärde fick först 200, nu 429 och besked. Tak 256 MB och 2 000 filer. I demot med 16 MiB slumpdata svarade en annan flik efter 115 ms och arkivet var klart efter 844 ms i ett prov. Minnet används fortfarande för ett helt arkiv. Mät långsamma hämtningar nära taket och prova avbrott.
- Radering av en använd bild gav 200 utan bekräftelse. Nu visar dialogen titlar från Skrivaren, Presentationer och Rita, även vid mappradering. Servern kontrollerar listan igen vid DELETE och kräver ny bekräftelse vid ändring, verifierat med 409. Äldre versioner omfattas inte. Kostnaden att läsa alla aktuella dokument bör mätas för stora kontor.
- Nya Node-importer stoppade först Wasm-bygget. Lokalt används den befintliga kön i webbarbetaren och en kontrollsumma för att jämföra listorna. Lokalt arkiv med mapp och kontorsfil provat på båda basadresserna.
- De två äldre Drive-proven är gröna utan teständring. SVG identifierades rätt men tilläts tidigare vid direktvisning. Sedan varv 1 skickas SVG som bilaga. Även Svartvits färgprov var redan rättade och provades i båda lägen.

### Skrivaren

- Infoga fotnot i löptext. DOCX behåller fotnoter och slutnoter som noter med typ och text. Ett dokument sparades om i LibreOffice Writer och lästes tillbaka. Noterna visas samlade sist i ting. Kvar är formatering i noten, redigering utan nyinfogning och placering längst ned på respektive sida.
- HTML från urklipp i stycke, rubrik och lista bevarar vanliga teckenformat, länkar och radbrytningar. Inklistrade tabellceller blev först AB, nu A och B med tabulator emellan även efter omladdning. Full tabellayout, bilder och liststruktur återstår.
- Tomt svar vid dokumentöppning gav fel när modellen byggdes. Återskapat med tom 200-kropp och rättat med besked och återgång till listan. Exakt nätförlopp i varv 7 ännu inte bekräftat.

### Rita

- Format kopplar två objekt med en rak linje mellan mittpunkterna. Upprepa för att koppla loss. Två lager per sida med låsbart eller dolt underlag. Kopplingar följer flytt och sidkopiering. Koppla loss före gruppering. Fler lager, val av fästpunkter, vinklade linjer och pixelprov av PNG återstår.
- Justering och fördelning fanns men ångra återställde bara delar av urvalet. Nu ett steg per åtgärd och bibehållen ordning. Ett dolt ogiltigt breddmått blockerade standardstorlek. Båda felen reproducerade i Chrome före rättning. Listtitlar rymdes redan vid 390 och 1280 px.

### Kalkylark

- Rött tvåfliksprov för olika celler blev grönt. Vid 409 jämförs gemensam grund, egen och aktuell bok. Ett nytt sparförsök om strukturen är oförändrad och cellerna går att förena. Räknar om formler och tömmer ångrahistoriken med besked, så gamla steg inte kan ta bort andras ändringar. Även raderade celler och strukturella konflikter testade.
- Efter Escape kunde en väntande uppdatering tappas. Nytt prov föll före rättning. Samma cell med olika värden ger fortfarande konflikt och möjlighet till kopia. Testet träffade först tyst omladdning under parallell körning. Det placerar nu den andra fliken i redigering och väntar på första sparsvaret. Kvar är sammanslagning under stängning, nya utkast medan svaret dröjer och konflikt vid återanslutning.

### Kontroll

- Chrome mot demo 8297 med separat data, därefter stoppad. Testobjekt kan finnas kvar. Nya flöden för bildvarning, noter och inklistring samt kopplingar och lager i tio teman, ljust och mörkt, 390 px och skrivbord. Även mobil sammanslagning i ting, 8-bit och Svartvit. Prov i urval med tom sökning, långa namn, åäö och emoji, dubbelklick, tangentbord, ångra och gör om, bakåt, omladdning under redigering, flerfliksprov och stor fil. Inte samtliga kommandon och kantfall i varje kombination.
- Alla 19 e2e-skript godkända efter omprov, inklusive Wasm. Drive 81/81, Skrivaren 99/99, Rita 57/57, Kalkylark 77/77, responsivitet 117/117, teman 564/564, Nytt 59/59. Sist npm test 464/464 utan överhopp. Elva poster på /nytt. Skalcache v33.
- Android byggd och signatur verifierad. Emulator utan KVM fastnade i omstart, WebView-provet återstår. PWA installerad i Chrome på Linux. Detaljer redovisas separat i [mobilprotokollet](../varianter-mobil.md). Ingen driftsättning eller push.

## 2026-12-20 · Varv 8 · Gemensamma grunder, Kalkylark och Presentationer

**Nästa varv** börjar med Rita och stämmer av parallellarbetet med Mail, Meet och Kalender före fortsatt turordning. Ta sedan Uppgifter och Projekt om de tre redan är genomgångna. Börja med Ritas långa listtitlar och kontrollera presentationsexport visuellt. Använd denna logg och idélistan som arbetsminne. Backlog-profilen pekar på huvudträdet.

### Gemensamt

- Återskapade Drives intermittenta testfel. Attributet open försvinner före händelsen close som tar bort spelaren. Testet inväntar faktisk paus och frånkoppling, behåller kontrollen av tom dialog. Tio körningar i följd med 80/80 vardera. Ingen ändring av ljudspelaren.
- Tog bort Skrivaren-funktionen skickaSparning och POST på enskilt dokument. Provade först 200 i stället för 405. Endast PUT sparar nu, även vid sidbyte via tjänstearbetaren. Versionskonflikt kontrolleras fortfarande.
- Granskade skrivvägar i ting, kontor och auth. POST dokument med främmande Origin gav först 201. Gemensam kontroll före vägval även för publika anrop och Projekt-POST. API-matris med giltig session och 403 för alla skrivvägar samt framtida PATCH. Oförändrad policy för saknat Origin. Flyttade kontrollen till egen modul när direktimport av auth drog in Node-beroenden i Wasm. Inloggning och delning oförändrade.
- Alla sex menyrader använder gemensam navigering. Nedåtpil stannade först på Ark. Testar pilar, Home, End, bokstavsval och Escape med återställt fokus. Cachen v32.
- Gamla Drive-felen rättades i varv 1. SVG fanns på listan för direktvisning trots korrekt MIME. Båda originalproven gröna. Svartvits färgprov redan rättade och verifierade i ljus och mörk temakontroll.

### Kalkylark

- Fördröjt svar med nästa ändring i kö och två flikar med konflikt reproducerades i Chrome. Gemensam slutsparning och aktivt val att spara egen kopia. Ingen automatisk sammanslagning. Stäng inte en olöst konflikt utan att först spara kopian.
- Beroenden följer faktiska läsningar. Ändringar i enstaka celler får små ångrasteg. Struktur, sammansatta transaktioner och cirklar räknar fortfarande om hela boken. Fem nya tester och oberoende jämförelse mot hel omräkning efter 25 ändringar i 600 celler. 131/131 motor, modell och XLSX.
- node scripts/prestanda-omrakning.mjs, 60 000 celler varav 40 000 formler, två följdceller. Median av fem i modellen före och efter 388,66 → 0,19 ms. Ångra 495,05 → 0,04 ms. I demots Chrome tog inklistringen 760 ms och en ändring efter sparning och omladdning 43 ms till rätt följdvärde i ett prov.
- Skriv ut / PDF visar området och värdena före webbläsarens sidindelning. Vanligt urval begränsas som tidigare till 500 rader och 50 kolumner, nu med besked. Manuellt område över 100 000 celler får besked för att undvika låst flik. Utskriftsanrop simulerat, ingen fysisk utskrift.
- I demot gav inklistrad tabell 0 i stället för 40. Relativa referenser flyttades extra långt för varje rad och kolumn. Nytt Chrome-prov rött före och grönt efter. Menyer och förhandsvisning i 40 kombinationer, även åäö, emoji, lång text, ångra/gör om, omladdning och bakåt.

### Presentationer

- Talarvy finns. Nya mallar för lägesrapport, beslutsmöte och lektion med fyra redigerbara bilder och talarstöd. Rättade listbredd för långa titlar och ogiltiga specialmått som blockerade standardformat. Båda felen reproducerade före rättning.
- Demots lista och mallval i 40 kombinationer, dubbelklick, Escape, skapande och omladdning mitt i titeländring med åäö och emoji. Kvar egna mallar, visuell PPTX-jämförelse, fysisk pekskärm och full genomgång av alla specialformat.

### Verifiering

Chrome på demoport 8297 vid 1 280 och 390 px, tio teman och båda färglägena för ovanstående flöden. Inte varje kommando i varje kombination. Demot stoppat. Alla 19 webbläsarskript gröna med egna testservrar inklusive sidbyte och Wasm. Kalkylark 75/75, Presentationer 71/71, teman 564/564, Nytt 59/59. Sist npm test 458/458 utan överhopp. 11 nya poster. Parallellvarvets 33 poster fanns redan. Ingen push eller driftsättning.

Loggar i var/design-kontroll/v8. Ordinarie git reset hindras av skrivskydd för index.lock. Kontrollera med `GIT_INDEX_FILE="$PWD/var/design-kontroll/v8/index" git status` tills ordinarie index återställts.

## Varv claude-2 (2026-12-20)

Gren `varv-claude`, arbetsträd `ting-claude`. Andra, oberoende läsningen av
Drive, Skrivaren och Kalkylark efter varv 1 (`58b27ec..7838b95`): korsgranskning,
buggtest i Chrome, jämförelse med andra kontorssviter och nya funktioner.
Uppgifter, Projekt, Kontakter, Meet-testet, den delade autosparningen,
`web/nytt/nytt.json`, `logg.md`, `ideer.md` och cachenamnet i
`web/service-worker.js` är inte rörda.

Idéer finns i [gemensamma listan](ideer.md). Alla 33 poster finns i Nytt i ting. Uppgifterna nedan beskriver läget före varv 8.

### Upplägg

Tre parallella förgreningar, en per app, var och en med egen demokopia (egen
datakatalog, portarna 8295, 8296 och 8294) och avgränsade filer. Wasm-bygget
skriver till gemensamma `dist/` och kördes därför ett i taget. Skärmbilder
ligger i `var/design-skarmbilder/claude-2/<app>/` (inte incheckade).
Demokopiorna är stoppade.

### Ändrade förväntningar i befintliga tester

Inget test är försvagat. Två förväntningar är ändrade därför att det gamla
värdet var felet:

- `tests/motor/motor.test.mjs`: `=2^3^2` väntades ge 512. Excel, LibreOffice
  och Google Sheets räknar från vänster och ger 64. Förväntan är 64, och
  `=2^(3^2)` = 512 är tillagd.
- `tests/dokument-api/docx.test.mjs`: en importerad fil väntades heta
  `Importerad.docx`. Titeln är nu `Importerad`, annars heter nästa nedladdning
  `Importerad.docx.docx`.

### Iakttagelser i delade filer som inte är åtgärdade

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

### Drive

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

### Skrivaren

#### Vad som provades

- **Varv 1:s ändringar, korsgranskade.** Sök och ersätt över formatgränser (emoji, ß, tabellceller, sidhuvud, överlappande träffar, tom ersättning), förhandsvisning av träff, köade sparningar, versionskonflikt mellan två flikar, varningen vid omladdning och sparningen när sidan lämnas med tjänstearbetaren aktiv.
- **Serversidan.** Validering vid sparning, docx-import av fientliga filer (entiteter, externa länkar och bilder, 100 000 stycken, 20 000 nästlade element), escaping vid export, filnamn vid nedladdning.
- **I Chrome via playwright-core** mot en demokopia: alla menykommandon på skrivbord, 390 px, ljust och mörkt, tabeller (Enter, Tab, inklistring), ångra och gör om i kedjor om 25 steg i webbläsaren och 80 slumpade steg × 40 frön i modellen, två flikar, nätavbrott, tangentbord, tillgängliga namn på alla knappar, utskrift till PDF från mörkt läge.
- **LibreOffice 24 åt båda håll.** En fil skriven i Writer (rubriker, länk, fotnot, listor, sammanfogade celler, bild, sidhuvud, sidfot med sidnummer) importerades; ett ting-dokument exporterades, öppnades i Writer, gjordes till PDF och sparades om till docx som lästes tillbaka.
- **Wasm-varianten** under /lokalt/ på 1440 och 390 px med Skrivarens nya kontroll inkopplad.

#### Fel som hittades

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

#### Nya funktioner

1. **Versionshistorik** (Arkiv → Versionshistorik). Servern sparar läget som skrivs över, högst en gång per tio minuter och högst 50 versioner per dokument. Versioner kan namnges, förhandsvisas och återställas; läget före en återställning sparas alltid.
2. **Ordräkning** (Verktyg → Ordräkning, Ctrl+Shift+C eller klick på ordräknaren): ord, tecken med och utan blanksteg, stycken och lästid för dokumentet och för markeringen. Statusraden visar "2 av 10 ord" när text är markerad.
3. **Ersätt en träff i taget** med räknare ("Träff 2 av 7") och Ctrl+H för dialogen.
4. Mindre: innehållsförteckning och sidnummer som överlever docx tur och retur, klickbar förteckning, "Spara min version som kopia", Tab som lägger till tabellrad.

#### Jämförelsen med LibreOffice

Efter rättningarna öppnar Writer ett exporterat dokument med förteckning, blå understrukna länkar, listor som börjar om på 1 och "Sida 1 av 2" i sidfoten, och samma innehåll kommer tillbaka efter att Writer sparat om filen. Åt andra hållet behålls rubriknivåer, länk, sammanfogade celler, bild, sidhuvud och sidfot.

#### Gränser

- Fotnoter importeras som upphöjd siffra och ett avsnitt "Fotnoter" sist; riktiga fotnoter finns inte.
- Vattenstämpel, zebrarandig tabell, rubrikrad och bildtext följer inte med i docx.
- Versionshistoriken sparar inte automatiskt för dokument över 4 MB, och texten i en version finns kvar även om den senare tagits bort ur dokumentet.
- sendBeacon räcker till dokument under ca 60 kB; större dokument skyddas av varningen vid omladdning.
- En tabellcell med flera stycken slås ihop till ett när cellen redigeras.
- Sökningen skiljer på förkomponerade och sammansatta tecken (é skrivet på två sätt).
- Menyerna går inte att stega i med piltangenter (delad kod i web/kontor/meny.js, inte ändrad).
- En docx med 20 000 nästlade element ger ett internt fel i stället för ett tydligt besked.

### Kalkylark

Varv claude-2, 2026-12-20. Allt nedan är kört i arbetsträdet `ting-claude`
mot egna kopior av data (demokopia på port 8294 och tillfälliga
testservrar). Den skarpa tjänsten är inte rörd.

#### Vad som provades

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

#### Fel som hittades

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

#### Nya funktioner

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

#### LibreOffice Calc, värde för värde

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

#### Stor xlsx i Chrome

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

#### Gränser och sådant som inte är åtgärdat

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

### Avslutande kontroll efter sammanslagningen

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

## 2026-12-20 · Varv 7 · Projekt, Kontakter och startsidan med skalet, inloggningen och Nytt i ting

**Nästa varv** tar Drive, Skrivaren och Kalkylark enligt turordningen. Stäm först av parallellarbetet. Prova navigering innan Skrivaren läst sitt första svar och fördröjd andra sparning i Kalkylark. Om de apparna redan fått sitt varv, gå vidare till Presentationer, Rita och Mail. Långa obrutna titlar i demots presentations- och ritlistor gav 2 007 respektive 2 038 px sidbredd vid 1 280 px.

Inga nya ägarbeslut behövdes. Gemensam arbetsyta, registreringspolicy och inloggningsbeteende är oförändrade. Fortsatt öppna frågor om delning och registrering ligger hos Hugo. Backlog-profilens ting avser huvudträdet. Det här varvets prioriteringar, jämförelser och källor ligger i [idélistan](ideer.md).

### Projekt

- Uppföljning visar vem som har flest samtidiga öppna arbeten och vilken dag, otilldelat arbete och klickbara milstolpar. Beläggningen räknar uppgifter, inte timmar. En gemensam, ersättbar baslinje visas med streck i schemat och jämförs med planerat slut eller registrerat klardatum. Äldre klara uppgifter saknar ibland datum. Borttagna och nya uppgifter syns i jämförelsen.
- Dubbla fas-id, endast en av flera lika långa kritiska vägar och en extra dag för milstolpar rättade. Dubbel ram och tillgängligt namn även i Svartvit, fasfärger ur temat, tydligare staplar och rättad radhöjd på mobil. Ett andra finger ska inte kunna avsluta det första fingrets drag.
- Chrome med 500 uppgifter, lång titel, åäö och emoji, dubbelklick, ångra/gör om i titel, bakåt och omladdning. Två flikar, tangentbord och tomläge i e2e. Pekdrag via Chrome DevTools och sparat datum efter omladdning. Uppföljning och kritisk markering i 40 kombinationer. Kvar fysisk pekskärm, arbetsdagar, ångra schemadrag och närmare prov av AI och kommentarer.

### Kontakter

- Jämför två kort före sammanslagning. Samma namn eller telefon ger förslag. Första kortets adress behålls och motstridiga uppgifter sparas i anteckningen. Över 2 000 tecken avvisas. Det andra kortet hamnar i den gemensamma papperskorgen. Återställning tar tillbaka det men backar inte sammanslagningen. Manuell permanent radering, ingen tidsstyrd tömning.
- Flera etiketter per kontakt med gruppfilter och vCard. Utskrift av valt kort eller hela den filtrerade listan. Rättade radering från gammal flik, tappade vCard-etiketter, nästlade knappar, dubbla aktivitetsanrop och för stor import som skickades till servern. Sparade kort kunde hamna utanför första sidan och försvinna ur vyn. Initialer gav 🌿🧑 i stället för ÅÖ före rättning.
- Chrome i 40 kombinationer för etiketter, sammanslagning, utskrift, papperskorg och återställning. Utskriftsanrop och utskriftsstil kontrollerade utan fysisk skrivare. Två mobilflikar i mörkt läge, versionskonflikt vid borttagning, lång text, ångra/gör om och permanent radering. Omladdning tappar ännu osparade kontaktutkast. Kvar gruppadministration och flera aktiva e-postadresser.

### Startsidan och skalet

- Gemensamma filer ersätter Mina filer. Den lokala varianten visar Lokala filer. Ritningar och projekt kan också skapas och öppnas. Stjärnor och de tolv senaste öppnade filerna från de fem redigerarna sparas per konto i webbläsaren. Endast sökvägar sparas och bara filer som finns i listorna visas. Spärrad lagring begränsar fästning till öppen sida.
- Förstoringsglaset söker på begäran i elva appar genom deras ordinarie API:er. Upp till tio träffar per app. Filnamn, uppladdningar, projekt, personer, öppna och klara uppgifter, brev, kalender och senaste mötesrum ingår. Ingen fulltextsökning inne i dokument. Kalender öppnar agendan vid seriens start, Mail visar tråden utan att ändra lässtatus. Mail och Meet ingår bara på webben.
- Regressioner under arbetet visade förlorat fokus på en genväg när en annan flik uppdaterade den och att en tidigare stängning kunde tömma en ny sökning. Båda rättade och omprovade. Enskilda appfel visas med övriga träffar kvar. Chrome på demot 8297 öppnade sökningen från samtliga elva appar, Nytt och startsidan på båda bredderna. Även kontobyte, snabba dubbelklick på fem skapandeknappar, bakåt, ångra/gör om, omladdning, långa namn och två flikar. Sökning, fästning, filsök och appväxlare i 40 kombinationer.

### Tillgänglighet och Nytt i ting

- Riktad genomgång mot [WCAG 2.2 AA](https://www.w3.org/TR/WCAG22/). Mätte i Chrome vid 320 px och 640 × 400 CSS-pixlar, motsvarande 200 % på 1280 × 800. Tio teman i båda lägen. Kontrollerade utvalda textpar inklusive platshållare (minst 4,5), fältramar (minst 3), omflöde, minskad rörelse, etiketter och fokus. Före rättning låg lösenordsramen på 1,19, sökramen i Nytt på 1,22 och filsök på 2,66 i prov. Typfiltren krävde 179–290 px sidrullning vid 320 px. Mikrofonen kunde täcka kontot. Omprov gröna. Färgproven i Svartvit var redan rättade och passerar i båda lägena.
- Hopplänk på Start och Nytt, synligare fokus, Tab stänger kontomenyn och Escape återför fokus. Nytt har avstängbar snedstrecksgenväg. Rensa filter och Försök igen återför fokus. Sökning vid läsfel kunde ta bort omprovsknappen. Rättat och söktexten förbereds nu en gång per post. Två flikar, 450 tecken, snabba ändringar och filter, tangentbord, bakåt och omladdning provade i urval. Ingen fullständig bedömning av överensstämmelse. Skärmläsare, webbläsarens faktiska zoomreglage och berättarfilmer återstår.

### Verifiering och överlämning

- Chrome på demokopian och separata demokataloger på 8298–8300. 40 kombinationer avser 390 och 1280 px, tio teman och båda lägen. Alla enskilda funktioner och kantfall har inte provats i varje kombination. Demoprocesserna är stoppade. Testposter kan ligga kvar i demokopian.
- 19/19 webbläsarskript gröna efter omprov. Projekt 95/95, Kontakter 34/34, Teman 564/564, Nytt 59/59. Drive först 33/34 med sidfel i Skrivaren när testet lämnade den direkt efter adressbytet. skapaModell fick null och läste block. Oförändrat omprov 34/34. Orsaken behöver isoleras i parallellarbetet. Inga ändringar i de tre reserverade apparna. Sist npm test 368/368 utan överhopp. Båda historiska Drive-testerna är gröna. SVG identifierades rätt men tilläts tidigare felaktigt för direktvisning. Rättat i varv 1.
- 18 nya poster på /nytt. Skalcachen v17. Lokala körloggar i var/design-kontroll/v7/slut. Incheckat på design-lyft utan push eller driftsättning. Ordinarie git reset misslyckas eftersom index.lock i arbetsträdets Git-katalog är skrivskyddad. Kontrollera med `GIT_INDEX_FILE="$PWD/var/design-kontroll/v7/index" git status`. Ordinarie status kan visa skenbara dubbla ändringar tills index återställts från HEAD.

## 2026-12-20 · Varv 6 · Meet, Kalender och Uppgifter

**Nästa varv** tar Projekt, Kontakter och startsidan/skalet/inloggningen. Börja med sparning i två flikar och tangentbord samt mobil i skalet. Stäm av Kalkylark med parallellarbetet. Den gemensamma arbetsytan är oförändrad. Inga nya beslut krävs av Hugo.

### Meet

- Sök efter namn, text och fil i chatten. Spara visade meddelanden ur de senaste 200 med tider, avsändare och bilagenamn som ett gemensamt dokument i Skrivaren. Öppna via beskedet. Ingen inspelning. Ctrl/Cmd+Skift+H växlar handen. Reaktioner och hand fanns redan.
- 20/26 före första rättningen. Med kameran av doldes delningen och nya deltagare kunde få kameran i stället för delad skärm. Stäng nu också gamla videoanslutningar. Kort avbrott vid chatt eller bilaga medger nytt försök. Dubbelklick skapade två rum. Serverprov visade att väntande gäster släpptes in om en av värdens två flikar lämnade. Rättat.
- Chrome med tre anslutningar, två konton, låtsaskamera och mikrofon, skärmdelning, insläpp och nekande, frånkopplat nät under sändning med och utan stor Drive-bilaga. Även tom sökning, ångra/gör om, bakåt och omladdning. Sökning och utrymme för sparknappen i 40 kombinationer, sparande och öppning på båda bredderna. Kvar fysiska enheter, skilda nät, längre avbrott och oskickade utkast efter omladdning.

### Kalender

- Hitta en ledig tid med angivna arbetstider och mötets längd i den gemensamma kalendern. Avboka en förekomst med Ångra. Dra på pekskärm i veckan och ångra tidsändringar. Visa veckonummer i månaden. Rättade Enter på befintligt möte, C bakom dialog, aftnar som röda dagar och extra dag när mötet slutar 00.00. Skydda borttagning mot nätfel och annan fliks ändringar (204 före, 409 efter).
- UTC och namngivna zoner räknas vid ICS-import om till Europe/Stockholm. Flytande tider behåller sitt klockslag. Tid utan slut får en timme. Tider som inte finns vid vårbytet och okända zoner hoppas över. Enkla lokala serier med intervall, slut och EXDATE överlever tur och retur. Testade importavbrott och fil över 2 MiB. En Chrome-export med 29 händelser gav noll fel i libical 3.0.20 och samma tolkade poster efter omskrivning. Det jämför filinnehåll, inte varje instans i mottagarens kalender.
- 20/25 före första UI-rättningen. Demo 140/140 med mus och CDP-pekgest i tio teman och båda lägen. Även 12 kombinationer med årsskifte, tangentbord, 300 tecken med åäö och emoji, dubbelklick, utkast efter omladdning, två flikar, tom agenda och bakåt. ICS tur och retur i samma 12 kombinationer.
- Kvar flera kalendrar och redigering av ett tillfälle eller alla följande. Undantag är fasta datum, så ett byte av veckodag kan ge nya tillfällen. Avancerade regler och serier bundna till UTC eller andra zoner kan förenklas till ett tillfälle. Den dubbla hösttimmen kan inte särskiljas i lagrad lokal tid. Jämför fler externa filer före bredare stöd.

### Uppgifter

- Ångra en enskild avbockning eller borttagning från det gemensamma beskedet. Borttagna poster kan återställas med samma id så länge servern håller kopian i minnet (högst 60 sekunder, 100 poster). Ingen massångra eller papperskorg. Välj intervall och slutdatum. Samlad vy för aktuella och missade påminnelser med frivilliga systemnotiser medan appen är öppen. Ingen leverans med stängd app.
- Rättade nästlade knappar, dolda massval vid sökning och samtidig arkivering av sista aktiva listan. Skydda mot radering efter konflikt med annan flik, även under pågående sparning. Oberoende granskning fann att en ersatt återkomst kunde återställas som dubblett. Regressionstest gav 201 före och 409 efter.
- Demoprov i 40 kombinationer med påminnelse från annan vy, varannan vecka med slutdatum, nästa förekomst och båda ångraåtgärderna. Verifierade notisen med Chromes getNotifications. Kvar leverans vid stängd app, tavla, massflytt och prov med flera enheter.

### Verifiering och överlämning

- Chrome mot demo 8297, därefter stoppad. Innehåll från prov kan ligga kvar i demokopian. 390 och 1280 px, ljust och mörkt, minst ting, 8-bit och Svartvit. Varje enskild funktion och varje kantfall har inte provats i alla kombinationer. Granskningen fokuserade på samtidighet, resursstädning, validering, felvägar och kontroller vid skrivning.
- 19/19 webbläsarskript gröna efter omprov. Meet 82/82, Kalender 39/39, Uppgifter 99/99, Nytt 52/52. Wasm föll först eftersom QuickJS saknar Intl. Webbläsaren gör nu tidszonsformateringen lokalt. Nytt sommartidsprov och hela Wasm-skriptet gröna. Sist npm test 360/360 utan överhopp. Båda gamla Drive-proven gröna. SVG fanns felaktigt bland typer för direktvisning före rättningen i varv 1, MIME var rätt. Teman 439/439 inklusive Svartvits färgprov i båda lägen.
- Skalcachen v16. Sexton poster på /nytt. Källor och prioriteringar i [idélistan](ideer.md). Körloggar i var/design-kontroll/v6. Backlog-profilens ting avser huvudträdet och andra paritetsuppgifter. Den här grenens plan och minne hålls i repot.
- Incheckat på design-lyft utan push eller driftändring. Ordinarie index är skrivskyddat även vid git reset. Kontrollera med `GIT_INDEX_FILE="$PWD/var/design-kontroll/v6/index" git status` tills ordinarie index kan uppdateras. Gamla indexet kan visa skenbara dubbla ändringar.

## 2026-12-20 · Varv 5 · Presentationer, Rita och Mail

**Nästa varv** tar Meet, Kalender och Uppgifter enligt turordningen. Börja med att stämma av Kalkylarks sparning med parallellarbetet. Startsidan, skalet och inloggningen har ännu inte fått sitt eget ordinarie varv.

### Sparning när första svaret dröjer

I Chrome höll en lokal mellanhand kvar serverns första svar tills fliken stängts efter nästa ändring. En annan klient läste resultatet. Provet mot 44f2176 tappade ändringen i Skrivaren, Presentationer, Rita, Projekt, Uppgifter, Mail och Kalkylark. I de första sex klarar tjänstearbetaren nu båda skrivningarna. Den knyter svaret till flik och anrop, använder serverns bekräftade version och byter från att skapa till att uppdatera när ett nytt mejl har fått sitt id. Ett misslyckat första svar får inte ge fri väg till en överskrivning. Projekt använder samma lösning som övriga redigerare. Cache v15.

- Samtliga sex omprov godkända. Extra prov hittade konflikt när en tredje ändring gick före en köad andra och kvarvarande ämne när ett nytt brev tömdes. Båda rättade och gröna. Även 27 kombinationer med omladdning, länk eller stängning och två kalenderutkast godkända. Drive har bekräftat namnbyte, Kalender lokala utkast.
- **Kalkylark kvarstår.** Egen kö i web/ark/app.js väntar i den försvunna fliken innan den anropar den gemensamma klienten. Bekräftat separat även efter ändringarna. Återskapa genom att i långsamtSvar i scripts/e2e-lamna.mjs köra ark, trycka Enter i formelfältet efter första inmatningen, sedan ändra nästa cell och stänga. Lokalt prov i var/design-kontroll/v5/ark.mjs. Ark, Drive och Skrivaren samt deras serverkod lämnades enligt uppdrag åt det andra arbetsträdet.
- Den nya kön kräver aktiv, uppdaterad tjänstearbetare. Fortsätt med svar över 15 sekunder, nätbortfall, gammal tjänstearbetare och stängning under lokal Wasm-redigering. Ingen garanti om nätet eller webbläsaren försvinner.

### Presentationer

Flera bilder kan flyttas, kopieras och ges samma övergång i sorteraren. Urvalet behåller bildordningen. Ångra fungerar även från sorteraren. Rättade föråldrade miniatyrer, anteckningar som återkom efter att ha dolts och duplicering förbi 200 bilder. Tre röda kontroller före ändringarna.

Chrome öppnade eller använde menyerna på dator och mobil. Lång titel med åäö och emoji, grupper, bakåt, visning och nekad 33 MiB-import ingick. PPTX från demot gav tillbaka tre bilder och åtta objekt på första bilden. Sju provfiler i jämförelsen med LibreOffice Impress fick ord-F1 1,000 för både import och export. Det mäter ord, inte placering. Övergångar i PPTX, ljud, beskärning och visuell jämförelse återstår. För film, media, utskrift och borttagning begränsades delar av genomgången till dialogen.

### Rita

Dra en markeringsram, flytta flera med mus eller finger och ställ in exakta mått, position och vinkel. Genomstrykning, piltangenter för flerval och försenade svar vid bildsökning rättade. 37/40 före rättning. Alla 26 menykommandon provade vid 390 och 1280 px i båda lägena i ting, 8-bit och Svartvit. Provat 1 000 former med flytt, sparning och omladdning. PNG hämtades. Pixeljämförelse med grupper och Drive-bilder, lager och kopplingslinjer återstår.

### Mail

- Nya funktioner är Spara som nytt utkast vid konflikt, sökning efter namn eller filändelse och datumintervall. Datum och bilaga måste stämma på samma brev. Regler och signaturer fanns redan.
- Släng från en äldre flik gav 204. Kräver nu aktuell version. Samtidig läsmarkering kunde radera ändringar i utkast, nu delar skrivningarna kö. Rättade även kvarvarande kryss, felaktig bekräftelse vid massfel, Enter på knappar och Escape i dialoger. Mobilprovet efter återställning lämnade läsaren öppen med fel kommandon. Kontroll 32/33 före, 33/33 efter.
- Två flikar på samma utkast samt två testkonton. Anna kunde läsa Hugos brev, utkast och bilagor direkt med id. Detta följer README:s gemensamma postlåda och Drive. Skrivfönstret förklarar delningen. Utloggad åtkomst gav 401. Inloggningssättet har inte ändrats.
- Dator och mobil med regler, etiketter, svarsalternativ, skräppost, återställning, massändringar och arkivering. Även snabbklick, ångra/gör om, tangentbord, lång ämnesrad och bilaga på 5 MB. Ingen extern sändning. AI och kanalinställningar behöver ett separat prov.

### Verifiering och överlämning

- Chrome mot demo 8297. De nya kontrollerna provades i tio teman, ljust och mörkt, 390 och 1280 px. För Mail avsåg de 40 kombinationerna främst placering och åtkomst, för övriga två även utförda kommandon. Inte alla flöden i alla kombinationer. Kodgranskningen fokuserade på sparning, kommandon, versionskontroller och samtidighet. Demot stoppades. Testposter kan finnas kvar i demokopian.
- Samtliga 19 e2e-skript i package.json gröna inklusive Rita, Projekt och Wasm. Presentationer 61/61, Rita 44/44, Mail 33/33, Nytt 52/52. Mail och Nytt kördes om efter sista mobilrättningen. Sist npm test 349/349, inga överhopp. De två gamla Drive-proven om SVG gick igenom med rättningen från varv 1. Temaprovet 439/439 omfattar färgprover i Svartvit. Femton poster tillagda på /nytt. Jämförelser, källor och prioriteringar finns i [idélistan](ideer.md).
- Körloggar i var/design-kontroll/v5/slut och kompletteringar i prov. Git-metadata för arbetsträdet är skrivskyddade, även vid git reset. Använd `GIT_INDEX_FILE="$PWD/var/design-kontroll/v5/index" git status` tills ordinarie index kan läsas om från HEAD. Ordinarie status kan visa dubbla ändringar och markering.js som oregistrerad. Incheckat på design-lyft utan push eller driftsättning.

## 2026-12-20 · Varv 4 · Uppgifter, Projekt och Kontakter

**Nästa varv** börjar med startsidan/skalet/inloggningen, Drive och Skrivaren enligt turordningen efter Kontakter. Kontrollera först vilka ändringar för Drive, Skrivaren och Kalkylark som har kommit in från det andra arbetsträdet. Om de redan är genomgångna, ta skalet, Presentationer och Rita. Börja med sparning under långsamma svar.

### Sparning när sidan lämnas

- Nytt prov i `scripts/e2e-lamna.mjs`, del av `e2e:funktioner`. Chrome med aktiv tjänstearbetare och omedelbar omladdning, länk eller stängning efter inmatning. En annan klient läser det som sparats. Före rättning försvann bland annat titlar i Skrivaren, Presentationer och Rita vid omladdning och länkbyte. Stängning gav varierande resultat. Uppgifter hade reservkopia vid omladdning men missade länken. Drive använder ingen autosparning. Ett bekräftat namnbyte kunde utebli när fliken stängdes innan dialogens stängningshändelse.
- Tjänstearbetaren får en kopia av sista anropet och väntar på svaret med `waitUntil`. Samma vägar, session och versioner som tidigare. Därmed behövs inga fler POST-vägar eller små meddelanden med storleksgränsen för sendBeacon. Kalkylark avslutar giltig cellredigering. Drive börjar namnbytet när formuläret bekräftas. Mail sparar utkast utan utskick. Cache v14.
- Kalendern behåller ändrade utkast i lokal webbläsarlagring per konto tills de öppnas igen. Ingen automatisk bokning. Två stängda flikar gav först bara ett utkast. Separata nycklar och test av båda rättade det. Återställningen kräver fungerande lokal lagring.
- 24 av 24 kombinationer samt två kalenderutkast godkända. Dessutom bevarades 84 004 tecken i ett dokument och ämnet i ett redan sparat mejlutkast vid direkt navigering respektive omladdning i demo. Ingen garanti vid nätbortfall eller om en ny ändring måste vänta på föregående svar i en flik som försvinner. Det gäller även nytt mejl som ännu saknar id. Prova detta separat och lagra återställningsbara utkast utan att skriva över någon annans version. Omedelbar stängning i Wasm är inte verifierad.

### Meet

Två deltagare skickade ibland varsitt första anslutningserbjudande. I tolv parallella Chrome-prov på två CPU-kärnor gav alla fem fallen med återtagen förhandling timeout. Övriga sju fick bild. Lägre klient-id inleder nu, även när lokala mediespår saknas. Provet väntar på spår och bild, räknar erbjudanden och kontrollerar fjärrvideo med oförändrad tidsgräns. Efteråt noll av tolv timeout. Tio körningar i följd på kärna 10 och 11 med två samtidiga CPU-lastprocesser gav 19/19 varje gång. Lokala loggar i `var/design-kontroll/meet4/last4.log` till `last13.log`.

### Oberoende genomgång

- **Uppgifter.** Två samtidiga borttagningar kunde radera sista listan. Listkontroll och skrivningar sker nu i samma kö. Snabbtillägget förstår årtal, ISO-datum och nästa skottdag. Ett uttryckligt år kunde tidigare lämnas i titeln samtidigt som fel datum valdes.
- **Projekt.** XLSX med datum, procenttal och text bredvid CSV. Äldre dialoger kan inte längre skriva över nyare uppgifter. Titeln och ändringar mellan hämtning och liveanslutning följer med. Dubbla id:n och brutna beroenden rättade. POST använder samma versionskontroll som PUT. API-proven omfattar saknad inloggning (401), främmande ursprung (403), gammal version (409) och utebliven version (400). Projekt använder nu den befintliga ursprungskontrollen. Alla inloggade i kontoret har fortsatt gemensam åtkomst. Inloggningssättet är oförändrat.
- **Kontakter.** Granska CSV/vCard med namn, adress och skäl för utelämnade kontakter innan importen bekräftas. Flera rader i ett citerat fält kunde skapa en extra kontakt. Även andra telefonnumret bevaras. Samtidiga adressbyten kan inte tilldela samma e-post till två kontakter. Kolumnparning och sammanslagning återstår.
- Chrome mot demot på 8297. De nya funktionerna provades vid 390 och 1280 eller 1430 px, i ljust och mörkt läge och samtliga tio teman, 40 kombinationer per app. Matrisen föregick de sista justeringarna av liveanslutning och adresskö, som provades separat. Bland kantfallen i demot och testservrarna ingick tomma lägen, åäö och emoji, långa namn, snabbklick, tangentbord, ångra/gör om i textfält, bakåt, omladdning, två flikar och 5 000 CSV-rader. Inte varje funktion i varje kombination. Stora projekt, AI och kommentarer behöver fortsatt genomgång. Demot stoppades. Testposter kan finnas kvar i demokopian.

### Gemensam historik och kontroller

- Parallellvarvet finns nedan och dess idéer under respektive app i [idélistan](ideer.md). Där finns också jämförelser och källor. Den sammanslagna Wasm-varianten kör nio appar med lokal lagring, säkerhetskopia och återställning, fristående eller under /lokalt/. Framöver skrivs användarposter direkt i `web/nytt/nytt.json` enligt [formatet](nytt.md). De 56 befintliga posterna är kvar, inklusive Wasm och parallellvarvet. 20 tabellposter från varv 2–3 har flyttats. Varv 1 saknade tabell och fick sju poster från loggtexten. Tolv nya poster från varv 4 ger totalt 95.
- Svartvit behöll ofiltrerade färgprov, 439/439 temakontroller. De två gamla Drive-proven gäller SVG, som sedan varv 1 identifieras av innehållet men hämtas som bilaga vid direktöppning. Ingen ytterligare ändring av MIME-kod eller tester.
- Alla 19 webbläsarskript i package.json gröna. Uppgifter 82/82, Projekt 86/86, Kontakter 29/29, Nytt 52/52. Wasm väntade först på en importerad kontakt utan att bekräfta den nya dialogen. Efter kontroll av förhandsvisningen och bekräftelse passerade hela omkörningen, inklusive vCard, 20 MiB i Drive, återställning och omstart utan nät. Sist npm test 346/346, inga överhopp. Körloggar i `var/design-kontroll/varv4/slut/`.
- Ordinarie index är skrivskyddat även vid git reset. Kontrollera med `GIT_INDEX_FILE="$PWD/var/design-kontroll/varv4/index" git status`. Ordinarie status kan visa dubbla ändringar och den incheckade scripts/e2e-lamna.mjs som oregistrerad tills ordinarie index återställts. Ingen push eller driftsättning.

## Varv claude-1 (2026-12-20)

Gren `varv-claude`, arbetsträd `ting-claude`. Två delar: sidan Nytt i ting och
en genomgång av Uppgifter, Projekt och Kontakter. Drive, Skrivaren, Kalkylark
och temaväljaren är inte rörda (de hör till ett annat varv).

### Nytt i ting

- Ny sida `/nytt` (`web/nytt.html`, `web/nytt/app.js`, `web/nytt/nytt.css`)
  som läser `web/nytt/nytt.json`. Poster dag för dag, filter på typ och app,
  sökning, filter i adressen, `/` till sökfältet och Escape för att tömma.
- Nås från appväxlaren (och Mer på mobilen) och från skrivbordet. Kräver
  inloggning: utan session ger datafilen 404 och sidan går till inloggningen.
- Formatet står i `docs/utveckling/nytt.md` och vaktas av
  `tests/nytt/format.test.mjs`. `scripts/e2e-nytt.mjs` (`npm run e2e:nytt`,
  med i `kontroll`) provar sidan i Chrome.
- Tjänstearbetaren: cachenamn `ting-skal-v10`. Sidans filer ligger i en egen
  lista som får saknas vid installation, eftersom de kräver inloggning och
  `cache.addAll` annars fäller hela installationen för en utloggad.
- Filmknappen visar skrivbordets film på `/nytt`, som saknar egen film.
- Under arbetet: `page.route` i Playwright fångar inte anrop som
  tjänstearbetaren gör. Felfallen i e2e-skriptet körs därför i en flik med
  `serviceWorkers: 'block'`.

### Upplägg för genomgången

Tre parallella förgreningar, en per app, var och en med egen demokopia (egen
datakatalog och port) och avgränsade filer. Skärmbilder ligger i
`var/design-skarmbilder/claude-1/<app>/` (inte incheckade).

### Iakttagelser i delade filer som inte är åtgärdade

- `web/service-worker.js` / `web/kontor/autosparning.js`: anrop i `pagehide`
  kommer inte fram i Chrome när tjänstearbetaren styr sidan. Två förgreningar
  såg det oberoende av varandra. Rättat för Projekt och kringgått i
  Uppgifter; inte provat i Skrivaren, Presentationer och Drive.
- `web/kontor/besked.js` saknar åtgärdsknapp (hindrar Ångra).
- `server/lagring.mjs`: `initialer()` kan ge en emoji som initial.
- `web/kontor/mobil.css` väljer Kontakters detaljvy på `.katalog-rad.vald`,
  vilket håller kvar en knapp inuti en knapp; samma mönster finns för
  arkivknappen i Uppgifters listrad.
- `web/kontor/mobil.css` har en projektregel (`.projekt-ram .uppgiftsrad`)
  som hör hemma i `projekt.css`.
- `e2e:projekt` saknades i `kontroll`-kedjan; tillagd i det här varvet.

### Uppgifter

**Provat i Chrome** (demokopia på port 8295, egen datakatalog): alla vyer och
funktioner på skrivbord (1280) och telefon (390), ljust och mörkt, i ting,
8-bit, Svartvit, Candy, LibreOffice och Flower Power; e2e-kontrollen går
igenom alla tio teman på 390 px. Kantfall: tomma lägen, långa namn utan
mellanslag, å/ä/ö, emoji, HTML i titlar, dubbelklick, dubbel Enter,
bakåt/framåt, omladdning mitt i en redigering, två flikar, djuplänkar,
ogiltiga adresser, tangentbord, dra-och-släpp, flerval.
Skärmbilder: `var/design-skarmbilder/claude-1/uppgifter/`.

**Fel (symptom → orsak → rättning → kontroll)**

| Symptom | Orsak | Rättning | Kontroll |
| --- | --- | --- | --- |
| Ändring försvann om man genast valde en annan uppgift | fördröjd sparning läste fälten efter bytet | fälten läses av direkt och sparas före bytet | e2e ”en ändring sparas även om man genast väljer…” |
| Ändring försvann vid omladdning inom en halv sekund | inget sparades när sidan lämnades | utkast i fliken som sparas när sidan öppnas igen (+ direkt sändning) | e2e ”en ändring mitt i en redigering sparas vid omladdning” |
| ”Ändrats i en annan flik” efter dubbelklick på kryssruta | två skrivningar med samma version | alla skrivningar går i kö och läser versionen när de står på tur | e2e ”dubbelklick … inget falskt konfliktbesked” |
| Lång titel utan mellanslag gjorde listan 1100 px för bred; rader hamnade under panelen | rutnätskolumn utan `minmax(0, 1fr)` | CSS | e2e ”ett långt namn … spränger inte listan” |
| Nästa tillfälle dubblerades när en återkommande uppgift bockades av igen | ingen koppling till den redan skapade | `nastaId` på uppgiften, ägs av servern | `tests/uppgifter-api/upprepning.test.mjs` |
| Delmoment försvann på nästa tillfälle | kopian fick `delmoment: []` | kopieras obockade med nya id:n | samma testfil |
| Intervall/slutdatum i upprepning nollställdes vid redigering | panelen skickade bara `{typ}` | befintlig upprepning behålls om typen är densamma | e2e ”upprepningens intervall och slutdatum behålls…” |
| Snabbtillägg i I dag hamnade i arkiverad lista och syntes inte | `listor[0]` oavsett arkiv | första icke arkiverade | e2e ”snabbtillägget hoppar över arkiverade listor” |
| ”i dag” och ”i morgon” (särskrivet) tolkades inte; `\b` räknar inte å/ä/ö | reguljära uttryck | ny modul `web/uppgifter/snabbdatum.js` | `tests/uppgifter/snabbdatum.test.mjs` + e2e |
| Fokus hoppade till sidans början efter avbockning med tangentbord; listan blinkade och tappade rullning | listan tömdes och byggdes om med laddningsruta | tyst omläsning, fokus återställs | e2e ”fokus stannar i listan…” |
| Slutförda fälldes ihop vid varje ändring | `open = false` vid varje omritning | läget sparas | e2e ”Slutförda förblir utfälld…” |
| Omladdning gav alltid I dag; bakåt på mobil lämnade appen | ingen adress/historik | `?vy=`/`?uppgift=` + pushState | e2e ”omladdning behåller vyn…”, ”bakåtknappen stänger…” |
| Dubbel Enter kunde ge två uppgifter | ingen spärr under sparning | spärr | provat för hand |
| Nätfel vid arkivering/ny lista/borttagning gav ohanterat fel | saknad try/catch | besked | läst kod |

Dessutom: ett tomt titelfält ger nu besked och återställs i stället för att
tyst blockera sparning av övriga fält; flerval gör en omläsning i stället för
en per uppgift; servern läser varje ansvarig en gång per listning; död kod
borttagen (`jag` hämtades men användes inte, nu används den).

**Nya funktioner:** Tilldelade mig; byt namn/arkivera/ta bort lista från
listhuvudet; fler datumfraser; adress och historik; omläsning vid fokus;
Escape stänger uppgiften.

**Iakttaget i delade filer (inte rört)**

- `web/service-worker.js`: så länge tjänstearbetaren har en `fetch`-lyssnare
  når `fetch(..., { keepalive: true })` och `navigator.sendBeacon` från
  `pagehide` aldrig servern i Chrome 158 (prövat: utan tjänstearbetare kommer
  de fram). Alla appar som vill spara när sidan lämnas berörs. Uppgifter
  kringgår det med ett utkast i `sessionStorage`.
- `web/kontor/besked.js` saknar åtgärdsknapp, vilket hindrar ”Ångra”.
- `web/kontor/mobil.css`: på 390 px tar Uppgifters navigering mycket höjd;
  jag lade listorna på en svepbar rad i appens egen CSS.

**Inte gjort / inte kontrollerat**

- Arkivknappen i listraden är en knapp inuti en knapp (ogiltig HTML, fungerar men är otydlig för skärmläsare). Listhuvudets knapp är nu huvudvägen.
- Påminnelser är fortfarande bara ett besked i öppen flik.
- En uppgift som får nytt datum ligger kvar i I dag/Kommande tills vyn läses om (avsiktligt medan den redigeras).
- Dra-och-släpp på riktig pekskärm och skärmläsare är inte provade. Safari och Firefox är inte provade.
- Stängs fliken helt (inte omladdning) inom en halv sekund efter en ändring kan ändringen gå förlorad, se tjänstearbetaren ovan.

### Projekt

Demokopia på port 8296 med egen datakatalog. Chrome via playwright-core, skrivbord 1280 px och telefon
390 px, ljust och mörkt, temana ting, 8-bit, Svartvit, Candy, Microsoft, LibreOffice och Flower Power.
Skärmbilder i `var/design-skarmbilder/claude-1/projekt/` (01–11 före, 20–31 efter).

#### Prövat

Tom lista, nytt projekt med dubbelklick (en dialog, bra), långa namn med å/ä/ö och emoji i projekt,
fas och uppgift, zoom vecka och månad, dialogen, tangentbord på staplar, omladdning direkt efter en
ändring, bakåtknappen, två flikar med öppen dialog, beroenden i cirkel, slutdatum år 2226 och 9999,
trasiga sparningar mot API:t, ogiltigt id, fel metod, tryck på stapel med finger.

#### Fel och rättningar

Varje fel fick först en kontroll som föll, sedan rättningen.

| Symptom | Orsak | Rättning | Kontroll |
| --- | --- | --- | --- |
| Ändring borta efter omedelbar omladdning eller länk | Autosparningen väntar 700 ms; anropet som skickas vid `pagehide` avbryts av Chrome, också med `keepalive` när tjänstearbetaren styr sidan | `sendBeacon` när sidan lämnas; servern tar emot POST på `/api/projekt/:id` med samma versionskontroll som PUT | e2e "en ändring överlever…" (2), `tests/projekt-api` |
| Öppen dialog försvann när någon annan sparade | `window.location.reload()` vid varje fjärrsparning | Ny version hämtas in i den öppna sidan utan omladdning; egen sparning väntas in så att den inte ser ut som någon annans | e2e "en öppen dialog överlever…" (2) |
| Rader smalare än listan, kolumner i otakt, rader 12 px ovanför staplarna | `button` utan bredd, ram och typsnitt; listans och schemats huvud olika höga | CSS: full bredd, gemensam huvudhöjd | e2e tre layoutkontroller |
| Projekt med årtal 9999 gick inte att öppna | En DOM-nod per dag, miljontals | Schemat ritar högst tre år och säger till; dialogen stoppar längre uppgifter | e2e "datum långt fram…" (4) |
| Kritisk linje försvann | Beroenden i cirkel gick att välja | Spärrade val i dialogen; servern bryter cirklar | e2e, `tests/projekt/sanera` |
| Enter på stapel gjorde inget | Öppning bara på `pointerup` | `click` utan pekare öppnar; fokus återställs efter omritning | e2e |
| Klar med 0 % | Fälten oberoende | Kopplade i dialogen | e2e (3) |
| Formler i CSV | Inget skydd | Apostrof före `= + - @`, citat vid semikolon; egen modul `csv.js` | `tests/projekt/csv` |
| Sparning med `uppgifter` som text tömde projektet | `{...befintlig, ...indata}` utan formkontroll | Fält som inte är listor ignoreras | `tests/projekt/sanera`, `tests/projekt-api` |
| Uppgift kunde peka på fas som inte finns | Bara id-formen kontrollerades | Kontroll mot projektets faser | `tests/projekt/sanera` |
| Tomt projekt utan vägledning | Inget tomt läge | Kort med förklaring och knappar | e2e (2) |

Mindre: långa fasnamn kortas med punkter, datum radbryts inte i 8-bit, "Ta bort" i projektlistan kan
inte tryckas två gånger, ett borttaget projekt i adressen leder till listan, månadens namn följer med
vid rullning, raderna i schemat är 48 px på telefon så att 44 px höga staplar inte går in i varandra.

#### Nya funktioner

1. Projektets läge: `web/projekt/lage.js` (rena funktioner, delas med servern), rad ovanför schemat,
   märkning av försenat i lista och schema, läge och mätare i projektlistan.
2. Tangentbord och Idag: pilar flyttar en dag, skift ändrar slutdatum, knappen Idag, schemat öppnas
   vid dagens datum.

#### Inte gjort

- Kritisk linje i Svartvit, fasfärger som följer temat, kontrast på ej påbörjade staplar i mörkt läge.
- CSV med semikolon för svenskt Excel (ändrar ett format andra kan förlita sig på; behöver beslut).
- Riktig Chrome med inloggad profil och skärmläsare är inte provade; allt är kört i huvudlös Chrome.
- Dra med finger på en riktig telefon är inte provat, bara tryck i emulerad pekskärm.
- `sendBeacon` är provad vid omladdning och länk, inte vid stängd flik eller på iOS.

### Kontakter

**Provat i Chrome** (playwright-core, demokopia på port 8298 med egen datakatalog): lista, sök, filter, grupper, favoriter, ny/redigera/ta bort, import (.csv, .vcf) och export, på 1280 px och 390 px, ljust och mörkt, i ting, 8-bit, Svartvit, Candy och Flower Power. Kantfall: tomt sökresultat, mycket långt namn med å/ä/ö och emoji, dubbelklick på Spara och Visa fler, bakåtknapp, omladdning, två flikar (samtidig ändring och borttagning), tangentbord genom formuläret och listan. Skärmbilder i `var/design-skarmbilder/claude-1/kontakter/`.

**Fel och rättningar** (kontroll inom parentes; alla skrevs och sågs röda före rättningen)

| Symptom | Orsak | Rättning |
| --- | --- | --- |
| .vcf saknade extra telefon, adress, födelsedag, grupp; import tappade även anteckning | `genereraVCard`/`tolkaVCardText` kände bara sex fält | TEL×2, ADR, BDAY, CATEGORIES, NOTE åt båda håll, `item1.`-prefix och `\N` (tests/personer-api/genomgang.test.mjs, två tester) |
| CSV med BOM eller semikolon: alla rader hoppades över | rubriken lästes som `\ufeffnamn`; bara komma som skiljetecken | BOM tas bort, skiljetecken väljs ur rubrikraden, fler kolumner och för-/efternamn (samma fil) |
| Exportera alla gav högst 200 personer | gick via sökningen med `limit: 200` | `listaAllaPersoner` (samma fil) |
| Import av 230 rader tog 6 s | hela katalogen lästes från disk två gånger per rad | upptagna adresser läses en gång; 0,3 s |
| Sök på telefonnummer gav inget | bara namn, e-post, företag, titel jämfördes | fler fält, sifferjämförelse för nummer (API-test + e2e) |
| "banan" gick att spara som födelsedag | bara längdbegränsning | `giltigFodelsedag`, 400 vid fel; gamla ogiltiga värden töms i stället för att låsa posten (API-test) |
| Alla nya kontakter blev blå (#1a73e8) | formuläret skickade alltid färgväljarens standardvärde | färg skickas bara om användaren valt en (e2e) |
| Grupp syntes inte hos kontakten | fältet saknades i detaljvyn | tillagt (e2e) |
| Trasigt tecken (halv emoji) i bokstavsskenan | `namn[0]` på ett surrogatpar | `bokstavFör`, emoji/siffror under # sist (e2e) |
| Bakåtknappen lämnade Kontakter; omladdning tappade vald person | valet fanns bara i minnet | `?person=<id>` med pushState/popstate, direktlänk även till personer utanför första sidan, besked om personen är borta (e2e, också mobil) |
| Sent söksvar skrev över nyare | ingen ordningskontroll | löpnummer per läsning (e2e med fördröjd rutt) |
| Dubbelklick på Visa fler gav dubbletter | två parallella hämtningar med samma offset | spärr + dubblettfilter (e2e) |
| Stjärnmarkering fällde ihop listan till 50 rader | hela listan lästes om | raden uppdateras på plats, rullningsläget behålls, spärr mot dubbelklick, felhantering (e2e) |
| Ändring i annan flik: formuläret fastnade på "Kontakten har ändrats" | versionen uppdaterades aldrig | förklarande besked, version från svaret, spara igen eller avbryt (e2e) |
| Borttagen i annan flik: "Hittades inte" och formuläret kvar; nätfel gav ohanterat fel | 404 behandlades som fel, inget try/catch | 404 räknas som borttagen, felbesked vid nätfel (e2e) |
| Antal visades som "50+ personer" | `totalt` från servern användes inte | "50 av 230 personer" (e2e) |
| Ingen pilnavigering, otydligt fokus i listan | saknades | pilar, Home/End, fokusram (e2e) |
| Texten i "Nytt mail", "Exportera .vcf", "Exportera alla" satt upptill i knappen; stjärnorna stod ojämnt | länkar utan centrering; textkolumnen fyllde inte raden | CSS i kontakter.css (skärmbild) |

**Nya funktioner**: Födelsedagar (vy + `GET /api/personer/fodelsedagar?idag=&dagar=`, 29 februari firas den 28 andra år), Kopiera-knappar, länk till person. Kontroller i `scripts/e2e-kontakter.mjs` inklusive 390 px (sidspill, 44 px tryckytor) och kontrast ≥ 4,5 i alla tio teman, ljust och mörkt.

**Inte gjort / inte kontrollerat**
- Kontakt utan e-post, dubblettsammanslagning, papperskorg, utkast i formuläret: se idélistan.
- Stjärnknappen ligger i radens `<button>` (knapp i knapp, ogiltig HTML). Fungerar i Chrome med mus och tangentbord, men bör göras om till en rad med två syskonknappar; kräver ändring i den delade mobil-CSS:en som väljer på `.katalog-rad`.
- Initialerna kan bli en emoji (delad `server/lagring.mjs`, inte rörd).
- Bara Chrome är provad. Skärmläsare är inte provad.
- Rättningarnas e2e-kontroller sågs röda mot orättad klient (första körningen 15/28 gröna; kapplöpningarna dessutom visade separat mot ursprunglig `app.js`: fel sökträff, 98 rader varav 74 unika, 50 rader efter stjärnmarkering). Kontrollerna för de nya funktionerna skrevs före koden men kördes första gången när klienten redan var ändrad.

## 2026-12-20 · Varv 3 · Meet, Kalender och startsidan/skalet/inloggningen

**Nästa varv börjar med Drive, Skrivaren och Kalkylark** om parallellvarvet för Uppgifter, Projekt och Kontakter är infört. Kontrollera sammanslagningen först, även posterna för /nytt. Börja sedan med blandade ZIP-urval, nätavbrott vid sparning och stor XLSX-import.

### Meet

- Mikrofon och kamera kan väljas i lobbyn och växlas med Ctrl/Cmd+D respektive Ctrl/Cmd+E i samtalet. Förhandsvisningen följer valen. Ett sent svar på en kameraförfrågan efter att man lämnat mötet stoppas. Vid insläpp skickas medieläget på nytt.
- Utkast rensas vid rumsbyte. Långa namn och reaktioner ryms på mobil. En gammal anslutning kan inte längre koppla bort sin ersättare. Servern kontrollerar att en aktiv anslutning tillhör rätt konto även vid mötesåtgärder.
- Fjärrvideo gav bild i sluttestet. Den tidigare sporadiska fördröjningen kunde inte återskapas och är inte avskriven. Chrome använde syntetisk kamera och mikrofon. Insläpp simulerades i webbläsartestet. Prova framöver hela väntrummet med två konton, fysisk skärmdelning och stora chattbilagor.

### Kalender

- Duplicera skapar en fristående händelse av det valda tillfället med deltagare men utan svar eller upprepning. En eventuell möteslänk får ett eget rum. Duplicering spärras medan sparning pågår. Intervall kan anges från 1 till 365 dagar, veckor, månader eller år.
- Redigering av en serie bevarar första datumet, befintligt rum och deltagarnas svar. Svar sparas separat och uppdaterar versionen utan att flytta förekomsten. Händelser över veckogräns syns även när veckan börjar mitt i tillfället. En timme från 23.30 slutar nästa dag.
- För korta månader används närmast möjliga dag i just den månaden. Mars återgår till den 31:a efter februari och skottår får tillbaka den 29:e. ICS-import redovisar även tolkade poster efter gränsen 200 och räknar bara lyckade förenklingar. Ett prov med 201 poster visade först fel totalsumma. En fil på 3 MiB avvisades med felbesked.
- Kalendern använder lokala datum och tider. Vid omladdning försvinner osparade utkast. En ändring i en serie gäller hela serien. Prova även pekdragning och avbrott vid borttagning.

### Startsida, skal och inloggning

- Filnamnssökning filtrerar dokument, kalkylark och presentationer direkt på sidan. Övriga listor och applänkar finns kvar om en lista inte kan läsas. Dubbelklick gav två skapandeanrop före rättning. Nu spärras knappen under anropet och blir tillgänglig igen vid fel.
- Appar och Mer flyttar fokus till första appen. Piltangenter, Home, End, Enter och mellanslag fungerar. Escape återför fokus till rätt knapp. Skalcachen höjdes till v13.
- Inloggningen fick tydligare etiketter, större knappar, egen lokallänk, fältnära fel och fokus på beskedet om mejllänk. En lång adress ryms på mobil. Inga ändringar av autentiseringsreglerna. Riktig lösenordsinloggning och utloggning provades, mejlbegäran simulerades utan utskick.
- Serverns befintliga modell är en delad arbetsyta för inloggade. Startsidan hämtar gemensamma listor trots rubriken Mina filer. Ingen ändring av delningsmodellen. Fullständig genomgång av publika länkar återstår.

### Verifiering och gränser

Chrome på demot på 8297 vid 390 och 1280 px i ljust och mörkt läge, samtliga tio teman för de nya funktionerna. Bland övriga prov i urval ingick tom sökning, långa namn, åäö och emoji, dubbelklick, ångra/gör om i textfält, tangentbord, bakåt, omladdning och två flikar med versionskonflikt. Alla funktioner och kantfall provades inte i alla kombinationer. Oberoende granskning ledde till extra kontroller för sena mediesvar, duplicering under sparning, månadsslut och mellanslag. Demot stoppades. Testobjekt kan finnas kvar i demokopian.

Samtliga 18 webbläsarskript i package.json gröna med egna testservrar. Meet 18/18, Kalender 21/21, inloggning 14/14, teman 439/439 inklusive ofiltrerade färgprov i Svartvit. Wasm provade även filsökning och appväxlare fristående och under /lokalt/ vid 1440 och 390 px, omstart utan nät och återställning. Sist npm test 300/300 utan överhopp. Båda gamla Drive-testerna är gröna. I varv 1 togs SVG bort ur listan för direktvisning, MIME-identifieringen var korrekt. Inga nya Drive-ändringar behövdes.

Lokala testloggar i var/design-kontroll/varv3/slut/. Ordinarie Git-index är skrivskyddat även för git reset. Kontrollera med GIT_INDEX_FILE="$PWD/var/design-kontroll/varv3/index" git status. Ordinarie status kan visa dubbla ändringar och redan incheckade nya filer som oregistrerade tills indexet återställts. Ingen push eller driftsättning.

## 2026-12-20 · Varv 2 · Presentationer, Rita och Mail

**Nästa varv börjar med Meet och Kalender.** Tredje platsen är Uppgifter enligt turordningen. Kontrollera först om parallellvarvet för Uppgifter, Projekt och Kontakter har införts och hoppa i så fall vidare till startsidan/skalet/inloggningen. Börja med fjärrvideo i Meet och återkommande kalenderhändelser över sommartidsbytet.

### Presentationer och Rita

- Ett fördröjt svar kunde få den egna liveaviseringen att ladda om sidan innan nästa ändring skickades. Båda apparna inväntar nu sparningskön, hämtar versionen vid sändning och varnar vid omladdning tills ändringarna är bekräftade. Det går att avbryta omladdning. Bekräftar man den kan osparad text gå förlorad.
- Gemensam autosparning behåller väntande ändring vid läsfel, undviker extra försök efter en nyare lyckad sparning och tar bort lyssnare vid stängning. Testerna visade först tre fel. Fördröjda svar provades både i demot och i båda apparnas e2e.
- Presentationer fick sökning via Visa och Ctrl/Cmd+F i text, grupper, tabeller och talaranteckningar. En träff per bild visas med utdrag. Ångra återställer titeln. Tabelltext sparas även med fokus kvar. Tangenter flyttar inte längre objekt bakom dialog eller bildspel och översikten hoppar inte en extra bild. Misslyckad sparning stoppar hämtning av föråldrad PPTX.
- Grupper förlorade objekt vid sparning. Rita tappade hela gruppen och Presentationer tappade bland annat undergrupper, media och objekt efter det femtionde. Servern bevarar nu undergrupper och små relativa mått. Avgruppering tar hänsyn till rotation i den delade modellen. Redan förlorat innehåll återskapas inte.
- Rita fick Markera alla på sidan via Format och Ctrl/Cmd+A. Jämn fördelning fanns redan. Pennstreck syns i grupper och sparas med högre precision. Vid fler än 2 000 punkter fördelas urvalet över hela strecket. Även fingerritning, mobilminiatyrer och ångring av titel och sista tillagda sidan rättades.

### Mail

- Olästa och Med bilaga kan kombineras med fritext. Sökfältet förstår även har:bilaga. Filtren avser tråden, så det olästa brevet och brevet med bilaga kan vara olika brev.
- Fortsätt utkast använder versionen efter läsmarkering. Stäng väntar på sparning, ändringar under sparning köas och upprepat Skriv behåller pågående brev. Utkast med bara bilaga sparas. Osparat ger varning vid omladdning. Oberoende granskning hittade även ett sent nätfel som ersatte nyare sökresultat, nu rättat och regressionstestat.

### Verifiering och gränser

Chrome mot demot på 8297, 390 och 1280 px, ljust och mörkt, alla tio teman för varje ny funktion (40 kombinationer per app). Övriga flöden i urval. Tomma lägen, långa namn, åäö och emoji, dubbelklick, ångra/gör om, tangentbord, bakåt, omladdning och två flikar ingick. Även nekad PPTX på 33 MiB, 60 000 ritpunkter och hämtning av en Drive-bilaga på 5 MB efter omladdning. Ett snabbt filterprov fick timeout en gång. Både en långsammare och en ny snabb körning gick igenom. Demot stoppades. Testobjekt kan finnas kvar i demokopian. Inga externa utskick.

Alla 18 webbläsarskript kördes med egna testservrar. Första omgången grön. Efter rättningen för sena nätfel fick Meet en timeout i väntan på första fjärrbilden i den parallella körningen. Två separata omprov gick igenom, 9/9 båda gångerna. Presentationer 53/53, Rita 37/37, Mail 23/23, teman 431/431 inklusive ofiltrerade färgprov i Svartvit. Sist npm test 294/294 inklusive båda tidigare Drive-felen, inget överhoppat. Lokala körloggar i var/design-kontroll/varv2/slut/. Skalcachen höjd till v11.

Alla menyval, filformat och kombinationer har inte provats. Kodgranskningen fokuserade på sparning, indata, gruppering, liveuppdatering och brevflöden. Servern kontrollerar inloggning och versioner. Fullständig kontroll mellan olika konton, samtidig ändring av samma utkast, PNG-export med Drive-bilder och PPTX-returprov återstår. Inloggningen är oförändrad.

Ordinarie Git-index är skrivskyddat även för git reset. Separat index i var/design-kontroll/varv2/index. Kontrollera git diff HEAD och oregistrerade filer före nästa varv om ordinarie status visar dubbla ändringar. Ingen push eller driftsättning.

## 2026-12-20 · Varv 1 · Drive, Skrivaren och Kalkylark

**Nästa varv börjar med Presentationer, Rita och Mail.** Prova först två köade sparningar med fördröjt svar i Presentationer. Jämför med kontrollen i scripts/e2e-dokument.mjs. Kontrollera även att ritningar och brevutkast överlever omladdning.

### Drive och skalet

- Nytt är Markera alla för aktuell vy, med knapp och Ctrl/Cmd+A när fokus finns i katalogen.
- Båda gamla Drive-testerna föll för att serverns lista över typer för direktvisning innehöll SVG. MIME-identifieringen var korrekt. Både enhets- och API-testet har behållits oförändrade. Direktöppning ger nu bilaga, även för delade filer. Chrome kan fortfarande visa SVG som bild i förhandsvisningen.
- Knappen Ny öppnade och stängde menyn i samma klick. En fördröjd sökning kunde ersätta den nyvalda vyn och en tom träfflista behålla markeringsraden. Långa sökord gav sidrullning på mobil. Alla fyra felen är rättade.
- En flerfilsuppladdning behåller nu ursprungsmappen även vid navigering. Misslyckad massborttagning ger besked. Delningsdialogen behåller bekräftad länk vid återöppning och visar fel när återkallning nekas.
- Svartvit filtrerade färgproven efter att rätt accent hade beräknats. Undantog proverna från gråskala, kontrollerade även föräldrarnas filter och höjde skalcachen till v10.

### Skrivaren

- Sök och ersätt visar träffen med omgivande text i dialogen och har valbart skiftläge. Webbläsarens textsökning kunde inte hitta text bakom den modala dialogen.
- Ersättning hittar ord över formatgränser och använder första tecknets format. Varje ersättningskommando ångras separat. Utan träff behålls Gör om.
- Osparade ändringar ger möjlighet att avbryta omladdning. Två täta sparningar använder nu senaste bekräftade version och varningen ligger kvar tills kön är klar. Oberoende granskning provade även 10 000 slumpfall av textbyte över formatgränser.

### Kalkylark

- Sökning kan matcha hel cell och skilja på stora och små bokstäver. Dialogen visar träffens adress även på mobil.
- Enter söker vidare. Ersättning behandlar dollartecken bokstavligt, respekterar bladskydd och bevarar Gör om vid noll träffar. Samlade ändringar räknar om en gång.
- Köade sparningar använder föregående svar och en äldre sparning kan inte kvittera nyare ändringar. Pågående cellutkast skyddas vid omladdning. Varningen låter användaren stanna kvar, den lagrar inte utkast efter en bekräftad omladdning.

### Verifiering och gränser

Chrome mot demokopian på 8297. De nya funktionerna provades vid 390 och 1280 px i ljust och mörkt läge i alla tio teman, 40 kombinationer per app. Övriga flöden provades i urval. Bland kantfallen ingick tomma vyer, långa namn, åäö och emoji, dubbelklick, tangentbord, två flikar, bakåt och omladdning. Drive provades med 5 MB text, ZIP, delningsändringar och papperskorg. Skrivaren provades med ångra/gör om och avvisad DOCX på 33 MiB, Kalkylark med 10 000 inklistrade värden. Demoprocessen stoppades. Testobjekt kan finnas kvar i demokopian.

Samtliga 18 e2e-skript i package.json kördes inklusive Projekt, Rita och WASM. Alla gick igenom. Drive 34/34, Skrivaren 47/47, Kalkylark 33/33 och teman 431/431. Därefter gick npm test igenom med 287/287 utan överhoppade tester. De automatiska skripten kör egna testservrar. Lokala körloggar finns i var/design-kontroll/varv1/.

Alla menyval och filformat har inte provats i varje kombination. Kodgranskningen fokuserade på redigering, sparning, vybyten, delning och serveranrop. Fullständig behörighetsgranskning och stor XLSX-import återstår. Inloggningsbeteendet och lagringsformaten är oförändrade.

Git-registret för arbetsträdet var skrivskyddat. Incheckningarna ligger på design-lyft. Vid kvarvarande skrivskydd kan ett gammalt ordinarie index visa dubbla ändringar. Kontrollera git diff HEAD och oregistrerade filer före nästa varv. Separat index för detta varv finns i var/design-kontroll/varv1/index. Ingen push eller driftsättning.

## Varv claude-4: korsgranskning och nya funktioner i Uppgifter, Projekt, Kontakter och skrivbordet

Gren: `varv-claude` i arbetsträdet `/home/hugo/ting-claude`. Arbetet gjordes
mot en egen demokopia på port 8295 med egen datakatalog; den skarpa tjänsten
på port 8195 rördes inte.

Uppdraget var att korsgranska Codex arbete i Uppgifter, Projekt, Kontakter och
på startsidan, leta fel med verklig data, jämföra med etablerade program och
sedan bygga två till tre nya funktioner per app.

### Så granskades det

En demokopia seedades med data som liknar skarp användning:

- ett projekt med 300 uppgifter i tio beroendekedjor om trettio steg, åtta
  faser och en milstolpe sist i varje kedja,
- 2 000 importerade kontakter med å, ä, ö, emoji och avsiktliga dubbletter,
  samt kontakter med och utan födelsedag,
- återkommande uppgifter över månadsskifte, skottår och sommartidsskifte,
- en post med ett unikt sökord i var och en av de elva apparna, för att pröva
  den globala sökningen.

Proven kördes i Chrome mot demokopian, på 1280 px och 390 px, i ljust och
mörkt läge och i minst tre teman med Svartvit som ett av dem.

### Fel som hittades och rättades

Varje fel fick först en kontroll som visade felet, sedan en rättning, sedan en
grön kontroll.

#### 1. Månads- och årsserier drev bakåt för gott (Uppgifter)

En uppgift som upprepades den 31:e varje månad gav kedjan
`2026-01-31 → 2026-02-28 → 2026-03-28 → 2026-04-28 → …`: när februari klämde
datumet till den 28:e räknades alla följande förekomster från det nya datumet.
Samma sak för en årlig uppgift den 29 februari, som efter ett skottår aldrig
kom tillbaka till den 29:e.

Orsaken satt i `nastaUpprepning` i `web/kontor/tid.js`, som räknade från förra
förekomsten. Rättningen ger serien ett ankare — ursprungsdagen — som ligger
kvar så länge serien och förfallodagen är oförändrade, och som flyttas med om
användaren byter datum eller intervall. Ankaret saneras i `server/lagring.mjs`
och sätts i `server/uppgifter.mjs`. Kalenderns `upprepningsinstanser` skickar
aldrig något ankare och påverkas därför inte.

Kontroller: tre nya tester i `tests/uppgifter-api/upprepning.test.mjs`.

#### 2. Utskrift kraschade i vyn Födelsedagar (Kontakter)

Varken ett kort eller hela listan gick att skriva ut från Födelsedagar; sidan
gav `Invalid time value` och utskriften avbröts. `skrivUt` skickade hela
personen till `födelsedagsrad` i stället för personens `födelsedag`-objekt, så
datumet blev `undefined`. Rättat, och `födelsedagsrad` tål nu skräp i stället
för att kasta.

Samtidigt hämtar utskriften av hela listan 200 poster per sida i stället för
50: med 2 022 kontakter tog utskriften tidigare 41 anrop och 5,5 sekunder.

Kontroller: två nya i `scripts/e2e-kontakter.mjs`.

#### 3. Klardatum sattes aldrig, och fältet öppnades tomt (Projekt)

En uppgift som markerades som klar fick inget klardatum, och en redan klar
uppgift öppnades med tomt datumfält eftersom `visaKlardatum()` anropades före
värdet sattes. Servern stämplar nu dagens datum vid övergången till klar
(`server/projekt.mjs`), men hittar inte på ett datum åt en uppgift som redan
var klar utan ett. Ett rensat datum förblir rensat.

Kontroller: ett nytt test i `tests/projekt-api/api.test.mjs` och två nya i
`scripts/e2e-projekt.mjs`.

#### 4. Den lokala servern läste bara ett värde per parameter (WASM-läget)

Upptäckt när `npm run e2e:wasm` kördes efter att urvalsexporten byggts.
`wasm/karna.js` lade frågesträngens parametrar i en `Map`. En `Map` saknar
`getAll` och kan bara hålla ett värde per namn, så `?id=a&id=b` gav ett
undantag i stället för en fil, och `#exportera-alla` i Kontakter slutade
fungera lokalt. Parametrarna hanteras nu av en egen klass som behåller alla
värden och stöder `get`, `getAll`, `has` och iterering.

Kontroll: `scripts/e2e/wasm-office.mjs` exporterar nu också ett urval med två
`id` i frågesträngen och räknar korten i svaret.

### Vad som prövades och visade sig vara i ordning

Det här hittades inga fel i, och det är värt att skriva ned så att nästa varv
inte gör om samma arbete:

- **Kapplöpningar.** Två konton som samtidigt ändrar samma uppgift, bockar av
  samma återkommande uppgift, ändrar samma projekt eller slår ihop samma
  kontakter ger 200 och 409 — aldrig två svar som båda lyckas. Den avbockade
  återkommande uppgiften gav exakt två förekomster, inte tre.
- **Papperskorgen läcker inte.** En borttagen kontakt med unika värden i namn,
  anteckning, telefon och grupp syns inte i personsökningen, grupplistan,
  födelsedagarna, kontaktlistan, vCard-exporten eller vid direktläsning.
- **Sammanslagning tappar inga fält.** Avvikande värden hamnar i anteckningen,
  ett tredje telefonnummer listas, etiketter slås ihop.
- **Global sökning.** Med en post per app hittades exakt elva träffar fördelade
  över alla elva apparna, i både `ting`/1280 px och `svartvit`/390 px.
- **Beläggningsräkningen** i uppföljningen räknar överlapp rätt, inklusive
  gemensam slut- och startdag.
- **Prestanda.** Projektet med 300 uppgifter laddar på 252 ms och ritar 290
  staplar, 290 pilar och 300 listrader utan sidspill. Katalogen med 2 022
  kontakter svarar på 122–170 ms.

Uppföljning i varv 11. Beräkningen har nu ändrats enligt beskrivningen överst i loggen.

En iakttagelse som inte rättades i parallellvarvet: `beräknaKritiskLinje` mäter varaktighet, inte
planens datum, och ser därför inte luckorna i tidsplanen. Semantiken lämnades
orörd eftersom befintliga tester bygger på den. I stället byggdes marginalen,
som räknar på datumen och svarar på samma fråga ärligare. Båda visas nu.

En andra iakttagelse: Uppgifter har inga underuppgifter i flera nivåer, bara
ett platt `delmoment`-fält. Beskrivningen av tidigare varv stämmer inte på den
punkten.

### Nya funktioner

#### Uppgifter

- **Etiketter.** Fria ord på en uppgift, högst tio, sanerade och utan
  dubbletter. Filterraden visar alla etiketter i arbetsytan; flera valda
  etiketter smalnar av urvalet. Etiketter ingår i serverns `q`-sökning och
  har en egen `etikett`-parameter. Nytt API: `GET /api/uppgifter/etiketter`.
- **Klockslag på förfallodagen.** `forfallerTid` i formatet `TT:MM`, bara när
  det finns ett förfallodatum. Styr sorteringen inom en dag och när en
  påminnelse samma dag blir aktuell. Snabbtillägget tolkar "kl 14",
  "klockan 9.30" och "kl. 07:05"; ett tal utan `kl` tolkas inte som en tid.
- **Egna vyer.** Ett urval av vy, etiketter, prioritet, fritext och sortering
  sparas i webbläsaren per konto, med namn, och går att ta bort.

#### Projekt

- **Marginal.** `beräknaMarginal` i `web/projekt/kritisklinje.js` räknar, per
  uppgift, hur många dagar den kan dra över innan projektets sista dag
  flyttar sig: glappet fram till närmaste efterföljare plus efterföljarens
  egen marginal, eller avståndet till projektets sista dag för den som saknar
  efterföljare. Vid en cykel ges en tom karta, som den kritiska linjen.
  Visas som egen kolumn och förklaras i uppgiftsdialogen.
- **Filter.** Fritext, fas, läge, egna uppgifter och "utan marginal". Lista
  och schema följer samma urval; tomma faser faller bort ur ett urval.
- **Tavla.** Tre kolumner efter läge, med dra-och-släpp på mus och en meny på
  varje kort för pekskärm och tangentbord. Kolumnerna ligger under varandra
  på telefon. Bara den synliga vyn ritas, så tavlan är snabb också i ett
  projekt med 300 uppgifter (159 ms).

#### Kontakter

- **Företagsvy.** `GET /api/personer/foretag` ger företagen med antal, störst
  först; stavningsvarianter räknas som ett företag och den vanligaste
  stavningen vinner, med versal som skiljedomare vid lika. `GET /api/personer`
  tar en `foretag`-parameter.
- **Markera flera.** Kryssrutor på raderna, med export av urvalet som vCard
  (`GET /api/personer/vcard?id=…`), gruppsättning och borttagning i ett svep.
  Ändringarna körs en i taget eftersom servern är versionsstyrd, och det som
  misslyckas räknas och redovisas.
- **Tidslinje.** `GET /api/personer/:id/aktivitet` ger nu också de tjugo
  senaste breven och mötena mellan den inloggade och personen. Riktningen
  skrivs i ord: Skickat, Mottaget, Möte.

#### Skrivbordet

- **Veckoöversikt.** Möten, uppgifter som förfaller och födelsedagar de
  närmaste sju dagarna, dag för dag med I dag och I morgon överst. Varje
  källa läses för sig, så att resten visas om en faller bort. Visas inte alls
  när det inte finns något att visa.
- **Genvägar som går att rensa.** Ett kryss per rad och en knapp som rensar
  hela listan över senast öppnade.

### Teman och mobil

Ingen av de nya delarna bär betydelse i färg ensam:

- vald etikett har tjockare ram och fetare text, inte bara en fylld yta,
- "ingen marginal" skrivs i ord, med fet stil och understrykning,
- tavlans kort skriver "Försenad" och "Ingen marginal" i ord,
- veckoöversiktens slag står i ord och skiljs dessutom åt av ramens form
  (heldragen, streckad, dubbel bredd),
- markerad kontaktrad har både fylld yta och en kant till vänster.

Varje ny del har en kontroll som mäter det här i Svartvit, och en som mäter
att 390 px inte spränger sidan.

### Kontroller

| Kontroll | Före | Efter |
| --- | --- | --- |
| `node --test 'tests/**/*.test.mjs'` | 508 gröna | 526 gröna |
| `npm run e2e:uppgifter` | 100 | 111 |
| `npm run e2e:projekt` | 93 | 114 |
| `npm run e2e:kontakter` | 33 av 36 | 48 |
| `npm run e2e:start` | fanns inte | 14 |
| `npm run e2e:funktioner` | 13 | 13 |
| `npm run e2e:responsiv` | 117 | 117 |
| `npm run e2e:teman` | 564 | 564 |
| `npm run e2e:auth` | 14 | 14 |
| `npm run e2e:nytt` | 74 | 74 |
| `npm run e2e:wasm` | grönt | grönt |

`e2e:uppgifter`, `e2e:projekt` och `e2e:kontakter` kördes tre gånger var med
samma resultat varje gång.

Nya testfiler: `tests/uppgifter-api/etiketter.test.mjs`,
`tests/projekt/marginal.test.mjs`, `tests/personer-api/foretag.test.mjs`.
Nytt skript: `scripts/e2e-start.mjs`, inlagt i `npm run kontroll`.

### Kvar att göra

Se `ideer.md`. De tre tyngsta: arbetskalender med arbetsdagar i
Projekt, underuppgifter i flera nivåer i Uppgifter och CardDAV i Kontakter.
Kontakt utan e-postadress är blockerad i det här varvet eftersom den berör
Mail och Kalender, som arbetades på parallellt.
