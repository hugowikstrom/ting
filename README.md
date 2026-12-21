# ting

Ett europeiskt kontor på webben. Namnet kommer från det nordiska tinget —
platsen där man samlas och avgör saker — och känns igen i flera europeiska
språk.

Nio ytor bor i ting: ett **Drive**, en **skrivare**, ett **kalkylark**,
**presentationer**, **mail**, en **kalender**, **Meet**, **uppgifter** och en
gemensam **kontaktkatalog**. Allt sparas som läsbara JSON-filer på disk, inte i
någon amerikansk molntjänst. Det är hela poängen — att man äger sina egna
filer. Inloggningen är inbyggd och arbetsytan är gemensam: alla inloggade ser
samma mail, kalender, uppgifter och kontakter.

## Flytta filer och arbeta utan nät

På startsidan öppnar **Importera eller exportera** sidan `/flytta`.
Se [utbytesformat och återläsning](docs/export.md) för begränsningar och
hur en administratör återläser original i en ny katalog.

Välj **Arbeta utan nät** i kontomenyn på en egen enhet med HTTPS eller
localhost. Öppna filerna i Skrivaren och Kalkylark och de vyer av Uppgifter
och Kalender du behöver medan du har nät. När du saknar nät kan du öppna
startsidan igen för att hitta de lokala kopiorna. Tryck på köbeskedet för
att försöka synka igen. Ha minst en flik öppen när nätet kommer tillbaka.
Kontrollera att kön tömts innan du byter enhet.

Ett dokument eller ark som krockar med en ny serverversion kan sparas som
kopia. För andra krockar kan du hämta din köade ändring som JSON innan du
tar bort den och för in ändringen manuellt. Nya dokument och ark, mötesrum,
återkommande händelser och borttagning kräver nät. Den lokala kön ligger
i webbläsarens Cache Storage per konto. Utloggning rensar läskopior men
behåller oskickade ändringar. Logga in med samma konto och aktivera läget
igen för att fortsätta. Rensad eller undanträngd webbplatsdata kan inte
återskapas från servern om den aldrig hann synkas.

## Kom igång

Kör servern med Node 24 med inbyggda SQLite och FTS5. Mail bygger ett
sökindex i `mail/.index/` i den valda datakatalogen. Det innehåller brevtext
och ska ha samma åtkomstskydd som breven. Första gången läses gamla brev in.
Vid omstart jämförs filernas metadata. Originalen är fortfarande JSON.
Säkerhetskopiera dem som tidigare. Vid återställning eller ett skadat index,
stoppa tjänsten, flytta undan indexmappen och starta igen för att bygga om den.
Vid återgång till äldre kod kan indexet lämnas utanför återställningen.

```bash
npm test          # enhetstester, inga beroenden
npm run demo      # seedad demokopia på http://127.0.0.1:8198
npm run demo:aterstall  # rensa och seeda om demokopian
npm start         # http://127.0.0.1:8195 (kräver en provisionerad användare)
npm run dev       # samma, med omstart vid ändring
```

Demokopian har baskontona `hugo@example.org`, `anna@example.org`,
`erik@example.org`, `maria@example.org` och `rasmus@example.org` med lösenordet
`demo1234`. Dessutom finns `jim`, `joakim`, `johannes`, `lasse`, `nizo`,
`thomas`, `robert`, `henrik`, `micke` och `johan` (samma prefix,
`@example.org`) med samma lösenord. Kontona är påhittade och finns bara i
demokopian. Logga in i Chrome på
<http://127.0.0.1:8198/inloggning>.
För en egen instans provisioneras första användaren med:

```bash
node scripts/anvandare.mjs skapa --epost du@example.com --namn "Ditt Namn" --roll admin
node scripts/anvandare.mjs losenord --epost du@example.com
```

- Drive: <http://127.0.0.1:8198/drive>
- Skrivaren: <http://127.0.0.1:8198/dokument>
- Kalkylarket: <http://127.0.0.1:8198/ark>
- Presentationer: <http://127.0.0.1:8198/presentation>
- Mail: <http://127.0.0.1:8198/mail>
- Kalender: <http://127.0.0.1:8198/kalender>
- Meet: <http://127.0.0.1:8198/meet>
- Uppgifter: <http://127.0.0.1:8198/uppgifter>
- Kontakter: <http://127.0.0.1:8198/kontakter>

## Inloggning och gemensam arbetsyta

Inloggningen sker i appen med e-post och lösenord. Lösenorden hashas med
scrypt, sessionen ligger i en HttpOnly-cookie och alla nya API-anrop kräver en
session. Konton skapas med `scripts/anvandare.mjs`, av demoseeden eller via
inloggningslänk (se nedan). Inloggningen sker bara i ting;
den gamla Caddy-grinden med `huggo` är borttagen. Caddy sköter TLS och
skanningsskydd, medan ting äger sessioner och rate-limit.

**Inloggningslänk.** På inloggningssidan kan man ange bara sin e-post och få
en engångslänk (15 minuter). Den som öppnar länken blir inloggad, ett konto
skapas om det saknas, och enheten blir ihågkommen i 180 dagar (`ting_enhet`,
bara hashen sparas i `enheter.json`) så att den loggas in av sig själv även
efter en omstart. Utloggning glömmer enheten. Vem som får skapa konto styrs av
`TING_REGISTRERING`: `domaner` (standard: bara `nattviken.com` och domänerna i
`TING_REG_DOMANER`), `oppen` (vem som helst, standard i demokopian) eller `av`.
Befintliga konton får alltid en länk. Samma IP-adress får begära högst tre
länkar i timmen (`TING_LANKAR_PER_IP`). Med `TING_KLIENTLOSEN_HASH` satt finns
en andra väg in: e-post plus kontorets gemensamma lösenord loggar in direkt,
utan mejl, skapar kontot om det saknas och kommer ihåg enheten. Raden skapas
med `node scripts/mejl.mjs klientlosen` (lösenordet på stdin) och kan liksom
`TING_REGISTRERING` ligga i `~/.config/ting/mejl.env`. `TING_PUBLIK_URL` bör sättas i drift så
att länken alltid pekar rätt.

**Mejlutskick.** Utan inställning går allt till det lokala testreläet på
`127.0.0.1:1025` och lämnar aldrig maskinen; inloggningssidan säger då det
rakt ut. För riktiga utskick läggs uppgifterna i `~/.config/ting/mejl.env`
(rättighet 600, utanför git):

```
TING_SMTP_HOST=smtp.gmail.com
TING_SMTP_PORT=587
TING_SMTP_ANVANDARE=proj@nattviken.com
TING_SMTP_LOSENORD=<applösenord från Google-kontot>
TING_SMTP_FRAN=proj@nattviken.com
```

Har domänen Google Workspace och ett tjänstekonto med domänvid delegering
(scope `gmail.compose`) räcker i stället en enda rad,
`TING_GOOGLE_NYCKEL=/sökväg/till/nyckel.json`: då skickas mejlen genom
Gmail-API:t som avsändaradressen och inget lösenord behövs.

Port 587 ger STARTTLS och 465 direkt TLS; inloggning skickas aldrig
okrypterat till en annan maskin. `node scripts/mejl.mjs prova` kontrollerar
anslutning och inloggning utan att skicka något, och
`node scripts/mejl.mjs skicka du@exempel.se` skickar ett provmejl. Tjänsten
läser filen vid start.

