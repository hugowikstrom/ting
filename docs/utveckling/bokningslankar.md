# Bokningslänkar, arbetsgrupper och flera resurser

Arbetet gjordes i ett eget arbetsträd, `/home/hugo/ting-boka` på grenen
`bokning`, aldrig mot `/home/hugo/ting` eller `data/`. Demokopian kördes på
port 8303 med en egen datakatalog.

Uppdraget var Hugos: *"i kalendern man skall kunna ha bokningslänkar som
bokar i kalendern"*, senare utökat med arbetsgrupper och med att en länk ska
kunna gälla flera personer samtidigt. Ordningen hölls: enpersonsbokningen
först och grön, sedan arbetsgrupperna, sedan flera resurser.

## Vad som byggdes

**En bokningssida man äger.** I Kalender finns knappen *Bokningslänkar*. Där
skapar man en bokningstyp med namn, beskrivning, längd (15/30/45/60 minuter
eller egen), plats, kalender och ett valfritt Meet-rum per bokning. Varje typ
får en oguessbar token och därmed en länk, `/boka/<token>`. Flera typer per
person, och var och en går att stänga av utan att tas bort — en avstängd typ
ligger kvar med sina bokningar men svarar 410 på den publika vägen.

**Tillgänglighet.** Öppettider per veckodag, med två fönster per dag i
gränssnittet (förmiddag och eftermiddag med lunch emellan); servern tar emot
fler. Dessutom framförhållning i timmar, horisont i dagar, paus mellan möten
och ett valfritt tak per dag. Tider där ägaren redan har något i kalendern
erbjuds aldrig: en person räknas som upptagen av en händelse hon själv lagt
in eller är deltagare i, och en heldagshändelse stänger hela dygnet.

**Den publika sidan.** `web/boka.html` med `web/boka/app.js` och
`web/boka/boka.css`. Den som öppnar länken behöver inget konto, ser lediga
tider i **sin egen tidszon** (med ett zonval om man sitter någon annanstans
än där man är skriven), väljer en tid, skriver namn, e-post och ett
meddelande, och får en bekräftelse. Dagarna grupperas efter besökarens dygn,
inte ägarens: en kvällstid i Stockholm hamnar under rätt dag för den som
sitter i New York.

**Avboka och boka om.** Bekräftelsen byter adress till
`/boka/bokning/<id>#<nyckel>`. Nyckeln ligger i fragmentet, som webbläsaren
aldrig skickar till servern; sidan läser den och skickar den i kroppen på
varje anrop. Ombokningen räknar bort den egna bokningen, så att tiden man
står på och tiderna intill den går att välja igen.

**ics till båda parter.** `bokningsfil()` i `server/kalender.mjs` bygger
vidare på den befintliga `genereraICS` och lägger till `ORGANIZER`,
`ATTENDEE`, `METHOD` och `SEQUENCE`. Besökaren får filen som en nedladdning
från bekräftelsen (ingen e-post finns på den vägen än); ägaren har mötet i
kalendern och kan hämta samma fil ur bokningslistan. En avbokning ger
`METHOD:CANCEL` med `STATUS:CANCELLED` och en högre `SEQUENCE`, så att den
tar bort rätt post i Outlook eller Google Kalender.

**Arbetsgrupper.** Egen knapp i Kalender. En grupp har ägare, namn och
medlemmar. Ägaren bjuder in och plockar bort; **medlemmen svarar själv**.
Två saker hålls isär, som i Google Kalender och Outlook:

- `insyn: 'upptagen'` — gruppen ser att tiden är tagen, ingenting annat.
  Det är standard.
- `insyn: 'detaljer'` — gruppen ser titel, plats och deltagare. Aldrig
  beskrivningen.

Bara medlemmen själv kan höja sin egen insyn, och ägaren har ingen gräddfil.
Gruppens kalender visas som en dag i taget med en kolumn per medlem, likt
veckovyn i Outlook: tonade rutor för upptagen tid, titel bara där medlemmen
valt att dela den.

