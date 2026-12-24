package com.lumina.quant;

import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.Display;
import android.view.Window;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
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