Arbetsytan är delad. Mail, kalender, uppgifter och kontakter är gemensamma för
alla inloggade; `skapadAv` och kommentarsförfattare är informativa. Det finns
ingen per-användarisolering och ingen delning per objekt. Sessioner ligger i
minnet och försvinner vid omstart.

## Drive

Drive är tingens gemensamma filsystem. Mappar, binärfiler och genvägar till
skrivarens och kalkylarkets egna dokument ligger i samma vy.

- **Mappar och filer** — skapa mappar, ladda upp med knapp eller dra-och-släpp,
  byt namn, flytta och sök. Lista eller rutnät.
- **Förhandsvisning** — bilder, PDF och text visas direkt. SVG, DOCX, PPTX och
  XLSX laddas ner eller öppnas i rätt ting-app; de visas aldrig inline.
- **Kopiera intern länk** finns i radmenyn för mappar, dokument,
  presentationer och kalkylark i webbversionen. Mottagaren behöver ha åtkomst.
- **Papperskorg** — borttagna objekt kan återställas eller raderas för allt.
- **Genvägar** — befintliga dokument och kalkylark får länkar i roten. Nya
  dokument som skapas i skrivaren dyker upp automatiskt.
- **Lagring** — en mätare visar använt utrymme. Standardtaket är 64 MiB per fil
  och 10 GiB totalt (`TING_DRIVE_FILTAK` och `TING_DRIVE_TAK`).
- **Säkerhet** — filtypen avgörs av innehållet, aldrig av filnamnet. Blobbar
  lagras under UUID, aldrig under användarens filnamn. Nedladdning stöder
  `HEAD` och `Range` (206/416).

## Skrivaren

Skrivaren är blockbaserad: stycken, rubriker, listor, tabeller, bilder,
länkar och sidbrytningar. Modellen är sanningen; DOM:en byggs bara av egna
noder.

- **Formatering** — fet, kursiv, understruken, genomstruken, textfärg och
  markering per textstycke; justering och rubriknivåer 1–6 per block.
- **Listor** — punkt- och numrerad lista med nivåer (Tab/Shift+Tab).
- **Tabeller och bilder** — tabeller infogas från menyn och cellerna redigeras
  direkt. Bilder hämtas från Drive och sparas som referenser, inte kopior.
- **A4 och sidor** — A4-vy i 96 dpi med marginaler, sidhuvud och sidfot.
  Block pagineras per sida; exakt radbrytning mäts mot Writer i jämförelsen.
- **Redigering** — egen ångra/gör om-historik, inklistring som delas till
  block, sök och ersätt, utskrift/PDF via webbläsaren.
- **Kommentarer** — Ctrl+Alt+M eller knappen i verktygsraden öppnar en
  kommentarspanel. Kommentaren knyts till markeringen, kan markeras löst och
  tas bort, och följer med i den sparade JSON-filen.
- **Spara** — automatiskt efter 700 ms. Varje sparning räknar upp `version`;
  en annan flik som ligger efter får **409** och konfliktvarning.
- **DOCX** — import och export av text, formatering, rubriker, listor,
  tabeller, bilder, hyperlänkar, sidbrytningar, marginaler och sidhuvud/sidfot.
  Importen tar högst 32 MiB.

## Presentationer

Presentationer är bilder med absolut positionerade element, i 16:9.

- **Bilder** — lägg till, duplicera, ordna om och ta bort bilder. Varje bild
  har egen bakgrund och talaranteckningar.
- **Element** — textrutor, rektanglar, rundade rektanglar, ellipser, linjer,
  tabeller och bilder från Drive. Elementen kan flyttas, ändra storlek,
  roteras, kopieras, tas bort och flyttas i z-ordning.
- **Text** — dubbelklick på en textruta redigerar texten direkt på duken.
- **Presentationsläge** — fullskärm, piltangenter byter bild, Escape avslutar.
- **Kommentarer** — samma panel som i skrivaren. Kommentaren knyts till bilden
  och, när ett element är valt, till elementet.
- **PPTX** — import och export av bildstorlek, temafärger/-typsnitt, bilder,
  text, former, tabeller, bakgrunder och talaranteckningar. Grupper plattas
  ut; diagram, SmartArt och animationer hoppas över.
- **Spara** — automatiskt efter 700 ms med `version` och **409** vid konflikt,
  precis som skrivaren. Presentationen får en genväg i Drive.

## Rita

Rita är en vektorbaserad ritapp i flera sidor, som LibreOffice Draw. Den delar
duk-, modell- och interaktionskod med presentationerna (samma drag/
storleksändring/rotation/snap/ångra/gruppering), men utan slides-koncept
som bildövergångar eller talaranteckningar.

- **Former och penna** — rektanglar, rundade rektanglar, ellipser, linjer,
  pilar, trianglar, stjärnor, textrutor och en frihandspenna. Frihandslinjen
  lagras som punkter (0–1 relativt sin egen ruta) och ritas som en SVG-path,
  så den skalar korrekt vid storleksändring.
- **Bilder** — infoga från Drive, samma flöde som presentationerna.
- **Sidor** — flera sidor per ritning med en sidopanel av miniatyrer.
- **Export** — aktuell sida som PNG, helt klientsidigt (SVG till canvas, inga
  nya beroenden).
- **Kommentarer och liveredigering** — samma SSE-baserade samredigering och
  kommentarspanel som presentationerna.
- **Spara** — automatiskt med `version` och **409** vid konflikt, som
  resten av sviten.

## AI-knappen

Den flytande knappen längst ner till höger finns i skrivbordet, Drive,
skrivaren, kalkylarket och presentationerna. Klicka, tala eller klistra in en
uppgift — till exempel *”skapa en hushållsbudget för fyra personer i
Härnösand, tre vuxna och en ungdom”* eller ett mötestranskript — och ting
skapar ett nytt dokument i rätt app. Inget öppet dokument skrivs över.

- **Rösten stannar lokalt.** Ljudet går till STT-routern på
  `127.0.0.1:8084` (whisper.cpp, `kb-sv`). Ingen molnröst används.
- **Textförslag körs lokalt.** Servern anropar `qwen3-8b` via llama-swap på
  `127.0.0.1:8080`. Port 4000 kan växla till en extern leverantör och används
  därför inte. Om modellen saknas avbryts anropet. Inga omdirigeringar följs.
- **Granska först.** Välj sammanfattning, uppgifter, svar eller presentation
  där alternativet finns. Kontrollera underlaget före ”Föreslå lokalt”.
  Redigera eller stryk rader innan du sparar. Svar öppnas som utkast i Mail.
- **Servern äger saneringen.** Modellen väljer mål (`ark`, `dokument`,
  `presentation`), men allt som sparas går genom samma whitelist och
  storlekstak som vanlig redigering.
- **Röst eller text.** Mikrofonen kräver HTTPS (eller localhost); utan
  mikrofon kan ett transkript klistras in i panelen.
- **Gränser:** 32 MiB ljud och 50 000 tecken text.

## Kalkylarket

Arket är byggt för att kännas igen från Google Sheets: grå verktygsrad, blå
markering, kompakta typsnitt. Det som syns i menyerna ska också fungera.

- **Skriva och navigera** — pilar, Tab/Enter, F2, Escape, Delete, Ctrl+Home,
  Ctrl+End, skiftmarkering, sidbläddring.
