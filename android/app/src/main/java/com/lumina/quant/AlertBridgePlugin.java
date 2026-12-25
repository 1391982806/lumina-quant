package com.lumina.quant;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "LuminaAlertPush")
public class AlertBridgePlugin extends Plugin {
    private static final int REQ_POST_NOTIFICATIONS = 2026;

    @PluginMethod
    public void startService(PluginCall call) {
        Context ctx = getContext();
        String serverUrl = call.getString("serverUrl", AlertPushService.DEFAULT_SERVER_URL);
        if (serverUrl == null || serverUrl.trim().isEmpty()) {
            serverUrl = AlertPushService.DEFAULT_SERVER_URL;
        }
        serverUrl = serverUrl.trim().replaceAll("/+$", "");

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && getActivity() != null) {
            if (
                ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) !=
                PackageManager.PERMISSION_GRANTED
            ) {
                ActivityCompat.requestPermissions(
                    getActivity(),
                    new String[] { Manifest.permission.POST_NOTIFICATIONS },
                    REQ_POST_NOTIFICATIONS
                );
            }
        }

        ctx
            .getSharedPreferences(AlertPushService.PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(AlertPushService.KEY_SERVER_URL, serverUrl)
            .putBoolean(AlertPushService.KEY_ENABLED, true)
            .apply();

        try {
            Intent svc = new Intent(ctx, AlertPushService.class);
            svc.putExtra(AlertPushService.KEY_SERVER_URL, serverUrl);
            ContextCompat.startForegroundService(ctx, svc);
            JSObject ret = buildStatus(ctx);
            ret.put("ok", true);
            call.resolve(ret);
        } catch (Throwable err) {
            JSObject ret = buildStatus(ctx);
            ret.put("ok", false);
            ret.put("error", err.getMessage());
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void stopService(PluginCall call) {
        Context ctx = getContext();
        ctx
            .getSharedPreferences(AlertPushService.PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putBoolean(AlertPushService.KEY_ENABLED, false)
            .apply();

        ctx.stopService(new Intent(ctx, AlertPushService.class));
        JSObject ret = buildStatus(ctx);
        ret.put("ok", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        call.resolve(buildStatus(getContext()));
    }

    @PluginMethod
    public void openBatterySettings(PluginCall call) {
        Context ctx = getContext();
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                intent.setData(Uri.parse("package:" + ctx.getPackageName()));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(intent);
            }
            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        } catch (Throwable err) {
            try {
                Intent fallback = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(fallback);
            } catch (Throwable ignored) {}
            JSObject ret = new JSObject();
            ret.put("ok", false);
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void openNotificationSettings(PluginCall call) {
        Context ctx = getContext();
        try {
            Intent intent = new Intent();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                intent.setAction(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                intent.putExtra(Settings.EXTRA_APP_PACKAGE, ctx.getPackageName());
            } else {
                intent.setAction(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(Uri.parse("package:" + ctx.getPackageName()));
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(intent);
        } catch (Throwable ignored) {}
        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void testLocalNotification(PluginCall call) {
        Context ctx = getContext();
        String title = call.getString("title", "Lumina Quant 原生弹窗测试");
        String message = call.getString(
            "message",
            "手机通知权限已就绪！之后触发价格预警将直接由本 App 弹窗提醒。"
        );
        AlertPushService.postAlertNotification(
            ctx,
            title,
            message,
            (int) (System.currentTimeMillis() & 0x7fffffff)
        );
        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    private JSObject buildStatus(Context ctx) {
        SharedPreferences prefs = ctx.getSharedPreferences(
            AlertPushService.PREFS_NAME,
            Context.MODE_PRIVATE
        );
        boolean notifEnabled = NotificationManagerCompat.from(ctx).areNotificationsEnabled();
        boolean ignoringBattery = false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                ignoringBattery = pm.isIgnoringBatteryOptimizations(ctx.getPackageName());
            }
        }
        JSObject ret = new JSObject();
        ret.put("supported", true);
        ret.put("permissionGranted", notifEnabled);
        ret.put("serviceRunning", AlertPushService.isRunning);
        ret.put("enabled", prefs.getBoolean(AlertPushService.KEY_ENABLED, true));
        ret.put("ignoringBatteryOptimizations", ignoringBattery);
        ret.put(
            "serverUrl",
            prefs.getString(AlertPushService.KEY_SERVER_URL, AlertPushService.DEFAULT_SERVER_URL)
        );
        return ret;
    }
}