**Flera resurser.** En bokningstyp bär en **lista** av resurser från första
raden kod, inte en ensam ägare som byggts om i efterhand. Ägaren står alltid
först och är alltid obligatorisk. Lediga tider är **snittet** av allas
ledighet: varje obligatorisk resurs måste vara ledig, och varje resurs egen
bokningsprofil (öppettider, framförhållning, paus) räknas med — den strängaste
framförhållningen och den längsta pausen vinner. En resurs kan vara **valfri**,
och då fungerar de valfria som en pool: tiden erbjuds om någon av dem är
ledig, och bokningen läggs på den första lediga. Mötet blir **en** händelse
med alla resurser som deltagare, så det syns hos alla och försvinner hos alla
när det avbokas.

## Varför arbetsgrupper blev ett eget begrepp

`anvandare.grupper` finns redan, men är domängrupper (`theoffice`) som delas
ut när en adress på en känd domän har bekräftats. Fynd 6 i
[säkerhetsgranskningen](sakerhet-granskning.md) handlar om just att det
fältet bara får ändras av admin: en vanlig medlem kunde tidigare lägga till
sig själv. Att låta en gruppägare skriva i det hade öppnat samma hål igen,
och domängrupperna har varken ägare, medlemsförteckning eller insynsval.
Kontakternas `grupp` och `etiketter` är rena etiketter utan medlemskap.
Arbetsgrupper är därför egna objekt bredvid de befintliga — inte ett andra
system för samma sak, utan ett begrepp för något annat: vem som delar
kalender med vem. `server/kontor.mjs` är **inte** rörd, varken gruppdelen
eller något annat.

## Den publika ytan: hur den är säkrad

Bokningssidan nås utan inloggning. Det är, vid sidan av Drives
delningslänkar, den enda delen av ting som gör det.

**Ursprungsskyddet är inte rört, och inget hål är gjort.**
`kontrolleraOrigin` i `server/origin.mjs` anropas en gång i
`server/ting.mjs` före all routing och kräver att en skrivning kommer från
ting:s egen adress. Nyckeln till att bokningsvägen fungerar **trots** det är
att sidan är ting:s egen sida: besökaren är utanför ting i betydelsen *utan
konto*, men webbläsaren står på `https://<ting>/boka/<token>`, så dess
`fetch` bär `Origin: https://<ting>` och släpps igenom av den vanliga
regeln. Ett formulär på en främmande sajt kan fortfarande inte boka. Ett prov
skickar `Origin: https://angriparen.example` och kräver 403.

Rutterna ligger i `server/ting.mjs` **före** autentiseringen, i ett eget
block på fjorton rader, eftersom `ärPublikSida` i `server/auth.mjs` inte fick
röras. Blocket svarar 404 för okända `/api/boka/`-vägar i stället för att
falla vidare.

**Sidan visar bara ledig tid.** Allt som lämnar servern går genom `publikTyp`
och `publikBokning` i `server/bokning.mjs`. Tidssvaret är exakt
`{ tidszon, langd, dagar: [{ datum, tider: [{ tid, instans }] }] }` —
inga upptagna tider, inga titlar, inga deltagare, inga id:n och ingen orsak.
`tests/bokning-api/lacker-inte.test.mjs` faller om något av det läcker; att
det provet verkligen fångar en läcka kontrollerades genom att tillfälligt
lägga `agare` i `publikTyp` (provet föll) och ta bort det igen (grönt).

**Nyckeln är en hemlighet.** 256 bitar från `randomBytes`, lagrad bara som
sha256 och jämförd med `timingSafeEqual` efter längdkontroll. Den går i
kroppen, aldrig i en adress, eftersom proxyn loggar adressrader (fynd 6 i
granskningen). Den skrivs aldrig till någon logg. Fel nyckel ger 404, inte
403, så att en gissare inte får veta att bokningen finns.