- **Formler** — aritmetik, jämförelser, `&`, procent, parenteser, områden,
  hela kolumner (`A:A`), referenser mellan blad (`Blad2!A1`), absoluta
  referenser (`$A$1`) och cirkeldetektion.
- **Funktioner** — **191 funktioner** i registret: matematik, statistik,
  text, datum/tid, logik, uppslag, information, ekonomi och teknik. Allt från
  `SUM`, `IF`, `VLOOKUP`, `XLOOKUP`, `SUMIFS` och `COUNTIFS` till `TEXTJOIN`,
  `NETWORKDAYS`, `PMT`, `IRR`, `STDEV.S`, `NORM.DIST`, `DEC2HEX` och
  `OFFSET`/`INDIRECT`/`ROW`/`COLUMN`. Svenska alias (`SUMMA`, `MEDEL`, `OM`,
  `LÄNGD`, `EXTEXT`, `SUMMA.OMF`, `BETALNING` …) skrivs om till engelska.
- **Redigering** — klipp ut, kopiera och klistra in både internt och som TSV
  från Excel/Sheets. Vid intern kopiering flyttas relativa referenser.
  Autofyll finns i handtaget vid markeringens hörn. Sök och ersätt, sortering
  stigande/fallande, infoga och ta bort rader/kolumner (referenser justeras),
  sammanfoga/dela upp celler och frysta rader/kolumner.
- **Utseende** — fet, kursiv, understruken, justering, fyllnadsfärg,
  textfärg, ramar och talformat (tal, valuta, procent, datum). Stilar lagras
  sammansatta i ett register.
- **Villkor och diagram** — enkla villkorsregler (större, mindre, lika,
  mellan, textinnehåll, tom) färgar celler. Stapel-, linje- och cirkeldiagram
  infogas från ett markerat område och sparas i arbetsboken.
- **Kommentarer** — panelen knyter kommentaren till det markerade området
  (t.ex. `A1:B2` på det aktiva bladet) och sparar den i arbetsboken.
- **Export** — hela arbetsboken kan laddas ner som `.xlsx` (värden, formler,
  stilar, bredder, frysning, sammanfogning och namn).
- **Samredigering** i webbversionen visar namn och färg vid andras markeringar.
  Bekräfta cellen med Enter. Egna ändringar sparas efter 350 ms paus.
  Vid versionskrock jämför fliken cellerna med den senast bekräftade versionen.
  Olika ändringar i samma cell kräver ett val. Spara en kopia före omladdning
  om du behöver behålla det du skrev. Ångra och Gör om gäller den egna fliken.
  En ny bladstruktur från en annan flik startar om historiken.
- **ODS** öppnas från startvyn eller Ark-menyn. Enkla lokala formler bevaras.
  Andra formler behöver ett sparat resultat och blir fasta värden. Datum och tid
  läses som text. Stilar och diagram följer inte med.
- **Importera** — `.xlsx` med värden, formler, cachade resultat, delade
  formler, stilar, kolumnbredder, sammanfogning, frysta rutor och
  båda datum­systemen. Filen får vara högst 8 MiB.

Formler lagras alltid kanoniskt: engelska funktionsnamn, `,` mellan argument
och `.` som decimal. Svensk inmatning (`;` och decimalkomma) kräver uttryckligt
svenskt läge; den gissas aldrig fram.

## Projekt

Flytta olika uppgifter samtidigt i schemat eller på tavlan. Initialer visar
vem som har öppnat uppgiften. Ångra och Gör om gäller de senaste 50 egna
planändringarna i fliken. Titel och kommentarer ingår inte. Vid motstridiga
ändringar av samma uppgift kan du hämta din plan som JSON före omladdning.

I både Projekt och Kalkylark öppnar Ctrl+Alt+M kommentarerna. Svara i en
tråd, nämn någon med @ eller välj Mina inlägg. Behåll fliken öppen vid
nätavbrott tills sparningen bekräftats. Den separata funktionen Arbeta
utan nät har en egen kö för kalkylark.

## Mail

Mail är en lokal, gemensam postlåda. Inget skickas ut och inget hämtas in:
SMTP, IMAP och extern e-post ligger utanför. Meddelandena sparas som JSON och
trådarna räknas fram ur `trad`.

- **Mappar** — Inkorg, Stjärnmärkta, Skickat, Utkast, Skräppost och
  Papperskorg med olästa/summerade antal.
- **Trådar** — svar ärver tråden och får `Re:`, vidarebefordran får egen tråd
  och `Fwd:`. Tråden visar senaste ämne, avsändare, utdrag och antal.
- **Läsa** — tre paneler, meddelandekort och text som vanlig text (ingen HTML).
  Öppning markerar tråden läst.
- **Skriva** — mottagare från katalogen eller fri e-postadress, ämne, text,
  etiketter, spara utkast, skicka. Utkast sparas automatiskt med `version` och
  **409** vid konflikt.
- **Söka och stjärnmärka** — server-side sökning på ämne, text och personer;
  stjärna per meddelande. Skräp och skräppost kan återställas.

### Samlad inkorg, AI-förslag och lärande

Samma inkorg tar emot e-post, chatt och sociala medier. Varje meddelande har en
`kanal` (`epost`, `webbchatt`, `sms`, `whatsapp`, `messenger`, `instagram`,
`telegram`, `linkedin`, `x`, `annan`) och samma motpart i samma kanal fortsätter
i samma tråd.

- **Snabbsvar** — en öppen tråd som väntar på svar får tre AI-förslag och en
  svarsruta direkt under meddelandet. Klick fyller rutan, Enter (chatt) eller
  Ctrl+Enter (e-post) skickar. *Kortare*, *Vänligare* och *Nya förslag* gör om.
- **Lärande** — varje skickat svar sparas som exempel i `mail-larande.json`
  (vad som kom in, vad AI föreslog, vad som faktiskt skickades). De mest lika
  exemplen följer med som förebild nästa gång. Inget tränas om; allt syns under
  *Kanaler och AI* och kan glömmas, enskilt eller helt.
- **Läge per kanal** — *Jag svarar själv*, *AI föreslår, jag skickar*
  (standard) eller *AI svarar själv när det är ofarligt*. Autosvar skickas bara
  när modellen själv bedömer att svaret inte binder någon och inte kräver
  fakta den saknar, märks `Autosvar`, lärs aldrig in och är spärrade till tre
  per tråd och timme.
- **Egna regler och fakta** — fritext (ton, signatur, öppettider) som alltid
  följer med till modellen.
- **In utifrån** — `POST /api/kanaler/inkommande` med
  `Authorization: Bearer <kanalnyckel>` och JSON
  `{"kanal","fran":{"namn","handtag","epost"},"text","externTrad","externId"}`.
  `externId` gör omsändningar ofarliga. Nyckeln visas för admin under
  *Kanaler och AI*. Äldre bryggor som anger nyckeln i adressen måste
  flytta den till HTTP-huvudet före uppdatering. Anrop med `?nyckel=`
  avvisas även om de också skickar ett giltigt huvud.
- **Ut ur ting** — admin kan ange en adress per kanal; då POST:as varje svar
  dit som JSON och meddelandet märks `skickad` eller `misslyckad`. Utan adress
  stannar svaret i ting (`lokal`).

Det här är rören, inte bryggorna: det finns ingen färdig koppling mot Meta,
Telegram eller en sms-leverantör. En sådan brygga är ett litet program som
översätter leverantörens webhook till formatet ovan och tillbaka.

