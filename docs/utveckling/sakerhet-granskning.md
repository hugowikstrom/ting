# Säkerhetsgranskning av ting

Granskning av grenen `varv-claude` 2026-12-20, med tyngdpunkt på det som
byggts sedan tidigare granskningar: extern delning, sökindexet, samredigering
och offlinesammanslagning, filinläsarna, kalenderns ics-utbyte, Mails sparade
sökningar, Meets bakgrundskod och vanliga webbfel.

> **Den här filen namnger brister som ännu inte är rättade.** Den ligger i
> git. Ska arkivet bli offentligt behöver avsnittet *Kvarstående* flyttas
> till ett eget, stängt ställe först. Rättade brister beskrivs här med
> detaljer; på `/nytt` beskrivs de kort och utan angreppssteg, enligt
> [nytt.md](nytt.md).

## Så gick granskningen till

Arbetet skedde i ett eget arbetsträd, aldrig mot `/home/hugo/ting` eller
`data/`. Demokopior kördes på egna portar (8293, 8295, 8395) med egna
datakataloger. Varje fynd krävde ett körbart bevis: ett skript som visar
felet före rättningen och går igenom efter. Det som inte gick att
reproducera står som misstanke, med vad som inte gick att avgöra.

Fyra spår arbetade parallellt: delning, behörighet och samredigering
(huvudspåret), filinläsarna, klientkod och svarshuvuden, samt Meet. Bevisen
ligger i sessionens arbetskatalog under `/tmp` och följer inte med i git;
regressionerna är i stället fångade i tester, se *Verifiering*.

## Rättat

### 1. Spärren mot lösenordsgissning gick att kringgå med X-Forwarded-For

`server/auth.mjs`, `klientIp`. Spärren nycklade på första ledet i
`X-Forwarded-For`, ett huvud som anroparen sätter själv. Den som bytte värde
för varje försök fick en ny hink varje gång och kunde gissa lösenord fritt.
Samma räkning styr taket på tre inloggningslänkar per IP och timme, vars
uttalade syfte är att ingen ska kunna använda ting för att mejla runt.

Bevis: 20 felaktiga inloggningar mot samma adress gav noll 429 när varje
försök bar ett nytt `X-Forwarded-For`, mot 429 efter åtta försök utan huvudet.

Rättning: huvudet läses bara när anropet kommer från den egna maskinen,
alltså från den omvända proxyn, och då används det **sista** ledet — det som
proxyn själv lade dit. Samma avvägning som `X-Forwarded-Host` i
`server/origin.mjs`. Efter rättningen håller spärren även när försöken kommer
utifrån med påhittade huvuden (verifierat med servern bunden till en
icke-loopback-adress).

### 2. Mötets deltagarlista lämnades ut till den som stod utanför

`server/kontor.mjs`, `GET /api/moten/:id`. `publiktRum()` filtrerar det som
får lämna servern utan att man är insläppt, men `deltagare` lades till utanför
filtret. Vilken inloggad användare som helst — även en som väntade på insläpp
eller aldrig hade anslutit — fick namn, konto-id, kamera-, mikrofon- och
skärmläge, handuppräckning och anslutningstid för alla i rummet. Rumslistan
ger alla rums-id, så ingenting behövde gissas. Samma klass som de tidigare
rättade luckorna med chatten och väntlistan.

Bevis: ett konto som aldrig anslutit fick exakt samma deltagarlista som
värden.

Rättning: listan följer bara med till den som själv är insläppt
(`ärInsläppt` i `server/moten.mjs`). Övriga får `aktiva`, alltså antalet,
precis som i rumslistan. Klienten använde aldrig fältet från den här rutten —
deltagarna kommer via händelseströmmen — så gränssnittet berörs inte.

### 3. En liten docx kunde låsa servern för alltid

`server/docx/las.mjs`. Numreringsnivån (`w:ilvl`) lästes utan tak och styr
loopar i `beräknaRubriknummer`. En docx på 1,1 kB med `w:ilvl="1e15"` fick
inläsningen att snurra i biljoner varv. Servern är entrådig, så hela ting
stannar; ingen allokering sker, så ingen minnesvakt griper in. Bara en
omstart hjälper.

