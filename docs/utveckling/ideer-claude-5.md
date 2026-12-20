# Idéer för Presentationer, Rita, AI-panelen och kommentarerna

Skrivet efter en genomgång av ting mot LibreOffice Impress och Draw,
PowerPoint, Google Slides, Keynote, Figma, Excalidraw, draw.io samt
kommentarerna i Google Dokument och Word. Inget är kopierat därifrån —
listan säger vad ting saknar och vad ting borde göra i stället, på sitt
eget sätt.

Ordnat efter nytta: det som gör störst skillnad för den som faktiskt
använder ting står först i varje avsnitt. Det som redan är byggt i det
här varvet står under "Gjort nu" längst ned.

---

## Presentationer

### 1. Bildmaster och egna mallar

Det tyngsta som saknas. I Impress, PowerPoint, Slides och Keynote ligger
typsnitt, färger, logotyp, sidfot och bildnummer i en master som alla
bilder ärver. I ting sätts varje textruta för sig. En presentation på
åttio bilder blir ett hantverk, och att byta utseende i efterhand går
inte alls.

Förslag: en `master` i presentationens JSON med ett fåtal
platshållarrutor (rubrik, brödtext, sidfot, bildnummer) och ett tema med
typsnitt och färgpalett. En ny bild får platshållarna; skriver man i dem
blir det vanliga element som behåller sin koppling till platsen, så ett
senare byte av master flyttar och formaterar om dem. Platshållare som
aldrig fylls i visas inte vid uppspelning. pptx har redan begreppet
(`slideLayout`, `slideMaster`), så det ger också en bättre fil ut.

Varför det är stort: det är skillnaden mellan att kunna göra en bild och
att kunna göra en presentation.

### 2. Animationer inom en bild

Punkt för punkt, och enkla in- och utgångar för enskilda objekt. Alla
fyra jämförda program har det, och det är den vanligaste anledningen att
folk går tillbaka till PowerPoint. ting har bildövergångar men ingenting
inom bilden.

Förslag: en lista `animationer` per bild med `{ elementId, effekt,
ordning, start: 'klick' | 'med föregående' | 'efter föregående',
fördröjning }` och fyra effekter — tona in, glid in, väx fram, försvinn.
Spelas upp i visningsläget; i redigeraren visas bara ordningsnumret i
ett hörn av objektet. `p:timing` i pptx kan skrivas för de enklaste
fallen. Håll antalet effekter litet: det är inte där värdet ligger.

### 3. Fler bildlayouter och ett rutnät att lägga ut mot

Layoutväljaren har få lägen. Impress och Slides har ett tiotal:
jämförelse i två spalter, bild med bildtext, citat, avsnittsrubrik,
tomt. Lägg till dem som färdiga placeringar, och ge duken ett rutnät
precis som Rita nu har fått, med samma fäste.

### 4. Läs in odp

ting läser pptx men inte odp. Den som kommer från LibreOffice Impress —
alltså den europeiska vägen in — måste först spara om i Microsofts
format. Det är en märklig lucka i ett europeiskt kontor. odp är zip med
`content.xml`; läsaren kan dela struktur med pptx-läsaren och behöver
bara en egen tolkning av `draw:frame`, `draw:text-box` och `style:style`.
Skriv odp ut också, så är cirkeln sluten.

### 5. Riktig PDF-export

Dagens väg är webbläsarens utskriftsruta, vilket fungerar men ger olika
resultat i olika webbläsare och kräver att användaren vet att "Spara som
PDF" finns där. En egen PDF-skrivare — samma slag av liten, egen modul
som pptx-skrivaren — skulle ge en förutsägbar fil och göra det möjligt
att bädda in talaranteckningar som riktiga PDF-anteckningar.

### 6. Fäst mot objektens kanter i hela markeringen

Stödlinjerna fäster mot ett objekt i taget. Figma fäster mot markeringens
yttre ruta och visar avstånden mellan objekten som mått. Det senare —
måtten — är det som faktiskt gör utläggningen snabbare.

### 7. Talarvyn på en riktig andra skärm

Presentatörsvyn är ett popup-fönster som användaren själv måste dra till
rätt skärm. `Presentation API` (`navigator.presentation`) och
`window.getScreenDetails()` finns i Chrome och Edge och skulle göra det
till ett klick. Faller tillbaka på dagens fönster när API:et saknas.

### 8. Bild av en bild, in i ett dokument

Att kunna kopiera en bild från Presentationer och klistra in den i
Skrivaren som en bild, med en levande koppling tillbaka. Samma sak för en
ritning. Det är den funktion som binder ihop en kontorssvit och som
ingen av de fria sviterna gör bra.

---

## Rita

### 1. Kopplingslinjer som sitter fast i formens kant

Det enskilt viktigaste. I draw.io och Figma fäster linjen i en punkt på
formens kant, följer med när formen flyttas, väljer kortaste vägen och
går runt andra former. I ting dras kopplingen mellan två former men
pekar på mittpunkterna och går rakt igenom det som ligger emellan.

Förslag: `kopplingar` får `{ från: { id, sida: 'auto' | 'norr' | … },
till: { … }, stil: 'rak' | 'vinklad' | 'kurva' }`. Vinklad routning med
ett enkelt rutnätsbaserat hinderundvikande räcker långt; renderingen görs
redan i `ritaKopplingar`. Pilspets i ena eller båda ändarna och en
etikett mitt på linjen hör till samma funktion.