## Kalender

Kalendern är gemensam och har månads-, vecko- och agendavy.

- **Händelser** — titel, heldag eller start/sluttid, plats, beskrivning och
  deltagare från katalogen. Deltagare sparas som en läsbar ögonblicksbild.
- **Vyer** — månad med sex veckor och måndag först, vecka med 24-timmarsraster
  och agenda grupperad per dag. `I dag`, piltangenter och `c` för ny händelse.
- **Meet** — en händelse kan skapa ett Meet-rum; länken öppnas från dialogen.
- **Uppgifter** — öppna uppgifter med förfallodatum visas som egna chips och
  öppnar uppgiften i Uppgifter.
- **Tid** — lokal tid och inkluderande slutdatum. Redigera ett tillfälle,
  följande tillfällen eller en hel serie. Hitta en ledig tid visar kända
  bokningar per deltagare i ting. Systemnotiser kräver tillstånd och en
  öppen kalenderflik.
- **Mötesfiler** — öppna ett sparat möte som arrangör och hämta en inbjudan
  (REQUEST). Bifoga den själv i ett brev. Mottagaren importerar filen,
  öppnar mötet, väljer svar och hämtar en REPLY att skicka tillbaka.
  Kontrollera avsändaren innan du kryssar i ett svar för import. Filen i sig
  bevisar ingen identitet. Kontrollera tiden vid olika tidszoner. Vanlig
  export är fortfarande en kalenderkopia. Avbokningar hoppas över.

## Meet

Meet är WebRTC-rum med kamera, mikrofon, skärmdelning, chatt och deltagarlista.

- **Rum** — skapa ett rum, gå med via länk eller öppna ett rum från kalendern.
  Rummen listas i lobbyn och ligger kvar på disk med sin chatt.
- **Signaler** — servern förmedlar erbjudanden, svar och ICE-kandidater över
  Server-Sent Events; klienten använder en mesh med perfect negotiation.
- **Media** — kamera och mikrofon kan stängas av utan att anslutningen bryts.
  Skärmdelning byter videospår och återställer kameran när delningen slutar.
- **Ljud** — ekodämpning, brusreducering, automatisk förstärkning och
  röstisolering begärs från webbläsaren när mikrofonen öppnas.
- **Bakgrund** — "Oskarp bakgrund" bearbetar kameran i en canvas: bakgrunden
  blurs och en mjuk oval i mitten hålls skarp. Det är en enkel mittmask, inte
  personsegmentering.
- **Gräns** — STUN används för att hitta kandidater mellan nät, men ingen
  TURN. Rummet fungerar på localhost, i samma lokala nätverk och mellan
  många NAT:ar; symmetriska NAT:ar över internet kräver en TURN-server.
  Chatt, deltagarlista och anslutningsstatus fungerar även utan kamera.

## Uppgifter

Uppgifter är en att göra-lista i stil med Google Tasks.

- **Listor och uppgifter** — egna listor med färg; titel, anteckning,
  förfallodatum, prioritet, ansvarig och klar/öppen.
- **Vyer** — I dag (även försenade), Kommande, Alla och per lista. Slutförda
  samlas i en ihopfällbar grupp.
- **Snabbtillägg** — skriv titeln och tryck Enter. Datumet sätts till i dag i
  I dag-vyn och till i morgon i Kommande.
- **Kopplingar** — uppgiftens ansvarige väljs ur katalogen och förfallodatumet
  syns i kalendern. Därifrån går det tillbaka till uppgiften.

- **Beroenden** — välj uppgifter som måste vara klara före avbockning.
  Beroendet avser en förekomst. Ta bort länken innan föregångaren raderas.

## Kontakter

Kontakter är den gemensamma katalogen för användare och externa kontakter.
Alla appar använder samma lista för mottagare, deltagare och ansvariga.

- **Två sorters personer** — inloggningskonton (användare) och externa
  kontakter med företag, titel, telefon och anteckning.
- **Sök och redigera** — sökning på namn, e-post, företag och titel. Egna
  profiluppgifter kan ändras; administratörer kan ändra alla användare.
- **Grupper och dubbletter** — öppna ett brev med synliga adresser i Till
  från gruppen eller jämför möjliga dubbletter. Vid vCard-export bevaras
  orörda originalfält och foton. Spara en kopia före sammanslagning eftersom
  extrafält från det borttagna kortet kan gå förlorade.
- **Personväljare** — autocomplete med chips används i mail, kalender och
  uppgifter. Externa e-postadresser kan läggas till i mailens mottagarfält.

## API

