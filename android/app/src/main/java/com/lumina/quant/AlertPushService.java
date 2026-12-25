package com.lumina.quant;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.IBinder;
import android.util.Log;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONObject;

public class AlertPushService extends Service {
    private static final String TAG = "LuminaAlertPush";
    public static final String PREFS_NAME = "lumina_push_prefs";
    public static final String KEY_SERVER_URL = "server_url";
    public static final String KEY_ENABLED = "enabled";
    public static final String KEY_LAST_EVENT_ID = "last_event_id";
    public static final String DEFAULT_SERVER_URL = "http://198.185.149.152:3001";

    public static final String CHANNEL_ALERT_HIGH = "lumina_alert_high";
    public static final String CHANNEL_DAEMON = "lumina_alert_daemon";
    private static final int FOREGROUND_NOTIFICATION_ID = 1001;

    public static volatile boolean isRunning = false;

    private final AtomicBoolean shouldRun = new AtomicBoolean(false);
    private Thread streamThread;
    private volatile HttpURLConnection activeConn;

    public static void ensureChannels(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        // 1. High-priority heads-up channel for price alerts
        if (nm.getNotificationChannel(CHANNEL_ALERT_HIGH) == null) {
            NotificationChannel alertChannel = new NotificationChannel(
                CHANNEL_ALERT_HIGH,
                "价格预警弹窗提醒",
                NotificationManager.IMPORTANCE_HIGH
            );
            alertChannel.setDescription("绿云服务器 24 小时盯盘触价时的实时声音与横幅弹窗提醒");
            alertChannel.enableVibration(true);
            alertChannel.setVibrationPattern(new long[] { 0, 260, 140, 260 });
            alertChannel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            Uri soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
            AudioAttributes audioAttrs = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build();
            alertChannel.setSound(soundUri, audioAttrs);
            nm.createNotificationChannel(alertChannel);
        }

        // 2. Silent minimal channel for persistent background listener
        if (nm.getNotificationChannel(CHANNEL_DAEMON) == null) {
            NotificationChannel daemonChannel = new NotificationChannel(
                CHANNEL_DAEMON,
                "实时预警守护服务",
                NotificationManager.IMPORTANCE_MIN
            );
            daemonChannel.setDescription("保持与绿云服务器的长连接，确保息屏或后台也能秒收行情预警");
            daemonChannel.setShowBadge(false);
            daemonChannel.setSound(null, null);
            daemonChannel.enableVibration(false);
            nm.createNotificationChannel(daemonChannel);
        }
    }

    public static void postAlertNotification(Context ctx, String title, String message, int notificationId) {
        ensureChannels(ctx);
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        Intent launchIntent = new Intent(ctx, MainActivity.class);
        launchIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pendingIntent = PendingIntent.getActivity(
            ctx,
            notificationId,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Notification notification = new NotificationCompat.Builder(ctx, CHANNEL_ALERT_HIGH)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title != null && !title.isEmpty() ? title : "Lumina Quant 价格预警")
            .setContentText(message != null ? message : "")
            .setStyle(new NotificationCompat.BigTextStyle().bigText(message != null ? message : ""))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setAutoCancel(true)
            .setContentIntent(pendingIntent)
            .build();

        nm.notify(notificationId, notification);
    }

    @Override
    public void onCreate() {
        super.onCreate();
        ensureChannels(this);
        startForegroundSafe();
    }

    private void startForegroundSafe() {
        Intent launchIntent = new Intent(this, MainActivity.class);
        launchIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pendingIntent = PendingIntent.getActivity(
            this,
            0,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Notification daemonNotif = new NotificationCompat.Builder(this, CHANNEL_DAEMON)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("Lumina Quant 实时预警守护中")
            .setContentText("已连接绿云 24h 行情预警流，到价自动弹窗提醒")
            .setPriority(NotificationCompat.PRIORITY_MIN)
            .setOngoing(true)
            .setSilent(true)
            .setContentIntent(pendingIntent)
            .build();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(
                FOREGROUND_NOTIFICATION_ID,
                daemonNotif,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING
            );
        } else {
            startForeground(FOREGROUND_NOTIFICATION_ID, daemonNotif);
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && intent.hasExtra(KEY_SERVER_URL)) {
            String url = intent.getStringExtra(KEY_SERVER_URL);
            if (url != null && !url.trim().isEmpty()) {
                getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                    .edit()
                    .putString(KEY_SERVER_URL, url.trim().replaceAll("/+$", ""))
                    .putBoolean(KEY_ENABLED, true)
                    .apply();
                // Force reconnect if server URL changed
                disconnectActive();
            }
        }

        if (shouldRun.compareAndSet(false, true)) {
            isRunning = true;
            streamThread = new Thread(this::runStreamLoop, "LuminaAlertSSE");
            streamThread.setDaemon(true);
            streamThread.start();
        }
        return START_STICKY;
    }

