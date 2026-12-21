# Tre nya vägar in i ting

Logg över arbetet på grenen `inlogg` i arbetsträdet `/home/hugo/ting-inlogg`,
21 december 2026. Tre nya sätt att logga in lades till **vid sidan av** de
gamla. Ingenting i den befintliga inloggningen ändrades.

- **passkey** — telefonens eller datorns fingeravtryck, ansikte eller
  skärmlås i stället för lösenord (WebAuthn).
- **godkännande** — en fråga till ting på telefonen: "Logga in på ting nu?"
- **sms** — en engångskod till ett bekräftat nummer.

## Det som inte ändrades

Mejllänken är fortfarande förstahandsvägen, kontorets gemensamma lösenord
finns kvar som alternativ, enheten kommer ihåg en i 180 dagar och taket är
fortfarande tre länkar per IP-adress och timme. Inloggningsgrinden på
nextoffice är orörd.

`tests/auth-api/oforandrad.test.mjs` finns just för att hålla det så: den
provar mejllänken hela vägen (mejl ut, token i mejlet och inte i svaret,
engångsanvändning, `Max-Age` på enhetskakan = 180 dygn, enheten ihågkommen
även efter en omstart med samma datakatalog), det gemensamma lösenordet,
taket på tre länkar och att utloggning glömmer både sessionen och enheten.
Provet står för sig självt och sätter upp sin egen server, så en ändring i de
nya vägarna kan inte rubba den gamla utan att något går rött.

## Passkeys, skrivna utan bibliotek

ting får inte ha beroenden, så hela WebAuthn-sidan är skriven i projektet:

- `server/webauthn.mjs` — CBOR-läsare, COSE-nycklar, `authenticatorData` och
  signaturkontroll. Allt kryptografiskt görs av nodes inbyggda `crypto`.
- `server/inloggningsvagar.mjs` — lagring, challenges och reglerna.
- `server/auth.mjs` — rutterna.

**CBOR-läsaren** tar bara det CTAP2:s kanoniska form använder: bestämda
längder, inga flyttal, inga taggar. Obestämda längder, dubblerade nycklar,
skräp efter värdet och orimligt djup nästling **avvisas** i stället för att
tolkas — en avvikande kodning ska aldrig kunna tolkas på två sätt. Det finns
en skrivare också, men bara i proven (`tests/auth-api/autentiserare.mjs`), så
att proven inte bara speglar serverns egen kod.

**Algoritmer.** ES256 (-7, P-256) och RS256 (-257). ES256 är vad telefoner,
Windows Hello och säkerhetsnycklar använder i dag; RS256 finns med för äldre
TPM-baserade Windows Hello. Andra algoritmer avvisas.

**Det som kontrolleras**, enligt W3C:s verifieringssteg:

| Steg | Var |
| --- | --- |
| `type` är `webauthn.create` respektive `webauthn.get` | `tolkaKlientdata` |
| `challenge` stämmer, är färsk (5 min) och går bara att använda en gång | `taChallenge` |
| `origin` stämmer med adressen man är på | `tolkaKlientdata` |
| `crossOrigin` är inte satt | `tolkaKlientdata` |
| `rpIdHash` = sha256(rpId) | `kontrolleraRegistrering`/`-Inloggning` |
| flaggan för användarnärvaro (UP) är satt | samma |
| signaturen över `authData ‖ sha256(clientData)` stämmer | `kontrolleraSignatur` |
| `signCount` går framåt | `kontrolleraInloggning` |
| `userHandle`, om det följer med, hör till rätt konto | `lösInPasskey` |

**Attesteringen kontrolleras inte.** ting begär `attestation: "none"`, som
Google och de flesta andra, eftersom tillverkarens intyg bara säger vilken
modell enheten är — inte vem som håller i den. Det står i koden också.

**Räknaren.** Går den inte framåt avvisas försöket, eftersom det är så en
kopierad enhet ser ut. Passkeys som ligger i molnet (iCloud, Googles
lösenordshanterare) har ingen räknare alls och skickar alltid noll; då finns
inget att jämföra, och först om enheten börjar räkna gäller kravet.

