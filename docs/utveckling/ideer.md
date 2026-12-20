# Prioriterat per app

P1 gäller fel och risk för dataförlust. P2 gäller förbättringar och nya funktioner.
Öppna förslag behöver kontrolleras mot aktuell version innan de byggs.

## Drive
- [x] P1 Skicka SVG som bilaga vid direktöppning och testa bildförhandsvisningen.
- [x] P1 Behåll målmappen under flerfilsuppladdning. Visa fel vid massborttagning och nekad ändring av delning.
- [x] P1 Rätta Ny, sena sökningar, kvarvarande markeringsrad, långa sökord och inaktuella delningslänkar.
- [x] P2 Markera alla i vyn med knapp eller Ctrl/Cmd+A i katalogen.
- [ ] P1 Kontrollera blandade ZIP-urval. Servern tar bara med binärfiler. Visa vilka objekt som utelämnas.
- [ ] P2 Låt bakåt och framåt navigera mellan mappar och sökningar.

## Skrivaren
- [x] P1 Prova två flikar, skydda osparat vid omladdning och rätta köade sparningar.
- [x] P1 Rätta sökning i dialog, träffar över formatgränser och ångring.
- [x] P2 Visa text kring träffen och välj om skiftläget ska matcha.
- [ ] P1 Prova nätavbrott följt av versionskonflikt och flera köade sparningar. Kontrollera även delade autosparningens lyssnare.
- [ ] P2 Ersätt enbart aktuell träff. Prova sidhuvud, sidfot, kommentarer och utskrift.

## Kalkylark
- [x] P1 Prova markering och ångring. Skydda utkast vid omladdning och rätta sparningskön.
- [x] P1 Rätta Enter, dollartecken, skyddade blad och förlorad Gör om vid tom ersättning. Räkna om en gång per transaktion.
- [x] P2 Matcha hel cell och skiftläge. Visa träffens celladress även på mobil.
- [ ] P1 Prova stor XLSX-import och samtidiga ändringar precis när en annan flik laddar om.
- [ ] P2 Sök i alla blad och visa bladnamn.