| Metod  | Väg                              | Gör                                  |
| ------ | -------------------------------- | ------------------------------------ |
| POST   | `/api/autentisering/logga-in`    | loggar in `{epost, losenord}`        |
| POST   | `/api/autentisering/logga-ut`    | loggar ut och rensar cookien         |
| GET    | `/api/autentisering/status`      | inloggningsstatus och demoläge       |
| GET    | `/api/autentisering/jag`         | den inloggade användaren             |
| GET    | `/api/personer?q=&typ=`          | söker användare och kontakter        |
| GET    | `/api/personer/:id`              | hämtar en person                     |
| GET    | `/api/anvandare`                 | listar användare                     |
| PUT    | `/api/anvandare/:id`             | uppdaterar profil (version)          |
| GET/POST | `/api/kontakter`               | listar eller skapar kontakter        |
| GET/PUT/DELETE | `/api/kontakter/:id`      | hämtar, ändrar eller tar bort        |
| GET    | `/api/mail/tradar?mapp=&q=&etikett=` | listar trådar                    |
| GET    | `/api/mail/tradar/:trad`         | hämtar en tråd                       |
| GET    | `/api/mail/oversikt`             | mappantal och etiketter              |
| POST   | `/api/mail/meddelanden`          | skapar utkast eller meddelande       |
| GET/PUT/DELETE | `/api/mail/meddelanden/:id` | hämtar, ändrar eller tar bort      |
| POST   | `/api/mail/meddelanden/:id/skicka` | skickar i den lokala postlådan; `{skickas}` (ISO-tid) schemalägger |
| POST   | `/api/mail/meddelanden/:id/angra` | tar tillbaka ett nyss skickat brev (30 s, avsändaren) eller avbryter ett schema |
| GET/POST | `/api/mail/mallar`             | listar eller skapar brevmallar       |
| PUT/DELETE | `/api/mail/mallar/:id`       | ändrar eller tar bort en mall        |
| POST   | `/api/mail/tradar/:trad/stjarna` | sätter eller tar bort trådens stjärna `{stjarna}` |
| POST   | `/api/mail/meddelanden/:id/stjarna` | stjärnmärker                     |
| POST   | `/api/mail/tradar/:trad/las`     | markerar tråden läst                 |
| POST   | `/api/mail/tradar/:trad/flytta`  | flyttar tråden `{mapp}`              |
| POST   | `/api/mail/tradar/:trad/aterstall` | återställer från skräp             |
| GET/POST | `/api/kalender`                | listar eller skapar händelser        |
| GET/PUT/DELETE | `/api/kalender/:id`       | hämtar, ändrar eller tar bort        |
| GET/POST | `/api/kalender/kalendrar`      | listar eller skapar gemensamma kalendrar |
| PUT/DELETE | `/api/kalender/kalendrar/:id` | byter namn och färg eller tar bort   |
| POST   | `/api/kalender/importera`        | importerar .ics; `?granska=1` visar utan att spara, `?valj=0,2` väljer |
| GET/POST | `/api/moten`                   | listar eller skapar mötesrum         |
| GET    | `/api/moten/:id`                 | rummets metadata och deltagare       |
| GET    | `/api/moten/:id/strom`           | SSE-ström för signaler och chatt     |
| POST   | `/api/moten/:id/signal`          | förmedlar en signal till en deltagare |
| POST   | `/api/moten/:id/chatt`           | skickar ett chattmeddelande          |
| POST   | `/api/moten/:id/media`           | uppdaterar kamera/mikrofon/skärm     |
| POST   | `/api/moten/:id/lamna`           | lämnar rummet                        |
| POST   | `/api/moten/:id/omrostning`      | startar en omröstning i rummet       |
| POST   | `/api/moten/:id/rosta`           | röstar, ändrar eller tar tillbaka en röst |
| POST   | `/api/moten/:id/avsluta-omrostning` | avslutar och skriver resultatet i chatten |
| GET/POST | `/api/uppgifter/listor`        | listar eller skapar listor           |
| PUT/DELETE | `/api/uppgifter/listor/:id` | ändrar eller tar bort en lista      |
| GET    | `/api/uppgifter?lista=&status=&fran=&till=&q=` | listar uppgifter |
| POST   | `/api/uppgifter/uppgifter`       | skapar en uppgift                    |
| GET/PUT/DELETE | `/api/uppgifter/uppgifter/:id` | hämtar, ändrar eller tar bort |
| GET    | `/api/drive?mapp=`               | listar en mapp                       |
| GET    | `/api/drive/mappar`              | listar alla mappar                   |
| POST   | `/api/drive/mappar`              | skapar en mapp                       |
| POST   | `/api/drive/filer?namn=&foralder=` | laddar upp en fil (rå body)        |
| POST   | `/api/drive/skapa`               | skapar dokument eller kalkylark      |
| GET    | `/api/drive/objekt/:id`          | objektets metadata                   |
| PUT    | `/api/drive/objekt/:id`          | byter namn eller flyttar (version)   |
| DELETE | `/api/drive/objekt/:id`          | till papperskorgen                   |
| GET    | `/api/drive/objekt/:id/innehall` | filens bytes, `HEAD` och `Range`     |
| POST   | `/api/drive/objekt/:id/oppna`    | importerar XLSX till ting            |
| POST   | `/api/drive/objekt/:id/aterstall` | återställer från papperskorgen      |
| DELETE | `/api/drive/objekt/:id/permanent` | raderar för allt                    |
| GET    | `/api/drive/sok?q=`              | söker namn                           |
| GET    | `/api/drive/kvot`                | lagringsutrymme                      |
| GET    | `/api/drive/papperskorg`         | borttagna objekt                     |
| GET    | `/api/dokument`                  | listar dokument                      |
| POST   | `/api/dokument`                  | skapar ett dokument                  |
| GET    | `/api/dokument/:id`              | hämtar ett dokument                  |
| PUT    | `/api/dokument/:id`              | sparar en ny version (kräver `version`) |
| DELETE | `/api/dokument/:id`              | tar bort ett dokument                |
| POST   | `/api/dokument/import?namn=`     | importerar en `.docx` (rå body)      |
| GET    | `/api/dokument/:id/docx`         | laddar ner dokumentet som `.docx`    |
| GET    | `/api/presentationer`            | listar presentationer                |
| POST   | `/api/presentationer`            | skapar en presentation               |
| GET    | `/api/presentationer/:id`        | hämtar en presentation               |
| PUT    | `/api/presentationer/:id`        | sparar en ny version (kräver `version`) |
| DELETE | `/api/presentationer/:id`        | tar bort en presentation             |
| POST   | `/api/presentationer/import?namn=` | importerar en `.pptx` (rå body)    |
| GET    | `/api/presentationer/:id/pptx`   | laddar ner presentationen som `.pptx` |
| POST   | `/api/ai/text`                   | skapar från text `{text, app}`       |
| POST   | `/api/ai/skapa?app=`             | transkriberar rå ljud och skapar     |
| GET    | `/api/ark`                       | listar kalkylark                     |
| POST   | `/api/ark`                       | skapar ett tomt kalkylark            |
| GET    | `/api/ark/:id`                   | hämtar hela arbetsboken              |
| PUT    | `/api/ark/:id`                   | sparar en ny version (kräver `version`) |
| DELETE | `/api/ark/:id`                   | tar bort ett kalkylark               |
| GET    | `/api/ark/:id/xlsx`              | laddar ner arbetsboken som `.xlsx`   |
| POST   | `/api/ark/import?namn=`          | importerar en `.xlsx` (rå body)      |

Ett kalkylark ser ut så här:

```json
{
  "id": "…",
  "typ": "ark",
  "titel": "Budget 2027",
  "version": 7,
  "skapad": "2026-11-04T06:00:00.000Z",
  "andrad": "2026-11-04T06:40:00.000Z",
  "aktivaBlad": "Blad1",
  "datum1904": false,
  "blad": [{
    "namn": "Blad1",
    "celler": {
      "A1": { "v": "Intäkter", "stil": "s1" },
      "B2": { "f": "=SUM(B3:B10)", "v": 12500, "stil": "s2" }
    },
    "rader": 1000,
    "kolumner": 26,
    "kolumnbredder": { "A": 140 },
    "radhojder": {},
    "fruset": { "rader": 1, "kolumner": 1 },
    "sammanfogade": []
  }],
  "format": {
    "s1": { "fet": true },
    "s2": { "nummerformat": "#,##0.00 kr" }
  },
  "namngivna": {}
}
```

Värdetypen är `number | string | boolean | null | { e: '#FEL' }`. `null` betyder
"ingen cell"; `""` är en verklig tom sträng; fel är objekt, aldrig strängar.
Formler lagras med inledande `=`, och `v` är det senast beräknade värdet.

## Så är det byggt

- `server/` — Node utan beroenden: HTTP, statiska filer, JSON-API, Drive,
  de tre OOXML-läsarna och de nya kontorsapparna.
  - `auth.mjs` — scrypt, sessioner, inloggningsgrind och rate-limit.
  - `personer.mjs` — gemensam katalog för användare och kontakter.
  - `mail.mjs`, `kalender.mjs`, `uppgifter.mjs` och `moten.mjs` — apparnas
    modeller, sanering och versionering.
  - `kontor.mjs` — samlad dispatch för de nya API:erna.
  - `lagring.mjs` — atomisk JSON-skrivning, serialisering och validering.
  - `seed.mjs` — test- och demoprofiler utan verkliga personuppgifter.
  - `ooxml/` — gemensam zip, XML-tokenizer, zip-skrivare och säker
    XML-serialisering. Kalkylarket, skrivaren och presentationerna delar den.
  - `drive.mjs` — mappar, blobbar, index, genvägar, kvot och papperskorg.
  - `dokument.mjs` — blockmodell, sanering, version och legacy-migrering.
  - `docx/` — import och export av Word Open XML.
  - `presentation.mjs` — bilder, element, sanering och version.
  - `pptx/` — import och export av PowerPoint Open XML.
  - `ai.mjs` — STT, LLM-gateway och skapande från modellens JSON.
  - `xlsx/` — kalkylarkets läsare och skrivare, oförändrat API.
