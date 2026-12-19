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
import android.view.KeyEvent;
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
    private static final String HOST = "ting.nattviken.com";
    private static final int FILVALJARE = 1001;
    private static final int BEHORIGHETER = 1002;

    private WebView web;
    private ValueCallback<Uri[]> filCallback;
    private PermissionRequest väntandeBehörighet;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        web = new WebView(this);
        setContentView(web, new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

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
                String host = uri.getHost();
                if ("mailto".equals(scheme) || "tel".equals(scheme)) {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    return true;
                }
                if (host != null && (host.equals(HOST) || host.endsWith(".nattviken.com"))) {
                    return false;
                }
                startActivity(new Intent(Intent.ACTION_VIEW, uri));
                return true;
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest begäran) {
                String host = begäran.getOrigin().getHost();
                if (host == null || !(host.equals(HOST) || host.endsWith(".nattviken.com"))) {
                    begäran.deny();
                    return;
                }
                runOnUiThread(() -> {
                    if (harBehörighet()) {
                        begäran.grant(begäran.getResources());
                    } else {
                        väntandeBehörighet = begäran;
                        begärBehörighet();
                    }
                });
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

        web.loadUrl(START_URL);
    }

    private boolean harBehörighet() {
        if (Build.VERSION.SDK_INT < 23) return true;
        return checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
                && checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
    }

    private void begärBehörighet() {
        if (Build.VERSION.SDK_INT >= 23) {
            requestPermissions(new String[]{
                    Manifest.permission.CAMERA,
                    Manifest.permission.RECORD_AUDIO,
            }, BEHORIGHETER);
        }
    }

    @Override
    public void onRequestPermissionsResult(int kod, String[] behörigheter, int[] resultat) {
        super.onRequestPermissionsResult(kod, behörigheter, resultat);
        if (kod != BEHORIGHETER || väntandeBehörighet == null) return;
        boolean alla = true;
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
        filCallback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultat, data));
        filCallback = null;
    }

    @Override
    public boolean onKeyDown(int kod, KeyEvent händelse) {
        if (kod == KeyEvent.KEYCODE_BACK && web != null && web.canGoBack()) {
            web.goBack();
            return true;
        }
        return super.onKeyDown(kod, händelse);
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
