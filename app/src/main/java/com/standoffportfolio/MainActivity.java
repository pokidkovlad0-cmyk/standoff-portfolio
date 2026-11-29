package com.standoffportfolio;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.content.ContentValues;
import android.net.Uri;
import android.provider.MediaStore;
import android.widget.Toast;
import java.io.OutputStream;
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
                    pendingReminderDays = 0;
                    ReminderReceiver.cancel(MainActivity.this);
                    return;
                }
                if (days != 1 && days != 3 && days != 7 && days != 14 && days != 30) {
                    Toast.makeText(MainActivity.this, "Недопустимый интервал напоминания.", Toast.LENGTH_LONG).show();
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
        public void saveCard(String dataUrl) {
            if (Build.VERSION.SDK_INT < 29) {
                runOnUiThread(() -> Toast.makeText(MainActivity.this, "Сохранение карточки доступно на Android 10 и новее.", Toast.LENGTH_LONG).show());
                return;
            }
            Uri pendingUri = null;
            try {
                final String prefix = "data:image/png;base64,";
                if (dataUrl == null || !dataUrl.startsWith(prefix)) {
                    throw new IllegalArgumentException("Invalid PNG data URL");
                }
                String encoded = dataUrl.substring(prefix.length());
                if (encoded.isEmpty() || encoded.length() > 6 * 1024 * 1024) {
                    throw new IllegalArgumentException("PNG payload size is invalid");
                }
                byte[] bytes = android.util.Base64.decode(encoded, android.util.Base64.DEFAULT);
                byte[] pngSignature = new byte[] {(byte) 137, 80, 78, 71, 13, 10, 26, 10};
                if (bytes.length < pngSignature.length) {
                    throw new IllegalArgumentException("PNG payload is too short");
                }
                for (int i = 0; i < pngSignature.length; i++) {
                    if (bytes[i] != pngSignature[i]) throw new IllegalArgumentException("Invalid PNG signature");
                }

                ContentValues values = new ContentValues();
                values.put(MediaStore.Images.Media.DISPLAY_NAME, "SkinPortfolio-" + System.currentTimeMillis() + ".png");
                values.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
                values.put(MediaStore.Images.Media.RELATIVE_PATH, "Pictures/Skin Portfolio");
                values.put(MediaStore.Images.Media.IS_PENDING, 1);
                pendingUri = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
                if (pendingUri == null) throw new IllegalStateException("MediaStore insert failed");
                try (OutputStream output = getContentResolver().openOutputStream(pendingUri)) {
                    if (output == null) throw new IllegalStateException("Output stream unavailable");
                    output.write(bytes);
                    output.flush();
                }
                values.clear();
                values.put(MediaStore.Images.Media.IS_PENDING, 0);
                if (getContentResolver().update(pendingUri, values, null, null) <= 0) {
                    throw new IllegalStateException("Could not publish saved image");
                }
                pendingUri = null;
                runOnUiThread(() -> Toast.makeText(MainActivity.this, "Карточка сохранена в Галерею → Pictures/Skin Portfolio", Toast.LENGTH_LONG).show());
            } catch (Exception error) {
                if (pendingUri != null) {
                    try {
                        getContentResolver().delete(pendingUri, null, null);
                    } catch (Exception ignored) {
                        // Best-effort cleanup of an incomplete MediaStore entry.
                    }
                }
                runOnUiThread(() -> Toast.makeText(MainActivity.this, "Не удалось сохранить карточку.", Toast.LENGTH_LONG).show());
            }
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
                Toast.makeText(this, "Разрешение получено. Напоминание включено.", Toast.LENGTH_LONG).show();
            } else if (pendingReminderDays > 0) {
                Toast.makeText(this, "Уведомления запрещены. Разреши их в настройках Android, чтобы получать напоминания.", Toast.LENGTH_LONG).show();
            }
            pendingReminderDays = 0;
        }
    }
}