- `web/` — HTML, CSS och JS utan byggsteg.
  - `kontor/` — delad klient: `api()`, autosparning med 409, meny, besked,
    dialog, skal, personväljare och statuslägen.
  - `drive/`, `dokument/`, `ark/` och `presentation/` — de fyra ursprungliga
    apparna.
  - `mail/`, `kalender/`, `uppgifter/`, `kontakter/` och `meet/` — de nya
    apparna.
  - `inloggning/` — inloggningssidan.
  - `kontor/ai.js` — den animerade röstknappen och panelen, delad av alla appar.
- `data/drive/`, `data/dokument/`, `data/ark/`, `data/presentationer/`,
  `data/anvandare/`, `data/kontakter/`, `data/mail/`, `data/kalender/`,
  `data/uppgifter/` och `data/moten/` — en fil per objekt. Git-ignorerade.
  Demokopian ligger i `data-demo/` och är också git-ignorerad.
- `drift/` — systemd-unit och Caddy-block för `ting.nattviken.com`.
- `tests/` — `node --test` mot motor, modell, API, Drive, OOXML, auth och de
  nya apparna, utan tredjepartsberoenden i Node.

## Verifiering

```bash
npm test                       # 248 enhetstester: motor, modell, API, Drive, OOXML, AI, auth
npm run e2e                    # kalkylark: webbläsare, två sessioner, disk
npm run e2e:drive              # Drive: mappar, Range, papperskorg, kvot
npm run e2e:dokument           # skrivaren: format, tabell, bild, DOCX, 409
npm run e2e:presentation       # presentationer: former, bilder, visning, 409
npm run e2e:mus                # musnavigering i kalkylarket
npm run e2e:ai                 # AI-knappen i alla appar (AI-svaret mockat)
npm run e2e:funktioner         # frysning, diagram, villkor, sortering, export
npm run e2e:auth               # riktig inloggning, fel lösenord, djup länk, utloggning
npm run e2e:kontakter          # katalog, sökning, CRUD och personväljare
npm run e2e:uppgifter          # listor, snabbtillägg, vyer, ansvarig, borttagning
npm run e2e:kalender           # månad/vecka/agenda, deltagare, Meet, uppgiftschips
npm run e2e:mail               # trådar, svar, utkast, sökning, skräp/återställ
npm run e2e:meet               # två kontexter, fake media, chatt och lämna
npm run e2e:responsiv          # mobil och surfplatta utan horisontell överflödning
npm run kontroll               # hela e2e-sviten ovan
npm run demo                   # seedad demokopia på port 8198
npm run jamfor:drive           # hash, Range, traversal, MIME, kvot, samtidighet
npm run jamfor:dokument        # DOCX mot python-docx, per stycke och egenskap
npm run jamfor:docx-libreoffice # DOCX mot Writer, import och export
npm run jamfor:presentation    # PPTX mot python-pptx, per bild och shape
npm run jamfor:pptx-libreoffice # PPTX mot Impress, import och export
npm run jamfor:dokument-visuell # DOCX-rendering mot Writer, SSIM per sida
npm run jamfor:presentation-visuell # PPTX-rendering mot Impress, SSIM per bild
npm run jamfor:pecka           # mot cachade värden i riktiga .xlsx-filer
npm run jamfor:libreoffice     # kalkylark mot LibreOffice som facit
npm run prestanda:dokument     # 1 000 stycken, 50 bilder, 50 sidor
npm run prestanda:presentation # 100 bilder, 2 000 element
npm run prestanda              # 2 000 × 52 celler
npm run film:dokument          # bygg om skrivarens jämförelsefilm
npm run film:presentation      # bygg om presentationernas jämförelsefilm
npm run film:kontroll          # storlek, längd och avkodning för alla tre filmer
npm run paritet -- --varv=13 --krav  # interaktionsvarvet: scenarier, fynd, skärmbilder
npm run paritet:smoke          # snabb rökning av alla fem ytorna
```

Jämförelsefilmerna ligger i `web/filmer/` och öppnas med filmknappen 🎬 i
respektive app (skrivbordet visar kalkylarkets film):

- `ting-sheets-calc.mp4` — ting, Google Sheets och LibreOffice Calc.
- `ting-dokument-writer.mp4` — ting, Google Docs och LibreOffice Writer.
- `ting-presentation-impress.mp4` — ting, Google Slides och LibreOffice Impress.

Alla tre är 1920×1080, 25 sekunder och ljudlösa. Google-panelerna är tydligt
märkta platshållare: Docs, Slides och Sheets kräver inloggning, så den
faktiska jämförelsen är ting mot LibreOffice.

Paritetsloopen (`scripts/paritet/`) kör användarscenarier i Chrome mot en
riktig server, tar skärmbild per steg, jämför mot en lokal UI-baslinje och
skriver `var/paritet/<körnings-id>/rapport.md` och `fynd.jsonl`. Fynden
fingeravtrycks och synkas till Backlog-projektet `ting`; `--varv=N` väljer
scenarier ur varvplanen och `--krav` gör röda kontroller och P1/P2-fynd till
en grind. Google-jämförelsen är fortfarande en bedömning mot kända
produktmönster, inte ett automatiskt mått.

Loopen har körts i tretton arbetsvarv. Det sista layoutvarvet hade 19
scenarier och 62 kontroller, alla gröna, med skärmbildsbaslinjer för de
stabila vyerna. Den första körningen hittade nio konkreta fel — bland annat
PUT utan version i skrivbordets snabbeditor, export som inte väntade in
autosparningen, 2 MiB-taket som gjorde importerade dokument osparbara och
kalkylarksflikar som skrev över varandra. Alla är åtgärdade och har egna
regressionstester.

`e2e` kräver Chrome och `playwright-core` (sätt `PLAYWRIGHT_CORE` om den inte
ligger i `/home/hugo/fishy/node_modules`). `jamfor:libreoffice` och
`jamfor:docx-libreoffice` kräver `soffice`; orakelet för DOCX kräver
python-docx i aiserver-venven. Korpusen läses lokalt från
`/home/hugo/pecka-drive` och committas aldrig.

**Drive** jämfördes med 66 kontroller: alla hashar och Range-varianter
stämde byte för byte, ingen traversal eller MIME-förfalskning passerade, kvoten
svarade 413/507 och samtidiga namnbyten gav en 200 och en 409.

**Musnavigeringen** i kalkylarket verifierades med 12 E2E-kontroller: klick, drag, shift-klick, rad- och kolumnhuvuden, fyllhandtag, dubbelklick och formelfältet.

**AI-knappen** verifierades med 10 E2E-kontroller (panel, textväg,
navigering och knapp i alla fem ytor) plus en manuell runda: TTS-genererat
svenskt tal → lokal Whisper → LLM → ett färdigt ark. Den riktiga
LLM-vägen testades också mot hushållsbudget, protokoll och presentation.

**De nya ytorna** verifierades med 58 E2E-kontroller: inloggning och
utloggning (9), katalogen och personväljaren (8), uppgiftslistan (10),
kalendern inklusive Meet-länk och uppgiftschips (12), mailen inklusive
utkast, svar, sökning och skräp (12) samt Meet med två webbläsarkontexter,
fejkad kamera, fjärrvideo, chatt och lämna (7). Full paritet körde
**49 scenarier och 164 kontroller** utan sidfel.

