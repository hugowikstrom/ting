# ting på mobilen

## Installera webbappen (PWA)

Öppna ting från en server som kör mobilgrenen över HTTPS och logga in.
Normaladressen är `https://ting.nattviken.com/` efter driftsättning.

- I Chrome på Android öppnar du menyn ⋮ och väljer **Lägg till på startskärmen**
  och **Installera**.
- I Safari på iPhone väljer du **Dela**, **Lägg till på hemskärmen** och
  **Lägg till**. Aktivera **Öppna som webbapp** om det valet visas.

Starta ting från ikonen. Webbappen har ett eget fönster. Grundfärgen i
manifestet är ljus. Den öppna sidans temafärg följer palettvalet och
systemets ljusa eller mörka läge där webbläsaren stöder det.

Efter första besöket kan tjänstearbetaren visa **Ingen anslutning** när
en sida inte går att hämta. **Försök igen** öppnar samma adress.
Dokument och API-svar kräver nätanslutning.

## Mobilvy

Upp till 640 px visar bottenraden Drive, Mail, Kalender och Uppgifter.
**Mer** öppnar alla appar. Svep verktygsraderna i sidled för fler val.
Kalendern öppnar Agenda på telefonen. En länk med ett uttryckligt vyval
har företräde. För kontroll i Chrome kör du `npm run e2e:responsiv`.

## Android

Bygg från repots rot med JDK 17 eller 21, Android SDK Platform 35 och
Build Tools 35.0.0. Första gången behövs nätåtkomst om Gradle 8.14.3
och Android-pluginen 8.13.0 saknas i den lokala cachen.

```sh
export ANDROID_HOME="$HOME/Android/Sdk"
native/android/gradlew -p native/android :app:assembleDebug
mkdir -p var/android
cp native/android/app/build/outputs/apk/debug/app-debug.apk var/android/ting-debug.apk
"$ANDROID_HOME/build-tools/35.0.0/apksigner" verify --verbose var/android/ting-debug.apk
```

Installera felsökningsversionen på en ansluten testenhet med Android 7.0
eller senare och godkänd USB-felsökning.

```sh
"$ANDROID_HOME/platform-tools/adb" install -r var/android/ting-debug.apk
```

Appen visar den webbversion som körs på den valda servern. Standardadressen är
`https://ting.nattviken.com/`. För att prova den här grenens gränssnitt
behöver en server med betrodd HTTPS visa just den grenen.

Bakåt går genom sidhistoriken. När den är slut kan du stänga appen
eller välja **Byt server**. Valet sparas lokalt. Spara pågående arbete
innan du byter server. Välj bara en betrodd HTTPS-adress, eftersom
Androids tillstånd för kamera och mikrofon gäller hela appen.
Även felsidan har **Byt server** och **Försök igen**.

Kontrollera på en telefon att filväljaren fungerar i Drive, att Meet klarar
både nekade och beviljade tillstånd samt att felsidan visas vid ett
anslutningsfel. Prova även Bakåt som gest och med knapp.

## Verifiering 20 december 2026, varv 9

### Bygg och kör på en separat testemulator

Bygg från repots rot. Provat på Linux med OpenJDK 21, API 35,
Build Tools 35.0.0 och lokalt cachade Gradle-beroenden. Den första
byggkontrollen använde en ren Git-export. Slutkontrollen använde samma
källor som i trädet, inklusive det nya instrumenteringsprovet. Både
app och prov byggdes med clean, 63 utförda steg. APK:n verifierades
med apksigner, signaturschema v2. APK:erna är lokala byggresultat.

```sh
export ANDROID_HOME="$HOME/Android/Sdk"
native/android/gradlew -p native/android clean :app:assembleDebug :app:assembleDebugAndroidTest
apk=native/android/app/build/outputs/apk
"$ANDROID_HOME/build-tools/35.0.0/apksigner" verify --verbose "$apk/debug/app-debug.apk"
```

Använd en ny SDK-emulator med Android 10 eller senare, emulerad kamera
och mikrofon. Välj dess serienummer från adb devices. Följande kommandon
beviljar appens tillstånd på just testenheten. De är avsedda för ett
isolerat prov utan personliga uppgifter eller befintligt serverval.

```sh
export PATH="$ANDROID_HOME/platform-tools:$PATH"
adb devices
export ANDROID_SERIAL=emulator-5576  # ersätt med testemulatorns serienummer
adb install -r -g "$apk/debug/app-debug.apk"
adb install -r "$apk/androidTest/debug/app-debug-androidTest.apk"
adb shell input keyevent 82
adb shell am instrument -w com.nattviken.ting.test/com.nattviken.ting.Webbprov
```

Godkänt resultat kräver texten ”Felsida, kamera, mikrofon och fil godkända”
och resultatkod −1. Webbprov väljer tillfälligt en stängd lokal port
(9999) och kontrollerar appens inbyggda felsida. En testsida i samma
WebView ber sedan om ljud och bild. Provet ersätter Androids valdialog
med ett bestämt filval och kontrollerar att JavaScript kan läsa åäö ur
en fil via en content-adress. Det omfattar inte en överföring till Drive.

### Utfall på Android

Provet byggdes men kunde inte köras. En ny Android 35-emulator
(x86_64, Google Play, emulator 37.2.13) saknade KVM och körde med
`-accel off`. ADB fick kontakt, men systemets watchdog avbröt
system_server vid två uppstarter på drygt 40 minuter. Ett försök
till adb install innan uppstarten var klar avbröts i Androids
StorageManagerService. Inget godkänt resultat för native-felsidan,
filvalet eller mediespåren. Kör först på en KVM-accelererad emulator
och kontrollera att `adb shell getprop sys.boot_completed` ger 1.

### Webbläsare

- Chrome på Linux, egen profil i Xvfb och egen testserver på loopback.
  Inga installationsfel enligt Chrome. Installation via DevTools PWA.install
  gav namnet **ting – kontoret** i startfilen och en installerad
  512-ikon med noll avvikande pixlar mot webbikonen. PWA.launch öppnade
  först en flik. Efter explicit val av eget fönster i Chrome rapporterade
  appen standalone och temafärgen #fffefa.
- `npm run e2e:responsiv` verifierade även kortnamnet **ting**, avkodade
  ikoner på 192 och 512 px, temafärgerna #fffefa och #1c2b2d vid lägesbyte,
  avbrott och återgång till Drive via Försök igen vid 390 px.
- Chrome med 390 px mot demot laddade upp en textfil med åäö och emoji
  till Drive och fick både ljud- och videospår från simulerade enheter.

### Kvar på fysisk telefon

Installera PWA från Androids Chrome-meny och kontrollera namn, maskning,
färg och start från hemskärmen. Upprepa på iPhone i Safari. Prova
Android-appen mot grenens HTTPS-server med betrott certifikat. Välj
och avbryt en fil, välj flera filer och kontrollera innehållet efter
hämtning i Drive. Neka och bevilja kamera och mikrofon var för sig,
genomför ett Meet-samtal med ljud åt båda håll, byt kamera och kontrollera
att inspelningen upphör när du lämnar mötet. Prova även flygplansläge,
återanslutning, serverbyte och bakåtgest. Den här kontrollen behövs
före överlämning som telefonverifierad version.