### 2. Egna former och en sökbar palett

Formpaletten är nu komplett men fast. draw.io har sökbara bibliotek
(flödesschema, UML, nätverk, kontorsplan) och låter en spara en markering
som en egen form. Ett sökfält i paletten och ett bibliotek "Mina former"
per arbetsyta skulle göra Rita användbart för återkommande arbete.

### 3. Oändlig rityta

Rita har en sida i A-format. Figma, Excalidraw och draw.io har en duk som
växer åt alla håll, med panorering och zoom som grundläge. För
flödesscheman och tankekartor är den fasta sidan det som stoppar folk
först. Ett läge "oändlig duk" per ritning, där sidstorleken bara används
vid export, skulle vara en stor men avgränsad ändring.

### 4. Textetiketter på kopplingar och fri text utan ruta

Ett flödesschema behöver "ja" och "nej" på pilarna. Nu måste man lägga en
egen textruta ovanpå och flytta den för hand.

### 5. Pennan borde kunna jämnas ut och bli en form

Excalidraw har en pennstil som jämnar ut darrningar. Ett ännu nyttigare
steg är att känna igen att ett ritat streck är en rektangel, en cirkel
eller en pil och erbjuda att byta ut det mot formen — särskilt på
pekskärm.

### 6. Mall för nya ritningar

Flödesschema, tankekarta, organisationsschema, kontorsplan. Samma sak som
Presentationer har för bilder.

---

## AI-panelen

### 1. Arbeta i det öppna dokumentet, inte bara skapa nytt

Panelen kan bara skapa något nytt. Det folk faktiskt vill är "sammanfatta
de här anteckningarna", "gör en bild av det här stycket", "föreslå en
rubrik". Det kräver att panelen får skicka med en markering eller ett
utsnitt — och att det syns tydligt i panelen exakt vad som skickas, med
ett val att inte skicka något. Det senare är inte en detalj: det är
skillnaden mellan ett verktyg man litar på och ett man stänger av.

Panelen skickar i dag bara den text användaren skrivit, ingenting ur
dokumentet. Det är rätt grundläge och bör vara kvar som grundläge.

### 2. Visa vad som ska skapas innan det skapas

I dag skapas objektet direkt och appen navigerar dit. Ett mellansteg som
visar "det här blir ett kalkylark med tre blad" med knapparna Skapa och
Ändra frågan skulle göra misstagen billiga. Går att bygga utan att ändra
servern: resultatet finns redan i svaret.

### 3. Fortsätt samtalet

Historiken minns frågor, men varje fråga står för sig. Ett enkelt "ändra
det du nyss gjorde" — en följdfråga som får med föregående resultat —
täcker en stor del av det som fattas.

### 4. Säg hur lång tid det kan ta, och kunna avbryta

Ett långt anrop ser ut som att ingenting händer. Panelen stänger redan av
avbrutna anrop snyggt; en synlig Avbryt-knapp och en antydan om väntetid
behövs.

---

## Kommentarer

### 1. Kommentarer i Skrivaren, Kalkylark och Projekt borde få samma trådar

Trådar, omnämnanden och märket finns nu i Presentationer och Rita. Samma
delade modul används av Skrivaren, Kalkylark och Projekt, men de appernas
filer låg utanför det här varvet. Det är ren vinst att dra vidare: samma
kod, bara att koppla in.

### 2. Notiser

Google Dokument och Word mejlar den som nämns. ting har egen e-post. Ett
dygnsbrev — "tre kommentarer nämner dig" — med länk rakt till tråden
skulle göra omnämnandena värda något. Utan notiser måste man själv gå in
och titta.

### 3. Förslagsläge

Word har spårade ändringar, Google Dokument har förslag. Det är det
största som skiljer en kommentarsfunktion från ett samarbetsverktyg: att
kunna föreslå en ändring i texten som någon annan godkänner eller
förkastar. Stort men avgränsat: ett förslag är en kommentar med ett
textutsnitt och en ersättning.

### 4. Markera vad kommentaren gäller

En kommentar i Presentationer kan hänga på en bild, men inte på ett
objekt eller ett textstycke. I Google Dokument markeras texten
kommentaren gäller, och klickar man i kommentaren hoppar man dit. Målet
finns redan i datamodellen (`mal`); det som saknas är att sätta det från
en markering och att hoppa dit.

### 5. Vem får läsa och lösa

I dag ser alla inloggade alla kommentarer och alla får lösa dem. Det är
en följd av att hela arbetsytan är gemensam, vilket är en öppen fråga hos
ägaren. När den frågan är avgjord bör kommentarerna följa samma regel, och
det bör framgå i panelen vem som kan läsa en tråd.

---

## Gjort nu

Bygget i det här varvet tog de övre idéerna som rymdes:

- Rita: formbibliotek med sex nya former, rutnät med fäste, SVG-export.
- Presentationer: utskrift med 1, 2, 4 eller 6 bilder per sida och
  talaranteckningar; klocka med paus, nollställning och måltid i
  presentatörsvyn.
- Kommentarer: trådar, omnämnanden med namnförslag, filter och ett märke
  med antalet öppna kommentarer som nämner en själv.
- AI-panelen: valbart mål och en historik över de tio senaste frågorna.
