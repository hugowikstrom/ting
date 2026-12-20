# Utvecklingslogg

Turordningen är Drive, Skrivaren, Kalkylark, Presentationer, Rita, Mail, Meet, Kalender, Uppgifter, Projekt, Kontakter, startsidan/skalet/inloggningen. Ta tre per varv och börja om efter skalet. Uppdatera även [idélistan](ideer.md).

## 2026-12-20 · Varv 2 · Presentationer, Rita och Mail

**Nästa varv börjar med Meet och Kalender.** Tredje platsen är Uppgifter enligt turordningen. Kontrollera först om parallellvarvet för Uppgifter, Projekt och Kontakter har införts och hoppa i så fall vidare till startsidan/skalet/inloggningen. Börja med fjärrvideo i Meet och återkommande kalenderhändelser över sommartidsbytet.

### Presentationer och Rita

- Ett fördröjt svar kunde få den egna liveaviseringen att ladda om sidan innan nästa ändring skickades. Båda apparna inväntar nu sparningskön, hämtar versionen vid sändning och varnar vid omladdning tills ändringarna är bekräftade. Det går att avbryta omladdning. Bekräftar man den kan osparad text gå förlorad.
- Gemensam autosparning behåller väntande ändring vid läsfel, undviker extra försök efter en nyare lyckad sparning och tar bort lyssnare vid stängning. Testerna visade först tre fel. Fördröjda svar provades både i demot och i båda apparnas e2e.
- Presentationer fick sökning via Visa och Ctrl/Cmd+F i text, grupper, tabeller och talaranteckningar. En träff per bild visas med utdrag. Ångra återställer titeln. Tabelltext sparas även med fokus kvar. Tangenter flyttar inte längre objekt bakom dialog eller bildspel och översikten hoppar inte en extra bild. Misslyckad sparning stoppar hämtning av föråldrad PPTX.
- Grupper förlorade objekt vid sparning. Rita tappade hela gruppen och Presentationer tappade bland annat undergrupper, media och objekt efter det femtionde. Servern bevarar nu undergrupper och små relativa mått. Avgruppering tar hänsyn till rotation i den delade modellen. Redan förlorat innehåll återskapas inte.
- Rita fick Markera alla på sidan via Format och Ctrl/Cmd+A. Jämn fördelning fanns redan. Pennstreck syns i grupper och sparas med högre precision. Vid fler än 2 000 punkter fördelas urvalet över hela strecket. Även fingerritning, mobilminiatyrer och ångring av titel och sista tillagda sidan rättades.

### Mail

- Olästa och Med bilaga kan kombineras med fritext. Sökfältet förstår även har:bilaga. Filtren avser tråden, så det olästa brevet och brevet med bilaga kan vara olika brev.
- Fortsätt utkast använder versionen efter läsmarkering. Stäng väntar på sparning, ändringar under sparning köas och upprepat Skriv behåller pågående brev. Utkast med bara bilaga sparas. Osparat ger varning vid omladdning. Oberoende granskning hittade även ett sent nätfel som ersatte nyare sökresultat, nu rättat och regressionstestat.

### Verifiering och gränser

Chrome mot demot på 8297, 390 och 1280 px, ljust och mörkt, alla tio teman för varje ny funktion (40 kombinationer per app). Övriga flöden i urval. Tomma lägen, långa namn, åäö och emoji, dubbelklick, ångra/gör om, tangentbord, bakåt, omladdning och två flikar ingick. Även nekad PPTX på 33 MiB, 60 000 ritpunkter och hämtning av en Drive-bilaga på 5 MB efter omladdning. Ett snabbt filterprov fick timeout en gång. Både en långsammare och en ny snabb körning gick igenom. Demot stoppades. Testobjekt kan finnas kvar i demokopian. Inga externa utskick.

