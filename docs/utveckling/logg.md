# Utvecklingslogg

Turordningen är Drive, Skrivaren, Kalkylark, Presentationer, Rita, Mail, Meet, Kalender, Uppgifter, Projekt, Kontakter, startsidan/skalet/inloggningen. Ta tre per varv och börja om efter skalet. Uppdatera även [idélistan](ideer.md).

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