**Hastighetsgräns**, samma tänk som `kontrolleraRate` i `server/auth.mjs`: en
hink per nyckel i ett glidande fönster. Tolv bokningsförsök per IP per tio
minuter, sextio per bokningstyp per timme, fyrtio nyckelanrop per IP per tio
minuter, 240 tidsfrågor per IP och 900 per bokningstyp per tio minuter.
`X-Forwarded-For` läses bara när anropet kommer från den egna maskinen, och
då används det sista ledet — exakt som i `auth.mjs` efter fynd 1.

**Kapplöpningen.** Kontrollen av ledig tid och skrivningen ligger i samma
`serialisera`-kö, och kön heter `'bokning'` för **alla** bokningstyper. Det är
avsiktligt grovt: två länkar kan dela en resurs, och då måste också de
serialiseras mot varandra. Två prov med två samtidiga anrop: samma tid på
samma länk, och samma tid på två olika länkar som delar ägaren som resurs.
Båda ger 201 och 409, och exakt en händelse i kalendern.

**Behörigheten att lägga någon som resurs.** Två villkor, båda satta av
personen själv: medlemskapets `bokningsbar` i en arbetsgrupp som båda är
medlemmar i, och den egna bokningsprofilens `bokningsbar`. Att känna till ett
person-id räcker inte, och inte heller att ha bjudit in någon. Provet
*"ingen kan läggas som resurs utan att själv ha gått med på det"* går igenom
fyra steg som alla ska ge 403 innan det femte lyckas, och kontrollerar att
samtycket går att ta tillbaka.

**Personuppgifter.** Namn, e-postadress och meddelande från den som bokar
visas bara för kalenderns ägare, i bokningslistan. Den enes nyckel öppnar
inte den andres bokning.

## Fel som hittades under arbetet

**Ett avstängt 410 cachades av webbläsaren.** Statuskoderna 404 och 410 är
heuristiskt cachningsbara enligt HTTP, och `svara()` sätter ingen
`Cache-Control` för JSON. En besökare som öppnat en avstängd länk fortsatte
därför se "avstängd" efter att ägaren slagit på den igen — upptäckt av
webbläsarprovet, som fick 410 på `/api/boka/<token>` och samtidigt 200 på
`/tider`. Rättat med `Cache-Control: no-store` på hela den publika vägen, och
`cache: 'no-store'` på klientens anrop.

**Kryssrutorna i dialogerna sträcktes ut över hela bredden** av `.faltrad
input { width: 100% }`. Rättat med en egen regel för bokningslistorna.

**De två nya knapparna sprängde verktygsraden** i temana *cartoon* och
*8-bit* vid 1280 px — `e2e:kalender` fångade sidspillet. Knapparna flyttades
till en egen sektion i sidopanelen på breda skärmar, med samma
`placeraBokningsverktyg`-mönster som filverktygen i `app.js` redan använder,
och står kvar i verktygsraden när panelen är dold.

## Vad Calendly, Cal.com och Microsoft Bookings har som ting saknar

- **E-post.** Allt det viktigaste: bekräftelse, påminnelse före mötet, besked
  till ägaren om en ny bokning, och besked till båda vid avbokning. ting har
  en SMTP-väg i `server/smtp.mjs` men bokningen använder den inte. Besökaren
  får i stället sin länk och sin ics-fil på bekräftelsesidan. Det här är den
  största skillnaden och det första som bör byggas.
- **Betalning.** Calendly och Cal.com tar betalt vid bokning via Stripe eller
  PayPal. Inget sådant i ting, och det kräver ett externt beroende.
- **Egna frågor i formuläret.** Alla tre låter ägaren lägga till frågor
  (telefonnummer, ärende, kryssrutor) som följer med till kalenderhändelsen.
  ting har ett fritextfält.