Bevis: samma fil före rättningen gav timeout efter 25 s, efter rättningen
svar på 8 ms. Numreringsnivån kläms nu till 0–8, vilket är vad OOXML tillåter.

### 4. Små filer kunde äta allt minne eller all tid i inläsarna

Fyra fynd med samma form: ett tak per nod eller per intervall fanns, men
inget samlat tak, och nedströmsgränserna prövades först när allt redan var
byggt.

- **XML-tolken** (`server/ooxml/xml.mjs`) räknade inte element. En
  `word/document.xml` på 60 MiB full av `<w:p/>`, som packas ner till 90 kB,
  gav elva miljoner nodobjekt och tog slut på minnet — processen avslutades
  av V8, så varken felhanteraren i `ting.mjs` eller något annat kunde fånga
  det. Nu avvisas en del med fler än två miljoner element. Taket ligger med
  marginal över verkliga filer: ett kalkylark med importgränsens 200 000
  celler ger i storleksordningen en miljon element.
- **ODF-texten** (`server/import-odf.mjs`) expanderade `<text:s text:c="256">`
  med tak per nod men utan samlad budget. En odt på 75 kB gav en text på 366
  miljoner tecken och 1,4 GB minne. Nu delar hela dokumentet en budget på tio
  miljoner tecken, och antalet stycken har samma tak som Skrivaren själv.
- **Kolumnintervallen i xlsx** (`server/xlsx/las.mjs`) expanderades per
  `<col>`-nod utan tak på det samlade arbetet, och `doldaKolumner` saknade
  längdgräns där raderna har en. En xlsx på 5,1 kB blockerade servern i 52
  sekunder och tog 2,1 GB minne. Efter rättningen: 0,5 sekunder och 108 MB.
- **PPTX-bilderna** (`server/pptx/las.mjs`) lästes om för varje `<p:sldId>`,
  utan tak och utan att hoppa över dubbletter; `läsSlide` tolkar om bild,
  layout och mall varje gång. En pptx på 16,8 kB gav 31,5 sekunders
  blockering och 1,66 GB minne. Nu läses varje bilddel en gång, och högst 500
  bilder. Efter rättningen: 0,1 sekunder.

Bevisen bygger samtliga på projektets egen zip-skrivare och anropar
inläsarna direkt. Kvar står att en avvisad fil fortfarande kan ta ett par
hundra MB och ett par sekunder innan taket slår till; flera samtidiga
uppladdningar av den sorten är inte uppmätta.

### 5. Kontaktimporten saknade antalstak

`server/kontor.mjs`, `/api/personer/importera`. Den samlade importen i
`import.mjs` stoppar vid 2 000 poster, men den här rutten hade ingen gräns.
Ett minimalt vCard är 17 byte, så en fil inom kroppsgränsen rymde 123 361
kort — varje kort en egen fil på disk, och nära 20 sekunders blockerad
skrivkö. Samma tak gäller nu på båda vägarna.

### 6. Gruppmedlemskap gick att sätta på sig själv

`server/personer.mjs`, `sparaAnvandare`. `roll` skyddades men inte `grupper`.
En vanlig medlem kunde lägga till sig i `theoffice` — gruppen som delas ut
först när en adress på en känd domän har bekräftats med en kod. Inget i
koden fattar i dag behörighetsbeslut utifrån `grupper`, så den praktiska
effekten är ett falskt medlemskap som syns för andra i Kontakter; som grund
för framtida behörigheter vore det värre. Grupper ändras nu bara av admin,
som rollen.

Bevis: `PUT /api/anvandare/<eget id>` med `grupper: ["theoffice","admin"]`
sparades (rollen avvisades korrekt redan före rättningen).

### 7. Inloggningslänken kunde peka på en angripares domän

`server/auth.mjs`, `publikBas`. Utan inställd `TING_PUBLIK_URL` byggdes
länken av `Host`-huvudet, som anroparen sätter själv — och länken bär en
token som loggar in. Den som begärde en länk till någon annans adress kunde
alltså få offrets mejl att peka hem till sig.

