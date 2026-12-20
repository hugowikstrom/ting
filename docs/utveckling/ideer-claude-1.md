# Idéer ur varv claude-1: Uppgifter, Projekt, Kontakter och Nytt i ting

Skrivet 2026-12-20 efter genomgången av de tre apparna. Jämförelserna gäller
funktioner, inte utseende: inget är kopierat från de andra produkterna. Varje
avsnitt säger först vad som byggdes i varvet, sedan vad ting saknar ordnat
efter nytta, och sist större idéer som de stora sviterna inte har.

## Det som gäller alla tre apparna

1. **Spara när sidan lämnas.** Chrome släpper inte igenom anrop som skickas i
   `pagehide` när tjänstearbetaren styr sidan, varken `fetch` med `keepalive`
   eller vanliga anrop. Projekt använder nu `sendBeacon` och Uppgifter ett
   utkast i webbläsaren. Den delade autosparningen
   (`web/kontor/autosparning.js`, som Skrivaren, Presentationer och Drive
   använder) bör få samma skydd; det är inte provat i de apparna.
2. **Ångra i beskedet.** Det delade beskedet (`web/kontor/besked.js`) saknar
   åtgärdsknapp. Med en sådan kan avbockning, borttagning och flytt få
   "Ångra" i alla appar i stället för en bekräftelsefråga före.
3. **Papperskorg för allt.** Drive har en; uppgifter, projekt och kontakter
   tas bort direkt. En gemensam papperskorg i 30 dagar vore tryggare än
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

- **Olästmarkering.** En prick på Nytt i ting i appväxlaren när det finns
  poster sedan senaste besöket.
- **Länk från posten till funktionen.** Ett valfritt fält `lank` som öppnar
  rätt app eller vy.
- **Flöde.** `/nytt/flode.xml` (Atom) för den som vill följa ändringarna i en
  läsare, och en veckosammanfattning på mejl.
- **Röstning.** Låt användarna markera vilka iakttagelser som är viktigast;
  det ger varven en prioritering som kommer från dem som använder ting.

## Uppgifter

Jämfört med Google Tasks, Microsoft To Do och Planner, Nextcloud Tasks och
Deck (och LibreOffice, som saknar en egen uppgiftsapp). ting har redan:
listor med färg och arkiv, delmoment, upprepning, ansvarig, prioritet,
datum i klartext i snabbtillägget, sök, sortering, flerval och AI-diktering.

### Byggt i det här varvet

- **Tilldelade mig** – vy med allt öppet där jag är ansvarig (To Do: ”Tilldelat mig”, Planner: ”Mina uppgifter”).
- **Hantera listor** – byt namn, arkivera och ta bort från listhuvudet (fanns bara i API:t).
- **Fler datumfraser** – ”i dag”, ”i morgon”, ”i övermorgon”, ”om 2 veckor”, ”den 6 juni”, ”24/12”.
- **Adress och historik** – vy och vald uppgift i adressen; omladdning och bakåtknapp fungerar.
- **Färsk lista** – omläsning när fliken får fokus.

### Saknas, ordnat efter nytta

1. **Påminnelser som når fram.** I dag ett besked i öppen flik. Alla jämförda har notiser; Nextcloud via CalDAV-larm. Förslag: daglig mejlsammanfattning (”I dag: 3, försenat: 1”) via tings egen SMTP, plus webbnotiser för den som tillåter det. Kräver en serverklocka.
2. **Ångra.** ”Ångra” i beskedet efter avbockning, borttagning och flytt (Google Tasks, To Do). Kräver att det delade beskedet (`web/kontor/besked.js`) får en åtgärdsknapp. Borttagning borde gå via en papperskorg i 30 dagar.
3. **Ordna om utan mus.** Alt+pil upp/ned och ”Flytta upp/ned” i detaljpanelen; dra med finger på mobil.
4. **Uppgifter i kalendern, åt båda håll.** Kalendern visar redan uppgifter med datum; saknas: dra en uppgift till en dag för att sätta datum, och klockslag på uppgifter (Google Tasks har tid).
5. **Tavla (kanban).** Kolumner per status eller per lista med dra-och-släpp (Planner, Nextcloud Deck). Samma data, ny vy; kräver ett statusfält utöver klar/öppen.
6. **Etiketter och filter.** Fria etiketter med färg, filter på etikett, ansvarig och prioritet (Planner, Nextcloud Tasks). Sparade filter som egna vyer.
7. **Min dag.** To Do:s dagliga plan: välj på morgonen vad som ska göras i dag utan att ändra förfallodatum, med förslag från försenat och kommande.
8. **Start- och förfallodatum, uppskattad tid.** Nextcloud Tasks har start, förfallodatum och procent klart. Ger underlag för veckoplanering.
9. **Upprepning på riktigt.** Gränssnittet väljer bara dag/vecka/månad/år; intervall (varannan), veckodagar (”varje vardag”), slutdatum och ”räkna från avbockning” saknas. Servern klarar redan intervall och slutdatum.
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
6. **Baslinje.** Spara planen som den såg ut vid start och rita den som en tunn skuggstapel under den
   aktuella. Det är så man ser hur mycket ett projekt har glidit.
