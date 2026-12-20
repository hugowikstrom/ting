package com.nattviken.ting;

import android.Manifest;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.app.AlertDialog;
import android.view.View;
import android.view.Gravity;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.webkit.WebResourceError;
import android.webkit.WebResourceResponse;
import java.net.URI;
import java.util.ArrayList;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

/** En tunn native-wrapper runt tings installerade webbapp. */
public class MainActivity extends Activity {
    private static final String START_URL = "https://ting.nattviken.com/";
    private Uri server;
    private LinearLayout felsida;
    private static final int FILVALJARE = 1001;
    private static final int BEHORIGHETER = 1002;

    private WebView web;
    private ValueCallback<Uri[]> filCallback;
    private PermissionRequest väntandeBehörighet;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        server = Uri.parse(getPreferences(MODE_PRIVATE).getString("server", START_URL));
        web = new WebView(this);
        setContentView(web, new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        skapaFelsida();
        if (Build.VERSION.SDK_INT >= 35) {
            View innehåll = findViewById(android.R.id.content);
            innehåll.setOnApplyWindowInsetsListener((vy, kanter) -> {
                android.graphics.Insets mått = kanter.getInsets(android.view.WindowInsets.Type.systemBars()
                        | android.view.WindowInsets.Type.displayCutout() | android.view.WindowInsets.Type.ime());
                vy.setPadding(mått.left, mått.top, mått.right, mått.bottom);
                return android.view.WindowInsets.CONSUMED;
            });
        }
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::bakåt);
        }

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView vy, WebResourceRequest begäran) {
                Uri uri = begäran.getUrl();
                String scheme = uri.getScheme();
                if (!begäran.isForMainFrame() || egenServer(uri)) return false;
                if ("https".equals(scheme) || "http".equals(scheme)
                        || "mailto".equals(scheme) || "tel".equals(scheme)) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    } catch (ActivityNotFoundException fel) {
                        Toast.makeText(MainActivity.this, "Kan inte öppna länken", Toast.LENGTH_SHORT).show();
                    }
                }
                return true;
            }

            @Override
            public void onPageStarted(WebView vy, String url, android.graphics.Bitmap ikon) {
                felsida.setVisibility(View.GONE);
                vy.setVisibility(View.VISIBLE);
            }

            @Override
            public void onReceivedError(WebView vy, WebResourceRequest fråga, WebResourceError fel) {
                if (fråga.isForMainFrame()) visaFel();
            }

            @Override
            public void onReceivedHttpError(WebView vy, WebResourceRequest fråga, WebResourceResponse svar) {
                if (fråga.isForMainFrame() && svar.getStatusCode() >= 500) visaFel();
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest fråga) {
                if (!egenServer(fråga.getOrigin()) || väntandeBehörighet != null) {
                    fråga.deny();
                    return;
                }
                ArrayList<String> saknas = new ArrayList<>();
                for (String resurs : fråga.getResources()) {
                    String rättighet;
                    switch (resurs) {
                        case PermissionRequest.RESOURCE_AUDIO_CAPTURE:
                            rättighet = Manifest.permission.RECORD_AUDIO;
                            break;
                        case PermissionRequest.RESOURCE_VIDEO_CAPTURE:
                            rättighet = Manifest.permission.CAMERA;
                            break;
                        default:
                            fråga.deny();
                            return;
                    }
                    if (checkSelfPermission(rättighet) != PackageManager.PERMISSION_GRANTED) {
                        saknas.add(rättighet);
                    }
                }
                if (saknas.isEmpty()) fråga.grant(fråga.getResources());
                else {
                    väntandeBehörighet = fråga;
                    requestPermissions(saknas.toArray(new String[0]), BEHORIGHETER);
                }
            }

            @Override
            public void onPermissionRequestCanceled(PermissionRequest fråga) {
                if (väntandeBehörighet == fråga) väntandeBehörighet = null;
            }

            @Override
            public boolean onShowFileChooser(WebView vy, ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                if (filCallback != null) filCallback.onReceiveValue(null);
                filCallback = callback;
                try {
                    startActivityForResult(params.createIntent(), FILVALJARE);
                    return true;
                } catch (ActivityNotFoundException fel) {
                    filCallback = null;
                    return false;
                }
            }
        });

        web.setDownloadListener((url, userAgent, contentDisposition, mimeType, contentLength) -> {
            try {
                DownloadManager.Request begäran = new DownloadManager.Request(Uri.parse(url));
                begäran.addRequestHeader("Cookie", CookieManager.getInstance().getCookie(url));
                begäran.setNotificationVisibility(
                        DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                begäran.setDestinationInExternalPublicDir(
                        Environment.DIRECTORY_DOWNLOADS,
                        URLUtil.guessFileName(url, contentDisposition, mimeType));
                ((DownloadManager) getSystemService(DOWNLOAD_SERVICE)).enqueue(begäran);
            } catch (Exception fel) {
                Toast.makeText(this, "Kunde inte ladda ner filen", Toast.LENGTH_SHORT).show();
            }
        });

        web.loadUrl(server.toString());
    }

    private boolean egenServer(Uri adress) {
        return "https".equals(adress.getScheme()) && server.getHost().equalsIgnoreCase(adress.getHost())
                && port(server) == port(adress);
    }

    private static int port(Uri adress) {
        return adress.getPort() < 0 ? 443 : adress.getPort();
    }

    private void väljServer() {
        EditText adress = new EditText(this);
        adress.setSingleLine();
        adress.setInputType(android.text.InputType.TYPE_CLASS_TEXT | android.text.InputType.TYPE_TEXT_VARIATION_URI);
        adress.setText(server.toString());
        AlertDialog val = new AlertDialog.Builder(this).setTitle("Välj ting-server")
                .setMessage("Använd bara en betrodd server. Den kan få tillgång till kamera och mikrofon.")
                .setView(adress).setNegativeButton("Avbryt", null)
                .setPositiveButton("Öppna", null).show();
        val.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(vy -> {
            try {
                URI mål = URI.create(adress.getText().toString().trim());
                if (!"https".equals(mål.getScheme()) || mål.getHost() == null || mål.getUserInfo() != null
                        || mål.getQuery() != null || mål.getFragment() != null || mål.getPort() > 65535) {
                    throw new IllegalArgumentException();
                }
                getPreferences(MODE_PRIVATE).edit().putString("server", mål.toString()).apply();
                val.dismiss();
                recreate();
            } catch (IllegalArgumentException fel) {
                adress.setError("Ange en HTTPS-adress utan kontouppgifter, frågetecken eller fragment");
            }
        });
    }

    private void skapaFelsida() {
        felsida = new LinearLayout(this);
        felsida.setGravity(Gravity.CENTER);
        felsida.setOrientation(LinearLayout.VERTICAL);
        felsida.setVisibility(View.GONE);
        TextView text = new TextView(this);
        text.setGravity(Gravity.CENTER);
        text.setTextSize(18);
        text.setText("Kan inte nå " + server.getHost() + "\nKontrollera anslutningen och adressen.");
        felsida.addView(text);
        Button igen = new Button(this);
        igen.setText("Försök igen");
        igen.setOnClickListener(vy -> web.reload());
        felsida.addView(igen);
        Button välj = new Button(this);
        välj.setText("Byt server");
        välj.setOnClickListener(vy -> väljServer());
        felsida.addView(välj);
        addContentView(felsida, new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    private void visaFel() {
        web.setVisibility(View.GONE);
        felsida.setVisibility(View.VISIBLE);
    }

    @Override
    public void onRequestPermissionsResult(int kod, String[] behörigheter, int[] resultat) {
        super.onRequestPermissionsResult(kod, behörigheter, resultat);
        if (kod != BEHORIGHETER || väntandeBehörighet == null) return;
        boolean alla = resultat.length > 0;
        for (int värde : resultat) {
            if (värde != PackageManager.PERMISSION_GRANTED) alla = false;
        }
        if (alla) väntandeBehörighet.grant(väntandeBehörighet.getResources());
        else väntandeBehörighet.deny();
        väntandeBehörighet = null;
    }

    @Override
    protected void onActivityResult(int kod, int resultat, Intent data) {
        super.onActivityResult(kod, resultat, data);
        if (kod != FILVALJARE || filCallback == null) return;
        Uri[] filer = WebChromeClient.FileChooserParams.parseResult(resultat, data);
        if (resultat == RESULT_OK && data != null && data.getClipData() != null) {
            android.content.ClipData val = data.getClipData();
            filer = new Uri[val.getItemCount()];
            for (int i = 0; i < filer.length; i++) filer[i] = val.getItemAt(i).getUri();
        }
        if (filer != null) {
            for (Uri fil : filer) {
                if (fil == null || !"content".equals(fil.getScheme())) {
                    filer = null;
                    break;
                }
            }
        }
        filCallback.onReceiveValue(filer);
        filCallback = null;
    }

    @Override
    public void onBackPressed() {
        bakåt();
    }

    private void bakåt() {
        if (web.canGoBack()) {
            web.goBack();
            return;
        }
        new AlertDialog.Builder(this).setTitle("Lämna ting?")
                .setMessage(server.getHost())
                .setNegativeButton("Avbryt", null)
                .setNeutralButton("Byt server", (dialog, knapp) -> väljServer())
                .setPositiveButton("Stäng", (dialog, knapp) -> finish()).show();
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            web.loadUrl("about:blank");
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}