- **Rundgång och fördelning.** Cal.com och Calendly fördelar bokningar mellan
  medarbetare i tur och ordning eller efter belastning. tings valfria resurs
  tar alltid den första lediga i listan.
- **Kalendrar utanför ting.** Alla tre läser ledig tid från Google, Outlook
  och iCloud. ting ser bara sin egen kalender, så ett möte i en annan
  kalender syns inte som upptaget.
- **Undantag och enstaka dagar.** Calendly har "date overrides": en enskild
  dag med andra tider eller helt stängd. ting har bara veckoschemat;
  helgdagar och semester måste läggas in som heldagshändelser.
- **Gruppbokning och webbinarier.** Flera deltagare på samma tid med ett tak,
  och återkommande tillfällen. ting ger en tid åt en person.
- **Inbäddning.** Calendly och Cal.com går att bädda in på en egen webbplats
  med en liten skripttagg. tings sida är en egen adress.
- **Påminnelse-SMS, uppföljning efteråt och mötesköer** finns hos Calendly,
  inte i ting.
- **Microsoft Bookings** har dessutom personal- och tjänstebegrepp med
  öppettider per tjänst och per medarbetare, och en kundlista. ting har
  bokningstyper och bokningsprofiler, vilket täcker det enklare fallet.

## Verifiering

- `node --test 'tests/**/*.test.mjs'`: **773/773**, varav 25 nya i
  `tests/bokning/` och `tests/bokning-api/`. Utgångsläget på grenen var
  747/747.
- `npm run e2e:bokning`: **48/48**, grönt i tre körningar i rad. Skriptet går hela vägen i riktiga
  webbläsarkontexter: ägaren skapar bokningstypen i Kalender, en **egen
  kontext utan kaka** öppnar den publika länken (och kontrolleras först vara
  utloggad genom att `/kalender` skickar den till inloggningen), bokar en
  tid, mötet kontrolleras i ägarens kalender, bokningen bokas om och avbokas,
  fel nyckel avvisas, en avstängd länk nekas, och sidan mäts i mörkt läge vid
  390 px och i ljust vid 1280 px. Därefter arbetsgrupperna: inbjudan, eget
  svar, upptagen-tid utan titel, titeln efter medlemmens eget val, och en
  bokningslänk med två resurser där en upptagen tid hos den ena stänger
  tiden för båda. Skriptet ligger i `package.json` som `e2e:bokning` och i
  `kontroll`-kedjan efter `e2e:kalender`.
- `npm run e2e:kalender`: **103/103**. `npm run e2e:responsiv`: **459/459**.
  `npm run e2e:teman`: **875/875**. Alla tre oförändrade mot utgångsläget.
- Manuellt i Chrome mot demokopian på 8303: bokningstypens redigerare med två
  tidsfönster per dag, listan med kopierbar länk, den publika sidan i
  skrivbordsbredd, bokning med bekräftelse och ics, arbetsgruppsdialogen med
  egen bokningsprofil, och gruppens dagvy med en kolumn per medlem.
- Servern har inte checkats in under `var/` eller `dist/`, och
  `web/service-worker.js` är orörd.

## Kvar att göra

- E-post vid bokning, ombokning och avbokning, och en påminnelse före mötet.
- Undantag för enskilda dagar i öppettiderna.
- Fler än två tidsfönster per veckodag i gränssnittet (servern klarar fler).
- Gruppvyn visar en dag i taget; en hel vecka bredvid varandra vore bättre.
- Bokningstypens tidszon antas vara arbetsytans egen. Kalendern lagrar
  händelser i lokal tid utan zon, så en bokningstyp med en annan zon än
  serverns skulle jämföra tider fel. Fältet finns men bör låsas eller
  följas av att kalendern får riktiga tidszoner.
- Ledigheten läses om inne i kön vid bokning, men en händelse som skapas i
  Kalender i samma millisekund kan fortfarande hamna ovanpå en bokning.
  Samma avvägning som i andra kalenderprogram, men värd att nämna.