**Det som sparas** (`data/passkeys.json`, utanför git, 0600): nyckel-id,
publik nyckel som JWK, räknare, namn, när den lades till, när den senast
användes, om den är säkerhetskopierad och vilka transporter den har. Ingenting
hemligt — `tests/auth-api/passkey.test.mjs` läser filen och kontrollerar att
fältlistan är exakt den, att JWK:n saknar `d` och att ordet `PRIVATE` inte
finns i filen.

**Adressen.** `rpId` och `origin` tas ur `Origin`-huvudet, som
`kontrolleraOrigin` redan har knutit till `Host` (eller till den publika
adressen) innan rutten nås. Dessutom krävs https — eller `localhost`, som
webbläsare också godtar. Det senare är vad proven kör på: Chrome vägrar
WebAuthn på en IP-adress ("This is an invalid domain"), så e2e-provet går mot
`http://localhost:<port>` i stället för mot `127.0.0.1`.

## Frågan till telefonen

Loggar man in någon annanstans skickas en fråga till de enheter som har ting
installerat. Flödet:

1. `POST /api/autentisering/godkannande/begar` med e-postadressen. Finns inget
   konto eller ingen registrerad enhet svarar servern `{ finns: false }` och
   inget mer — vägen erbjuds helt enkelt inte.
2. Servern skapar frågan och skickar webbpush till varje enhet. Når den ingen
   enhet räknas det också som att vägen inte går.
3. Webbläsaren som frågade visar fyra siffror och frågar servern om svaret
   varannan sekund.
4. Telefonen får en avisering med var ifrån, vilken webbläsare, när och samma
   fyra siffror. Man godkänner eller nekar.
5. Vid godkännande får den väntande webbläsaren en session och en ihågkommen
   enhet, precis som på de andra vägarna.

**Två skilda hemligheter.** Frågan har både ett `id` (256 slumpade bitar) och
ett `fraga` (ett UUID). Bara `id` löser ut sessionen, och det hålls bara av
webbläsaren som frågade. Telefonen får `fraga`, och det är det som går genom
pushtjänsten. Ett läckt pushmeddelande kan alltså aldrig i sig ge någon en
session: den som har `fraga` kan bara *svara* på frågan, och det kräver att
man redan är inloggad som rätt person. Provet kontrollerar uttryckligen att
`id` inte finns någonstans i pushmeddelandets byten.

**Kontrollkoden.** Fyra siffror som visas både där man loggar in och i frågan
på telefonen. Samma tanke som Microsofts sifferjämförelse: den som godkänner
ska kunna se om det är hen själv eller någon annan. Tillsammans med plats,
webbläsare och tidpunkt är det underlaget för att svara.

**Två minuter.** Frågan upphör att gälla efter 120 sekunder, och statusen blir
`utgangen`. Ett nekande sätter `nekad`, vilket är slutgiltigt — ett senare
godkännande av samma fråga ändrar ingenting. Besvarade och utgångna frågor
ligger kvar ytterligare två minuter så att webbläsaren hinner hämta svaret,
sedan försvinner de. Ett godkännande går bara att hämta en gång.

**Webbpush utan bibliotek.** `server/webbpush.mjs` gör VAPID (RFC 8292, ES256
med `dsaEncoding: 'ieee-p1363'`) och nyttolastkryptering (RFC 8291,
`aes128gcm`) med nodes `createECDH`, `hkdfSync` och `createCipheriv`.
Serverns nyckelpar skapas en gång och ligger i `data/vapid.json` med
rättigheterna 0600; den publika delen är det enda som lämnar servern.

Krypteringen är provad mot **RFC 8291 §5:s eget exempel** och ger exakt samma
meddelande, byte för byte (`tests/auth-api/krypto.test.mjs`). Det är det
närmaste ett bevis man kommer utan att skicka ett riktigt meddelande genom
Googles eller Mozillas pushtjänst. `tests/auth-api/godkannande.test.mjs` reser
dessutom en egen pushmottagare på maskinen, tar emot meddelandet och låser upp
det med sin egen nyckel, med en avkodning skriven åt andra hållet.