**Presentationer** verifierades med 33 E2E-kontroller: textredigering, former,
flytt, storlek, rotation, z-ordning, bild från Drive, talanteckningar,
presentationsläge, omladdning och versionskonflikt.

**Presentationer** jämfördes mot python-pptx på **alla 63 PPTX-filer** under
4 MiB-taket: 63/63 parsade, texttäckning median **1,000** och p10 **0,999**,
shape-ratio **0,997**, z-ordning **0,974**, geometri p95 **0,001** av
slidebredden, talanteckningar **1,000**, tabell-F1 **1,000** och bild-F1
**0,955**. Mot LibreOffice Impress på samma 63 filer blev importen **0,990**
och exporten **0,986** ord-F1; målet är 0,90 eftersom korpusen innehåller
diagram och SmartArt som medvetet inte importeras.

**Skrivaren** jämfördes mot python-docx på **alla 2 182 DOCX-filer** under
4 MiB-taket: 2 182/2 182 parsade, texttäckning median **1,000** och p10
**0,954**, rubrik-F1 **0,990**, tabell-F1 **0,985**, bild-F1 **0,998**,
formaterings-F1 **0,973** och sidmått **1,000**. Mot LibreOffice Writer på
100 filer blev importen **0,994** och exportrundan **0,999**. Jämförelserna
normaliserar tabbar, radbrytningar, tomma rader, skiftläge och punkttecken,
så att formateringsskillnader i PDF- och textutdrag inte räknas som
innehållsavvikelser. Enskilda avvikelser rapporteras per fil i `var/jamfor/`
och fäller inte körningen; `--krav` gör målnivåerna till en grind.

**Visuellt** renderades skrivarens A4-sidor med Playwright och Writer:
samma fil via `soffice` till PDF och PNG, sida för sida med SSIM. Fyra
fixtures gav min **0,943** (lista, tabell och bild) och snitt **0,973**;
övriga tre låg på 0,981–0,986. Sidbrytningsfixturen ger två sidor hos ting
mot tre hos Writer, vilket är den kända blockpagineringen. Presentationerna
mättes på samma sätt mot Impress: fem fixtures, min **0,936** (tabell) och
snitt **0,969**, med bildfixturen på 0,999. Pixeltalet är sekundärt:
text och struktur är grinden, och `--krav` fäller först under 0,95 för
fixtures.

Kalkylarkets motor jämfördes mot 100 slumpade korpusfiler med 39 933
formelceller: 94 % stämde exakt. Avvikelserna ligger nästan uteslutande i filer
med inaktuella cachade värden eller Googles egna `__xludf`-funktioner. Mot
LibreOffice räknades 6 014 celler om med 99,6 % träff; de kvarvarande fallen är
`#REF!`-litteraler som LibreOffice skriver om till `#NAME?`.

## Drift

- `ting.nattviken.com` går genom Caddy till systemd `ting` på
  `127.0.0.1:8195`. Ingen ny subdomän eller port för Drive, skrivaren,
  presentationerna, de nya apparna eller AI-knappen. Inloggningen sker i
  ting; Caddy sköter TLS, skanningsskydd och rubriker.
- Caddy-blocket har `request_body max_size 70MB` (Drive tar 64 MiB),
  `X-Frame-Options SAMEORIGIN` (PDF-förhandsvisning),
  `Permissions-Policy microphone=(self), camera=(self), display-capture=(self)`
  (röstknappen och Meet) och `flush_interval -1` så att Meets SSE-ström inte
  buffras. Appens CSP har `frame-src 'self'` och `frame-ancestors 'self'`.
- Sessionscookien är `HttpOnly`, `SameSite=Lax` och blir `Secure` när
  `X-Forwarded-Proto` är https. Sessionerna ligger i minnet; en omstart loggar
  ut alla. Brute-force-skyddet ligger i tings inloggning (rate-limit per
  e-post och IP), inte i Caddy.
- Demokopian (`npm run demo`) använder `data-demo/`, port 8198 och seedade
  konton. Den är helt lokal och ska inte exponeras.
- Ett återställningsprov av en Drive-mapp och en fil har körts mot en
  tillfällig katalog: mappen och objektets metadata återkom och filens
  SHA-256 var identisk efter restore.

## Kända avvikelser

**Drive**

- En gemensam arbetsyta: alla inloggade ser samma filer och samma data. Det
  finns ingen delning per objekt, inga rättigheter och inga filkommentarer i
  Drive. Inloggningen sker i appen.
- SVG serveras aldrig inline; DOCX/PPTX/XLSX förhandsvisas inte i webbläsaren.
- Papperskorgen räknas i kvoten tills objekten raderas permanent.
- Listan kan sorteras på namn, datum och storlek och flera objekt kan
  markeras för bulkradering; bulkflytt och bulkåterställning saknas.

**Skrivaren och DOCX**

- Spårade ändringar, fält, makron och innehållskontroller ignoreras.
  Kommentarer finns i ting men importeras inte från eller exporteras till
  DOCX. Flytande bilder, textrutor, grupper, SmartArt, diagram och ekvationer
  importeras bara delvis eller inte alls.
- Föreslagna ändringar (Googles granskningsläge) saknas; kommentarer är
  enda granskningsstödet i skrivaren.
- Tabellsammanfogning (`gridSpan`/`vMerge`), kolumnbredder, cellfärg och
  cellramar bevaras. Flytande tabeller och anpassade tabellstilar gör det
  inte. Tabellceller redigeras som en enda textruta i taget, men rader och
  kolumner kan infogas och tas bort från Tabell-menyn.
- Sidhuvud och sidfot importeras med justering, teckensnitt, styckeskuggning
  (Words färgade band) och sidnummerfält, och upprepas på varje utskriven
  sida. Bilder i dem följer inte med.
- Skrivbordet är en startplats: dokument öppnas i skrivaren. Den gamla
  snabbeditorn finns inte kvar, eftersom den inte kunde bevara blockmodellen.
- Skrivaren mäter rader vid sidgränsen. Vanliga textstycken kan delas
  med skydd mot ensamma rader. Stycken med noter eller aktivt omflöde och
  listor hanteras fortfarande som block. Grupper med `keepNext` flyttas
  tillsammans om de ryms. Innehållsförteckningen använder högerställda
  tabbstopp per nivå och visar utfyllnad enligt tabbstoppet.
- Anpassade Word-stilar mappas till Normal eller närmaste rubriknivå.
  Teckensnitt som inte finns på maskinen får en ersättningskedja i
  `web/dokument/typsnitt.js`: Calibri→Carlito, Cambria→Caladea,
  Arial→Liberation Sans, Times New Roman→Liberation Serif, Tahoma→DejaVu
  Sans Condensed. Kedjan börjar alltid med det begärda snittet, så den
  som har det installerat får det.
- Ankrade bilder med textomflöde (wrapSquare, wrapTight, wrapThrough)
  flyter till vänster eller höger och texten löper bredvid, och skrivs
  tillbaka som ankrade objekt. Ankrade textrutor med textomflöde
  grupperas per ankare och får en rektangulär yta till höger eller vänster.
  Fri placering och exakta konturer kan skilja sig från Word.
- Fotnoter placeras längst ned på den sida där noten står, med avskiljande
  linje och dokumentets egen notstil.
