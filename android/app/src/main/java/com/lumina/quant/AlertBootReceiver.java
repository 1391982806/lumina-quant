package com.lumina.quant;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.util.Log;
import androidx.core.content.ContextCompat;

public class AlertBootReceiver extends BroadcastReceiver {
    private static final String TAG = "LuminaAlertBoot";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (
            Intent.ACTION_BOOT_COMPLETED.equals(action) ||
            Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
        ) {
            SharedPreferences prefs = context.getSharedPreferences(
                AlertPushService.PREFS_NAME,
                Context.MODE_PRIVATE
            );
            boolean enabled = prefs.getBoolean(AlertPushService.KEY_ENABLED, true);
            if (!enabled) return;

            try {
                Intent svcIntent = new Intent(context, AlertPushService.class);
                ContextCompat.startForegroundService(context, svcIntent);
            } catch (Throwable err) {
                Log.w(TAG, "Could not auto-start AlertPushService on boot: " + err.getMessage());
            }
        }
    }
}
