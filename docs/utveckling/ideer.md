# Prioriterat per app

P1 gäller fel och risk för dataförlust. P2 gäller förbättringar och nya funktioner.
Öppna förslag behöver kontrolleras mot aktuell version innan de byggs.

## Varv 23 · Stora arbetsytor och lokal AI

### Drive

- [x] P1 Behåll länkar efter läsfel, kontrollera synliga versioner vid massval och läs metadata i begränsade omgångar.
- [x] P2 Markera eller avmarkera en sida i taget.
- [ ] P1 Upptäck även utbytta objekt på osedda sidor före massåtgärder. Visa ändringarna och låt användaren bekräfta ett nytt urval.
- [ ] P2 Erbjud sparade kombinationer av etiketter, mappar och datum med en lista över nytillkomna filer sedan senaste besöket. [Nextcloud](https://docs.nextcloud.com/server/stable/user_manual/tr/files/tagging.html) kan filtrera filer på etikett.

### Skrivaren

- [x] P1 Stoppa dubbla skapanden, visa läsfel och tillåt nytt försök. Håll långa filnamn inom mobilens bredd.
- [x] P2 Filtrera och sortera titlar. Sammanfatta, föreslå uppgifter och skapa redigerbara presentationsutkast.
- [ ] P1 Visa hur mycket av långa dokument som ryms i modellens indata. Erbjud kapitelval och visa varifrån varje påstående kommer. [ONLYOFFICE](https://helpcenter.onlyoffice.com/ai/userguides/ai-in-the-document-editor) sammanfattar textavsnitt.
- [ ] P2 Låt användaren jämföra ett lokalt AI-utkast med en presentation direkt från rubrikerna som i [Writer](https://help.libreoffice.org/latest/si/text/swriter/01/01160100.html). Markera rubriker som modellen har hoppat över.

### Kalkylark

- [x] P1 Återanvänd nummerformat vid sökning, minska temporära kopior och stoppa dubbla skapanden.
- [x] P2 Filtrera på titel och sortera med svensk talordning.
- [ ] P1 Dela upp sökning och stor omräkning så att de går att avbryta. Mät särskilt 400 000 celler, inklistring och sparning med två samtidiga skribenter.
- [ ] P2 Utgå från [Calcs namngivna områden](https://help.libreoffice.org/latest/ug/text/scalc/guide/value_with_name.html) och tings namnruta. Visa hur ett månadsbokslut påverkas av ändrade indata med en tillfällig beräkning före sparning.

### Mail, Meet, Uppgifter och Presentationer

- [x] P1 Anropa den lokala modellen direkt. Nya kanaler börjar i manuellt läge. Läs aktuell chatt när panelen öppnas igen.
- [x] P2 Sammanfatta tråden, redigera svarsutkast och överför valda rader från mötet till Uppgifter. [Gemini i Gmail](https://support.google.com/a/users/answer/9260550?hl=en) hjälper med trådar och svar.
- [ ] P1 Varna om ett svarsutkast innehåller ett nytt löfte eller om en uppgift bygger på en fråga. Visa källmeningen bredvid varje redigerbar rad.
- [ ] P2 Välj lista, ansvarig och datum per uppgift. Erbjud ångra för hela gruppen och säkert återförsök efter delvis sparning.
- [ ] P2 [Copilot i PowerPoint](https://support.microsoft.com/en-us/microsoft-365-copilot/prepare-your-presentation-with-microsoft-365-copilot) kan ta med bilder och talaranteckningar. Föreslå illustrationer från det öppna dokumentet och koppla varje bild till ett stycke som går att återbesöka.

## Varv 22 · Från plan till uppföljning

### Projekt

- [x] P1 Bevara klardatum och använd lokal dag även när startdatum saknas.
- [x] P2 Skriv ut lägesrapport, öppna brevutkast och visa överlapp och sju dagars ändringar.
- [x] P1 Jämför på begäran med andra projekt. Avbryt vid läsfel och undvik att dubbelräkna samma länkade uppgift.
- [ ] P2 Skilj på samtidiga datum och verklig överbelastning med timmar, deltid och ledighet. [Microsoft Project](https://support.microsoft.com/en-gb/project/pick-the-right-report-in-project) redovisar utfört och återstående arbete vid överbelastning. Låt användaren provflytta arbeten och se vilka nya krockar som uppstår innan något sparas.

### Uppgifter

- [x] P2 Visa vad som kan börja efter vald uppgift. Ge Egen ordning tangentbordsstöd.
- [ ] P1 Gör omordning till en samlad sparning som kan ångras, även efter avbrott mellan två rader.
- [ ] P2 [ONLYOFFICE](https://helpcenter.onlyoffice.com/workspace/userguides/projects-report-types.aspx) grupperar uppföljningen per användare och projekt. Visa vilka som väntar på mig tvärs över listor. Föreslå den kortaste kedjan av uppgifter som frigör mest arbete före fredag.

### Kontakter

- [x] P2 Visa chefsrelationer på företaget och föreslå hela avdelningen med separata namn som kan tas bort. Jämför [Nextclouds organisationsschema](https://docs.nextcloud.com/server/stable/Nextcloud_Server_Administration_Manual.pdf#page=432) och [Google Kontakters etiketter](https://support.google.com/contacts/answer/30970?hl=sv).
- [ ] P1 Visa berörda medarbetare före sammanslagning eller borttagning av en chef och erbjud gemensamt byte. Kontrollera återställning.
- [ ] P2 Visa vilka som tillkommit och lämnat avdelningen sedan ett tidigare möte när man bjuder in på nytt. Behåll de ursprungliga mottagarna tills ändringen bekräftats.

### Skalet, startsidan och inloggningen

- [x] P1 Ge Drives filmeny pilar, Home, End, fokus tillbaka från Byt namn och stängning vid Tab ut.
- [x] P1 Prova hopplänkar, menyer, dialoger och synligt fokus med Chrome. Vänta in filvalets händelsehanterare.
- [ ] P1 Komplettera med verklig skärmläsare, systemzoom och dynamiska lägen som felbesked och tillfälliga verktygsfält. Kontrollera fokus efter omritning.
- [ ] P2 [LibreOffice](https://help.libreoffice.org/latest/sv/text/shared/guide/keyboard.html) låter användaren gå mellan arbetsytor med tangentbordet. Ge ting en motsvarande väg mellan navigering, verktyg, innehåll och sidopanel som inte krockar med webbläsarens genvägar.

## Varv 21 · Meet, Kalender och Uppgifter

### Meet

- [x] P1 Återställ kameran med tydligt besked vid bildstopp. Håll kvar effekten vid osäker mask, begränsa maskhöjden och prova skärmdelning och kamerabyte. Rätta väntrum och gränser för täta anrop.
- [x] P2 Glöm inläst rumsbild utan att byta effekt.
- [ ] P1 Erbjud ett frivilligt läge där kameran stängs av om effekten upphör. Visa i lobbyn vad som händer vid avbrott. Prova låsta skärmar, strömsparläge och verkliga kameror.
- [ ] P2 Egna lokala bakgrundsbilder och förhandsprov före mötet. Jämför [Google Meet](https://support.google.com/meet/answer/10058482?hl=en) och [Nextcloud Talk](https://docs.nextcloud.com/server/stable/user_manual/en/talk/call.html). Låt en deltagare själv kontrollera ett kort bildprov av vad som når andra sidan utan att spela in mötet.

### Kalender

- [x] P2 Sök deltagarnamn och adresser även med sammansatta Unicode-tecken.
- [ ] P1 Prova serier över båda tidsomställningarna med flera tidszoner och ändrade enskilda tillfällen.
- [ ] P2 Kombinera fälten person, plats, datumintervall och kalender i sparade sökningar. Jämför [Google Kalender](https://support.google.com/calendar/answer/37176?hl=en) och [ONLYOFFICE Kalender](https://helpcenter.onlyoffice.com/workspace/userguides/calendar-module/calendar).
- [ ] P3 Föreslå vilka möten som kan kortas för att ge båda parter sammanhängande arbetstid utan att visa andra bokningars innehåll.

### Uppgifter

- [x] P1 Lås dragning vid filtrering och släck vald vy efter ändrad sortering.
- [x] P2 Spara en vy för det som kan starta direkt eller för det som väntar på andra.
- [ ] P1 Visa ändringskonflikter när flera flikar ändrar samma beroenden.
- [ ] P2 Visa vilka uppgifter som blir möjliga om en viss uppgift blir färdig. [Planner Premium](https://support.microsoft.com/en-us/planner/teams/advanced-capabilities-with-premium-plans-in-planner) kan flytta tider efter beroenden. Förhandsvisa följderna i kalendern före en gemensam ändring med ångra.

### Skrivaren

- [ ] P1 Mät avstånden före och efter rena bildstycken tillsammans med närliggande marginaler. Jämför [Writer](https://help.libreoffice.org/latest/en-US/text/shared/01/05030100.html). Återanvänd provet från loggen och behåll minst alla tidigare sidträffar.

## Varv 20 · Presentationer, Rita, Mail och Skrivaren

### Mail

- [x] P1 Knyt importerade svar till brevets identitet även vid ändrat ämne. [Gmail](https://support.google.com/mail/answer/5900?hl=en) delar normalt vid ämnesbyte. Behåll kopior, bilagor och möjlighet att hämta ett brev som eml. Visa importgränsen innan användaren sparar.
- [x] P2 Kombinera avsändare och ämne med etikett och stjärna. Kontrollera befintligt autosparande, svar till alla, vidarebefordran och signaturer. Jämför [Nextcloud Mail](https://docs.nextcloud.com/server/stable/user_manual/en/groupware/mail.html).
- [ ] P1 Hantera inbäddade bilder, formaterade brev, fler än tio bilagor och ofullständiga svarskedjor. Prova postlådor från flera program och behåll alltid originalet.
- [ ] P2 Redigera, prioritera och pausa regler. Kör på befintlig mapp med förhandsgranskning och gemensam ångra. Jämför [Thunderbird](https://support.mozilla.org/en-US/kb/organize-your-messages-using-filters), [Outlook](https://support.microsoft.com/en-us/office/manage-email-messages-by-using-rules-in-outlook-c24f5dea-9465-4df4-ad17-a50704d66c59) och [Gmail](https://support.google.com/mail/answer/6579?hl=en).
- [ ] P3 Visa en karta över vilka regler som tillsammans flyttade eller märkte ett brev och vad en föreslagen ändring hade gjort.

### Presentationer

- [x] P1 Skriv ut samtliga bilder med anteckningar. Behåll redigerbara grupper vid PPTX-import från Drive.
- [x] P2 Visa urval i bildsorteraren, övergången Svep och klickstyrda objekt. Jämför [Impress](https://help.libreoffice.org/latest/en-US/text/simpress/guide/arrange_slides.html) och [ONLYOFFICE](https://helpcenter.onlyoffice.com/docs/userguides/presentation-editor/operations-on-objects/adding-animations).
- [ ] P1 Visa varning för diagram som saknar stöd. Bevara datakällor, SmartArt och tidslinjer även efter extern omsparning. Testa roterade grupper och kopplingar i PowerPoint och Impress.
- [ ] P2 Egen ordning och tidslinje för effekter, talarvy med redigerbara anteckningar bredvid bilden. Föreslå kortversioner för olika tidsramar utifrån övningstiden per bild.

### Rita

- [x] P1 Rätta roterade linjer i ODG. Prova i Draw och läs tillbaka lager och kopplingar.
- [x] P2 Fem lager och nio fästen per objekt även i Presentationer. Jämför [Draws egna fästpunkter](https://help.libreoffice.org/latest/en-GB/text/simpress/guide/gluepoints.html).
- [ ] P1 Testa omsparning av romber, kurvor, text och grupper i Draw och Inkscape. Behåll en exakt fästpunkt på formens kontur och varna när dolda objekt utelämnas.
- [ ] P2 Namnge lager, lägg fästen fritt och erbjud automatisk linjedragning runt hinder med en förhandsvisning av vilka linjer som korsas.

### Skrivaren

- [x] P1 Mät Tahoma, exponenter, listor och delning när noten står sist. 26 av 51 träffar.
- [ ] P1 Mät bildhöjd inklusive radluft och notutrymme på sidan 27, därefter höjd och spaltbredd i tabellerna på 28–29. Undersök noter inuti stycken, förteckningens nivåer och första rubriken i utskriften.
- [ ] P2 Beräkna radmått från installerat snitt och visa vilka typsnitt som ersatts.

## Varv 19 · Dokument och filutbyte

### Skrivaren

- [x] P1 Jämför varje utskriftssida mot PDF, återge bilder i celler och behåll fotnoternas ordning vid ombrytning. Prova först övergången 6–7.
- [x] P2 Tillåt en ensam rad per stycke. [Writer](https://help.libreoffice.org/latest/en-US/text/swriter/01/05030200.html) skiljer också på stycken som inte får delas och skydd för enstaka rader.
- [ ] P1 Mät förteckningens radmått och sidnummer på sidorna 2–4 samt listor och bildankare från sida 11. Kontrollera siffror och tabellkolumner separat. Arial använder en uppskattad faktor, andra teckensnitt och blandade grader behöver egna mått.
- [ ] P2 Visa två utskrifter med markering av första ändrade sidbytet och låt användaren låsa ett godkänt sidbyte.

### Kalkylark

- [x] P1 Pröva två blad, namngivet område, villkorsformat, verifiering och fem diagramtyper i Calc. Namn fanns redan. Egna färgregler och inmatningsvillkor kompletterar listorna i stil med [Google Kalkylark](https://support.google.com/docs/answer/186103).
- [x] P2 Målsökning med en variabel som i [Calc](https://help.libreoffice.org/latest/en-US/text/scalc/01/06040000.html), [Excel](https://support.microsoft.com/en-us/office/use-goal-seek-to-find-the-result-you-want-by-adjusting-an-input-value-320cb99e-f4a4-417f-b1c3-4f369d6e66c7) och [ONLYOFFICE](https://helpcenter.onlyoffice.com/docs/userguides/spreadsheet_editor/GoalSeek.aspx).
- [ ] P1 Bevara diagrammens plats, stil och serier över flera blad. Visa vad som riskerar att gå förlorat före export. Prova med filer sparade direkt av Excel.
- [ ] P2 Föreslå ett helt intervall av möjliga värden och visa vilka verifieringsregler som begränsar målsökningen.

### Rita och Presentationer

- [x] P1 Bevara bilder i grupper vid SVG-export. Erbjud ODG i Rita och export av nästlade grupper i PPTX. Prova med Draw och Impress.
- [x] P2 Kopplingar som följer objekt i Presentationer och val av fästpunkt i Rita. Flerval via objektlista även på mobil. Kontrollera befintlig gruppering i flera nivåer.
- [ ] P1 Bevara lager, grupper och dynamiska kopplingar efter extern omsparning. Testa roterade grupper, frihandskurvor, bilder och textstilar i Draw och Inkscape. Läs tillbaka riktiga PPTX-grupper.
- [ ] P2 Fler namngivna lager, flera fästpunkter per form och vinklade linjer som i [Draw och Impress](https://help.libreoffice.org/latest/en-US/text/simpress/02/10100000.html). Visa hjälplinjer redan när en ny form ritas. Jämför med [Inkscapes justering av objekt och noder](https://inkscape-manuals.readthedocs.io/en/latest/align-and-distribute.html).
- [ ] P3 Föreslå en förflyttning som tar bort korsande pilar utan att rubba låsta objekt.

### Drive

- [x] P2 Omvänd alfabetisk sortering även över flera resultatsidor. Jämför [Nextcloud Files](https://docs.nextcloud.com/server/latest/user_manual/en/files/access_webgui.html).
- [ ] P1 Prova samtidig flytt och namnbyte i en stor aktiv sökning över flera sidor.
- [ ] P2 Sortera på filtyp och spara vald ordning per mapp.

## Varv 18 · Sidindelning, arbetsplanering och första besöket

Underlaget är egna Chrome-prov, en jämförelse med Writer och offentliga handböcker. Nyare resultat här ersätter äldre öppna punkter.

### Skrivaren

- [x] P1 Mät med ägarens DOCX och jämför med PDF. Rätt grad på tomma stycken gav 53 → 51 sidor. Sluttabellen får följa med om bara tomrader annars hamnar på sista sidan.
- [x] P2 Erbjud Håll ihop med nästa i redigeraren som i [Writer](https://help.libreoffice.org/latest/en-US/text/swriter/01/05030200.html) och [Google Dokument](https://support.google.com/docs/answer/1663349). Rubriker är normalt sammanhållna och ett lokalt nej bevaras.
- [ ] P1 Jämför första och sista textraden på varje sida. Sidantalet stämmer men bland annat sidan 50 har mindre text än i PDF. Granska tabellcellernas grad, radavstånd och innermarginaler tillsammans. Kontrollera även att textrutans position och avstånd till adressen följer förlagan.
- [ ] P2 Erbjud ett separat val för att hålla *raderna i ett stycke* tillsammans som i [ONLYOFFICE](https://helpcenter.onlyoffice.com/docs/userguides/document-editor/paragraph-formatting/page-breaks). Låt användaren styra skyddet för ensamma rader.
- [ ] P3 Egen idé. Lägg två utskrifter bredvid varandra och markera första raden som har bytt sida efter en ändring.

### Projekt

- [x] P1 Rensa fasfiltret i rätt ordning och beräkna om Mina när kontot kommer sent.
- [x] P2 Spara egna filter och valt visningsläge per projekt och konto i webbläsaren. Länka till originalet i Uppgifter via id och markera milstolpar samt väntande kort på tavlan.
- [x] P2 Verifiera befintliga beroendepilar, milstolpar och personbeläggning. [Trello](https://support.atlassian.com/trello/docs/dashboard-view) ger överblick över fördelningen av kort. I ting syns även samtidiga öppna arbeten och datumet för högsta belastning.
- [ ] P1 Visa skillnader per fält vid samtidig ändring av ett kort. Behåll lokala utkast över stängd flik.
- [ ] P2 Öppna detaljer från pilen som i [Jiras tidslinje](https://support.atlassian.com/jira-software-cloud/docs/manage-dependencies-between-epics-on-the-timeline/). Visa vad en flytt påverkar före godkännande.
- [ ] P2 Utgå från [Planner i Microsoft 365](https://support.microsoft.com/en-au/planner/compare-microsoft-planner-basic-vs-premium-plans) och gör det lätt att jämna ut arbetet per person. Lägg till beräknade timmar, arbetstid och frånvaro så att ett kort inte alltid väger lika tungt som ett annat.
- [ ] P3 Egen idé. Föreslå minsta möjliga omfördelning som frigör en bestämd dag utan att försena nästa milstolpe.

### Startsidan, skalet och inloggningen

- [x] P1 Visa ofullständig veckohämtning, åtkomst till alla poster och status medan fillistorna läses. Kontrollera dialognamn, fokus, pilar, sökning med begynnelsebokstav och förklara båda inloggningssätten.
- [ ] P1 Kör verklig skärmläsare och mobil med skärmtangentbord. Mät första användbara knapp vid kall cache och långsam anslutning.
- [ ] P2 Öppna veckans uppgift direkt i detaljvyn. Låt användaren välja veckans innehåll och placering, jämför [Nextclouds startpanel](https://docs.nextcloud.com/server/stable/user_manual/en/webinterface.html).
- [ ] P3 Egen idé. Visa en kort återblick på ändringar i de projekt som hör till dagens möten, med en genväg till varje berört kort.

## Varv 17 · Möten, förberedelser, kontaktkort och utskrift

Prioriteringen bygger på offentliga manualer och egna Chrome-prov i ting. Inga externa kalenderprogram öppnades. Nyare resultat här ersätter äldre öppna punkter nedan.

### Kalender

- [x] P1 Läs och skriv REQUEST och REPLY som filer. Bevara mötesidentitet och sekvens, visa arrangör och möjlig vidarebefordran, kräv aktivt val för inkommande svar. [Thunderbird](https://support.mozilla.org/en-US/kb/inviting-other-people-events) låter arrangören bjuda in och följa svar.
- [x] P1 Visa kända bokningar per deltagare och be om lov för systemnotiser. Redigera eller avboka en förekomst, ändra följande och visa uppgifter med datum fanns redan. Även BYDAY, COUNT, import av ändrade förekomster och förhandsgranskning finns.
- [ ] P1 Hantera ändringar och avbokningar mot tidigare inlästa UID och RECURRENCE-ID efter jämförelse. Prova verkliga svar från flera tidszoner och ändrade förekomster. Hantera okända gäster efter vidarebefordran med arrangörens godkännande.
- [ ] P2 Erbjud direktutskick och svar från Mail som i [ONLYOFFICE](https://helpcenter.onlyoffice.com/workspace/userguides/calendar-module/calendar) och [Nextcloud](https://docs.nextcloud.com/server/stable/user_manual/en/groupware/calendar.html). Följ även upp påminnelser när alla flikar är stängda.
- [ ] P2 [Google Kalender](https://support.google.com/calendar/answer/6294878?hl=en) och [Outlook](https://support.microsoft.com/en-us/outlook/calendar/schedule-a-meeting-or-event-in-outlook) jämför tillgängliga scheman. Visa flera dagar sida vid sida, skilj osäkra tider från helt lediga och visa föreslagen tid i gästernas tidszoner.
- [ ] P3 Egen idé. Visa när en mötesförberedelse är blockerad och föreslå ny tid först efter sista beroendet.

### Uppgifter

- [x] P1 Beroenden med kontroll av cirklar, radering och avbockning. Sök i delmoment. Träd och visning i Kalender fanns redan.
- [ ] P2 Ge delmoment egna datum och visa dem i Kalender. Jämför [Google Tasks](https://support.google.com/tasks/answer/12132599?hl=en) med återkommande uppgifter och [Microsoft To Do](https://support.microsoft.com/en-us/todo/add-steps-importance-notes-tags-and-categories-to-your-tasks) med steg och räknare. Prova återkommande beroenden och samtidiga offlineändringar.
- [ ] P3 Egen vy över vad som just blev möjligt att göra och vilken avklarad uppgift som öppnade vägen.

### Kontakter

- [x] P1 Bevara bilder och orörda vCard-fält vid import och export. Sök på delord och sammanslagning per kort fanns. Ny gemensam dubblettvy och grupputskick.
- [ ] P1 Jämför foton och okända extrafält från båda korten innan de slås ihop. Lägg till möjlighet att själv byta foto och ångra sammanslagning. Jämför [Google Kontakter](https://support.google.com/contacts/answer/7078226?hl=en).
- [ ] P2 Dold kopia för grupper som i [Thunderbird](https://support.mozilla.org/en-US/kb/how-create-and-use-mailing-lists-thunderbird). Bjud in hela gruppen från Kalender som i [Outlook](https://support.microsoft.com/en-us/outlook/send-a-message-or-a-meeting-invite-to-a-contact-group-in-outlook).
- [ ] P3 Egen idé. Visa ändrade gruppmedlemmar sedan förra utskicket innan någon skickar igen. CardDAV avvaktar ägaren.

### Skrivaren

- [x] P1 Läs och skriv ankrade textrutor, styckevillkor och förteckningens högerställda tabbstopp. Mät enkla stycken radvis och följ grupper som ryms. Jämför [Writers textflöde](https://help.libreoffice.org/latest/en-GB/text/swriter/01/05090300.html).
- [x] P1 Mät affärsplanen. Målet 51 sidor uppmätt i varv 18. Radjämförelsen följs upp separat ovan.
- [ ] P2 Dela även listor och stycken med noter eller aktivt omflöde. Hantera fria koordinater, konturer och kollisioner mellan former.
- [ ] P3 Egen idé. Klicka på en sidgräns för att se vilket styckevillkor, vilken marginal eller vilken form som flyttade texten.

## Varv 16 · Öppna filer och behåll samtidiga ändringar

P1 skyddar pågående arbete, P2 gör vardagsflöden enklare och P3 är egna försök. Jämförelsen avser produktdokumentation och egna prov med LibreOffice.

### Presentationer

- [x] P1 Läs bildmallarnas textinställningar, styckeavstånd, listor, kapitäler, krympning och bildformer. Bevara resultatet vid PPTX-export. [Impress](https://help.libreoffice.org/latest/en-US/text/simpress/guide/masterpage.html) kan ändra en gemensam bakgrund för flera bilder. ting sparar idag varje objekts resultat.
- [x] P2 Öppna ODP direkt och från Drive. [ONLYOFFICE](https://helpcenter.onlyoffice.com/docs/userguides/presentation-editor/helpful-hints/supported-formats) och [PowerPoint](https://support.microsoft.com/en-us/powerpoint/use-powerpoint-to-save-or-open-a-presentation-in-the-opendocument-presentation-odp-format) stöder formatet. Prova vad som faktiskt följer med mellan formaten.
- [ ] P1 Gör ODP-exporten lika användbar som inläsningen. Kontrollera inbäddade bilder, rotation, listor, kopplingar och grupper i Impress efter export från ting. Visa varning före export av sådant som går förlorat.
- [ ] P2 Låt användaren ändra en gemensam bildmall och tillämpa ändringen på utvalda bilder. Utöka bildmasker, automatisk numrering och provning av olika skriftsystem.
- [ ] P3 Visa en klickbar karta över rader som får en annan brytning efter typsnittsbyte. Föreslå minsta möjliga justering för varje textruta.

### Rita

- [x] P1 Läs flersidiga ODG-filer från Draw. Behåll bland annat mått, text, sneda streck, bilder och grupper.
- [ ] P1 Jämför roterade grupper, bildfyllningar, sammansatta banor, symboler, tabeller och inbäddade objekt mot Draw. Visa en rapport över överhoppade objekt per sida.
- [ ] P2 Spara som ODG för fortsatt arbete i Draw, inklusive lager, förbindelser och sidformat. Kontrollera med [Draws handbok](https://help.libreoffice.org/latest/en-US/text/sdraw/guide/layers.html).
- [ ] P3 Visa vilka märken i en teknisk ritning som flyttas om man ändrar ett mått och låt användaren låsa de viktigaste.

### Mail

- [x] P1 Låt bara senaste sökningen fylla listan vid val av bilaga.
- [x] P2 Återanvänd sökord, bilagor, datum och lässtatus i aktuell mapp. [Gmail](https://support.google.com/mail/answer/7190?hl=en) har kombinerbara sökoperatorer.
- [ ] P2 Visa sparade sökningar som namngivna sökmappar med antal olästa som i [Outlook](https://support.microsoft.com/en-us/outlook/mail/use-search-folders-to-find-messages-or-other-outlook-items). Ge plats åt fler träffar med ett valbart kompakt läge som i [Nextcloud Mail](https://docs.nextcloud.com/server/stable/user_manual/en/groupware/mail.html).
- [ ] P3 Visa vad som tillkommit i varje sparad sökning sedan användaren senast arbetade med den, även om någon annan redan har läst brevet.

### Kalkylark

- [x] P1 Följ ändrade celladresser genom samtidiga infogningar, borttagningar och bladnamn. Sammanför köad offlinekopia och nytt serverläge. Skydda blad som ändrats under bekräftelse.
- [ ] P1 Vid motstridiga cellvärden, visa lokal version, gemensamt utgångsvärde och serverversion och välj som i [Calc](https://help.libreoffice.org/latest/en-US/text/shared/guide/collab.html). Gör synkning oberoende av en öppen arkflik. Prova även sortering, längre frånvaro och ångra över en omflyttning.

### Projekt

- [x] P1 Låt fasval följa med andra ändringar av samma kort. Visa båda alternativen vid motstridiga flyttar. Skydda inflyttade uppgifter medan fasradering bekräftas.
- [ ] P1 Behåll lokala projektutkast efter stängd flik och lös fler oberoende fält i samma kort. Visa ändrade datum tillsammans och låt användaren jämföra före och efter.

## Varv 15 · Arbeta tillsammans samtidigt

Ordinarie trio plus Projekt. Ordningen nedan väger risken att förlora en ändring högre än fler verktyg.

### Kalkylark

- [x] P1 Skicka celländringar löpande, visa person och urval, behåll egna ångrasteg och prova avbrott med tre personer. [Excel](https://support.microsoft.com/en-us/excel/get-started/collaborate-on-excel-workbooks-at-the-same-time-with-co-authoring) visar andras markeringar. [ONLYOFFICE](https://helpcenter.onlyoffice.com/docs/userguides/spreadsheet-editor/collaboration/collaborative-editing) erbjuder både direkt och kontrollerad samredigering. ting använder direkt uppdatering med versionskontroll.
- [x] P1 Koppla in kommentarstrådar, omnämnanden, filter och märken. Öppna ODS direkt med enkla formler.
- [ ] P1 Visa båda värdena sida vid sida vid krock och välj per cell, även för en köad lokal kopia. [LibreOffice Calc](https://help.libreoffice.org/latest/en-US/text/shared/guide/collab.html) har ett val vid konflikt. Bevara även ändringar i andra celler under valet. Testa två användare som båda skriver i A1 och en tredje som flyttar raden.
- [ ] P1 Ge rader och kolumner stabil identitet vid flytt och sortering. Bevara ångrasteg även när andra ändrar bladstruktur, stilregister eller kommenterar. Mät hur ofta stora ark kräver omläsning på långsam uppkoppling.
- [ ] P2 Visa historik för en cell som i [Google Kalkylark](https://support.google.com/docs/answer/190843). Skilj ändrad formel från nytt resultat. Läs in datum, stilar, diagram och referenser över bladgränser från Calc.
- [ ] P3 Visa en provberäkning av vilka summor och diagram som påverkas av vardera versionen innan någon väljer vid en konflikt.

### Projekt

- [x] P1 Sammanför olika uppgifter och faser, visa vem som öppnat uppgiften och skydda äldre dialoger. Egna ångrasteg för planen. Kommentarstrådar även här.
- [ ] P1 Jämför ändringar fältvis på samma uppgift. Slå ihop en ny ansvarig med en datumflytt när de är oberoende. Håll start och slut ihop. Gör det möjligt att gå tillbaka till en lokal plan efter stängd flik.
- [ ] P2 Visa kortets händelser och koppla kort till filer. Kopplingen till Uppgifter finns sedan varv 18. [Nextcloud Deck](https://apps.nextcloud.com/apps/deck) kombinerar lagets tavla med uppgiftstilldelning och andra Nextcloud-appar.
- [ ] P3 Visa när två pågående förflyttningar tillsammans skulle göra att samma person behöver vara på två platser samtidigt. Ge deltagarna var sitt förslag på närmaste lediga tid.

### Drive

- [x] P2 Kopiera intern länk till en mapp eller ting-fil utan att ändra delning. [Nextclouds handbok](https://docs.nextcloud.com/server/stable/Nextcloud_User_Manual.pdf#page=218) skiljer intern och publik länk åt.
- [ ] P1 Visa när en annan person samtidigt bytt namn, flyttat eller ersatt filen innan en åtgärd bekräftas. Behåll markering och sökning.
- [ ] P2 Kopiera intern länk även till en uppladdad fils förhandsvisning. Låt mottagaren se aktuell version och vilken version avsändaren avsåg.

### Skrivaren och delade paneler

- [x] P1 Frigör mikrofonen när inspelaren inte kan stoppas. P2 Filtrera på egna inlägg och sök samtidigt. [Google Dokument](https://support.google.com/docs/answer/65129) har flera kommentarfilter.
- [ ] P1 Koppla in trådsvar i Skrivaren när dess egna moduler kan ändras. Använd stabilt författar-id för att skilja personer med samma namn. Behåll utkast när stycken flyttas.
- [ ] P2 Hoppa mellan olösta kommentarer och visa rubriken de hör till. Utgå från navigering mellan objekt i [LibreOffice Writer](https://help.libreoffice.org/latest/en-US/text/swriter/guide/finding.html).
- [ ] P3 Samla följder av ett förslag i samma vy, till exempel vilka kostnader i kalkylarket och vilka leveransdatum i projektet som berörs om förslaget godtas.

## Varv 14 · Ta med kontoret

- [x] P1 Startsidan. Samla hämtning och granskning av uppackade mappar. Kontrollera dubbletter igen vid import och jämför en återläst demokopia. [Google Takeout](https://support.google.com/accounts/answer/3024190) ger användaren val av data. [Nextcloud](https://docs.nextcloud.com/server/stable/admin_manual/gdpr/subject_rights.html) beskriver uttag app för app.
- [x] P1 Skrivaren, Kalkylark, Kalender och Uppgifter. Prova sparning utan nät, omstart, krockar och återanslutning i Chrome.
- [x] P2 Projekt. Hämta det öppna projektet som JSON med beroenden, baslinje och kommentarer. [Microsoft Project](https://support.microsoft.com/en-us/project/export-your-project-online-project-to-microsoft-excel) har Excel-uttag. ting har redan XLSX för tabeller.
- [x] P2 Kontakter. Ge markerade personer ett CSV-val bredvid vCard som i [Google Kontakter](https://support.google.com/contacts/answer/7199294?hl=en). Kontrollera svenska tecken och telefonnummer i kalkylprogram. Se [Calc om CSV](https://help.libreoffice.org/latest/ug/text/scalc/guide/csv_files.html) och [ONLYOFFICE om filformat](https://helpcenter.onlyoffice.com/docs/userguides/spreadsheet-editor/tools-and-settings/save-print-download).
- [ ] P1 Flytt. Dela upp större arkiv i volymer och stöd återstart av import när en del redan har skrivits. Verifiera med en brevlåda större än 32 MiB och ett kontor större än 256 MiB. Lägg till en kontroll av kontoreferenser efter återläsning.
- [ ] P1 Utan nät. Visa när en läskopia inte ryms på enheten. Lägg till direkt konfliktlösning i Kalender och Uppgifter, prov med utgången session och flera samtidiga skrivande flikar. Gör Drive-bilder och fler kalendervyer valbara inför resa.
- [ ] P2 OpenDocument och Rita. Bevara blandad formatering, bilder, kalkylformler och avancerade former i utbytesfiler. Jämför sidvis med Writer, Calc, Impress och Draw.
- [ ] P2 Kontakter. Visa skillnader fält för fält vid en dubblett och låt användaren välja vilka värden som ska behållas.
- [ ] P2 Projekt. Visa vilka kontakter och dokument som behöver följa med om en projektplan ska flyttas.
- [ ] P3 Startsidan. Föreslå ett resepaket utifrån veckans möten, med tillhörande handlingar och en kontroll att allt faktiskt går att öppna utan nät.

## Varv 13 · Hitta saker

### Sök i ting

- [x] P1 Sök i innehåll och kommentarer i inloggat läge. Visa markerat utdrag, begränsa efter app och tid och öppna rätt ställe. Undanta papperskorg, arkiverade uppgiftslistor och historik. Behåll andra appar vid läsfel i en källa.
- [ ] P1 Mät minne med stora och varierade dokument och ark. Bygg index utanför huvudtråden om första sökningen stör redigering. Prova ändringar från andra serverprocesser och återställning från säkerhetskopia.
- [ ] P2 Visa fler än tio träffar per app med Nästa sida, flera ställen i samma fil och hela ord som val. [Nextcloud](https://docs.nextcloud.com/server/stable/user_manual/es/webinterface.html) samlar träffar från flera appar. [Google Drive](https://support.google.com/drive/answer/2375114?co=GENIE.Platform%3DAndroid&hl=en) visar vägen till filter på person, ändringsdatum och filtyp.
- [ ] P2 Indexera text i uppladdade PDF- och kontorsfiler. Börja med de format ting redan läser. Gör textigenkänning av skannade sidor till ett separat val.
- [ ] P3 Egen idé. Visa hur ett beslut växte fram. Länka träffar i ett möte, ett protokoll, en uppgift och ett brev med samma projektreferens, med datum och källcitat för varje steg.

### Mail

- [x] P1 Bygg ett beständigt textindex vid skrivning och läs bara en sida brev efter omstart. Mät med 20 000 brev och kontrollera extern leverans.
- [ ] P1 Mät sökning med mycket långa trådar och många korta sökord. Gör även kontaktens aktivitetsvy sidvis. Visa framsteg när gamla brevlådor läses in första gången.
- [ ] P2 Spara kombinerade filter som virtuella mappar med antal olästa som i [Outlook](https://support.microsoft.com/en-us/outlook/mail/use-search-folders-to-find-messages-or-other-outlook-items).

### Kalkylark

- [x] P1 Respektera bladskydd och diagramtak. Håll områdesnamn och serier aktuella vid rad- och kolumnändringar.
- [x] P2 Tvåaxlig pivottabell, uppdatering, totaler, valbara beräkningar, hopp via områdesnamn, yt- och ringdiagram samt redigerbara serier.
- [ ] P1 Bevara pivotinställningar vid XLSX-utbyte och visa tydligt när ett format bara sparar resultatet. Varna om källan ändrats sedan senaste uppdateringen.
- [ ] P2 Lägg till flera fält per axel, datumgrupper, filter och valbar resultatplats. Jämför [Calc om placering](https://help.libreoffice.org/latest/en-US/text/scalc/guide/datapilot_tipps.html) och [ONLYOFFICE om pivottabeller](https://helpcenter.onlyoffice.com/docs/userguides/spreadsheet-editor/editing-rows-columns/pivot-tables).
- [ ] P2 Föreslå områdesnamn medan man skriver en formel. Lägg till separata källområden per serie som i [diagramguiden i Calc](https://help.libreoffice.org/latest/ug/text/schart/01/wiz_data_series.html).
- [ ] P3 Egen idé. Låt ett tryck på en totalsumma öppna källraderna med en förklaring av beräkningen och hur siffran ändrats sedan sist.

### Meet

- [x] P2 Hitta ett rum bland de 20 senaste utan att klistra in koden. I skalet går det att söka även bland äldre rum.
- [ ] P2 Visa kommande möten i lobbyn och markera om en länk gått ut. [Google Meet](https://support.google.com/meet/answer/10710509) skiljer på hur koder har skapats. Utgå från tings egna regler för åtkomst.

### Kalender

- [x] P2 Öppna den valda händelsen direkt från sökresultatet och prioritera ett återställt utkast.
- [ ] P2 Filtrera på deltagare, plats samt händelsens datum som i [Google Kalender](https://support.google.com/calendar/answer/37176?hl=en). Låt återkommande händelser gå till nästa förekomst.

### Uppgifter

- [x] P2 Hitta huvuduppgiften via text i ett delmoment även när grenen är hopvikt. [Microsoft To Do](https://support.microsoft.com/en-us/todo/sort-and-search-in-lists) söker i steg, etiketter och anteckningar.
- [ ] P2 Visa sökvägen till rätt underuppgift och veckla ut den tillfälligt utan att ändra användarens sparade vikning.

## Varv 12 · Stora listor, underuppgifter, kontakter och tillgänglighet

Tidigare beskrivningar av platta delmoment, kravet på e-post och gränsen för sökträffar i Drive är historiska. Varv 12 prioriterade de fyra uttryckliga uppdragen. Källorna nedan är vägledning för egna lösningar.

### Drive
- [x] P1 Läs en sida, sök förbi 200 träffar, behåll flerval och förhandsvisning mellan sidor. Ta bort markeringen när ett namnbyte gör att filen lämnar sökningen.
- [ ] P1 Hantera ändringar från andra flikar mitt i ett massval. Visa vad som har tillkommit och försvunnit före borttagning. Prova två sidor med exakt samma datum och storlek och en samtidig uppladdning.
- [ ] P2 Kombinera filtyp, datumintervall och namn direkt ovanför resultatet. [Google Drive](https://support.google.com/drive/answer/2375114/13952129?co=GENIE.Platform%3DAndroid) har filter som går att kombinera med sökord. Inför samma sidstöd i filväljarna och papperskorgen.

### Mail
- [x] P1 Hämta endast sidans brevtexter för listutdrag efter indexering. Återuppta efter trådens datum och id även om tidigare trådar tagits bort.
- [x] P1 Mät kallstart med långa brev, indexera brödtext så att nya fritextsökningar inte behöver läsa alla brev. Prova omstart och leverans utifrån under indexering.
- [ ] P2 Spara en sökning som en mapp med antal olästa som i [Outlook](https://support.microsoft.com/en-us/outlook/mail/use-search-folders-to-find-messages-or-other-outlook-items). Börja med olästa brev med bilagor.

### Uppgifter
- [x] P1 Bevara delmoment och gör dem till ett vikbart träd med automatisk avbockning och skydd mot cirklar.
- [ ] P2 Ge barn egna datum och ansvariga. Visa nästa öppna steg i dagvyn. [Google Tasks](https://support.google.com/tasks/answer/12132599?hl=en) begränsar upprepning av underuppgifter. Behåll möjligheten att upprepa hela tings träd och komplettera med relativa datum per steg.
- [ ] P2 Flytta en gren med tangentbordet. Visa tydligt om en sparning från ett äldre program skulle platta ut trädet.

### Kontakter
- [x] P1 Spara och importera utan e-post, lägg till i Kalender och förklara saknad adress i Mail.
- [ ] P1 Föreslå möjliga dubbletter efter telefonnummer utan att slå ihop familjemedlemmar med delat nummer. Prova upprepad import av en telefonlista.
- [ ] P2 Separata adressböcker med grupper enligt [Nextclouds handbok](https://docs.nextcloud.com/server/stable/Nextcloud_User_Manual.pdf#page=105). Invänta ägarens beslut före delning eller synkronisering.

### Presentationer, Rita och Skrivaren
- [ ] P2 Presentationer. Komplettera utskrift av sex bilder per sida med valbart antal och en bild med talaranteckningar. Jämför [Impress](https://help.libreoffice.org/latest/en-US/text/simpress/guide/printing.html?DbPAR=IMPRESS) och [ONLYOFFICE](https://helpcenter.onlyoffice.com/docs/userguides/presentation-editor/tools-and-settings/save-print-download).
- [ ] P2 Rita. Utöka lagerpanelen med sökning efter objektnamn på alla sidor och hoppa dit med Enter. Jämför [LibreOffices navigator](https://help.libreoffice.org/latest/en-GB/text/shared/01/navigator.html).
- [ ] P2 Skrivaren. Kontrollera rubriknivåer, kontrast och bildbeskrivningar före export som i [Writer](https://help.libreoffice.org/latest/en-GB/text/swriter/01/accessibility_check.html?DbPAR=WRITER).

### Alla appar
- [x] P1 Synligare fokus på knappar och datum. Knyt fältfel till inmatningen i Drive, Meet, Kalender, Projekt, Mail och Kontakter.
- [ ] P1 Fortsätt WCAG-prov med verklig webbläsarzoom, skärmläsare, kompletta tangentbordsflöden, synligt fokus vid klibbiga paneler, rörelse samt kontrast för symboler, konturer och sammansatta ytor. Ta först mobilens redigeringsvyer och öppna dialoger.
- [ ] P3 Egen idé. Visa var en ändrad kontakt behövs i kommande möten, oskickade brev och öppna uppgifter, med en granskningsbar lista före varje uppdatering.

## Varv 11 · Stora listor och återställning

### Drive
- [x] P1 Behåll namn vid misslyckad skrivning och berätta när objekt inte gick att läsa vid start. Prova omstart mitt i namnbytet.
- [ ] P1 Kontrollera avbrott mellan innehåll, version, kvot och metadata. Erbjud återställning av en mapp med förhandsgranskning av skillnader. [Nextcloud](https://docs.nextcloud.com/server/stable/user_manual/en/files/version_control.html) låter användaren gå tillbaka till en äldre filversion.
- [x] P2 Välj ett intervall direkt i stora mappar. Markeringar och piltangenter fungerar över sidgränsen.
- [x] P2 Hämta endast en sida metadata åt gången, med stabil ordning även för identiska datum. Behåll Markera alla för hela resultatet.

### Mail
- [x] P1 Läs 50 trådar i taget med fortsatt sökning i hela mappen. Prova samtidig leverans, stjärnor och läst/oläst. Behåll brevtext vid fel.
- [ ] P1 Spara ett lokalt utkast vid förlorad kontakt efter aktivt val. Förhindra dubbla utkast om svaret på första sparningen försvinner efter filbytet.
- [x] P2 Egen arkivvy med återföring. [Gmail](https://support.google.com/mail/answer/6576?hl=en) låter arkiverade brev finnas i all e-post och [Outlook](https://support.microsoft.com/sv-se/outlook/mail/archive-in-outlook-for-windows) har en arkivmapp.
- [x] P2 Inför stabil sidmarkör och undvik omläsning av hela brevlådan vid varje sidbyte. Prova borttagning på föregående sida mellan två hämtningar.

### Kalkylark
- [x] P1 Nytt försök och hämtning av separat kopia vid sparfel. Kontrollera återimport över 8 MiB med formler och långa celler.
- [ ] P1 Erbjud automatisk lokal återställning efter stängd flik med tydlig rensning på delad dator. [LibreOffice Calc](https://help.libreoffice.org/latest/sv/text/shared/guide/doc_autosave.html?DbPAR=SHARED) skiljer mellan kraschåterställning och säkerhetskopiering.
- [ ] P2 Visa ändrade celler och välj vad som ska återställas ur en äldre kopia. Jämför [ONLYOFFICE:s versionshantering](https://helpcenter.onlyoffice.com/docspace/administration/managing-files/docspace-document-versions).

### Gemensamt
- [ ] P3 Egen idé. Visa en tidslinje för ett avbrutet arbetspass över apparna. Knyt ihop en bifogad fil, originalet i Drive och lokala ändringar i arket och visa vilken version som faktiskt följde med brevet.
- [x] P1 Projekt. Markera exakt uppgifter med noll dagars marginal i schemat.

## Varv 10 · Delade funktioner och stora listor

### Kommentarer i Skrivaren, Kalkylark och Presentationer
- [x] P1 Behåll oskickad text vid för långa kommentarer, full lista och saknad fil. Varna före omladdning.
- [x] P2 Filtrera öppna och lösta kommentarer och sök efter innehåll, författare och plats. [ONLYOFFICE](https://helpcenter.onlyoffice.com/mobile/ios/documents/spreadsheet-editor/basic-operations/collaborative-editing) visar samma tre statusval på mobil. [Writer](https://help.libreoffice.org/latest/en-US/text/swriter/01/sidebar_comments.html) har även författarfilter och sortering i sin experimentella sidopanel.
- [ ] P2 Gå till rätt stycke, cell eller presentationsbild från en träff. Visa när målet har flyttats eller tagits bort.
- [ ] P2 Lägg till svar och möjlighet att be en person följa upp en fråga som i [Google Dokument](https://support.google.com/docs/answer/65129?hl=sv).
- [ ] P3 Egen idé. Visa hur den kommenterade texten ändrats sedan frågan skrevs innan användaren markerar den löst.

### AI-panelen
- [x] P1 Förhindra dubbel mikrofonstart och sidbyte efter stängning. Håll tjänsternas felsvar privata.
- [x] P2 Tre redigerbara textmallar för protokoll, uppgifter och mejl.
- [ ] P2 Granska utkast, målapp och antal nya objekt före skapande. Skilj tydligt på inspelning och skriven instruktion.
- [ ] P2 Egna återanvändbara instruktioner som i [Microsoft 365 Copilot](https://support.microsoft.com/en-us/microsoft-365-copilot/save-your-favorite-prompts-to-use-again). Visa var de sparas och erbjud radering.
- [ ] P3 Egen idé. Koppla varje föreslagen uppgift till citatet i mötesanteckningarna och markera osäkra datum.

### Startsidan och skalet
- [ ] P1 Hantera läsfel per lista även vid sökning över hela kontoret. Visa vilka källor som saknas.
- [ ] P2 Visa öppna kommentarer per fil och länka till första olösta frågan. [Nextcloud](https://docs.nextcloud.com/server/stable/user_manual/en/files/access_webgui.html) samlar kommentarer i filens detaljvy.
- [ ] P2 Låt användaren välja startmall från genvägarna, jämför [LibreOffice Start Center](https://help.libreoffice.org/latest/en-US/text/shared/guide/startcenter.html).

### Kapacitet och drift
- [x] P1 Meet. Fyra samtidiga mötesströmmar per konto. Städa efter avbrott och undvik dubbelt svar om rummet försvinner.
- [ ] P1 Meet. Visa exakt fel också när sista platsen tas efter att lobbyn redan öppnats.
- [x] P1 Lagring. Avbryt vid trasig JSON i gemensamma listor. Prova full disk, avbrott före filbyte och trasiga kontorsfiler.
- [ ] P1 Drive. Varning vid start klar i varv 11. Prova avbrott mellan innehåll och metadata, även vid ändring av flera filer.
- [ ] P1 Samtliga appar. Verifiera felbesked och återförsök via gränssnittet vid verklig diskkvot och omstart. Simulera även giltig JSON med fel struktur.
- [x] P2 Mail. Sidvis hämtning i API efter sökning och sortering.
- [x] P1 Mail. Klienten ansluten i varv 11. Undvik att läsa hela brevlådan på nytt per sida.
- [x] P2 Drive. Rendera bara första sidan först, behåll flerval och filnavigering med tangentbord. Mät med 5 000 objekt i både lista och rutnät.
- [ ] P2 Kalender och Uppgifter. Prova sidvis agenda och uppgiftslista på fysisk telefon. Mät även när samtliga poster infaller samma dag.
- [ ] P2 Kontakter. Mät sökning under snabb inmatning. Katalogen läser fortfarande samtliga filer innan den skickar de första 50 träffarna.

## Mobil
- [x] P1 Varv 9. Rent Android-bygge, signatur, PWA-installation i Chrome på Linux och återgång efter nätavbrott.
- [ ] P1 Kör Webbprov på accelererad emulator och gör telefonproven i [mobilprotokollet](../varianter-mobil.md) före överlämning.

## Sparning och återställning
- [x] P1 Varv 4. Överlämna sista ändringen till tjänstearbetaren för Skrivaren, Presentationer, Rita, Kalkylark, Uppgifter och Mail samt bekräftade namnbyten i Drive. Testa länk, omladdning och stängning.
- [x] P1 Varv 5. Fördröj första svaret, redigera igen och stäng. Skrivaren, Presentationer, Rita, Projekt, Uppgifter och Mail använder den bekräftade versionen. Nytt brev får bara ett id.
- [x] P1 Varv 8. Även Kalkylark överlämnar nästa ändring när första svaret dröjer och fliken stängs.
- [ ] P1 Prova byte från gammal tjänstearbetare under pågående sparning, svar efter mer än 15 sekunder, nätbortfall och konflikter vid återanslutning.
- [ ] P2 Visa och hantera flera lokala kalenderutkast med datum och radering. Prova spärrad lagring och två flikar som öppnas samtidigt.

## Drive
- [x] P1 Varv 9. Köa arkiv utanför huvudtråden. Begränsa kön och visa besked.
- [x] P1 Varv 9. Visa vilka aktuella dokument, ritningar och presentationer som använder en bild innan den raderas permanent, även via en mapp.
- [ ] P1 Kontrollera också beroenden i äldre versioner. Visa hur användaren kan säkra en bild före radering. [Nextcloud](https://docs.nextcloud.com/server/stable/user_manual/it/files/deleted_file_management.html) har återställning och hämtning direkt ur papperskorgen.
- [ ] P2 Strömma stora arkiv, visa framsteg och avbryt när användaren lämnar kön. Prova långsam mottagare nära taket.
- [ ] P3 Egen idé. Visa hur en mapp kan arkiveras med alla länkade bilder inbakade.
- [x] P1 Skicka SVG som bilaga vid direktöppning och testa bildförhandsvisningen.
- [x] P1 Behåll målmappen under flerfilsuppladdning. Visa fel vid massborttagning och nekad ändring av delning.
- [x] P1 Rätta Ny, sena sökningar, kvarvarande markeringsrad, långa sökord och inaktuella delningslänkar.
- [x] P2 Markera alla i vyn med knapp eller Ctrl/Cmd+A i katalogen.
- [x] P1 Blandade ZIP-urval med mappar, kontorsfiler och besked om utelämnade objekt.
- [x] P2 Låt bakåt och framåt navigera mellan mappar och sökningar.

## Skrivaren
- [x] P1 Varv 9. Behåll noter i DOCX och hantera utebliven dokumentkropp.
- [x] P2 Varv 9. Klistra in text med grundformat och länkar från HTML. Tabeller blir text med tabbar.
- [ ] P1 Redigera nottext på plats och bevara dess formatering. Prova långa noter över sidbrytning.
- [ ] P2 Välj mellan fotnot och slutnot, numrering och placering. Jämför [Writer](https://help.libreoffice.org/latest/en-GB/text/swriter/01/05040700.html?DbPAR=WRITER&System=WIN), [Word](https://support.microsoft.com/en-us/word/add-footnotes-and-endnotes) och [ONLYOFFICE](https://helpcenter.onlyoffice.com/docs/userguides/document-editor/page-formatting/insert-footnotes).
- [ ] P2 Behåll tabeller och listnivåer. Erbjud bara format som i [Google Workspace](https://support.google.com/docs/answer/161768?hl=en-193).
- [ ] P3 Egen idé. Föreslå en källnot för inklistrade citat när urklippet anger källan.
- [ ] P1 Varv 7. När Drive lämnar det nya dokumentet direkt efter adressbytet fick skapaModell vid ett tillfälle null i stället för dokumentet. Prova navigering innan svaret lästs, även med långsamt nät. Samordna med parallellarbetet.
- [x] P1 Prova två flikar, skydda osparat vid omladdning och rätta köade sparningar.
- [x] P1 Rätta sökning i dialog, träffar över formatgränser och ångring.
- [x] P2 Visa text kring träffen och välj om skiftläget ska matcha.
- [ ] P1 Prova nätavbrott följt av versionskonflikt och flera köade sparningar. Kontrollera även delade autosparningens lyssnare.
- [ ] P2 Ersätt enbart aktuell träff. Prova sidhuvud, sidfot, kommentarer och utskrift.

## Kalkylark
- [x] P1 Varv 8. Beroendegraf, cellvis ångring, spara konflikt som kopia och rätta relativa formler i inklistrad text.
- [x] P2 Granska utskriftens område och värden innan utskriftsdialogen öppnas. Se [Excel](https://support.microsoft.com/en-us/excel/quick-start-print-a-worksheet) och [ONLYOFFICE](https://helpcenter.onlyoffice.com/docs/userguides/spreadsheet-editor/tools-and-settings/save-print-download).
- [x] P1 Varv 9. Förena separata celländringar i två öppna flikar.
- [ ] P1 Prova konflikt under stängning och återanslutning. Bevara lokala ångrasteg efter sammanslagning.
- [ ] P2 Låt användaren flytta sidbrytningar som i [Google Kalkylark](https://support.google.com/docs/answer/7663148), välja skala och upprepa rubriker. Dela upp riktigt stora utskrifter i sidor.
- [ ] P2 Utöka Sammanställning till en pivottabell med kolumngrupper och uppdatering. Låt diagram byta serie och typ i efterhand.
- [ ] P3 Egen idé. Markera vilka siffror i utskriften som ändrats sedan förra mötet, med klickbar härledning.
- [x] P1 Prova markering och ångring. Skydda utkast vid omladdning och rätta sparningskön.
- [x] P1 Rätta Enter, dollartecken, skyddade blad och förlorad Gör om vid tom ersättning. Räkna om en gång per transaktion.
- [x] P2 Matcha hel cell och skiftläge. Visa träffens celladress även på mobil.
- [ ] P1 Prova stor XLSX-import och samtidiga ändringar precis när en annan flik laddar om.
- [x] P2 Sök i alla blad och visa bladnamn.

## Presentationer
- [x] P2 Varv 8. Tre startmallar. Talarvy med tid och anteckningar finns redan.
- [ ] P2 Spara en egen presentation som mall och sortera mallar som i [Impress](https://help.libreoffice.org/latest/en-US/text/shared/guide/template_manager.html) och [PowerPoint](https://support.microsoft.com/en-us/powerpoint/use-a-personal-template-to-create-a-new-powerpoint-presentation). Börja med personliga val. [Nextcloud Office](https://docs.nextcloud.com/server/stable/admin_manual/office/index.html) visar hur kontorsverktyg kan anslutas till en gemensam filyta. Vänta med gemensamma mallbehörigheter tills delningsmodellen är beslutad.
- [ ] P3 Egen idé. Låt talaren ange tidsbudget och visa vilka valfria bilder som kan hoppas över för att hinna klart.
- [x] P1 Långa obrutna titlar i Presentationer ryms vid 390 och 1 280 px.
- [ ] P1 Kontrollera också Ritas lista med obrutna titlar.
- [x] P1 Uppdatera miniatyrerna, behåll dold anteckningspanel och hindra duplicering förbi 200 bilder.
- [x] P2 Ge flera markerade bilder eller alla samma övergång i ett steg.
- [x] P1 Fördröj svar på två sparningar, prova avbruten omladdning och hindra export av en äldre version vid sparfel.
- [x] P1 Bevara grupper och celltext, återställ titel vid ångra och skilj bildspelskommandon från redigering.
- [x] P2 Sök i bilder och talaranteckningar med klickbart utdrag.
- [ ] P1 Jämför grupper med ljud, beskurna bilder och tabeller före och efter PPTX-export och återimport. Ordjämförelsen i Impress är klar. Granska även utseendet och övergångar i exporten.
- [ ] P2 Ersätt en träff eller alla med bevarad formatering. Lägg till hela ord och valbart skiftläge som i [ONLYOFFICE](https://helpcenter.onlyoffice.com/docs/userguides/presentation_editor/Search.aspx).
- [x] P2 Flytta eller kopiera flera bilder på en gång i sorteraren som i [LibreOffice Impress](https://help.libreoffice.org/latest/en-US/text/simpress/guide/arrange_slides.html).
- [ ] P2 Dölj en bild under visningen och kopiera urval mellan presentationer som i [Impress](https://help.libreoffice.org/latest/en-US/text/simpress/guide/arrange_slides.html).
- [ ] P3 Egen idé. Visa vilka bilder som saknar förklaring till ett diagram och låt talaren lägga en förklaring i anteckningarna.

## Rita
- [x] P1 Rätta genomstrykning, flytt med piltangenter och fördröjda träffar från bildsökningen.
- [x] P2 Ange läge, mått och vinkel i en dialog.
- [x] P1 Prova gruppering, ångra, dubbelklick, pekgester och omladdning. Bevara undergrupper och pennstreck.
- [x] P2 Jämn fördelning fanns redan. Vågrät fördelning provad. Nytt är Markera alla på sidan via Format och Ctrl/Cmd+A.
- [ ] P1 Jämför PNG-export med duken för Drive-bilder och grupper i olika skalor. Kontrollera avgruppering efter rotation med pekskärm.
- [x] P2 Dra en markeringsram och flytta flera objekt med fingret. Se [markering i Draw](https://help.libreoffice.org/latest/en-US/text/shared/02/01140000.html?DbPAR=DRAW&System=WIN).
- [x] P2 Låt användaren låsa och dölja underlaget som i [LibreOffice Draw](https://help.libreoffice.org/latest/en-US/text/sdraw/guide/layer_tipps.html) för att rita ovanpå en planritning.
- [x] P2 Varv 9. Raka kopplingar mellan två former och gemensam ångring av justering och fördelning.
- [ ] P2 Välj fästpunkt och vinkla linjer som i [Draw](https://help.libreoffice.org/latest/en-US/text/simpress/02/10100000.html?DbPAR=DRAW&System=UNIX). Bevara kopplingar vid gruppering.
- [ ] P2 Skapa fler namngivna lager med egen synlighet och låsning.
- [ ] P3 Egen idé. Visa vilka delar av ett kopplat schema som saknar förklaring eller ansvarig i Projekt.
- [ ] P3 Välj rotationspunkt som i [Draw](https://help.libreoffice.org/latest/en-US/text/shared/01/05230300.html?DbPAR=DRAW). Rita utgår från mitten.
- [ ] P3 Egen idé. Visa vilka objekt som blir för små för att läsa vid en vald utskriftsstorlek.

## Mail
- [x] P1 Skydda utkast vid stängning och omladdning. Prova köad ändring, öppning av utkast, bilaga utan text och sena nätfel.
- [x] P2 Kombinera Olästa och Med bilaga med sökord. Filtren avser tråden.
- [x] P1 Redigera samma utkast i två flikar och erbjud Spara som nytt utkast vid konflikt. Prova även slängning från en äldre flik.
- [x] P1 Kontrollera gemensam brevlåda med två konton. Skydda utkast mot samtidiga läsmarkeringar. Stäng läsaren vid återställning.
- [x] P2 Sök på filnamn, filtyp och tidsintervall. [Gmail](https://support.google.com/mail/answer/6593?hl=en) har sökfilter för bilagor och [Outlook](https://support.microsoft.com/en-us/outlook/view-only-unread-messages-in-outlook) kan avgränsa en mapp till olästa brev. [Nextcloud Mail](https://docs.nextcloud.com/server/stable/user_manual/en/groupware/mail.html) ger sökning direkt vid brevlistan.
- [x] P2 Visa vilket brev i tråden som gav träff och gör arkiverade trådar lätta att hitta.
- [ ] P2 Låt användaren ångra sändning under en kort väntetid som i [Outlook](https://support.microsoft.com/en-us/outlook/mail/how-to-recall-an-email-in-outlook-requirements-limitations-steps).
- [ ] P3 Egen idé. Visa om en bifogad Drive-fil ändrats sedan brevet påbörjades och låt skribenten välja version.

## Jämförelse för varv 6

[LibreOffice](https://www.libreoffice.org/) har ingen direkt motsvarighet till de tre apparna. Writer är relevant för ett mötesprotokoll som går att redigera vidare. Nästa steg är rubriker för beslut och ansvariga i protokollet. För möten, bokningar och påminnelser utgår prioriteringen nedan från de andra sviternas dokumentation.

## Meet

- [x] P1 Varv 6. Tre anslutningar, två konton, väntrum, skärmdelning med avstängd kamera och ny deltagare samt avbrott vid chatt och bilaga.
- [x] P2 Filtrera chatten, spara visade rader som gemensamt dokument och räck upp handen med tangentbordet.
- [ ] P1 Prova fysiska enheter på olika nät, växling mellan wifi och mobilnät och längre avbrott. Bevara ett oskickat meddelande vid omladdning.
- [ ] P2 Prioritera tillfällig mikrofon och synlig talkö. [Google Meet](https://support.google.com/a/users/answer/9896256?co=GENIE.Platform%3DDesktop&hl=en) och [Nextcloud Talk](https://docs.nextcloud.com/server/stable/user_manual/en/talk/call.html) har tillfällig mikrofon. Hand och reaktioner fanns redan i ting.
- [ ] P3 Egen idé. Markera en rad som beslut, gör den till uppgift och visa i nästa möte om beslutet fortfarande väntar på någon.
- [x] P1 Förhindra samtidiga första anslutningserbjudanden. Tio Chrome-körningar under last.
- [x] P1 Håll isär anslutningar vid återanslutning och avsluta sena kameraflöden. Rensa chatten vid rumsbyte och visa reaktioner på mobil.
- [x] P2 Välj mikrofon och kamera före anslutning. Använd Ctrl/Cmd+D respektive Ctrl/Cmd+E i mötet som i [Google Meet](https://support.google.com/meet/answer/9298571?hl=en).
- [ ] P3 Egen idé. Visa före anslutning vilka egna dokument som har osparade ändringar och kan behöva sparas före skärmdelning.

## Kalender

- [x] P1 Varv 6. Nätfel vid import och borttagning, två flikar, pekdragning och ångra, midnatt, veckonummer, helger och Enter på befintlig händelse.
- [x] P2 Hitta en ledig tid inom arbetstiderna, avboka ett tillfälle med ångra och bevara enkla lokala serier med datumundantag i ICS. Kontrollerat med libical.
- [ ] P1 Förhandsgranska förenklingar före import. Bevara antal, valda veckodagar och ändrade förekomster (COUNT, BYDAY och RECURRENCE-ID). Jämför [ONLYOFFICE](https://helpcenter.onlyoffice.com/workspace/userguides/calendar-add-recurring-event.aspx). Prova den dubbla hösttimmen och serier den 31:a hos mottagaren.
- [ ] P2 Flera gemensamma färgkodade kalendrar och val av vilka som räknas vid tidsförslag. Föreslå också gemensamma luckor över flera dagar.
- [x] P1 Återställ ändrade utkast i samma webbläsare utan att bjuda in deltagare.
- [x] P1 Bevara seriestart, svar och mötesrum. Prova veckobyte vid sommartid, kort februari, skottår och tider över midnatt. Räkna även poster efter importgränsen.
- [x] P2 Duplicera ett tillfälle och välj eget intervall. Jämför [ONLYOFFICEs återkommande händelser](https://helpcenter.onlyoffice.com/workspace/userguides/calendar-module/events/calendar-add-recurring-event).
- [ ] P2 Redigera en enskild förekomst eller ändra alla följande som i [Google Kalender](https://support.google.com/calendar/answer/37115?hl=en-UG).
- [ ] P2 Låt användaren granska dubbletter före import och hoppa över dem som i [Outlook](https://support.microsoft.com/en-us/outlook/delete-duplicate-calendar-items).
- [ ] P3 Egen idé. Förhandsvisa kommande tillfällen på helgdagar, vid korta månader och tidsomställningar innan serien sparas.

## Uppgifter, Projekt och Kontakter tillsammans

1. **Spara när sidan lämnas.** Se varv 4 och kvarvarande risk vid köad ändring.
2. **Ångra i beskedet.** Det delade beskedet fick en åtgärdsknapp i varv 6. Nu kan avbockning, borttagning och flytt få
   "Ångra" i alla appar i stället för en bekräftelsefråga före.
3. **Papperskorg för allt.** Drive och Kontakter har en. Uppgifter har kortvarig återställning. Projekt tas bort direkt. En gemensam papperskorg i 30 dagar vore tryggare än
   bekräftelsedialoger.
4. **Adress för allt.** Uppgifter och Kontakter har nu vald post i adressen.
   Samma sak i Projekt (vald uppgift) gör att en länk i ett mejl eller en
   kommentar kan peka på exakt rätt sak, och att ting kan länka mellan sina
   egna appar.
5. **Länka saker till varandra.** En uppgift som pekar på ett dokument, en
   kontakt eller en projektuppgift; en kontakt som visar sina mejl, möten och
   uppgifter. Det är det en samlad svit kan göra bättre än lösa verktyg.
6. **Notiser.** En daglig mejlsammanfattning (i dag, försenat, födelsedagar,
   projekt som halkar efter) via tings egen utgående post, och webbnotiser
   för den som vill.

## Nytt i ting

- [x] P1 Varv 7. Omflöde, valbart kortkommando, fokus vid rensning och omprov samt åtkomst till Försök igen efter sökning.
- [ ] P2 Ge varje post en beständig länk och låt den visa vägen till rätt funktion.

- **Olästmarkering.** En prick på Nytt i ting i appväxlaren när det finns
  poster sedan senaste besöket.
- **Länk från posten till funktionen.** Ett valfritt fält `lank` som öppnar
  rätt app eller vy.
- **Flöde.** `/nytt/flode.xml` (Atom) för den som vill följa ändringarna i en
  läsare, och en veckosammanfattning på mejl.
- **Röstning.** Låt användarna markera vilka iakttagelser som är viktigast;
  det ger varven en prioritering som kommer från dem som använder ting.

## Uppgifter

- [x] P1 Varv 6. Separera arkivknappen, behåll en aktiv lista och skydda mot borttagning efter konflikt och dubbla återkomster.
- [x] P2 Ångra enskild avbockning eller borttagning, välj intervall och slutdatum samt se aktuella och missade påminnelser med frivilliga systemnotiser.
- [ ] P1 Ge påminnelser även när alla flikar är stängda. Jämför klockslag och flexibla intervall i [Microsoft To Do](https://support.microsoft.com/en-us/todo/add-due-dates-and-reminders-in-microsoft-to-do). Prova flera öppna enheter och nekad behörighet.
- [ ] P2 Ge tavlan kolumner per lista innan nya statusfält införs. Visa delmomentens framsteg på kortet. Egen idé är att flagga kort som saknar en tillräckligt lång ledig tid före förfallodagen.
- [x] P1 Bevara sista listan vid samtidig borttagning och tolka uttryckliga årtal.
- [x] P2 Snabbdatum med årtal, ISO-datum och nästa skottdag.
- [ ] P2 Visa när arbetet kan börja separat från sista dagen som i [Nextcloud Tasks](https://github.com/nextcloud/tasks/blob/main/CHANGELOG.md). Föreslå sedan luckor mellan möten som räcker för den uppskattade tiden.
- [ ] P2 Utvärdera samlad flytt av markerade uppgifter.


Jämfört med Google Tasks, Microsoft To Do och Planner, Nextcloud Tasks och
Deck (och LibreOffice, som saknar en egen uppgiftsapp). ting har redan:
listor med färg och arkiv, delmoment, upprepning, ansvarig, prioritet,
datum i klartext i snabbtillägget, sök, sortering, flerval och AI-diktering.

### Tidigare genomgång

- **Tilldelade mig** – vy med allt öppet där jag är ansvarig (To Do: ”Tilldelat mig”, Planner: ”Mina uppgifter”).
- **Hantera listor** – byt namn, arkivera och ta bort från listhuvudet (fanns bara i API:t).
- **Fler datumfraser** – ”i dag”, ”i morgon”, ”i övermorgon”, ”om 2 veckor”, ”den 6 juni”, ”24/12”.
- **Adress och historik** – vy och vald uppgift i adressen; omladdning och bakåtknapp fungerar.
- **Färsk lista** – omläsning när fliken får fokus.

### Saknas, ordnat efter nytta

1. **Påminnelser utan öppen app.** Utvärdera schemalagd sammanfattning eller webbpush med uttryckligt samtycke.
2. **Utöka Ångra.** Flytt, massändringar och papperskorg i 30 dagar.
3. **Ordna om utan mus.** Alt+pil upp/ned och ”Flytta upp/ned” i detaljpanelen; dra med finger på mobil.
4. **Uppgifter i kalendern, åt båda håll.** Kalendern visar redan uppgifter med datum; saknas: dra en uppgift till en dag för att sätta datum, och klockslag på uppgifter (Google Tasks har tid).
5. **Tavla (kanban).** Kolumner per status eller per lista med dra-och-släpp (Planner, Nextcloud Deck). Samma data, ny vy; kräver ett statusfält utöver klar/öppen.
6. **Etiketter och filter.** Fria etiketter med färg, filter på etikett, ansvarig och prioritet (Planner, Nextcloud Tasks). Sparade filter som egna vyer.
7. **Min dag.** To Do:s dagliga plan: välj på morgonen vad som ska göras i dag utan att ändra förfallodatum, med förslag från försenat och kommande.
8. **Start- och förfallodatum, uppskattad tid.** Nextcloud Tasks har start, förfallodatum och procent klart. Ger underlag för veckoplanering.
9. **Upprepning på riktigt.** Välj vardagar och räkna från avbockning.
10. **Kommentarer och historik per uppgift.** Vem ändrade vad och när; kommentarsdelen finns redan som delad modul (`web/kontor/kommentarer.js`).
11. **Bilagor och länkar till Drive.** Bifoga en fil ur Drive eller länka ett dokument (Planner, To Do).
12. **Privata listor och delning per lista.** I dag ser alla i kontoret alla listor. Google Tasks är helt privat, To Do delar per lista. Kräver ett ägar- och delningsfält på listan och kontroll på servern.
13. **Import och export.** iCalendar (VTODO) in och ut, CSV ut; CalDAV för synk med telefonens påminnelser (Nextcloud).
14. **Uppgift från mejl och möte.** ”Gör uppgift av det här mejlet” i Mail (To Do: flaggade mejl), och åtgärdspunkter ur ett Meet-möte.
15. **Utskrift och delning av en lista** som ren sida eller PDF.
16. **Mallar.** Spara en uppgift med delmoment som mall (”Ny medarbetare”, ”Månadsbokslut”).
17. **Rubriker i listor.** Avsnitt inom en lista (To Do saknar det, Todoist har det) för längre listor.

### Större idéer som de stora inte har

- **Veckogenomgång med AI.** En gång i veckan går ting igenom allt öppet: föreslår vad som kan strykas, vad som legat för länge, vad som borde delas upp, och lägger ett utkast till veckoplan som man godkänner rad för rad.
- **Uppgiften vet var den kom ifrån.** En uppgift som skapats ur ett mejl, ett dokumentstycke, en cell eller en mötesanteckning behåller länken dit, och källan visar att en uppgift hänger på den. Bockas uppgiften av syns det i dokumentet.
- **Kapacitetsvarning.** ting ser kalenderns möten och uppgifternas uppskattade tid och säger till redan vid inmatningen: ”Torsdag är full, föreslår måndag.”
- **Delad dagstavla för kontoret.** En lugn skärmvy (för en TV i fikarummet) med dagens gemensamma uppgifter och vem som tagit vad.
- **Tyst överlämning.** När någon blir sjuk eller går på semester föreslår ting vem som kan ta över personens öppna uppgifter, utifrån vem som arbetat med samma listor.
- **Rimlighetskontroll av datum.** ”Varje månad den 31:a” och uppgifter som skjutits upp fem gånger får en diskret fråga: ska den här verkligen göras?

## Projekt
- [x] P1 Varv 7. Skilj dubbla fas-id, lika långa kritiska kedjor och milstolpar utan varaktighet. Märk kritiska staplar även i Svartvit och följ temat i faserna.
- [x] P2 Uppföljning med resursöverlapp, milstolpar och en gemensam baslinje. Flytta på pekskärm och kontrollera efter omladdning.
- [ ] P1 Ångra senast flyttade stapel med versionskontroll. Visa därefter en förhandsvisning av vilka beroenden som bryts.
- [ ] P2 Lägg arbetstid och ledighet per person ovanpå överlappen. Låt ansvariga välja arbetsdagar och koppla en hel grupp arbeten till en milstolpe som i [ONLYOFFICE](https://helpcenter.onlyoffice.com/workspace/userguides/projects-module/projects-gantt-chart).
- [ ] P2 Flera namngivna jämförelseplaner som i [Microsoft Project](https://support.microsoft.com/en-us/project/set-and-save-a-baseline). Visa även verklig start och förklara när en baslinje hamnar utanför schemat.
- [ ] P3 Egen idé. Visa hur en föreslagen flytt ändrar både slutdatumet och antalet dagar med dubbelbokningar innan någon sparar.
- [x] P1 Kontrollera ursprung för ändringar, föråldrade dialoger, versionsglapp vid anslutning och brutna beroenden.
- [x] P2 Hämta planen som XLSX bredvid CSV. [Microsoft Project](https://support.microsoft.com/en-us/project/export-or-import-data-to-another-file-format) har även val av kolumner och import. Börja med en förhandsvisning av skillnader innan en arbetsbok läses tillbaka.
- [ ] P2 Skapa beroenden direkt i schemat som i [ONLYOFFICE](https://helpcenter.onlyoffice.com/workspace/userguides/projects-module/tasks/projects-link-tasks). Visa först vilka datum som skulle behöva ändras.
- [ ] P2 Kontrollera filtrering på ansvarig och förfallodatum.


Jämfört med Microsoft Project och Planner, ProjectLibre, GanttProject, OpenProject och Nextcloud Deck.
LibreOffice har inget projektverktyg, så förebilden för funktionsdjup här är ProjectLibre och GanttProject.

**Det ting redan har:** faser, uppgifter och milstolpar, beroenden (slut till start), kritisk linje,
dra i staplar för att flytta och ändra längd, tilldelning till användare, kontakter och e-postadresser,
kommentarer, samtidig redigering med närvaro, versionskonflikt, CSV-export, AI-panelen.

**Byggt i varv claude-1:** lägesrad med klart, andel, försenat och slutdatum (också i projektlistan);
märkning av försenade uppgifter; tangentbordsstyrning av staplar; knappen Idag och öppning vid dagens datum.

### Saknas, ordnat efter nytta

1. **Automatisk omplanering.** När en uppgift flyttas ligger efterföljande kvar, så beroendepilen blir
   bara en ritad linje. Alla Gantt-verktyg (Project, ProjectLibre, GanttProject, OpenProject) skjuter
   efterföljande framåt. Börja med ett val: "Flytta också de 3 uppgifter som beror på den här".
2. **Tavla per status.** Planner och Deck är i grunden kort i kolumner. Samma uppgifter visade som
   Ej påbörjad, Pågår och Klar, med dra och släpp, ger en vy som passar veckomöten och telefon bättre
   än ett schema.
3. **Arbetsdagar och helgdagar.** Längd räknas i kalenderdagar. En uppgift på "5 dagar" som börjar en
   torsdag borde sluta onsdag. Svenska helgdagar finns redan nära till hands i Kalender.
4. **Ångra.** Ett felaktigt drag i schemat sparas direkt och går inte att ta tillbaka. Modellen saknar
   ångra-stack. Varje annan redigerare i ting har Ctrl+Z.
5. **Underuppgifter och sammanfattningsstaplar.** Faser är en nivå. Project och OpenProject har
   godtyckligt djup och en stapel för fasen som spänner över sina uppgifter. En fasstapel i schemat
   är ett litet första steg.
6. **Baslinje.** Första steget klart i varv 7. Se fortsatt jämförelse ovan.
7. **Fler beroendetyper och fördröjning.** Start till start, slut till slut och "börjar 2 dagar efter".
8. **Belastning per person.** Överlapp klara i varv 7. Antal timmar återstår.
9. **Utskrift och PDF av schemat**, samt export direkt till Kalkylark i ting. CSV med komma
   hamnar i en kolumn i svenskt Excel.
10. **Filter och sök:** mina uppgifter, försenade, en fas i taget. Fäll ihop faser.
11. **Ordna om** uppgifter och faser med dra och släpp, och byt namn eller färg på en fas. Idag kan en
    fas bara skapas och tas bort.
12. **Koppling till Uppgifter och Kalender.** En projektuppgift som är tilldelad mig borde synas i min
    lista i Uppgifter, och milstolpar i Kalender. Idag är de tre apparna tre öar.
13. **Import** av MS Project XML och GanttProject (.gan), så att en befintlig plan kan flyttas in.
14. **Fler zoomnivåer.** Fler steg (dag, kvartal, år) och veckonummer i huvudet,
    som svenska planer nästan alltid använder.
15. **Mallar.** Starta från "Lansering", "Flytt", "Rekrytering" i stället för tomt.
16. **Behörighet per projekt.** Alla inloggade ser och kan ändra alla projekt. Det räcker för ett litet
    kontor, men inte när externa bjuds in.

### Större idéer som de stora inte har

- **Prognos i klartext.** Räkna utifrån hur fort uppgifter faktiskt blivit klara i det här projektet och
  skriv "Med nuvarande takt blir ni klara 3 februari, tre veckor efter plan". Project visar tal;
  ingen säger det som en mening.
- **Veckobrev av sig självt.** Varje måndag ett kort mejl till de tilldelade: klart förra veckan, på
  tur den här, försenat. ting har redan Mail och personerna.
- **Mötesläge.** Ett helskärmsläge som går igenom uppgift för uppgift: försenade först, sedan veckans.
  Två knappar: "klar" och "skjut en vecka". Avsett för avstämningen i Meet.
- **Tänk om.** Dra en stapel i ett provläge och se hela kedjan flytta sig, med slutdatumets förändring
  utskriven, innan något sparas.
- **Planera bakifrån.** Ange när det ska vara klart och låt ting lägga ut uppgifterna baklänges från
  det datumet, med beroendena som stöd.
- **Från dokument till plan.** Markera en punktlista i Skrivaren och gör den till ett projekt, med
  rubriker som faser.
- **Kritisk linje förklarad.** Peka på en stapel och få veta varför den är kritisk och hur många dagars
  marginal en icke-kritisk uppgift har.

### Iakttagelser som inte är åtgärdade

- På telefon ligger listan och schemat under varandra och rullar var för sig; det är svårt att se
  vilken stapel som hör till vilken rad. En kombinerad vy för smala skärmar behövs.
- Kommentarer hör till projektet, inte till en uppgift.

## Kontakter
- [x] P1 Varv 7. Stoppa radering från en äldre flik, ta bort nästlade knappar, bevara etiketter i vCard och avvisa för stora importer före överföring.
- [x] P2 Gemensam papperskorg, flera etiketter och utskrift av kort eller filtrerad lista. Initialer hämtas ur bokstäver.
- [ ] P1 Bevara utkast efter omladdning. Erbjud jämförelse om någon hunnit ändra det sparade kortet.
- [ ] P2 Bevara flera användbara e-postadresser efter sammanslagning. Ge kontroll över varje fält, möjlighet att backa och en samlad vy med dubblettförslag.
- [ ] P2 Byt namn på en grupp för alla medlemmar, ta med etiketter i CSV och lägg till adressetiketter för utskrift.
- [ ] P3 Egen idé. Visa hur många framtida möten och öppna projekt som berörs av ett adressbyte innan kontakten slås ihop.
- [x] P1 Bevara telefon 2 och flera rader i CSV. Skydda mot dubbletter vid samtidig adressändring.
- [x] P2 Förhandsgranska import och förklara överhopp innan användaren bestämmer sig.
- [x] P2 Jämför och slå ihop personer, se [Google Kontakter](https://support.google.com/contacts/answer/7078226?hl=en-en). Bevara båda anteckningarna och visa varje fält som byts ut.


Jämfört med Google Kontakter, Outlook People, Nextcloud Contacts och Thunderbirds
adressbok (december 2026). Ordnat efter nytta för den som använder ting till vardags.

### Byggt i det här varvet

- **Födelsedagar** – egen vy med de närmaste 60 dagarna, ålder och nedräkning hos personen. (Google och Outlook visar födelsedagar i kalendern; ingen av de fyra har en samlad lista i adressboken.)
- **Kopiera e-post, telefon och adress** med ett klick.
- **Länk till en person** (`/kontakter?person=<id>`), omladdning och bakåtknapp.
- Sökning på telefon, grupp, avdelning, adress och anteckning; fullständig vCard- och CSV-import/-export.

### Saknas – störst nytta först

1. **Kontakt utan e-postadress.** Alla fyra tillåter ett namn och ett telefonnummer. I ting krävs e-post både i formuläret och vid import (rader utan hoppas över). Kräver en genomgång av Mail, Kalender och personväljaren, som utgår från att alla har en adress.
2. **Flera e-postadresser, nummer och adresser med etikett** (arbete, privat, mobil). I dag ett fält plus "Telefon (extra)". vCard-importen tar bara de två första numren.
3. **Slå ihop dubbletter.** Klart i varv 7. Se fortsatt arbete ovan.
4. **Ångra.** Erbjud direkt återställning från beskedet. Papperskorgen töms manuellt.
5. **Flera grupper per kontakt.** Klart i varv 7. Gemensam gruppadministration återstår.
6. **Bild på personen.** Initialer och färg i dag.
7. **CardDAV-synk** mot telefonens adressbok. Nextclouds huvudnummer; utan det måste man exportera och importera för hand.
8. **Para ihop kolumner vid import.** Låt användaren granska kolumner och välja text för telefonnummer med inledande nolla som i [LibreOffice Calc](https://help.libreoffice.org/latest/en-US/text/shared/00/00000208.html?DbPAR=CALC&System=UNIX).
9. **Markera flera** och ta bort, gruppera, exportera eller mejla dem i ett svep.
10. **Fler fält**: webbplats, organisationsnummer, sociala konton, egna fält. Namn uppdelat i för- och efternamn så att listan kan sorteras på efternamn.
11. **Utkast i formuläret** som överlever omladdning och stängd flik.
12. **Privata kontakter.** Alla i arbetsytan ser och kan ändra alla kontakter. Outlook och Google skiljer på egna och delade.
13. **Utskrift** av adressetiketter. Kort och lista klara i varv 7.
14. **Födelsedagar i Kalender** som en egen, avstängbar kalender, och en påminnelse dagen innan.
15. **Initialer av bokstäver.** Klart i varv 7.

### Större idéer som de stora inte har

- **Relationsminne.** ting vet redan när ni senast hade kontakt och vilka möten som väntar. Bygg ut det till en tidslinje per person: mejl, möten, delade filer, uppgifter och projekt där personen förekommer, plus egna anteckningar med datum. Det är ett litet CRM utan att heta det.
- **"Hör av dig"-påminnelser.** Välj hur ofta du vill ha kontakt med någon (var tredje månad). Kontakter visar vilka som börjar bli försummade och kan skapa en uppgift eller ett mejlutkast.
- **Företagskort.** Samla alla personer på samma företag på en sida med gemensam adress, växelnummer, senaste kontakt med någon där, och pågående projekt.
- **Kontakt ur signaturen.** När ett mejl kommer från en okänd avsändare föreslår ting en kontakt med namn, titel, företag och telefon utlästa ur signaturen. Ett klick sparar.
- **Vem känner vem.** I ett delat kontor: visa vilka kollegor som har haft kontakt med en person, så att man vet vem man ska fråga innan man hör av sig.
- **Kontaktkort som delningslänk och QR.** Ett eget visitkort att visa på telefonen eller lägga i mejlsignaturen; mottagaren får en .vcf utan att ha konto.
- **Röstinmatning i fält.** AI-knappen kan redan skapa en kontakt ur diktat. Låt den också fylla på en befintlig ("lägg till att hon bytt nummer till …").
- **Mottagarlistor.** En grupp som går att välja som mottagare i Mail och bjuda in som helhet i Kalender, med ett tydligt "skickas till 14 personer".

## Startsidan, skalet och inloggningen
- [x] P1 Varv 7. Namnge gemensamma och lokala filer rätt. Synlig fokusmarkering, hopplänk, kontomenyns tangentbord, kontrast, förstoring och plats för kontoknappen.
- [x] P2 Personliga genvägar till fästa och senast öppnade filer, inklusive ritningar och projekt. Gemensam sökning från skalet.
- [ ] P1 Fortsätt med skärmläsare, filmers textalternativ, verklig webbläsarzoom och prov av fokus i alla appars verktygsrader.
- [ ] P2 Filtrera efter app, datum och person som i [Nextcloud](https://docs.nextcloud.com/server/stable/user_manual/en/webinterface.html). Visa nästa förekomst av en serie och erbjud fler än tio träffar per källa. Mät serverarbete och överförda data vid stora kalendrar och långa chattar.
- [ ] P2 Ta bort enskilda genvägar ur historiken och visa uppladdade Drive-filer. Lägg till miniatyrer och mallar som i [LibreOffice Start Center](https://help.libreoffice.org/latest/en-US/text/shared/guide/startcenter.html).
- [ ] P3 Egen idé. Samla en persons nästa möte, aktuella filer och blockerade projekt i ett överlämningskort som går att granska innan det delas.
- [x] P1 Behåll färgprovens färger i Svartvit.
- [ ] P1 Kartlägg hur inloggade konton delar filer och vilka behörigheter som är avsedda. Skilj på intern åtkomst och publika delningslänkar.
- [x] P1 Isolera fel per fillista, fånga skapandefel och hindra dubbla anrop. Förtydliga fel och fokus vid inloggning.
- [x] P2 Sök på filnamn i startsidans tre listor. Styr appväxlaren med tangentbord även på liten skärm och lokalt.
- [ ] P3 Egen idé. En samlad vy inför nästa möte med inbjudan, senast ändrade underlag och ett tydligt besked om vad som finns tillgängligt utan nät.

## Idéer från varv claude-2: Drive, Skrivaren och Kalkylark

Jämförelse med LibreOffice Writer och Calc som förebild för funktionsdjup, och
med Google Docs/Sheets/Drive, Word/Excel/OneDrive, OnlyOffice och Nextcloud.
Underlaget är det som går att läsa i deras offentliga dokumentation och prov
mot LibreOffice på maskinen. Ordnat efter nytta för en vanlig användare, med
egna idéer som de stora inte har. Ingen kod, text, ikon eller utseende är
kopierat. Öppna förslag behöver kontrolleras mot aktuell version innan de
byggs.

### Drive

Jämfört med Google Drive, OneDrive, Nextcloud Files och ONLYOFFICE
DocSpace (LibreOffice har ingen filyta, men dess Start Center och
versionshantering i dokument är förebild för ”senaste” och historik).
Ordnat efter nytta för en vanlig användare. Öppna förslag behöver
kontrolleras mot aktuell version innan de byggs.

#### Byggt i varv claude-2
- [x] Versioner av uppladdade filer med återställning (Nextcloud, Google
  Drive ”Hantera versioner”, OneDrive versionshistorik).
- [x] Bakåt/framåt och egna adresser för mappar, vyer och sökningar (öppen
  P2 från varv 1).
- [x] Ladda ner mapp och blandat urval som zip, med ting-dokument som
  docx/xlsx/pptx (öppen P1 från varv 1 om tyst överhoppade objekt).
- [x] Bläddra i förhandsvisningen med piltangenter, mellanslag för snabbtitt.
- [x] Flytta flera markerade på en gång.

#### Saknas, störst nytta först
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

#### Egna idéer som de stora inte har
- **Vad hänger ihop med den här filen?** Visa i detaljpanelen vilka
  dokument, presentationer, brev och kalenderhändelser som använder eller
  länkar till filen, och varna innan en bild som används i ett dokument
  raderas. Varningen för aktuella dokument finns från varv 9.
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

#### Frågor som kräver ägarens beslut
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

### Skrivaren – idéer

Jämfört med LibreOffice Writer, Google Docs, Word och OnlyOffice. Ordnat efter nytta för den som skriver.

#### Byggt i det här varvet

- **Versionshistorik med återställning** (Docs, Word på webben, OnlyOffice har det; Writer har "Versioner").
- **Ordräkning för dokument och markering, med lästid** (alla fyra har ordräkning; lästid är ovanligare).
- **Ersätt en träff i taget med träffräknare.**
- **Innehållsförteckning och sidnummer som riktiga fält i docx.**
- **Spara min version som kopia vid konflikt.**
- **Tab lägger till tabellrad.**

#### Saknas, störst nytta först

1. **Klistra in med formatering** från webben, Word och Writer (fetstil, länkar, rubriker, listor, tabeller), med Ctrl+Shift+V för ren text. Grundformat och länkar klara i varv 9.
2. **Spåra ändringar och förslagsläge.** Det som oftast avgör om ett kontor kan lämna Word.
3. **Fotnoter och slutnoter** följer med i docx från varv 9. Egen formatering i noten återstår.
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
16. Piltangenter klara i varv 8. Kvar är roller för skärmläsare på redigeringsytans stycken och celler.
17. **Dokumentegenskaper** (författare, nyckelord) som följer med i docx.

#### Egna idéer

- **Tidslinje i versionshistoriken**: dra i ett reglage och se dokumentet växa fram.
- **"Vad har hänt sedan jag var här sist"**: när ett delat dokument öppnas visas ändringarna sedan förra besöket.
- **Lästid och läsbarhetsindex (LIX)** i Ordräkning – LIX är ett svenskt mått som ingen av de fyra visar.
- **Mötesprotokoll från Kalender**: skapa dokument med deltagare och dagordning ifyllda från en händelse.
- **Lås ett stycke** medan någon annan skriver i det, som ett enkelt steg mot samtidig redigering.
- **Signeringsrad och PDF/A** för protokoll och avtal.

### Kalkylark

Jämfört med LibreOffice Calc, Google Sheets, Excel och OnlyOffice, ordnat
efter nytta för den som använder ting. ✅ = byggt i varv claude-2.

#### Störst nytta

1. ✅ Varv 8. Beroendegraf och små ångrasteg för enstaka celler. Kvar att optimera stora sammansatta ändringar.
2. ✅ **Sammanställning.** De andra har pivottabeller. ting har nu en enkel
   variant: grupp, värde och räknesätt till ett eget blad med levande
   formler. Nästa steg: två nivåer (rader och kolumner), flera värden,
   filter, och att nya grupper dyker upp av sig själva.
3. **Formler som fyller flera celler** (FILTER, SORT, UNIQUE, SEQUENCE,
   TRANSPOSE, XLOOKUP med område). Sheets och Excel bygger numera hela
   arbetssätt på dem. Kräver att en formel kan äga ett område.
4. **Samtidig redigering cell för cell.** Sheets och OnlyOffice låter två
   personer skriva i samma ark. ting erbjuder en kopia vid konflikt sedan varv 8. Nästa steg är att slå ihop ändringar i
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

#### Tydlig nytta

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
20. Menyer klara i varv 8. Kvar är **cellinnehåll för skärmläsare**
    (roller och namn på cellerna, uppläsning vid förflyttning).

#### Egna idéer, bortom att komma ikapp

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

#### Inte värt att kopiera

- Makron och skriptspråk: stor yta, stor risk, liten nytta för ett litet
  kontor.
- Hundratals sällan använda funktioner för statistik och teknik: bättre att
  lägga till dem när en importerad fil faktiskt behöver dem (importen kan
  rapportera vilka som saknas).

## Idéer från varv claude-4: Uppgifter, Projekt, Kontakter och skrivbordet

Underlaget är en genomgång av de fyra delarna i ting mot etablerade program:
MS Project, GanttProject, Jira, Asana, Linear, Todoist, Things, Microsoft
To Do, Nextcloud Contacts, Google Contacts, Outlook och CardDAV. Ingenting är
kopierat: listan säger vad de löser som ting ännu inte löser, och vad ting
skulle kunna göra i stället.

Ordningen är efter nytta. Det som byggdes i det här varvet är markerat
`[byggt]`; resten är förslag.

### Uppgifter

1. `[byggt]` **Etiketter.** Fria ord på en uppgift, med filterrad och träff i
   sökningen. Todoist och Things bygger hela sitt arbetssätt på etiketter
   ("@dator", "@ärenden"): de skär tvärs igenom listorna och svarar på frågan
   "vad kan jag göra just nu, där jag är".
2. `[byggt]` **Klockslag på förfallodagen.** Todoist, Microsoft To Do och
   Things har alla tid, inte bara dag. Utan tid kan en dag inte ordnas inbördes
   och en påminnelse kan bara komma vid midnatt.
3. `[byggt]` **Sparade vyer.** Ett urval som man återvänder till. Jira har
   sparade filter, Things har områden, Todoist har filter med eget språk. I
   ting ligger vyerna i webbläsaren per konto, eftersom arbetsytan är
   gemensam och delningsfrågan är öppen hos ägaren.
4. **Underuppgifter i flera nivåer.** Uppgifter har i dag `delmoment`: en platt
   lista med text och en bock, högst femtio. Ett delmoment kan inte ha eget
   datum, egen ansvarig eller egna delmoment. Things och Asana låter en uppgift
   vara förälder till riktiga uppgifter. Det här är den största saknaden i
   appen och kräver att `delmoment` byts mot ett `förälderId` på uppgiften,
   med migrering av befintliga delmoment.
5. **Återkommande uppgifter med veckodagsmönster.** I dag finns dag, vecka,
   månad och år med intervall. Todoist klarar "varje måndag och torsdag",
   "sista vardagen i månaden" och "varannan tisdag". Mönstret är det som gör
   upprepning användbar för schemalagt arbete.
6. **Delegering med svar.** Ansvarig går att sätta, men den som får en uppgift
   får ingen avisering och kan inte tacka nej eller lämna tillbaka den. Asana
   och Linear har tilldelning som ett skeende, inte bara ett fält. Ett första
   steg vore ett brev vid tilldelning och en vy "Tilldelat av mig".
7. **Uppskattad tid och nedlagd tid.** Linear och Jira har poäng respektive
   timmar. Det ger både en rimlighetskontroll av en dag och underlag för hur
   lång tid saker faktiskt tar.
8. **Naturligt språk för mer än datum.** Snabbtillägget tolkar nu dag och tid.
   Todoist tolkar också "#lista", "@etikett", "p1" och "varje måndag" i samma
   rad. Det är en liten sak att bygga vidare och sparar många klick.
9. **Vy för det som är försenat.** Det finns I dag och Kommande, men inget som
   samlar det som gått över tiden. Microsoft To Do lägger försenat överst i
   Min dag.
10. **Import och export.** Uppgifter kan varken läsas in ur eller skrivas ut
    till något annat format. Todoist och Microsoft To Do har båda export. En
    enkel CSV- eller ICS-export vore nog, och den som vill lämna ting ska
    kunna ta med sig sina uppgifter.

### Projekt

1. `[byggt]` **Marginal per uppgift.** MS Project och GanttProject visar slack
   och total float. Ting hade kritisk linje men ingen marginal, och den
   kritiska linjen mätte före varv 11 arbetslängd i stället för planens datum, så
   den ser inte luckorna. Marginalen räknas på datumen och svarar på
   planerarens egentliga fråga: hur sent får den här bli?
2. `[byggt]` **Filter och sök i uppgiftslistan.** Ett projekt med tre hundra
   uppgifter går inte att arbeta i utan filter. Alla jämförda program har det.
3. `[byggt]` **Tavla.** Jira, Asana och Linear har tavlan som förstaval och
   gnattschemat som tillval. Ting hade bara gnattschemat, som är trångt på
   telefon. Tavlan ger ett andra sätt att läsa samma projekt.
4. **Arbetskalender.** Ting räknar i kalenderdagar: en uppgift som pågår över
   en helg kostar två dagars arbete som ingen utför. MS Project och
   GanttProject har en kalender med arbetsdagar, helgdagar och semestrar, och
   räknar varaktighet i arbetsdagar. Det här är den största sakliga skillnaden
   mot etablerade planeringsprogram och påverkar både schema, kritisk linje och
   marginal.
5. **Resurser med belastning.** Uppföljningen visar hur många uppgifter som
   pågår samtidigt, men inte vem som är överbelastad. MS Project har
   resurshistogram, GanttProject resursdiagram. Med tilldelning och en
   arbetskalender på plats är det nästa naturliga steg.
6. **Beroendetyper och fördröjning.** I dag finns bara "börjar efter".
   MS Project har fyra typer (slut–start, start–start, slut–slut, start–slut)
   och fördröjning i dagar. Fördröjning är det som oftast saknas i praktiken:
   "måla två dagar efter att spacklet är klart".
7. **Automatisk omplanering.** När en uppgift drar över flyttar inget annat
   sig. I MS Project skjuts hela kedjan framåt. Ett förslag som användaren får
   godkänna vore bättre än att flytta tyst.
8. **Egna fält på en uppgift.** Jira och Asana låter projektet definiera egna
   fält (kostnad, kund, risk). Det gör att ett projekt kan användas för annat
   än ren tidsplanering.
9. **Mallar.** Ett projekt som återkommer byggs om från början varje gång.
   Asana har mallar; MS Project har projekt som kan kopieras med relativa
   datum. En kopiera-till-nytt-datum-funktion vore nog.
10. [x] **Rapporter att skriva ut.** Uppföljning kan sedan varv 22 skriva ut rapporten och öppna ett brev i Mail.

### Kontakter

1. `[byggt]` **Företagsvy.** Outlook och Google Contacts grupperar på
   organisation. Med två tusen kontakter är "vem jobbar på det här företaget"
   en vanligare fråga än "vad heter personen".
2. `[byggt]` **Markera flera.** Google Contacts och Outlook har massåtgärder:
   etikettera, exportera, ta bort. Utan dem måste tvåhundra kontakter rättas
   en i taget.
3. `[byggt]` **Tidslinje.** Outlook visar senaste brev och möten på personen.
   Ting hade bara "senast kontaktad" och kommande möten, inte vad som faktiskt
   hänt.
4. **CardDAV.** Nextcloud Contacts och alla telefoner talar CardDAV. Utan det
   är ting-katalogen en ö: den måste exporteras och importeras för hand för
   att följa med till telefonen. Det här är den tydligaste saknaden i appen.
5. **Kontakt utan e-postadress.** Katalogen kräver en adress. En granne med
   bara ett telefonnummer går inte att lägga in. Google Contacts, Outlook och
   Nextcloud klarar det. Ändringen berör Mail, Kalender och personväljaren och
   behöver göras samlat, inte i katalogen ensam.
6. **Flera adresser och nummer med egna etiketter.** I dag finns ett
   telefonnummer plus ett extra, och en adress. vCard har `TYPE=home`,
   `TYPE=work`, `TYPE=cell` och hur många förekomster som helst. En kontakt med
   kontor, bostad och sommarställe får inte plats.
7. **Relationer mellan kontakter.** Outlook har chef, assistent och
   partner. Det är billigt att bygga när företagsvyn finns och gör en katalog
   läsbar som en organisation.
8. **Dubblettsökning i hela katalogen.** Sammanslagning finns, men man måste
   hitta dubbletterna själv. Google Contacts föreslår sammanslagningar. Med
   två tusen importerade kontakter är det skillnaden mellan en användbar och
   en oanvändbar katalog.
9. **Fler fält: webbplats, uttal av namn, egna fält.** vCard har `URL` och
   `NOTE`; Google Contacts har egna fält. Ting har anteckning, vilket fungerar
   men inte går att söka strukturerat i.
10. **Historik och ångra på en kontakt.** En ändrad eller felaktigt
    sammanslagen kontakt går inte att återställa; bara borttagning har
    papperskorg. Nextcloud har versioner.

### Skrivbordet och skalet

1. `[byggt]` **Veckoöversikt.** Startsidan visade bara filer. Möten, uppgifter
   och födelsedagar de närmaste sju dagarna är det som faktiskt avgör dagen.
2. `[byggt]` **Genvägar som går att rensa.** En fil som öppnats en gång låg
   kvar i listan för alltid.
3. **En vy över allt som är tilldelat mig.** Uppgifter har "Tilldelade mig",
   Projekt har ingen sådan vy alls, och skrivbordet visar ingen av dem. Linear
   och Asana har "Mitt arbete" tvärs över alla projekt.
4. **Sökning som minns.** Den globala sökningen är snabb och täcker elva
   appar, men sparar varken senaste sökningar eller tillåter filter på app och
   datum.
5. **Aviseringar samlade.** Påminnelser finns i Uppgifter, kommentarer i
   dokumenten och inbjudningar i Kalendern, men det finns ingen plats där man
   ser allt som väntar på svar.

### Större egna idéer

1. **En enda arbetskalender för hela ting.** Arbetsdagar, helgdagar och
   frånvaro definierade en gång och använda av Projekt (varaktighet),
   Uppgifter (förfallodagar som hoppar över helger), Kalender (lediga tider)
   och Meet (mötesförslag). Ingen av de jämförda sviterna har det genomfört
   tvärs över alla appar, och det är just sådant en sammanhållen svit kan göra
   som enskilda program inte kan.
2. **Marginal som ett genomgående begrepp.** Projekt vet nu hur många dagars
   marginal en uppgift har. Samma räkning kan användas i Uppgifter ("det här
   kan vänta till på torsdag utan att något annat spricker") och på
   skrivbordet ("i dag är den här den enda som inte kan vänta"). Det är ett
   ärligare sätt att prioritera än en manuell hög-normal-låg-skala.
3. **En delad etikettrymd.** Uppgifter har nu etiketter, Kontakter har
   etiketter, Mail har etiketter och Drive har mappar. Om det vore samma
   etiketter skulle "kund Nattviken" kunna samla brev, kontakter, uppgifter och
   filer på ett ställe utan att något behöver flyttas. Det kräver ett beslut
   av ägaren om etiketter är personliga eller gemensamma, eftersom arbetsytan
   delas av alla inloggade.
4. [x] **Lägesrapporten som skriver sig själv.** Uppföljning visar läge, avvikelser, kritisk linje och marginal. Utskrift och brev klara i varv 22.
5. [x] **Katalogen som organisation.** Träd från chefsrelationer och förslag på hela avdelningar klara i varv 22.

### Frågor som kräver ägarens beslut

- **Delade vyer och etiketter.** Egna vyer i Uppgifter ligger i webbläsaren
  per konto, och uppgiftsetiketter är gemensamma eftersom uppgifterna är det.
  Ska något av detta vara personligt i en gemensam arbetsyta, eller ska
  arbetsytan delas upp först?
- **Kontakt utan e-postadress.** Ändringen berör Mail, Kalender och
  personväljaren. Ska kravet lättas, och vad ska då hända i personväljaren när
  en vald person saknar adress?
- **CardDAV.** Det är den enskilt mest efterfrågade saknaden i Kontakter, men
  en ny protokollyta mot omvärlden med egna säkerhetsfrågor.