Alla 18 webbläsarskript kördes med egna testservrar. Första omgången grön. Efter rättningen för sena nätfel fick Meet en timeout i väntan på första fjärrbilden i den parallella körningen. Två separata omprov gick igenom, 9/9 båda gångerna. Presentationer 53/53, Rita 37/37, Mail 23/23, teman 431/431 inklusive ofiltrerade färgprov i Svartvit. Sist npm test 294/294 inklusive båda tidigare Drive-felen, inget överhoppat. Lokala körloggar i var/design-kontroll/varv2/slut/. Skalcachen höjd till v11.

Alla menyval, filformat och kombinationer har inte provats. Kodgranskningen fokuserade på sparning, indata, gruppering, liveuppdatering och brevflöden. Servern kontrollerar inloggning och versioner. Fullständig kontroll mellan olika konton, samtidig ändring av samma utkast, PNG-export med Drive-bilder och PPTX-returprov återstår. Inloggningen är oförändrad.

Ordinarie Git-index är skrivskyddat även för git reset. Separat index i var/design-kontroll/varv2/index. Kontrollera git diff HEAD och oregistrerade filer före nästa varv om ordinarie status visar dubbla ändringar. Ingen push eller driftsättning.

### Poster till Nytt i ting

| Datum | Rubrik | Typ | App | Text |
| --- | --- | --- | --- | --- |
| 2026-12-20 | Hitta rätt bild | ny funktion | Presentationer | Välj Sök i presentationen under Visa. Du kan söka även i tabeller och talaranteckningar. Välj ett utdrag för att gå till bilden. |
| 2026-12-20 | Tryggare bildspel och nedladdning | rättning | Presentationer | Piltangenterna flyttar inte längre objekt bakom bildspelet. Om sparningen misslyckas stoppas nedladdningen så att du inte får en äldre fil. |
| 2026-12-20 | Markera hela sidan | ny funktion | Rita | Välj Markera alla på sidan under Format för att gruppera alla objekt på en gång. Det går också med Ctrl+A eller Cmd+A. |
| 2026-12-20 | Hela linjen följer med | rättning | Rita | Långa pennstreck behåller slutet och grupperade teckningar finns kvar när du öppnar dem igen. |
| 2026-12-20 | Spara flera ändringar i följd | rättning | Presentationer och Rita | När anslutningen är långsam väntar ting på den sista sparningen innan det står Sparat. Du kan avbryta en omladdning om något är osparat. |
| 2026-12-20 | Hitta brev med bilagor | ny funktion | Mail | Kryssa i Med bilaga eller Olästa. Du kan använda båda samtidigt och lägga till ett sökord. |
| 2026-12-20 | Stäng och fortsätt senare | rättning | Mail | När du stänger ett brev sparas också den senaste ändringen. Det fungerar även om du bara har lagt till en bilaga. |
| 2026-12-20 | Vad ger träff i Mail? | iakttagelse | Mail | Sökningen visar hela samtal. Ett brev kan vara oläst och ett annat innehålla bilagan. Det går ännu inte att söka på bilagans filnamn. |
| 2026-12-20 | Nästa steg för långa presentationer och ritningar | jämförelse | Presentationer, Rita och Mail | Precis som i Gmail och Outlook går det snabbt att hitta olästa brev. I jämförelsen med LibreOffice och ONLYOFFICE såg vi också nyttan av att kunna flytta flera bilder samtidigt, låsa ritlager och ersätta ord på många bilder. De möjligheterna saknas ännu i ting. |

## 2026-12-20 · Varv 1 · Drive, Skrivaren och Kalkylark

**Nästa varv börjar med Presentationer, Rita och Mail.** Prova först två köade sparningar med fördröjt svar i Presentationer. Jämför med kontrollen i scripts/e2e-dokument.mjs. Kontrollera även att ritningar och brevutkast överlever omladdning.

### Drive och skalet

