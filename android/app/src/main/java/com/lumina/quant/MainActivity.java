package com.lumina.quant;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.Display;
import android.view.Window;
import android.view.WindowManager;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final int REQ_POST_NOTIFICATIONS = 2026;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Register native push bridge before BridgeActivity initializes WebView
        registerPlugin(AlertBridgePlugin.class);
        super.onCreate(savedInstanceState);

        Window window = getWindow();
        if (window != null) {
            // Force GPU hardware acceleration for WebView compositing
            window.setFlags(
                WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED,
                WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED
            );

            // Match native Android system bars to Lumina Quant dark canvas
            window.setStatusBarColor(Color.parseColor("#050912"));
            window.setNavigationBarColor(Color.parseColor("#050912"));

            // Request highest supported display refresh rate (e.g. 120Hz / 144Hz)
            requestHighRefreshRate(window);
        }

        // Initialize notification channels & start 24/7 GreenCloud SSE alert listener
        initNativeAlertPush();
    }

    private void initNativeAlertPush() {
        try {
            AlertPushService.ensureChannels(this);

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                if (
                    ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) !=
                    PackageManager.PERMISSION_GRANTED
                ) {
                    ActivityCompat.requestPermissions(
                        this,
                        new String[] { Manifest.permission.POST_NOTIFICATIONS },
                        REQ_POST_NOTIFICATIONS
                    );
                }
            }

            SharedPreferences prefs = getSharedPreferences(
                AlertPushService.PREFS_NAME,
                Context.MODE_PRIVATE
            );
            boolean enabled = prefs.getBoolean(AlertPushService.KEY_ENABLED, true);
            if (enabled) {
                Intent svcIntent = new Intent(this, AlertPushService.class);
                ContextCompat.startForegroundService(this, svcIntent);
            }
        } catch (Throwable ignored) {
            // Safely ignore if OS restricts foreground start on launch
        }
    }

    private void requestHighRefreshRate(Window window) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return;
        try {
            Display display =
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                    ? getDisplay()
                    : getWindowManager().getDefaultDisplay();
            if (display == null) return;

            Display.Mode[] modes = display.getSupportedModes();
            if (modes == null || modes.length == 0) return;

            Display.Mode currentMode = display.getMode();
            Display.Mode bestMode = currentMode;
            for (Display.Mode mode : modes) {
                if (
                    mode.getPhysicalWidth() == currentMode.getPhysicalWidth() &&
                    mode.getPhysicalHeight() == currentMode.getPhysicalHeight() &&
                    mode.getRefreshRate() > bestMode.getRefreshRate()
                ) {
                    bestMode = mode;
                }
            }

            WindowManager.LayoutParams params = window.getAttributes();
            params.preferredDisplayModeId = bestMode.getModeId();
            params.preferredRefreshRate = bestMode.getRefreshRate();
            window.setAttributes(params);
        } catch (Throwable ignored) {
            // Safely ignore on devices that restrict display mode switching
        }
    }
}