- Tabellernas kolumnbredder, cellernas justering och lodräta läge följer
  med; en tabell som är smalare än textytan i Word förblir smal.
- Utskriftens sidor har dokumentets eget pappersmått och marginaler och en
  fast höjd, så en sida kan aldrig svämma över till en nästan tom extrasida.
  En hård sidbrytning avslutar sidan både på skärmen och i utskriften.
- Jämförelsen bortser från 1×1-dekorationsbilder och räknar varje unik
  bildrelation en gång.

**AI-knappen**

- Modellen kan hitta på antaganden. Budgetar märks som antaganden i prompten,
  men innehållet ska granskas innan det används skarpt.
- Transkriberingen kan höra fel på namn och ortnamn; texten går att rätta i
  panelen innan den skickas.
- Kontrollera löften i svarsutkast och jämför uppgifterna med originalet.
  Modellen kan både missa uppdrag och tolka frågor som beslut.
- Mikrofonen kräver HTTPS eller localhost; annars används inklistrad text.

**Presentationer**

- Diagram, SmartArt, animationer och övergångar saknas. Grupper plattas ut
  med sin transformation, men grupprotation bevaras inte.
- Temafärger, `noFill`, radbrytningar, grupprotation, bildbeskärning och
  platshållargeometri läses nu från layout och tema, men layouter och teman
  kan inte redigeras i UI. Punktlistor, indrag och radavstånd i PPTX-text
  importeras som vanlig text, och notesMaster skrivs inte vid export.
- Talaranteckningar finns i modellen, i PPTX och i redigerarens
  anteckningsfält; någon antecknings- eller presentatörsvy finns inte.
- Textformatering går att sätta på hela elementet, inte på en del av texten.
  Snap, hjälplinjer, align/distribute, flermarkering och gruppering saknas.
- Presentationsläget går framåt med klick, bakåt med högerklick och B ger
  svart skärm; bildöversikt saknas.
- Tabeller redigeras cell för cell; sammanfogade celler och cellstilar bevaras
  inte.
- Kommentarer finns i ting men följer inte med i PPTX-import eller -export.
  Föreslagna ändringar saknas.

**Mail**

- Ingen SMTP/IMAP och ingen extern e-post. Meddelanden mellan ting-användare
  är poster i samma lokala postlåda; externa mottagare valideras men kontaktas
  aldrig.
- Inga bilagor, inget HTML-mail, ingen spamfiltrering, ingen automatisk
  leverans mellan användare och ingen riktig sändningshistorik utanför
  `data/mail/`. Sökningen är en enkel delsträngsmatchning.

**Kalender**

- Tider är flytande lokal tid (svensk väggtid) utan tidszon per händelse, och
  heldagshändelser har inkluderande slutdatum. Importerade tider räknas om
  till svensk tid. Ingen extern inbjudan och ingen prenumeration på andras
  kalendrar (CalDAV, webbadress).
- Kalendrarna är gemensamma för arbetsytan: flera kalendrar med färg och
  kantmönster, men inga privata. Vilka som visas sparas per webbläsare.
- Serier kan ha veckodagar, n:te veckodagen i månaden och ett antal
  tillfällen. Ett ändrat tillfälle blir en egen händelse utan koppling
  tillbaka till serien. Påminnelser visas bara medan kalendern är öppen.

**Meet**

- Ingen TURN: rummet använder offentlig STUN för att hitta kandidater och
  fungerar på localhost, i samma lokala nätverk och mellan många NAT:ar.
  Symmetriska NAT:ar över internet behöver en TURN-server.
- Ingen inspelning, transkribering, väntrum, breakout rooms eller reaktioner.
  Chatt och deltagarlista fungerar även när kamera/mikrofon nekas.
- Mesh-topologin skalar till små rum; varje deltagare exponerar sina
  nätverksadresser för de andra deltagarna.

**Uppgifter**

- En ansvarig per uppgift, inga deluppgifter, ingen återkommande uppgift och
  ingen dra-och-släpp-ordning. Uppgifter kan inte delas per objekt; alla ser
  samma listor.

**Kontakter**

- Katalogen är gemensam och har grupper, vCard och CSV. Den saknar synkning mot
  externa kontaktböcker. Användare kan inte självregistrera sig.
- Kontaktborttagning påverkar inte historiska mail eller kalenderhändelser;
  de behåller sin sparade namn-/e-postögonblicksbild.

**Inloggning**

- Sessionerna ligger i minnet och försvinner vid omstart. Det finns ingen
  självregistrering, e-postverifiering eller lösenordsåterställning via mail;
  lösenord byts med `scripts/anvandare.mjs`.
- Ingen per-användarisolering och inga roller utöver admin/medlem. Den gamla
  Caddy-grinden är borttagen; tings inloggning är enda grinden.

**Kalkylarket**

- Arrayformler och spill, pivottabeller, datavalidering, makron och utskrift
  saknas. Kommentarer sparas i arbetsboken men följer inte med i XLSX-import
  eller -export, och föreslagna ändringar saknas. Teckensnitt och storlek i
  cellstilar saknas i både UI och stilwhitelist. Diagram och villkor följer
  inte med i XLSX-exporten.
- Rich text i XLSX-celler plattas till en vanlig sträng; teckenformateringen
  per delsträng bevaras alltså inte, men cellens samlade stil gör det.
- Inmatning tolkar procent, ISO-datum och `1e3`, och tangentbordet har
  Home/End, Ctrl+A, Ctrl+pilar, Ctrl+D/R och bladbyte. Extern TSV-klistring
  flyttar inte formler och autofyll extrapolerar inte numeriska serier.
- Villkorsstyrd formatering har ett fåtal regeltyper och en regel per område.
  Diagrammen är enkla (stapel, linje, cirkel) och ritas i kalkylarket, inte
  som inbäddade OOXML-objekt.
- En formel som refererar en tom cell visar 0, som i Excel, men det interna
  värdet är `null`.
- `COUNTIF`/`SUMIF` följer Excels kriterietolkning, inte varje
  Google Sheets-genväg.
- Formler är begränsade till 8 192 tecken; en arbetsbok till 8 MiB.
- Ångra har 100 steg. Autosparning sker 700 ms efter senaste ändring.

## Förlagor och licens

Kalkylarket är skrivet från grunden. LibreOffice (MPL-2.0) har lästs som
förståelseunderlag, inte kopierats; idéer har också hämtats från IronCalc
(MIT/Apache-2.0), SheetJS (Apache-2.0) och Univer (Apache-2.0). HyperFormula
(GPLv3) har undvikits.

Testmaterial: SheetJS `test_files`, LibreOffice `sc/qa/data` och openpyxl-
fixturer — bara små, granskade filer committas; resten läses lokalt.

## Namnet

Ett *ting* var en europeisk samlingsplats där man avgjorde gemensamma saker.
Ordet finns i nordiska språk och i det germanska ordarvet, och bär samma tanke
som projektet: saker som tillhör alla, avgjorda i det öppna.

## Licens

ting är öppen källkod under [European Union Public Licence 1.2](LICENSE)
(EUPL-1.2). Du får använda, ändra och sprida koden. Sprider du en ändrad
version, eller låter andra använda den som nättjänst, ska källkoden till
ändringarna finnas tillgänglig under samma licens. Koden lämnas i befintligt
skick, utan garantier.

Copyright © 2026 Hugo Wikström och bidragsgivarna.
