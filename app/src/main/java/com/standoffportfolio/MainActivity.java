package com.standoffportfolio;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

public class MainActivity extends Activity {
    private static final int REQUEST_NOTIFICATIONS = 301;
    private WebView webView;
    private int pendingReminderDays = 0;

    public final class ReminderBridge {
        @JavascriptInterface
        public void scheduleReminder(int days) {
            runOnUiThread(() -> {
                if (days < 1) {
                    ReminderReceiver.cancel(MainActivity.this);
                    return;
                }
                if (Build.VERSION.SDK_INT >= 33 &&
                    checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                    pendingReminderDays = days;
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQUEST_NOTIFICATIONS);
                } else {
                    ReminderReceiver.schedule(MainActivity.this, days);
                }
            });
        }

        @JavascriptInterface
        public void cancelReminder() {
            runOnUiThread(() -> ReminderReceiver.cancel(MainActivity.this));
        }
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        webView = new WebView(this);
        webView.setBackgroundColor(android.graphics.Color.rgb(11, 10, 24));
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);

        webView.addJavascriptInterface(new ReminderBridge(), "AndroidBridge");
        webView.setWebViewClient(new WebViewClient());
        setContentView(webView);
        webView.loadUrl("file:///android_asset/index.html");
    }

    @Override
    public void onBackPressed() {
        if (webView == null) {
            super.onBackPressed();
            return;
        }
        webView.evaluateJavascript("(function(){var active=document.querySelector('.screen.active');if(active&&active.id!=='home'){go('home');return true;}return false;})()", value -> {
            if (!"true".equals(value)) {
                MainActivity.super.onBackPressed();
            }
        });
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQUEST_NOTIFICATIONS) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED && pendingReminderDays > 0) {
                ReminderReceiver.schedule(this, pendingReminderDays);
            }
            pendingReminderDays = 0;
        }
    }
}