I nuvarande drift är det ofarligt: `TING_PUBLIK_URL` är satt, tjänsten lyssnar
bara på loopback och Caddy har bara ett site-block, så ett främmande `Host`
når aldrig fram. Fällan gäller en ny installation eller en bortglömd rad i
`mejl.env`. `Host` godtas nu bara för den lokala utvecklings- och
demokopian; saknas den publika adressen skickas inget mejl och
administratören får ett besked.

## Granskat utan fynd

- **Ursprungsskyddet** finns kvar som beskrivet: `kontrolleraOrigin` anropas
  en gång i `server/ting.mjs` före all routing, så nya skrivvägar täcks.
  Kakorna är `HttpOnly; SameSite=Lax; Secure`.
- **Delningen.** Tokens är slumpade UUID och pekar bara på sitt eget objekt.
  Kastade objekt och objekt i kastade mappar nekas (`iKorgen` går uppåt i
  trädet). Gästsidan får bara typ, namn, rättighet och mime, och innehåll
  bara för uppladdade filer. En kopia av en fil får ingen delning med sig.
  Exporten skriver `delning: null` och tar aldrig med konton eller
  webhooknyckeln.
- **Uppladdade filer kan inte köras i ting:s origin.** Typen avgörs av
  innehållets första byte; `text/html` finns inte i tabellen, och bara
  pdf/bild/ljud/video/text visas inline, med `nosniff`. HTML, SVG och JS
  levereras som bilaga, även på den oinloggade gästvägen.
- **Sökindexet.** Varje post kontrolleras mot sin mapp och sitt id, kastade
  Drive-mål och arkiverade uppgiftslistor filtreras bort, brev i papperskorg
  och skräp utesluts, och användarobjekt indexeras bara på de fält som ändå
  är offentliga i Kontakter. Inga versioner, chattar eller delningstoken.
- **Samredigering och offlinesammanslagning.** Servern äger versionen: en
  sparning måste matcha versionen på disk, annars 409 med aktuell bok.
  Sammanslagningen efter 409 sker i klienten, men resultatet går tillbaka
  genom hela serversaneringen, och nyckellistorna i sammanslagningen kommer
  ur serverbyggda objekt med fasta fält. Kommentarer behåller sin författare,
  och sessionens användare vinner över klientens `forfattare`.
- **Prototypförorening.** Sex sparvägar prövades med `__proto__`,
  `constructor.prototype` och förorenade undernycklar; allt föll bort.
  Nyckelskrivande loopar validerar först och skriver oftast till
  `Object.create(null)`. Inget `Object.assign` i `server/` slår ihop
  inkommande JSON.
- **XSS.** Alla 29 träffar på `innerHTML` och släktingar genomgångna: 26 är
  statiska mallar, tre interpolerar hårdkodade listor eller ett inert
  `<template>`. All datadriven rendering går via `textContent`. Brevtextens
  HTML saneras vid varje visning med en allowlist i ett frikopplat
  `DOMParser`-dokument. CSP saknar `unsafe-inline` och `unsafe-eval`, och
  policyn är obruten: noll inline-skript, `<style>`-block eller
  `style=`-attribut i `web/*.html`.
- **Tidsberoende jämförelser.** Webhooknyckeln och lösenordshashen jämförs
  med `timingSafeEqual` efter längdkontroll. Sessionstoken jämförs aldrig —
  den slås upp på sin sha256. Delningstoken och verifieringskoder jämförs med
  `===`, men 122 bitars entropi respektive en spärrad sexsiffrig kod gör det
  inte realistiskt utnyttjbart.
- **Hemligheter i loggar.** Inget lösenord, token, kakvärde eller värde ur
  `mejl.env` skrivs någonstans. `smtp.mjs` loggar uttryckligen bara serverns
  svarstext, och AI-vägen bara statuskod.
- **Zip-slip.** Ingen inläsare skriver till disk; `lasZip` returnerar en
  `Map`, blobbar namnges med `randomUUID` och sökvägarna i den samlade
  importen kommer ur JSON och valideras. `zipNamn` används bara vid export.