- Nytt är Markera alla för aktuell vy, med knapp och Ctrl/Cmd+A när fokus finns i katalogen.
- Båda gamla Drive-testerna föll för att serverns lista över typer för direktvisning innehöll SVG. MIME-identifieringen var korrekt. Både enhets- och API-testet har behållits oförändrade. Direktöppning ger nu bilaga, även för delade filer. Chrome kan fortfarande visa SVG som bild i förhandsvisningen.
- Knappen Ny öppnade och stängde menyn i samma klick. En fördröjd sökning kunde ersätta den nyvalda vyn och en tom träfflista behålla markeringsraden. Långa sökord gav sidrullning på mobil. Alla fyra felen är rättade.
- En flerfilsuppladdning behåller nu ursprungsmappen även vid navigering. Misslyckad massborttagning ger besked. Delningsdialogen behåller bekräftad länk vid återöppning och visar fel när återkallning nekas.
- Svartvit filtrerade färgproven efter att rätt accent hade beräknats. Undantog proverna från gråskala, kontrollerade även föräldrarnas filter och höjde skalcachen till v10.

### Skrivaren

- Sök och ersätt visar träffen med omgivande text i dialogen och har valbart skiftläge. Webbläsarens textsökning kunde inte hitta text bakom den modala dialogen.
- Ersättning hittar ord över formatgränser och använder första tecknets format. Varje ersättningskommando ångras separat. Utan träff behålls Gör om.
- Osparade ändringar ger möjlighet att avbryta omladdning. Två täta sparningar använder nu senaste bekräftade version och varningen ligger kvar tills kön är klar. Oberoende granskning provade även 10 000 slumpfall av textbyte över formatgränser.

### Kalkylark

- Sökning kan matcha hel cell och skilja på stora och små bokstäver. Dialogen visar träffens adress även på mobil.
- Enter söker vidare. Ersättning behandlar dollartecken bokstavligt, respekterar bladskydd och bevarar Gör om vid noll träffar. Samlade ändringar räknar om en gång.
- Köade sparningar använder föregående svar och en äldre sparning kan inte kvittera nyare ändringar. Pågående cellutkast skyddas vid omladdning. Varningen låter användaren stanna kvar, den lagrar inte utkast efter en bekräftad omladdning.

### Verifiering och gränser

Chrome mot demokopian på 8297. De nya funktionerna provades vid 390 och 1280 px i ljust och mörkt läge i alla tio teman, 40 kombinationer per app. Övriga flöden provades i urval. Bland kantfallen ingick tomma vyer, långa namn, åäö och emoji, dubbelklick, tangentbord, två flikar, bakåt och omladdning. Drive provades med 5 MB text, ZIP, delningsändringar och papperskorg. Skrivaren provades med ångra/gör om och avvisad DOCX på 33 MiB, Kalkylark med 10 000 inklistrade värden. Demoprocessen stoppades. Testobjekt kan finnas kvar i demokopian.

Samtliga 18 e2e-skript i package.json kördes inklusive Projekt, Rita och WASM. Alla gick igenom. Drive 34/34, Skrivaren 47/47, Kalkylark 33/33 och teman 431/431. Därefter gick npm test igenom med 287/287 utan överhoppade tester. De automatiska skripten kör egna testservrar. Lokala körloggar finns i var/design-kontroll/varv1/.

Alla menyval och filformat har inte provats i varje kombination. Kodgranskningen fokuserade på redigering, sparning, vybyten, delning och serveranrop. Fullständig behörighetsgranskning och stor XLSX-import återstår. Inloggningsbeteendet och lagringsformaten är oförändrade.

Git-registret för arbetsträdet var skrivskyddat. Incheckningarna ligger på design-lyft. Vid kvarvarande skrivskydd kan ett gammalt ordinarie index visa dubbla ändringar. Kontrollera git diff HEAD och oregistrerade filer före nästa varv. Separat index för detta varv finns i var/design-kontroll/varv1/index. Ingen push eller driftsättning.