**Tjänstearbetaren.** `web/service-worker.js` fick en `push`- och en
`notificationclick`-hanterare. Cachenamnet är orört. Att **neka** går direkt
från aviseringen, eftersom ett nekande alltid är ofarligt. Att **godkänna**
kräver att man öppnar säkerhetssidan och ser var ifrån frågan kom — ingen ska
kunna råka släppa in någon annan med ett tryck.

## Kod med sms

Mekanismen är färdig: sexsiffrig kod, fem minuters livslängd, en gångs
användning, fem felaktiga försök bränner koden, och samma `kontrolleraRate`
som resten. Koden står aldrig i svaret.

**ting skickar inga sms själv.** `server/sms.mjs` är det utbytbara lagret
mellan ting och en tjänst: en funktion som tar ett nummer och en text. Den
postar en JSON med mottagare, avsändare och text, och fältnamnen går att byta.
Inställningarna läses ur samma fil som mejlinställningarna
(`~/.config/ting/mejl.env`) eller ur miljön:

| Variabel | Vad |
| --- | --- |
| `TING_SMS_URL` | adressen att posta till. **Saknas den är vägen avstängd.** |
| `TING_SMS_NYCKEL` | nyckeln, skickas som `Authorization: Bearer …` |
| `TING_SMS_FRAN` | avsändaren som visas i telefonen |
| `TING_SMS_FALT` | fältnamnen, t.ex. `to,from,message` |

Utan `TING_SMS_URL` svarar `/api/autentisering/status` med `vagar.sms: false`
och gränssnittet visar ingenting alls om sms — varken på inloggningssidan
eller på säkerhetssidan. Inget ser trasigt ut för den som inte har det.

**I proven används aldrig en riktig leverantör.** API-provet skickar in en
egen funktion; webbläsarprovet reser en egen HTTP-mottagare på maskinen och
pekar `TING_SMS_URL` dit. Ingenting ringer ut.

**Telefonnumret** är en personuppgift. Det ligger i `data/sms-nummer.json`
(0600, utanför git) och ingen annanstans. I gränssnittet visas bara `••• 1234`
— provet kontrollerar att hela numret inte finns någonstans i svaret från
`/api/autentisering/sakerhet` eller i sidans text. Det följer med i kontots
egen export, se nedan.

### Sms är den svagaste av de tre vägarna

Det ska stå rakt ut. **SIM-kapning** — att någon övertalar operatören att
flytta numret till ett nytt kort — och **vidarekopplade nummer** är verkliga
och använda angrepp, inte teoretiska. Ett sms går dessutom i klartext genom
operatörsnät som ting inte råder över, och den som har tillgång till en olåst
telefon ser koden på låsskärmen. En passkey går inte att fiska efter på det
sättet, och frågan till telefonen kräver att man redan är inloggad i ting på
enheten.

Gränssnittet säger det också, kort: "Reservvägen. Ett sms kan fångas upp av
den som tar över numret, så använd hellre en passkey eller frågan till
telefonen."

**Vad som skulle behövas för att slå på det.** En sms-tjänst med ett
HTTP-API och en nyckel. I Europa är [46elks](https://46elks.se) (svenskt,
GDPR-vänligt, någon tiondels krona per sms) det som passar ting bäst; Twilio
och MessageBird fungerar lika bra tekniskt men är större och ligger delvis
utanför EU. Det kostar pengar och innebär ett nytt avtal om personuppgifter,
så **det är Hugos beslut** — koden står redo och rör ingenting förrän
`TING_SMS_URL` sätts.

## Spärrarna

`docs/utveckling/sakerhet-granskning.md` rättning 1 lade om `klientIp` i
`server/auth.mjs` så att `X-Forwarded-For` bara läses när anropet kommer från
den egna maskinen, och då från sista ledet. Den funktionen är orörd, och alla
nya vägar använder den.

