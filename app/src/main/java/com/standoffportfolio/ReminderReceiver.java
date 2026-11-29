package com.standoffportfolio;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

public class ReminderReceiver extends BroadcastReceiver {
    private static final String PREFS = "skin_portfolio_reminders";
    private static final String CHANNEL = "price_updates";
    private static final int REQUEST_CODE = 1701;

    public static void schedule(Context context, int days) {
        if (days < 1) {
            cancel(context);
            return;
        }
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putInt("days", days).apply();
        AlarmManager alarm = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarm == null) return;
        PendingIntent pending = pendingIntent(context);
        long when = System.currentTimeMillis() + days * 24L * 60L * 60L * 1000L;
        alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when, pending);
    }

    public static void cancel(Context context) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putInt("days", 0).apply();
        AlarmManager alarm = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarm != null) alarm.cancel(pendingIntent(context));
    }

    private static PendingIntent pendingIntent(Context context) {
        Intent intent = new Intent(context, ReminderReceiver.class);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(context, REQUEST_CODE, intent, flags);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        int days = prefs.getInt("days", 0);
        if (days < 1) return;

        if (Intent.ACTION_BOOT_COMPLETED.equals(intent != null ? intent.getAction() : null)) {
            schedule(context, days);
            return;
        }

        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null) {
            try {
            if (Build.VERSION.SDK_INT >= 26) {
                NotificationChannel channel = new NotificationChannel(CHANNEL, "Обновление цен", NotificationManager.IMPORTANCE_DEFAULT);
                channel.setDescription("Напоминания о ручном обновлении цен предметов");
                manager.createNotificationChannel(channel);
            }
            Intent open = new Intent(context, MainActivity.class);
            open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
            PendingIntent content = PendingIntent.getActivity(context, 1702, open, flags);
            Notification.Builder builder = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(context, CHANNEL)
                : new Notification.Builder(context);
            Notification notification = builder
                .setSmallIcon(R.drawable.ic_notification)
                .setContentTitle("Skin Portfolio")
                .setContentText("Пора обновить цены предметов в своей коллекции")
                .setContentIntent(content)
                .setAutoCancel(true)
                .build();
            manager.notify(1703, notification);
            } catch (SecurityException ignored) {
                // Notification permission may be revoked after scheduling.
                // Keep the reminder alive; the user can re-enable notifications later.
            }
        }
        schedule(context, days);
    }
}