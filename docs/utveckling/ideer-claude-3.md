# Idéer från varv claude-3: Mail, Meet och Kalender

Jämförelse med etablerade program och vad ting saknar, ordnat efter nytta för en vanlig användare. Skriven av den andra, oberoende läsaren; slås ihop med [ideer.md](ideer.md) vid sammanslagningen. Logg: [varv-claude-3.md](varv-claude-3.md).

## Mail

Jämfört med Thunderbird, Gmail och Outlook, ur minnet och deras offentliga hjälpsidor
([Thunderbird](https://support.mozilla.org/sv/products/thunderbird),
[Gmail](https://support.google.com/mail/), [Outlook](https://support.microsoft.com/outlook)). Inget är
kopierat: varken kod, texter, ikoner eller utseende.

### Byggt i det här varvet

- [x] Skicka senare med mappen Schemalagt, avbryt och skicka nu.
- [x] Ångra sändning i 30 sekunder.
- [x] Mallar som kontoret delar, med `{förnamn}`.
- [x] Hopfällda långa trådar som öppnas vid det första olästa brevet.
- [x] Sökträffen pekas ut i tråden (den öppna punkten ”visa vilket brev i tråden som gav träff”).
- [x] Utskrift av en hel tråd.
- [x] Signatur med flera rader.

### Saknas, ordnat efter nytta för en vanlig användare

1. **Riktig e-post ut och in.** Allt annat i listan väger lätt så länge breven inte lämnar ting.
   Servern har redan SMTP-kod för inloggningslänkar; en utkorg med kö, nya försök och tydlig status per
   brev är nästa steg, sedan IMAP eller en inkommande brygga. Kräver ägarens beslut om avsändardomän,
   SPF/DKIM och vem som får skicka. Schemalagd sändning och ångra behöver då en klocka och en väntetid på
   servern i stället för dagens lokala lösning.
2. **Privata brevlådor eller åtminstone privata utkast.** Alla tre förebilderna utgår från en personlig
   brevlåda och lägger delade brevlådor ovanpå. I ting är det tvärtom. Öppen fråga hos ägaren.
3. **Bilagor direkt från datorn.** I dag måste filen först ligga i Drive. Dra och släpp eller klistra in
   i skrivfönstret bör ladda upp till en mapp ”Bilagor” i Drive och bifoga i ett steg. Samtidigt bör
   servern hämta namn, typ och storlek från Drive i stället för från klienten, och läsaren visa när en
   bifogad fil har tagits bort.
4. **Regler med fler villkor och åtgärder.** Nu finns ”avsändaren innehåller → etikett”. Förebilderna
   har ämne, mottagare, ord i texten och har bilaga, och åtgärderna arkivera, stjärnmärk, markera läst,
   flytta till skräppost och vidarebefordra. Lägg till ”kör på befintliga brev” med förhandsvisning.
5. **Påminn mig / snooza.** Göm en tråd till en vald tid och lyft den överst igen (Gmail, Outlook).
   Samma tidsväljare som Skicka senare går att återanvända.
6. **Uppföljning av obesvarade brev.** ”Du skickade det här för fem dagar sedan och har inte fått svar.”
   Trådsammanfattningen har redan `väntarSvar` åt andra hållet.
7. **Frånvarosvar** med start- och slutdatum, kopplat till Kalenderns heldagshändelser.
8. **Sidindelad eller virtuell lista.** 408 trådar går bra (285 kB, 0,7 s). Tusentals gör det inte.
   Servern läser dessutom varje brevfil vid varje listning; ett index i minnet som uppdateras vid
   skrivning tar bort den kostnaden.
9. **Fler genvägar och en genvägslista.** `?` för hjälp, `a` svara alla, `f` vidarebefordra, `#` ta bort,
   `s` stjärna, `u` tillbaka till listan, `x` markera, Ctrl+Enter skicka. I dag finns `c`, `/`, `j`, `k`,
   `e`, `r`.
10. **Citat som går att fälla ihop** i läsaren, och svar som skrivs i tråden i stället för i ett
    flytande fönster (det flytande fönstret täcker brevet man svarar på, särskilt på telefon).
11. **Formatering som räcker till vardags:** numrerad lista (saneringen släpper nu igenom `ol`),
    rubrik, citatblock, ta bort formatering, klistra in utan formatering. Bilder i brevtexten kräver
    ett beslut om var bilden lagras.
12. **Etiketter som går att hantera:** byt namn, ta bort, slå ihop, sätt etikett på en öppen tråd utan
    att skriva om brevet. I dag sätts etiketter bara i skrivfönstret eller av en regel.
13. **Ångra för fler åtgärder:** arkivera, ta bort och markera som skräppost har besked men ingen
    Ångra-knapp. Beskedet stöder redan en åtgärd.
14. **Tömning av papperskorg och skräppost**, för hand och efter 30 dagar. Nu växer de för alltid.
15. **Signaturer per konto på servern**, flera att välja mellan och en egen för svar. Nu ligger en
    signatur i webbläsaren och följer inte med till telefonen.
16. **Mallar med fler fält:** `{namn}`, `{företag}` från Kontakter, `{datum}`, och mallar som även
    sätter mottagare och etiketter. Redigera en mall på plats.
17. **Läskvitto inom kontoret:** eftersom posten är lokal vet ting faktiskt vem som har öppnat ett brev.
    Visa ”läst av Anna 14.02” i stället för en gemensam lässtatus som den förste läsaren släcker.
18. **Export och import:** en tråd som `.eml` eller PDF till Drive, och import av `.mbox`/`.eml` för
    den som flyttar in.
19. **Säkerhet runt länkar:** visa målet för en länk innan den öppnas när länktexten ser ut som en
    annan adress, och varna för avsändare vars namn liknar en kollegas.

### Större idéer som de stora inte har

- **Brev som blir arbete.** Markera en mening i ett brev och gör den till en uppgift med länk tillbaka
  till brevet, eller till ett möte i Kalender med avsändaren som deltagare. Tråden visar sedan
  uppgiftens läge: ”väntar på Erik sedan tisdag”. Förebilderna har ”lägg till i uppgifter” men tappar
  kopplingen åt andra hållet.
- **Gemensam tråd med intern marginal.** Kontoret delar redan postlådan. Låt kollegor skriva interna
  anteckningar bredvid ett brev (syns aldrig för motparten), ta över en tråd (”Anna svarar”) och se att
  någon annan just nu skriver ett svar, så att två inte svarar samtidigt. Det är ärendehantering utan
  ärendesystem.
- **Svar som hämtar fakta ur kontoret.** När någon frågar ”har ni fått fakturan?” kan förslaget till
  svar slå upp i Drive och Kalkylark och visa var svaret kom ifrån, i stället för att modellen gissar.
  Reglerna i `server/inkorg.mjs` förbjuder redan påhittade fakta; det här ger den något att stå på.
- **Tyst läge med sammandrag.** Leverera inkommande post i tre omgångar per dag med en sammanfattning
  överst (”tre vill ha svar, två är för kännedom”), och släpp bara igenom avsändare man väntar på. Mail
  som inte stör, i stället för ännu en ständig ström.
- **Brevets livscykel.** Ett schemalagt brev som kontrollerar sig själv före sändning: finns den
  bifogade filen kvar i Drive, har den ändrats sedan brevet skrevs, har mottagaren redan svarat i tråden
  (skicka då inte påminnelsen)? Förebilderna skickar blint.
- **Avsändarkort ur kontoret.** Bredvid ett brev: senaste mötet med personen, gemensamma filer, öppna
  uppgifter och när ni senast hördes. Allt finns redan i ting; ingen av de stora kan visa det utan
  tillägg.

## Meet

Jämfört med Jitsi Meet, Google Meet, Microsoft Teams och BigBlueButton, utifrån
deras offentliga dokumentation och allmän kännedom om programmen. Ingen kod,
text, ikon eller layout är hämtad därifrån.

### Fanns redan

Lobby med förhandsvisning och ljudmätare, mikrofon/kamera av och på med
genvägar, skärmdelning, enkel bakgrund (oskarp, tre färgtoner), chatt med
sökning och bilaga från Drive, spara chatten som dokument, handuppräckning,
reaktioner, väntrum för rummets skapare, tysta alla, tysta en deltagare lokalt,
kvalitetsprick per deltagare, mötestid.

### Byggt i det här varvet

- [x] Val av mikrofon, kamera och högtalare före och under mötet, med byte
  utan avbrott och reserv när en enhet dras ur. Finns i alla fyra förebilderna.
- [x] Talarvy som följer den som talar eller delar skärm, markering av den som
  talar och fästa rutor med tangentbordet. Finns i alla fyra.
- [x] Omröstningar med ett eller flera val, ändringsbar röst och resultat i
  chatten och mötesanteckningarna. Finns i Jitsi, Teams, BigBlueButton och i
  Google Meets betalda utgåvor.
- [x] Talkö: ordningen händerna räcktes upp i. Teams och Google Meet visar
  ordningen; Jitsi sorterar listan.
- [x] Återanslutning efter avbrott mot servern och besked vid utloggning.

### Saknas, ordnat efter nytta för en vanlig användare

1. **Reläserver (TURN) och besked om varför bilden inte når fram.** Utan den
   fungerar inte möten från många företagsnät och mobilnät. Alla fyra
   förebilderna har det. Kräver en tjänst vid sidan av ting (till exempel
   coturn) och är ett driftbeslut, se frågorna.
2. **Schemalagda möten kopplade till Kalender.** Kalenderhändelser har redan
   möteslänk. Saknas: lobbyn visar dagens möten, ”mötet börjar om fem minuter”,
   och rummet vet vilka som är inbjudna (de inbjudna kan släppas in utan att
   vänta).
3. **Värdverktyg.** Ta bort en deltagare, stänga av en enskild mikrofon, låsa
   mötet, göra någon annan till värd, släpp in alla. I dag kan värden bara
   släppa in, neka och tysta alla. Alla fyra har detta.
4. **Delad anteckningsyta under mötet.** BigBlueButton har delade
   anteckningar, Teams mötesanteckningar. ting har redan Skrivaren med
   samtidig redigering: öppna ett dokument bredvid videon i stället för en
   egen redigerare.
5. **Dela en ting-fil i mötet** (presentation, kalkylark, ritning) som alla
   ser och kan bläddra i själva, i stället för skärmdelning. BigBlueButton
   laddar upp presentationer; ting kan visa originalet med rätt skärpa.
6. **Inspelning.** Lokalt i webbläsaren (MediaRecorder) till Drive vore ett
   första steg utan serverkrav. Jitsi (Jibri), Meet, Teams och BBB spelar in på
   servern. Kräver tydligt besked till alla och ett beslut om lagring.
7. **Textning och avskrift.** Meet och Teams textar direkt; Jitsi via
   tilläggstjänst. Kräver taligenkänning; webbläsarens inbyggda skickar ljud
   till tredje part och går emot idén med ting.
8. **Grupprum.** Dela upp deltagarna i mindre rum och samla dem igen. Finns i
   alla fyra.
9. **Tryck för att tala och varning ”du pratar med mikrofonen av”.**
   Mellanslag håller mikrofonen öppen. Meet, Teams och Jitsi har båda delarna.
10. **Fler deltagare.** Nätet där alla skickar till alla räcker till ungefär
    sex till åtta personer. Förebilderna använder en medieserver (SFU). Ett
    första steg utan server: lägre upplösning och bildfrekvens för små rutor,
    och pausa mottagen video för rutor som inte syns.
11. **Bakgrund som följer personen.** Dagens bakgrund klipper en fast oval.
    Riktig avskiljning kräver en bildmodell i webbläsaren.
12. **Mötesinställningar per rum.** Namn, väntrum av/på för alla (inte bara
    när värden är inne), lösenord, slutdatum, ta bort rummet. I dag finns
    inget sätt att ta bort ett rum eller dess chatt.
13. **Chatt:** svar på ett meddelande, reaktion på ett meddelande, privat
    meddelande till en deltagare, oläst-markering på knappen Chatt när panelen
    är stängd, och utkast som överlever omladdning.
14. **Ljud- och bildkontroll före mötet:** spela en testton i vald högtalare
    och visa mikrofonens nivå för den valda enheten även under mötet.
15. **Närvarolista och mötesstatistik** som fil efter mötet (vem var med, hur
    länge). Teams och BBB har det.
16. **Telefoninringning.** Meet, Teams och Jitsi kan ta emot samtal via
    telefonnummer. Kräver en telefonitjänst.

### Större idéer som de stora inte har

- **Dagordning som styr mötet.** Hämta punkterna ur kalenderhändelsen eller
  ett dokument, visa aktuell punkt och tid kvar för alla, och låt omröstningar,
  chattrader och beslut hamna under rätt punkt i protokollet.
- **Beslut blir uppgifter.** Markera en chattrad eller ett omröstningsresultat
  som beslut, välj ansvarig bland deltagarna, och det blir en uppgift i
  Uppgifter med länk tillbaka till mötet. Nästa möte i samma rum börjar med
  listan över det som fortfarande väntar.
- **Protokoll som skriver sig självt utan avlyssning.** Inte taligenkänning,
  utan det mötet redan vet: vilka som var med och när, dagordningens punkter,
  omröstningar, delade filer, uppräckta händer och chatt, satt i en mall i
  Skrivaren som sekreteraren fyller på.
- **Rättvis taltid.** Mötet mäter redan vem som talar. Visa (bara för den
  enskilde, eller för alla om gruppen väljer det) hur taltiden fördelats, och
  låt talkön väga in vem som inte fått ordet.
- **Möte i dokumentet.** Starta ett samtal inifrån ett dokument, kalkylark
  eller projekt, med videon som en smal rad och filen som huvudsak. Alla som
  har filen öppen ser att ett samtal pågår och kan ansluta.
- **Tyst möte.** Ett mötesläge utan ljud och bild: dagordning, omröstningar,
  talkö i text och ett gemensamt dokument. För den som sitter på tåget eller i
  kontorslandskap, och för möten där halva gruppen inte kan prata.
- **Fråga före mötet.** Värden lägger upp omröstningar och frågor i förväg;
  de som inte kan vara med röstar från kalenderhändelsen, och rösterna räknas
  in när mötet börjar.

### Iakttagelser som inte är åtgärdade

- Den som går in i ett rum medan värden inte är där kommer rakt in och får
  chatthistoriken. Det följer den gemensamma arbetsytan men gör väntrummet
  till ett skydd bara medan värden är inne.
- Rum och chatt går inte att ta bort.
- Varje omstart av servern loggar ut deltagare utan betrodd enhet mitt i mötet.
- Bilagans namn i chatten kommer från klienten.

## Kalender

Jämfört med Thunderbird (Lightning), Google Kalender, Outlook och Nextcloud
Calendar, utifrån hur de programmen fungerar och vad deras exportfiler
innehåller. Listan är ordnad efter nytta för en liten arbetsyta. **Byggt**
betyder byggt och kontrollerat i det här varvet.

### Efter nytta

| # | Idé | Finns i | Läge |
|---|-----|---------|------|
| 1 | Ändra bara ett tillfälle i en serie, eller det och alla följande | alla fyra | **Byggt** |
| 2 | Serier på flera veckodagar, n:te/sista veckodagen i månaden, antal tillfällen | alla fyra | **Byggt** |
| 3 | Flera kalendrar med färg, visa och dölj | alla fyra | **Byggt** (gemensamma, inte privata) |
| 4 | Import som läser andra programs filer rätt: Windows-zoner, BYDAY, COUNT, DURATION, RECURRENCE-ID, VALARM | alla fyra | **Byggt** |
| 5 | Förhandsgranskning av import med dubblettkontroll och val av kalender | Thunderbird, Outlook | **Byggt** |
| 6 | Sökning i hela kalendern, inte bara visad period | Google, Outlook, Thunderbird | **Byggt** (uppgifter ingår inte) |
| 7 | Dagvy | alla fyra | **Byggt** |
| 8 | Krockande möten bredvid varandra i veckan | alla fyra | **Byggt** (var ett fel) |
| 9 | Helgdagar med namn | Google, Outlook (helgdagskalender) | **Byggt** |
| 10 | Utskrift av visad period | Thunderbird, Outlook, Google | **Byggt** |
| 11 | Flerdagarshändelser som ett sammanhängande band över dagarna | alla fyra | Inte byggt. Ritas som ett kort per dag. |
| 12 | Tidszon i exporten (TZID och VTIMEZONE) | alla fyra | Inte byggt. Fråga till ägaren, se loggen. |
| 13 | Prenumeration på kalender via webbadress (helgdagar, skolschema, lag) | alla fyra | Inte byggt. Kräver utgående hämtning från servern och en regel för vilka adresser som får hämtas. |
| 14 | Dra i nederkanten för att ändra längd, dra i tomt utrymme för att skapa | alla fyra | Inte byggt. Flytt med dra och släpp finns. |
| 15 | Påminnelser när kalendern är stängd (push eller mail) | Google, Outlook | Inte byggt. Aviseras nu bara med öppen flik. |
| 16 | Privata kalendrar och privata händelser ("upptagen" för andra) | alla fyra | Inte byggt. Ändrar delningsmodellen, ägarbeslut. |
| 17 | Inbjudan till personer utanför ting med svar via mail (iTIP) | alla fyra | Inte byggt. Kräver utgående mail. |
| 18 | Tidszon per händelse, och visning i webbläsarens zon | Google, Outlook | Inte byggt. Ändrar lagringsformatet. |
| 19 | Ångra efter flytt eller borttagning | Google | Inte byggt |
| 20 | Årsvy och flerveckorsvy | Thunderbird, Outlook, Nextcloud | Inte byggt |
| 21 | Rum och resurser som bokas med mötet | Outlook, Google, Nextcloud | Delvis: en kalender per lokal går att skapa, men ingen krockspärr |
| 22 | Bilagor till en händelse | alla fyra | Inte byggt. Länk till en fil i Drive vore närmast. |
| 23 | CalDAV, så att telefonens kalender kan läsa och skriva | Nextcloud, Thunderbird | Inte byggt. Stort. |
| 24 | Upprepning med eget slut "efter n gånger" också för års- och dagsserier | alla fyra | **Byggt** (ingår i 2) |
| 25 | Veckonummer, veckostart måndag | Thunderbird, Nextcloud | Fanns redan |

### Större egna idéer

1. **Veckoplanering med uppgifter.** Uppgifter med förfallodag syns redan i
   kalendern. Nästa steg är att dra en uppgift till en tid i veckan och få
   en bokad arbetsstund som är länkad till uppgiften. Ingen av de fyra gör
   det bra utan tillägg.
2. **Mötesförslag med omröstning.** "Hitta lediga tider" ser bara ting-
   kalendern. Ett förslag med tre tider som deltagarna röstar på, och som
   blir en händelse när någon tid vinner, löser det vanligaste problemet i
   en liten grupp.
3. **Kalendern som dagbok.** Efter ett möte: en knapp som öppnar eller
   skapar ett dokument med mötets titel, deltagare och datum, sparat i en
   mapp per kalender. Det knyter ihop Kalender, Skrivaren och Drive.
4. **Frånvaro som syns överallt.** En kalender av typen ledighet där en
   heldagshändelse också visar personen som borta i personväljaren, i Meet
   och i tidsförslagen.
5. **Säker prenumeration.** Om punkt 13 byggs: hämta på schema, spara
   senaste lyckade kopian, visa när den hämtades och gör kalendern
   skrivskyddad. Det ger helgdagar och skolscheman utan handpåläggning.

### Vad jämförelsen visade om filerna

- Outlook skriver tidszoner med Windows-namn ("W. Europe Standard Time"),
  ofta med citattecken, och lägger HTML i en egen X-ALT-DESC-rad.
- Google skriver alltid BYDAY för veckoserier, också när det bara är
  startdagen, och skickar flyttade tillfällen som egna poster med
  RECURRENCE-ID.
- Apple använder gärna DURATION i stället för DTEND och VALARM med
  relativ TRIGGER.
- Thunderbird skriver UNTIL i UTC och EXDATE med TZID.
- Alla fyra exporterar tider med tidszon. ting gör det inte (punkt 12).