| Väg | Spärr |
| --- | --- |
| `passkey/start`, `passkey/logga-in` | `kontrolleraRate(ip, 'passkey')`; misslyckad verifiering räknas. Delar IP-hinken (30 per 15 min) med lösenordsvägen och har en egen på 8 per 15 min. |
| `godkannande/begar` | `kontrolleraRate(ip, epost)` + `räknaMisslyckande`, alltså 8 per adress och 15 min från en IP, plus **högst fem frågor per IP och timme** och högst tre obesvarade frågor per konto samtidigt. |
| `sms/nummer` | `kontrolleraRate` plus **tre sms per IP och timme och tre per konto och timme** — ingen ska kunna använda ting för att skicka sms i mängd. |
| `sms/begar` | samma som ovan, plus `räknaMisslyckande` per adress. |
| `sms/bekrafta`, `sms/logga-in` | `kontrolleraRate`, `räknaMisslyckande` vid fel kod, och fem felaktiga försök bränner koden. |
| alla skrivvägar | `kontrolleraOrigin` som förut. |

Taket per timme på push och sms följer samma tanke som taket på tre
inloggningslänkar: det som kostar pengar eller stör någon annan ska inte gå
att göra i ett kör.

`godkannande/status` räknas inte, eftersom webbläsaren frågar varannan sekund
medan den väntar. Hemligheten är 256 bitar och går inte att gissa, och ett
okänt id ger `okand` utan att någon hink rörs — annars skulle vem som helst
kunna stänga ute en IP-adress genom att fråga på måfå.

## Gränssnittet

**Inloggningssidan.** Passkey-knappen ligger överst, före e-postfältet,
eftersom den varken behöver adress eller lösenord — så gör Google och Apple
också. Den visas när webbläsaren kan hantera passkeys **och** adressen är en
där de alls går: https, eller `localhost`. På en IP-adress visas den inte
alls, eftersom webbläsaren ändå skulle vägra. Sms däremot erbjuds även där,
eftersom den vägen inte ställer några krav på adressen. Frågan till
telefonen och sms ligger under lösenordet och visas bara när servern säger att
de går. Att vänta på godkännande och att skriva sms-koden är egna vyer i
samma kort, med fokus flyttat till rubriken.

*Villkorlig ifyllnad* (`mediation: 'conditional'`, passkeyn som förslag i
e-postfältet) är medvetet **inte** påslaget. Det skulle logga in av sig självt
så fort fältet får fokus, och då kan man inte längre prova lösenordsvägen i
samma webbläsare. Det är ett rimligt nästa steg, men det kräver att e2e-provet
läggs om.

**Säkerhetssidan**, `/sakerhet.html`, ny sida, nådd från Säkerhet i
kontomenyn. Där finns passkeys (lägg till, byt namn, ta bort, med när den
lades till och senast användes), enheter som kan godkänna en inloggning,
sms-numret och en obesvarad fråga överst när det finns en. Sidan hämtar om sig
var tionde sekund medan den är synlig, eftersom frågan bara gäller i två
minuter, och tjänstearbetaren säger till när man trycker på aviseringen medan
sidan redan är öppen.

Allt är gjort med temats variabler, så ljust och mörkt läge följer med, och
provat ner till 390 px bredd.

## Kontots egen export

`/api/export` tar medvetet aldrig med konton eller autentiseringsuppgifter —
det står i `server/export.mjs` sedan tidigare, och det ska stå kvar.
Telefonnumret hör alltså inte hemma där. I stället finns
`GET /api/autentisering/sakerhet/export`, en knapp på säkerhetssidan, som ger
en fil med kontots egna inloggningsuppgifter: passkeyarnas namn och tider,
enheterna och telefonnumret i klartext (det är ju ens eget). Aldrig någon
privat nyckel och aldrig något lösenord.

## Vad som provats

**Mot API:et** (`node --test`, 784/784 gröna, 44 nya):