7. **Fler beroendetyper och fördröjning.** Start till start, slut till slut och "börjar 2 dagar efter".
8. **Belastning per person.** Vem har för mycket samtidigt. ProjectLibre och Project har
   resursdiagram. En enkel rad per person med överlapp markerade räcker långt.
9. **Utskrift och PDF av schemat**, samt export till kalkylark i ting och till xlsx. CSV med komma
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

- Kritisk linje märks bara med röd ram och går förlorad i temat Svartvit.
- Fasernas färger är hårdkodade (åtta färger med vit text) och följer inte temat. Orange fas med vit
  text har svag kontrast.
- Staplar för uppgifter som inte är påbörjade ritas halvgenomskinliga och är svåra att läsa i mörkt läge.
- På telefon ligger listan och schemat under varandra och rullar var för sig; det är svårt att se
  vilken stapel som hör till vilken rad. En kombinerad vy för smala skärmar behövs.
- Kommentarer hör till projektet, inte till en uppgift.

## Kontakter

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
3. **Slå ihop dubbletter.** Google och Outlook föreslår sammanslagning. ting stoppar samma e-post men inte samma person med två adresser eller samma namn.
4. **Papperskorg och ångra.** Borttagning är slutgiltig. Google har 30 dagars papperskorg; Uppgifter i ting har redan ångra-mönster att låna.
5. **Flera grupper per kontakt** (etiketter). I dag en grupp. Byt namn på och ta bort grupp saknas också; en grupp försvinner när sista medlemmen lämnar.
6. **Bild på personen.** Initialer och färg i dag.
7. **CardDAV-synk** mot telefonens adressbok. Nextclouds huvudnummer; utan det måste man exportera och importera för hand.
8. **Förhandsgranskning vid import**: visa vad som kommer att skapas, hoppas över och varför, och låt användaren para ihop kolumner. I dag ett besked i efterhand utan lista över de överhoppade.
9. **Markera flera** och ta bort, gruppera, exportera eller mejla dem i ett svep.
10. **Fler fält**: webbplats, organisationsnummer, sociala konton, egna fält. Namn uppdelat i för- och efternamn så att listan kan sorteras på efternamn.
11. **Utkast i formuläret** som överlever omladdning och stängd flik.
12. **Privata kontakter.** Alla i arbetsytan ser och kan ändra alla kontakter. Outlook och Google skiljer på egna och delade.
13. **Utskrift** av en kontaktlista eller adressetiketter (Thunderbird, LibreOffice via kopplad utskrift).
14. **Födelsedagar i Kalender** som en egen, avstängbar kalender, och en påminnelse dagen innan.
15. **Initialer av bokstäver**, inte av emoji, när ett namn börjar med en symbol (ligger i den delade `server/lagring.mjs`).

### Större idéer som de stora inte har

- **Relationsminne.** ting vet redan när ni senast hade kontakt och vilka möten som väntar. Bygg ut det till en tidslinje per person: mejl, möten, delade filer, uppgifter och projekt där personen förekommer, plus egna anteckningar med datum. Det är ett litet CRM utan att heta det.
- **"Hör av dig"-påminnelser.** Välj hur ofta du vill ha kontakt med någon (var tredje månad). Kontakter visar vilka som börjar bli försummade och kan skapa en uppgift eller ett mejlutkast.
- **Företagskort.** Samla alla personer på samma företag på en sida med gemensam adress, växelnummer, senaste kontakt med någon där, och pågående projekt.
- **Kontakt ur signaturen.** När ett mejl kommer från en okänd avsändare föreslår ting en kontakt med namn, titel, företag och telefon utlästa ur signaturen. Ett klick sparar.
- **Vem känner vem.** I ett delat kontor: visa vilka kollegor som har haft kontakt med en person, så att man vet vem man ska fråga innan man hör av sig.
- **Kontaktkort som delningslänk och QR.** Ett eget visitkort att visa på telefonen eller lägga i mejlsignaturen; mottagaren får en .vcf utan att ha konto.
- **Röstinmatning i fält.** AI-knappen kan redan skapa en kontakt ur diktat. Låt den också fylla på en befintlig ("lägg till att hon bytt nummer till …").
- **Mottagarlistor.** En grupp som går att välja som mottagare i Mail och bjuda in som helhet i Kalender, med ett tydligt "skickas till 14 personer".

