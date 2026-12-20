# Idéer från varv claude-4: Uppgifter, Projekt, Kontakter och skrivbordet

Underlaget är en genomgång av de fyra delarna i ting mot etablerade program:
MS Project, GanttProject, Jira, Asana, Linear, Todoist, Things, Microsoft
To Do, Nextcloud Contacts, Google Contacts, Outlook och CardDAV. Ingenting är
kopierat: listan säger vad de löser som ting ännu inte löser, och vad ting
skulle kunna göra i stället.

Ordningen är efter nytta. Det som byggdes i det här varvet är markerat
`[byggt]`; resten är förslag.

## Uppgifter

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

## Projekt

1. `[byggt]` **Marginal per uppgift.** MS Project och GanttProject visar slack
   och total float. Ting hade kritisk linje men ingen marginal, och den
   kritiska linjen mäter dessutom arbetslängd i stället för planens datum, så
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
10. **Rapporter att skriva ut.** Det finns export till CSV och XLSX, men ingen
    lägesrapport att skicka vidare. En utskriftsvy med läge, avvikelser mot
    baslinje och kommande milstolpar skulle göra Projekt användbart i en
    styrgrupp.

## Kontakter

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

## Skrivbordet och skalet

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

## Större egna idéer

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
4. **Lägesrapporten som skriver sig själv.** Projekt har läge, avvikelser mot
   baslinje, kritisk linje och marginal. Allt som behövs för en veckorapport
   finns alltså redan; det som saknas är en utskriftsvy och ett sätt att
   skicka den som brev. Det vore en liten funktion med stor verkan för den som
   måste rapportera uppåt.
5. **Katalogen som organisation.** Med företag, avdelning och en relation
   mellan kontakter kan katalogen rita ett organisationsträd, och
   personväljaren kan föreslå "hela avdelningen" i stället för namn för namn.

## Frågor som kräver ägarens beslut

- **Delade vyer och etiketter.** Egna vyer i Uppgifter ligger i webbläsaren
  per konto, och uppgiftsetiketter är gemensamma eftersom uppgifterna är det.
  Ska något av detta vara personligt i en gemensam arbetsyta, eller ska
  arbetsytan delas upp först?
- **Kontakt utan e-postadress.** Ändringen berör Mail, Kalender och
  personväljaren. Ska kravet lättas, och vad ska då hända i personväljaren när
  en vald person saknar adress?
- **CardDAV.** Det är den enskilt mest efterfrågade saknaden i Kontakter, men
  en ny protokollyta mot omvärlden med egna säkerhetsfrågor.