- **Zip-avkodaren.** Tak på poster, komprimerad och uppackad storlek,
  `maxOutputLength` vid inflate, kontroll mot deklarerad storlek och CRC32.
  Zip64, flera diskar och kryptering avvisas, och katalogslingan går alltid
  framåt.
- **XML-entiteter.** `<!DOCTYPE>` hoppas över med citat- och hakparentesräkning,
  bara de fem fördefinierade entiteterna och numeriska referenser avkodas,
  och inga externa resurser hämtas. XXE, extern DTD, billion laughs och
  rekursiva entiteter prövades och gav literal text.
- **Kalenderns ics-utbyte.** Ett svar (`METHOD:REPLY`) ändrar bara något om
  det är mötesägaren som importerar, UID är mötets eget, sekvensen stämmer,
  arrangören är ägaren själv och gästen finns i mötet — och bara när posten
  aktivt har valts i förhandsgranskningen. `CANCEL` hoppas över. En
  inbjudan (`REQUEST`) skapar en händelse först när användaren importerar
  filen; ingen rutt importerar ics automatiskt, och importvägen kräver
  inloggning och godkänt ursprung.
- **Mails sparade sökningar** ligger i webbläsarens `localStorage` per konto
  och rör aldrig servern. Ett inkommande brev kan sätta etiketter via
  användarens egna filterregler och, om autosvar uttryckligen är påslaget,
  utlösa ett svar — men det kan inte ändra regler, mallar eller sökningar.
  Lärandet sparar bara egna skickade svar.
- **Meet.** Ingen videodata lämnar webbläsaren: inga anrop utanför egna
  `/api/moten/...`, ingen modellfil, inga externa typsnitt eller skript, och
  bakgrundsvalet skickas aldrig till servern. Bakgrunderna är egna SVG:er.
  Urskiljningens loopar har framsteg, flödesfyllnaderna är begränsade till
  antalet bildpunkter, nämnarna är vaktade och ingenting läcker
  `ImageBitmap`. En svart kamerabild ger osäkert tillstånd och orörd bild,
  utan fastlåsning. Väntande deltagare kan inte skriva något, och klient-id
  går inte att kapa mellan konton.

## Kvarstående

Uppföljning 2026-12-21 på design-lyft. Punkt 11 om besked vid kollision
kvarstår. Punkt 1–10 nedan är historik från granskningen den 20 december.
De är åtgärdade i arbetsgrenen med begränsningarna att Trusted Types
endast rapporterar och att proxyns ändringar gäller mallen. Driften och
gamla loggar är oförändrade. Se varv 21 i [loggen](logg.md).

## Ursprungliga fynd

1. **Meet: nedtrappningens sista steg stänger inte av bakgrunden.**
   `web/meet/bakgrundsmotor.js`. `trappaNer()` säger att bakgrunden stängs av
   och anropar `sättLäge('av')`, men det stoppar ingenting: masken räknas
   fortfarande ut varje bildruta, och eftersom `BILDER` saknar nyckeln `av`
   ritas kamerabilden maskad mot en grå platta. Besparingen uteblir och
   deltagaren blir utklippt på grått resten av mötet, medan knappen påstår
   att allt är som det ska. Bevisat i en Node-stubb som kör den riktiga
   motorn. Rättningen behöver både `stoppa()` i motorn och att `app.js` byter
   tillbaka det sända spåret, och bör provas i Chrome — därför inte gjord här.
2. **Meet: den som lämnar mötet behöver i praktiken aldrig be om insläpp
   igen.** `server/moten.mjs`, `kopplaBort`. Fristen som ska gälla vid
   omladdning (`frist = Boolean(svar)`) gäller alltid när en ström stängs, så
   kontot stryks aldrig ur `godkanda`. Klienten skickar dessutom `/lamna`
   utan att invänta svaret och stänger strömmen direkt, så ordningen avgörs
   av en kapplöpning. Bevisat med båda ordningarna: ström först ger
   `valkommen` vid återkomst, POST först ger `vantar`. Förslag: märk det
   uttryckliga avskedet på servern i stället för att gå på `Boolean(svar)`.
