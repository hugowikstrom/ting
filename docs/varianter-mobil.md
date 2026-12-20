# ting på mobilen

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
