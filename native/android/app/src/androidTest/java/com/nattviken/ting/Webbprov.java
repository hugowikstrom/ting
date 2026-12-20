package com.nattviken.ting;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.view.MotionEvent;
import android.view.ViewGroup;
import android.webkit.WebView;
import android.widget.TextView;

import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

/** Körs bara på en separat testemulator med kamera och mikrofon. */
public class Webbprov extends Instrumentation {
    private static final String ADRESS = "https://127.0.0.1:9999/";
    private WebView web;

    @Override public void onCreate(Bundle argument) {
        super.onCreate(argument);
        start();
    }

    private String läs(String uttryck) throws Exception {
        CompletableFuture<String> svar = new CompletableFuture<>();
        runOnMainSync(() -> web.evaluateJavascript(uttryck, svar::complete));
        return svar.get(90, TimeUnit.SECONDS);
    }

    private String invänta(String uttryck) throws Exception {
        for (int i = 0; i < 120; i++) {
            String värde = läs(uttryck);
            if (!"null".equals(värde)) return värde;
            Thread.sleep(1000);
        }
        throw new AssertionError("Inget svar från " + uttryck);
    }

    private void provaFil(ContentResolver lagring) throws Exception {
        ContentValues info = new ContentValues();
        info.put(MediaStore.Downloads.DISPLAY_NAME, "ting-prov.txt");
        info.put(MediaStore.Downloads.MIME_TYPE, "text/plain");
        Uri fil = lagring.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, info);
        // Ersätt bara systemets valdialog. WebView måste själv läsa den valda filen.
        ActivityMonitor väljare = new ActivityMonitor() {
            @Override public ActivityResult onStartActivity(Intent intent) {
                return new ActivityResult(Activity.RESULT_OK, new Intent().setData(fil));
            }
        };
        addMonitor(väljare);
        try {
            try (var ut = lagring.openOutputStream(fil)) {
                ut.write("åäö".getBytes(java.nio.charset.StandardCharsets.UTF_8));
            }
            runOnMainSync(() -> {
                long tid = SystemClock.uptimeMillis();
                for (int typ : new int[]{MotionEvent.ACTION_DOWN, MotionEvent.ACTION_UP}) {
                    MotionEvent tryck = MotionEvent.obtain(tid, SystemClock.uptimeMillis(), typ, 40, 40, 0);
                    web.dispatchTouchEvent(tryck);
                    tryck.recycle();
                }
            });
            if (!"\"åäö\"".equals(invänta("window.fil"))) throw new AssertionError("Fel filinnehåll");
        } finally {
            removeMonitor(väljare);
            lagring.delete(fil, null, null);
        }
    }

    private void prova(Context miljö) throws Exception {
        Activity app = startActivitySync(new Intent(miljö, MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        ViewGroup rot = app.findViewById(android.R.id.content);
        web = (WebView) rot.getChildAt(0);
        ViewGroup fel = (ViewGroup) rot.getChildAt(1);
        for (int i = 0; i < 120 && !fel.isShown(); i++) Thread.sleep(1000);
        if (!fel.isShown() || !((TextView) fel.getChildAt(0)).getText().toString().contains("Kan inte nå 127.0.0.1")) {
            throw new AssertionError("Felsidan saknas");
        }
        android.util.Log.i("TingProv", "Felsida klar");
        String sida = """
            <meta name="viewport" content="width=device-width">
            <input type=file style="position:fixed;inset:0;width:100%;height:100%"
              onchange="this.files[0].text().then(text => window.fil = text)">
            <script>
            navigator.mediaDevices.getUserMedia({video:true, audio:true}).then(ström => {
              window.media = ström.getTracks().map(spår => spår.kind).sort().join(',')
              ström.getTracks().forEach(spår => spår.stop())
            }).catch(fel => window.media = fel.name)
            </script>
            """;
        runOnMainSync(() -> web.loadDataWithBaseURL(ADRESS, sida, "text/html", "UTF-8", null));
        String media = invänta("window.media");
        if (!"\"audio,video\"".equals(media)) throw new AssertionError("Mediespår " + media);
        android.util.Log.i("TingProv", "Kamera och mikrofon klara");
        provaFil(miljö.getContentResolver());
    }

    @Override public void onStart() {
        Bundle resultat = new Bundle();
        try {
            Context miljö = getTargetContext();
            SharedPreferences val = miljö.getSharedPreferences("MainActivity", Context.MODE_PRIVATE);
            if (Build.VERSION.SDK_INT < 29 || !Build.MODEL.contains("sdk") || val.contains("server")) {
                throw new IllegalStateException("Använd en ny SDK-emulator med Android 10 eller senare.");
            }
            val.edit().putString("server", ADRESS).commit();
            try {
                prova(miljö);
            } finally {
                val.edit().remove("server").commit();
            }
            resultat.putString("prov", "Felsida, kamera, mikrofon och fil godkända");
            finish(Activity.RESULT_OK, resultat);
        } catch (Throwable fel) {
            resultat.putString("fel", android.util.Log.getStackTraceString(fel));
            finish(Activity.RESULT_CANCELED, resultat);
        }
    }
}