    private void disconnectActive() {
        HttpURLConnection conn = activeConn;
        if (conn != null) {
            try {
                conn.disconnect();
            } catch (Throwable ignored) {}
        }
    }

    private void runStreamLoop() {
        int backoffMs = 2000;
        while (shouldRun.get()) {
            HttpURLConnection conn = null;
            try {
                SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
                String baseUrl = prefs.getString(KEY_SERVER_URL, DEFAULT_SERVER_URL);
                if (baseUrl == null || baseUrl.trim().isEmpty()) {
                    baseUrl = DEFAULT_SERVER_URL;
                }
                baseUrl = baseUrl.trim().replaceAll("/+$", "");
                String lastId = prefs.getString(KEY_LAST_EVENT_ID, "");

                String streamUrl = baseUrl + "/api/alerts/stream";
                if (lastId != null && !lastId.isEmpty()) {
                    streamUrl += "?since=" + URLEncoder.encode(lastId, "UTF-8");
                }

                URL url = new URL(streamUrl);
                conn = (HttpURLConnection) url.openConnection();
                activeConn = conn;
                conn.setRequestMethod("GET");
                conn.setRequestProperty("Accept", "text/event-stream");
                conn.setRequestProperty("Cache-Control", "no-cache");
                conn.setConnectTimeout(10_000);
                conn.setReadTimeout(45_000); // Server pings every 25s
                conn.setDoInput(true);

                int code = conn.getResponseCode();
                if (code == 200) {
                    backoffMs = 2000;
                    try (
                        BufferedReader reader = new BufferedReader(
                            new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8)
                        )
                    ) {
                        String line;
                        StringBuilder dataBuf = new StringBuilder();
                        while (shouldRun.get() && (line = reader.readLine()) != null) {
                            if (line.startsWith("data:")) {
                                dataBuf.append(line.substring(5).trim());
                            } else if (line.isEmpty() && dataBuf.length() > 0) {
                                handleSsePayload(dataBuf.toString());
                                dataBuf.setLength(0);
                            }
                        }
                    }
                } else {
                    Log.w(TAG, "SSE HTTP status " + code);
                }
            } catch (Throwable err) {
                if (shouldRun.get()) {
                    Log.w(TAG, "SSE reconnect after error: " + err.getMessage());
                }
            } finally {
                if (conn != null) {
                    try {
                        conn.disconnect();
                    } catch (Throwable ignored) {}
                }
                activeConn = null;
            }

            if (!shouldRun.get()) break;
            try {
                Thread.sleep(backoffMs);
            } catch (InterruptedException ignored) {
                break;
            }
            backoffMs = Math.min(backoffMs * 2, 15_000);
        }
        isRunning = false;
    }

    private void handleSsePayload(String jsonStr) {
        try {
            JSONObject obj = new JSONObject(jsonStr);
            String id = obj.optString("id", "");
            String title = obj.optString("title", "Lumina Quant 价格预警");
            String message = obj.optString("message", "");

            if (!id.isEmpty()) {
                getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                    .edit()
                    .putString(KEY_LAST_EVENT_ID, id)
                    .apply();
            }

            int notifId = (int) (System.currentTimeMillis() & 0x7fffffff);
            postAlertNotification(this, title, message, notifId);
        } catch (Throwable err) {
            Log.w(TAG, "Failed to parse SSE event: " + err.getMessage());
        }
    }

    @Override
    public void onDestroy() {
        shouldRun.set(false);
        isRunning = false;
        disconnectActive();
        if (streamThread != null) {
            streamThread.interrupt();
        }
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