- `tests/auth-api/passkey.test.mjs` (12) — registrering, listning, inloggning,
  `senast` som fylls i, RS256, engångs-challenge, fel origin, fel rpId, ingen
  användarnärvaro, förfalskad signatur, räknare som står still, främmande
  `userHandle`, att bara ägaren byter namn eller tar bort, att vägen inte alls
  erbjuds på en IP-adress, att säkerhetssidan ligger bakom inloggningen,
  främmande `Origin`, och att ingenting hemligt hamnar i filen.
- `tests/auth-api/godkannande.test.mjs` (7) — hela flödet med riktig
  kryptering och en egen pushmottagare, VAPID-huvudet, att `id` inte går via
  pushen, nekande som spärrar, att ingen annan kan läsa eller svara, okänd
  hemlighet, borttagning.
- `tests/auth-api/sms.test.mjs` (6) — vägen avstängd utan leverantör, hela
  flödet med maskerat nummer, fem fel koder, utgången kod, taket per timme,
  och att frågan till telefonen upphör att gälla.
- `tests/auth-api/krypto.test.mjs` (14) — CBOR-läsaren mot elaka kodningar,
  COSE-nycklarna, `authenticatorData`, pushkrypteringen mot RFC 8291 §5, och
  texterna som visas i frågan.
- `tests/auth-api/oforandrad.test.mjs` (5) — den gamla inloggningen.

**I webbläsaren** (`npm run e2e:auth`, 37/37 gröna, 15 förut): passkey-knappen
syns, säkerhetssidan nås från kontomenyn, en passkey registreras med ett
riktigt `navigator.credentials.create()` mot en virtuell autentiserare
(CDP `WebAuthn.enable` + `WebAuthn.addVirtualAuthenticator`, ctap2, intern
transport, resident key, användaren verifierad), passkeyn loggar in utan
lösenord, `senast använd` fylls i, en enhet registreras med en riktig
P-256-nyckel ur webbläsarens egen WebCrypto, frågan går ut och telefonen ser
plats, webbläsare, tid och samma fyra siffror, godkännandet släpper in den
andra fliken, ett nekande spärrar, sms skickas till rätt nummer, fel kod
godtas inte, numret visas bara maskerat, koden loggar in, passkeyn går att ta
bort, och inga oväntade sidfel.

Också kört: `npm run e2e:start` 32/32, `npm run e2e:drive` 101/101,
`npm run e2e:kontakter` 58/58 och `npm run e2e:teman` 875/875 — alla loggar
in på den vanliga vägen, och temaprovet går dessutom igenom varje sida med
den ändrade kontomenyn.

**Bara provat mot API:et, inte i webbläsare:**

- **RS256.** Chromes virtuella autentiserare gör bara ES256, så RSA-vägen är
  provad med en egen autentiserare i Node. Verifieringskoden är densamma.
- **Riktig webbpush genom en riktig pushtjänst.** Det kräver ett
  Google-/Mozilla-konto och en tjänst som nås utifrån. Krypteringen stämmer
  med RFC-exemplet och leveransen är provad mot en egen mottagare, men
  ingenting har gått genom `fcm.googleapis.com` eller `updates.push.services.mozilla.com`.
- **En riktig sms-tjänst.** Ingen är inställd och ingenting har ringt ut.
- **En riktig telefon.** Allt är provat i Chrome på Linux, ingenting på iOS
  eller Android. Aviseringar i webbappar på iOS kräver att ting är tillagd på
  hemskärmen; det är inte provat.

## Kvar att göra

- Prova på en riktig telefon, med en riktig pushtjänst, innan vägen annonseras
  för användarna.
- Besluta om sms alls ska slås på, och i så fall med vilken leverantör.
- Villkorlig ifyllnad av passkeys, om e2e-provet läggs om.
- `web/nytt/nytt.json` är orörd. Posterna ligger i
  `docs/utveckling/poster-inlogg.json` och ska föras in vid sammanslagningen.
- Cachenamnet i `web/service-worker.js` är orört och höjs vid
  sammanslagningen.
