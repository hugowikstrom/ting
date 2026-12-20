# Flytta ett kontor

I **Importera eller exportera**, välj en app eller hela kontoret. Alla inloggade
medlemmar hämtar materialet i den gemensamma arbetsytan. Papperskorgen ingår endast i
administratörens originalkopia, utanför utbytesfilerna. Förvara filen skyddat. Zip-filen är okrypterad.

I **Innehåll.md** finns en lista över filerna. Drive ger uppladdade filer i
mappar, de inbyggda apparna ger egna utbytesfiler. OpenDocument ger text,
tabeller, kalkylvärden och enkla formler. Bilder, avancerade formler,
typografi och layout kan gå förlorade. Prova också medföljande Office-fil.
Rita ger en SVG per sida med förenklad återgivning av bland annat former,
effekter och text. Mail ger en mbox med MIME-brev och tillgängliga
Drive-bilagor. Kontakter ger vCard, Kalender ger iCalendar och Meet ger
rummens offentliga metadata. Enskilda utbytesformat räcker inte för att
återskapa hela kontoret.

## JSON för Uppgifter och Projekt

UTF-8, formatversion 1. Datum skrivs ÅÅÅÅ-MM-DD, tidsstämplar i ISO 8601.
Id:n är strängar. En saknad koppling skrivs som null eller utelämnas.
Okända tilläggsfält kan ignoreras vid läsning.

- Uppgifter.json har formen `{"format":1,"listor":[],"uppgifter":[]}`.
  En lista har id och namn. Uppgiften har id, listaId som pekar på listan,
  titel, anteckning, klar (boolesk), klarDatum, forfaller, prioritet,
  ansvarigId, ordning (tal), delmoment samt eventuella påminnelser och
  upprepningar. Arkiverade listor följer med.
- Projekt.json har formen `{"format":1,"projekt":[]}`. Varje projekt har
  id, titel, beskrivning, faser, uppgifter, kommentarer och eventuell
  baslinje. Projektuppgifter har egna id:n, titel, typ, start, slut,
  klardatum, status, framsteg i procent, fas som pekar på en fas i
  projektet, tilldelad och beroenden. En milstolpe har samma start och slut.
  Projektuppgifter är fristående från Uppgifter.json.

## Återläsning av original

När en administratör väljer **Hela kontoret** tillkommer original i
Ting/kontor.json med formatversion 1 och ett objekt original där varje
nyckel är en relativ lagringssökväg och värdet hela JSON-posten. Ting/filer.json
kopplar Drive-innehållets id:n till filer i arkivet, även äldre versioner.
Arbeta från en betrodd kopia från samma ting-version. Gör exporten när
ingen redigerar, eftersom flera filer läses i följd utan ett gemensamt lås.

Kör från projektkatalogen med en målkatalog som ännu inte finns.

```sh
node scripts/aterlas-kontor.mjs ting-alla.zip var/aterlast
```

Verktyget kontrollerar arkivet och skriver aldrig över en befintlig katalog.
Vid skrivfel ska den ofullständiga katalogen inte användas. Prova igen med
en ny katalog. Kontrollera innehållet på en isolerad testinstans med den nya
katalogen som TING_DATA innan du byter arbetsyta.

Konton, sessioner, delningsbehörigheter, chattar och omröstningar i Meet,
nycklar och externa kanalinställningar följer inte med. Kontoreferenser
behåller sina id:n. Kopplingar till gamla användare kräver motsvarande
konton hos mottagaren. Återläsningen ersätter inte serverns säkerhetskopia.

Arbetet delar kö med Drives zip-export. Högst tre jobb får vara aktiva
eller vänta tillsammans. Standardtaket är 256 MiB arbetsdata per jobb,
inklusive lästa JSON-poster och genererade filer, samt 65 534 arkivposter.
Om ett kontor överskrider taket återstår appvis export eller serverbackup.

## Importera från en annan tjänst

Packa upp exempelvis Google Takeout eller en Nextcloud-hämtning lokalt.
På startsidan väljer du **Importera eller exportera** och sedan **Välj mapp**
eller **Välj filer**. Välj högst 500 filer, 2 000 poster och 32 MiB åt gången.
En IMAP-klient behöver först spara breven som mbox eller EML.

1. Granska varje rad. Avbryt med **Rensa urval**. En ny granskning krävs om
   filerna eller dubblettbesluten ändras innan du sparar.
2. Välj **Importera nya poster**. Granska resultatet även vid nätfel. Varje
   post sparas för sig. Efter ett avbrott kan vissa redan finnas i kontoret.
3. Öppna arbetskopiorna och kontrollera resultatet. Om konverteringen
   misslyckas sparas bara originalet i Drive.

vCard går till Kontakter och ICS till Kalender. Kontakter jämförs på e-post
eller, när adress saknas, namn och telefon. Kalendern jämför bland annat
händelsens UID. Brev identifieras med Message-ID eller innehållet om id saknas.
Mail får en läskopia. Originalbrev med bilagor och kontorspaket i ODF och
OOXML sparas i Drive med katalogstrukturen. Lika filinnehåll räknas som
dubblett även i andra mappar. ODF-kopiorna är avsedda för text och cellvärden.
JSON från det öppna projektets Arkiv-meny innehåller projektets aktuella
redigeringsfält utan arkivets yttre lista eller fil-id.

Provfilerna under tests/import bygger på bland annat [vCard](https://www.rfc-editor.org/rfc/rfc6350),
[iCalendar](https://www.rfc-editor.org/rfc/rfc5545), [mbox](https://www.rfc-editor.org/rfc/rfc4155)
och [OpenDocument](https://docs.oasis-open.org/office/OpenDocument/v1.3/os/part3-schema/OpenDocument-v1.3-os-part3-schema.html).