## Presentationer
- [x] P1 Fördröj svar på två sparningar, prova avbruten omladdning och hindra export av en äldre version vid sparfel.
- [x] P1 Bevara grupper och celltext, återställ titel vid ångra och skilj bildspelskommandon från redigering.
- [x] P2 Sök i bilder och talaranteckningar med klickbart utdrag.
- [ ] P1 Jämför grupper med ljud, beskurna bilder och tabeller före och efter PPTX-export och återimport. Kontrollera även gränsen 200 bilder.
- [ ] P2 Ersätt en träff eller alla med bevarad formatering. Lägg till hela ord och valbart skiftläge som i [ONLYOFFICE](https://helpcenter.onlyoffice.com/docs/userguides/presentation-editor/tools-and-settings/search).
- [ ] P2 Flytta eller kopiera flera bilder på en gång i sorteraren som i [LibreOffice Impress](https://help.libreoffice.org/latest/en-US/text/simpress/guide/arrange_slides.html).
- [ ] P3 Egen idé. Visa vilka bilder som saknar förklaring till ett diagram och låt talaren lägga en förklaring i anteckningarna.

## Rita
- [x] P1 Prova gruppering, ångra, dubbelklick, pekgester och omladdning. Bevara undergrupper och pennstreck.
- [x] P2 Jämn fördelning fanns redan. Vågrät fördelning provad. Nytt är Markera alla på sidan via Format och Ctrl/Cmd+A.
- [ ] P1 Jämför PNG-export med duken för Drive-bilder och grupper i olika skalor. Kontrollera avgruppering efter rotation med pekskärm.
- [ ] P2 Dra en markeringsram och flytta flera objekt med fingret. Se [markering i Draw](https://help.libreoffice.org/latest/en-US/text/shared/02/01140000.html?DbPAR=DRAW&System=WIN).
- [ ] P2 Låt användaren låsa och dölja lager som i [LibreOffice Draw](https://help.libreoffice.org/latest/en-US/text/sdraw/guide/layer_tipps.html) för att rita ovanpå en planritning.
- [ ] P3 Egen idé. Visa vilka objekt som blir för små för att läsa vid en vald utskriftsstorlek.

## Mail
- [x] P1 Skydda utkast vid stängning och omladdning. Prova köad ändring, öppning av utkast, bilaga utan text och sena nätfel.
- [x] P2 Kombinera Olästa och Med bilaga med sökord. Filtren avser tråden.
- [ ] P1 Redigera samma utkast i två flikar och erbjud Spara som nytt utkast vid konflikt. Prova även slängning från en äldre flik.
- [ ] P2 Sök på filnamn, filtyp och tidsintervall. [Gmail](https://support.google.com/mail/answer/6593?hl=en) har sökfilter för bilagor och [Outlook](https://support.microsoft.com/en-us/outlook/view-only-unread-messages-in-outlook) kan avgränsa en mapp till olästa brev. [Nextcloud Mail](https://docs.nextcloud.com/server/stable/user_manual/en/groupware/mail.html) ger sökning direkt vid brevlistan. Visa vilka brev i tråden som gav träff.
- [ ] P2 Låt användaren ångra sändning under en kort väntetid.
- [ ] P3 Egen idé. Visa om en bifogad Drive-fil ändrats sedan brevet påbörjades och låt skribenten välja version.

## Meet
- [x] P1 Håll isär anslutningar vid återanslutning och avsluta sena kameraflöden. Rensa chatten vid rumsbyte och visa reaktioner på mobil.
- [x] P2 Välj mikrofon och kamera före anslutning. Använd Ctrl/Cmd+D respektive Ctrl/Cmd+E i mötet som i [Google Meet](https://support.google.com/meet/answer/9298571?hl=en).
- [ ] P1 Följ upp sporadisk timeout på första fjärrbilden under belastning. Ingen timeout i slutkörningen. Prova väntrum med två olika konton, riktiga enheter, skärmdelning och nätbortfall under chatt med bilaga.
- [ ] P2 Lägg till tillfällig mikrofon medan en tangent hålls nere som i [Teams](https://support.microsoft.com/en-us/accessibility/teams/keyboard-shortcuts-for-microsoft-teams) och en genväg för handuppräckning som i [Nextcloud Talk](https://docs.nextcloud.com/server/stable/user_manual/en/talk/call.html).
- [ ] P3 Egen idé. Visa före anslutning vilka egna dokument som har osparade ändringar och kan behöva sparas före skärmdelning.

## Kalender
- [x] P1 Bevara seriestart, svar och mötesrum. Prova veckobyte vid sommartid, kort februari, skottår och tider över midnatt. Räkna även poster efter importgränsen.
- [x] P2 Duplicera ett tillfälle och välj eget intervall. Jämför [ONLYOFFICEs återkommande händelser](https://helpcenter.onlyoffice.com/workspace/userguides/calendar-module/events/calendar-add-recurring-event).
- [ ] P1 Varna före omladdning med osparade ändringar. Prova borttagning vid nätfel, pekdragning och tur och retur med ICS. Import förenklar serier till ett tillfälle.
- [ ] P2 Redigera eller avboka bara en förekomst, hela serien eller alla följande som i [Google Kalender](https://support.google.com/calendar/answer/37115?hl=en-UG).
- [ ] P2 Låt användaren granska dubbletter före import och hoppa över dem som i [Outlook](https://support.microsoft.com/en-us/outlook/delete-duplicate-calendar-items).
- [ ] P3 Egen idé. Förhandsvisa kommande tillfällen på helgdagar, vid korta månader och tidsomställningar innan serien sparas.

## Uppgifter
- [ ] P2 Utvärdera samlad flytt av markerade uppgifter.

## Projekt
- [ ] P2 Kontrollera filtrering på ansvarig och förfallodatum.

## Kontakter
- [ ] P2 Utvärdera dubblettkontroll vid import.

## Startsidan, skalet och inloggningen
- [x] P1 Behåll färgprovens färger i Svartvit.
- [ ] P1 Kartlägg hur inloggade konton delar filer och vilka behörigheter som är avsedda. Skilj på intern åtkomst och publika delningslänkar.
- [x] P1 Isolera fel per fillista, fånga skapandefel och hindra dubbla anrop. Förtydliga fel och fokus vid inloggning.
- [x] P2 Sök på filnamn i startsidans tre listor. Styr appväxlaren med tangentbord även på liten skärm och lokalt.
- [ ] P2 Visa senast öppnade filer med miniatyrer och mallar som i [LibreOffice Start Center](https://help.libreoffice.org/latest/en-US/text/shared/guide/startcenter.html). Ta med ritningar och ge möjlighet att fästa filer.
- [ ] P3 Egen idé. En samlad vy inför nästa möte med inbjudan, senast ändrade underlag och ett tydligt besked om vad som finns tillgängligt utan nät.