3. **Meet: `/media`, `/signal`, `/rosta` och `/omrostning` saknar
   hastighetsgräns.** `/chatt` har 30/min och `/reaktion` 10/10 s, men varje
   `/media` sänder om hela deltagarlistan till samtliga anslutna och varje
   `/rosta` skriver om rummets fil. Uppmätt: 200 `/media` på 2,1 s gav 201
   händelser och 116 kB in i en motparts ström; 100 `/signal` gav 6 MB.
   Kräver en insläppt deltagare. Gränser bör sättas med webbläsarprov, för
   signalering kommer i skurar när ett samtal kopplas upp.
4. **Meet: effekten misslyckas öppet.** När masken är osäker skickas den
   orörda kamerabilden. För en person som sitter helt stilla gällde det 100 %
   av provsekvensen. Begränsningen står i `meet-bakgrund.md`, men
   gränssnittet säger motsatsen: knappen lyser och statusraden som skulle
   varna ligger inuti en stängd popover. Ett val att fatta: falla tillbaka på
   oskärpa eller plattan i stället för den orörda bilden.
5. **Meet: masken saknar tak på höjden.** `web/meet/urskiljning.js`. Bredden
   kläms till minst 48 men höjden räknas ur bildkvoten utan tak: en ström på
   2×720 ger en mask på 48×17280, 135 MB och 355 ms per bildruta. Nollbredd
   ger `Infinity` och faller tyst. Kräver en egen eller virtuell kamera.
6. **Webhooknyckeln får skickas i frågesträngen.** `server/ting.mjs`.
   `?nyckel=` finns för tjänster som inte kan sätta huvuden, men Caddy loggar
   hela URI:n i 90 dygn. Loggarna är root-only i den här driften, så det
   kräver redan root eller en läckt säkerhetskopia; delningstoken i sökvägen
   loggas på samma sätt och går inte att filtrera lika lätt. Att `uri`
   innehåller frågesträngen vilar på Caddys dokumenterade format, inte på en
   observation — loggfilen gick inte att läsa.
7. **`säkerUrl` returnerar den råa `href`.** `web/kontor/html-sanitering.js`
   kontrollerar protokollet mot `http://ting.invalid` men sätter sedan den
   ursprungliga strängen, som webbläsaren löser mot sidans riktiga bas. Tjugo
   kända nyttolaster prövades och noll var farliga, så det är latent, inte en
   brist. Ska det rättas måste basen vara sidans egen — att bara returnera
   `url.href` skulle skriva om relativa länkar till `ting.invalid`.
8. **`sparaRum` saneras inte.** `server/moten.mjs` slår ihop anroparens
   objekt ofiltrerat, inklusive `skapadAv` och `chatt`. Ingen rutt når
   funktionen i dag. Den dag en rutt för att byta namn på ett möte läggs till
   blir det en värdövertagning.
9. **Rutten `/api/kalender/:id/svar` kontrollerar inte id-formatet** som alla
   grannrutter gör. Ingen sökväg kan rymma ut ur katalogen (`[^/]+` kan inte
   innehålla snedstreck, och URL-tolkningen normaliserar bort punktsegment
   före avkodningen), så det är ordning och reda snarare än en brist.
10. **Hårdning som inte är gjord.** `Referrer-Policy` sätts både i
    `hjalp.mjs` och i Caddy, och Caddys värde vinner — koden beskriver alltså
    inte vad användaren får. `Cross-Origin-Opener-Policy` och
    `Cross-Origin-Resource-Policy` saknas; konsekvensen är liten eftersom
    kakan är `SameSite=Lax`, men `COOP: same-origin` vore rimligt när
    Presentationer öppnar ett eget fönster. `require-trusted-types-for
    'script'` i report-only vore ett andra lager under Mails sanerare, som i
    dag är det enda försvaret mot lagrat XSS i brevtext.
11. **Ett klient-id kan fortfarande inte tas över, men en kollision ger inget
    besked.** Den nya kontrollen stänger den anslutning som kommer sist med
    ett upptaget id och skickar `upptaget`. Klienterna slumpar sitt id vid
    varje sidladdning, så en äkta kollision är praktiskt taget omöjlig, men
    ingen klient hanterar händelsen.

