package com.vegasdev.linea;

import android.content.Intent;
import android.os.Bundle;
import android.os.Build;
import android.graphics.Color;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.BridgeActivity;

// окно Linea: принимает ссылки из «Поделиться» и отдаёт «Назад» странице (она сама решит: закрыть окно или свернуться)
public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(LineaPlugin.class);
        super.onCreate(savedInstanceState);
        configureEdgeToEdge();
        handle(getIntent());
    }

    @SuppressWarnings("deprecation")
    private void configureEdgeToEdge() {
        Window w = getWindow();
        WindowCompat.setDecorFitsSystemWindows(w, false);
        w.clearFlags(WindowManager.LayoutParams.FLAG_TRANSLUCENT_STATUS | WindowManager.LayoutParams.FLAG_TRANSLUCENT_NAVIGATION);
        w.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        w.setStatusBarColor(Color.TRANSPARENT);
        w.setNavigationBarColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT >= 28) {
            w.setNavigationBarDividerColor(Color.TRANSPARENT);
            WindowManager.LayoutParams p = w.getAttributes();
            p.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            w.setAttributes(p);
        }
        if (Build.VERSION.SDK_INT >= 29) {
            w.setStatusBarContrastEnforced(false);
            w.setNavigationBarContrastEnforced(false);
        }
        w.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        setBarAppearance(false);
        if (getBridge() == null || getBridge().getWebView() == null) return;
        View web = getBridge().getWebView();
        ViewCompat.setOnApplyWindowInsetsListener(web,(v,insets)->{
            if (getBridge() != null && getBridge().getWebView() != null)
                getBridge().getWebView().evaluateJavascript("window.lnApplySystemInsets && window.lnApplySystemInsets(" + insetData(insets).toString() + ")", null);
            return ViewCompat.onApplyWindowInsets(v,insets);
        });
        ViewCompat.requestApplyInsets(web);
    }

    JSObject currentInsets() {
        return insetData(ViewCompat.getRootWindowInsets(getWindow().getDecorView()));
    }

    private JSObject insetData(WindowInsetsCompat insets) {
        JSObject result = new JSObject();
        result.put("edge", true);
        Insets i = insets == null ? Insets.NONE : insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
        float density = getResources().getDisplayMetrics().density;
        result.put("top", Math.ceil(i.top / density));
        result.put("bottom", Math.ceil(i.bottom / density));
        result.put("left", Math.ceil(i.left / density));
        result.put("right", Math.ceil(i.right / density));
        return result;
    }

    void setBarAppearance(boolean light) {
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        controller.setAppearanceLightStatusBars(light);
        controller.setAppearanceLightNavigationBars(light);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        handle(intent);
    }

    private void handle(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return;
        String text = intent.getStringExtra(Intent.EXTRA_TEXT);
        if (text != null) LineaPlugin.share(text);
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (!LineaPlugin.cmd("back")) super.onBackPressed();
    }
}