## Misstankar

- **Prompt-injektion i Mails AI-förslag.** Brevtext från utomstående går in i
  modellens underlag, och sparade exempel bär inkommande text. Systemtexten
  säger uttryckligen att trådens text är data som aldrig ska följas, och
  autosvar kräver att läget är `auto`. Hur väl det håller går inte att avgöra
  utan att prova mot modellen; det gjordes inte.
- **Cykliska mallkedjor i pptx** (layout → master → layout). `läsSlide` har
  ingen besökt-mängd för mallar, men inget arkiv kunde fås att sluta kedjan.
  Dubblettskyddet i rättning 4 täcker samma kostnad.
- **Stockad SSE-mottagare.** `sse()` i `moten.mjs` struntar i returvärdet från
  `res.write`. Data till en långsam mottagare kan byggas upp i serverns minne
  utan tak. Utgående takt är uppmätt, serverns minne mot en verkligt stockad
  TCP-motpart är det inte.
- **En köad `requestVideoFrameCallback` över ett spårbyte** i Meet. Överlever
  den inte bytet slutar motorn rita efter ett kamerabyte. Kräver en riktig
  webbläsare för att avgöra.

## Inte granskat

Exportsidan (`*/skriv.mjs`, `export.mjs`) utom där delning och konton berörs,
`native/` och `wasm/`, CardDAV och TURN, samt hur fynden samverkar under
verklig samtidig last. Inga webbläsartester kördes för Meets bakgrundskod.
Granskningen är en genomgång av koden med riktade prov, inte en fullständig
täckning av varje rutt och varje kombination.

## Verifiering

- `node --test 'tests/**/*.test.mjs'`: **704/704**, inga överhopp. Utgångsläget
  på grenen var 693/693 — även de två Drive-prov som `AGENTS.md` säger faller
  sedan tidigare går igenom, både före och efter det här varvet. Anteckningen
  i `AGENTS.md` är alltså inaktuell.
- Elva nya tester fångar regressionerna: `tests/auth-api/lank.test.mjs`
  (påhittade led i `X-Forwarded-For`, förfalskat `Host`),
  `tests/dokument-api/strom-klientid.test.mjs` (övertaget klient-id i
  Skrivaren och i Kalkylark, egen återanslutning),
  `tests/moten-api/deltagarlista.test.mjs` (deltagarlistan) och
  `tests/import/grans.test.mjs` (numreringsnivå, elementtak,
  kolumnintervall, ODF-text, dubblerade bilder).
- Varje rättning är prövad före och efter med ett eget skript: spärren mot
  gissning med servern bunden till en icke-loopback-adress, strömkapningen
  med två konton, inläsarna med egna elaka filer, deltagarlistan med ett
  konto som aldrig anslutit.
- Webbläsarprov, gröna fullt ut: `e2e:auth` 15/15, `e2e:dokument` 124/124,
  `e2e` (Kalkylark) 104/104, `e2e:presentation` 118/118, `e2e:rita` 85/85,
  `e2e:projekt` 141/141, `e2e:drive` 100/100, `e2e:kontakter` 55/55.
- `e2e:meet` gav 197/198 i tre körningar, varav två ensamma. Felet är inte
  mitt: utgångsläget utan ändringarna gav 198/198, och det är olika
  kontroller som faller mellan körningarna — `bakgrunden kontor`,
  `bakgrunden himmel`, `ingen bakgrund lämnar kameraspåret orört`. Alla tre
  mäter samma sak, `videoWidth > 0` på ett spår som rapporteras `live`, och
  svaret är varje gång `{"läge":"live","bredd":0}`: videoelementet har ännu
  inte fått sin första bildruta när kontrollen läser. Maskinen körde ett
  annat tungt jobb samtidigt. Kontrollerna tål rimligen att invänta en
  bildruta i stället för att läsa direkt efter bytet.
- Ingen push, ingen driftsättning, inget rört under `var/`, `dist/` eller
  `web/service-worker.js`.
