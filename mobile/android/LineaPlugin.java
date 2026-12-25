package com.vegasdev.linea;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.OutputStream;

// мост страница ↔ Android: ссылки из «Поделиться», кнопки уведомления, «Назад», музыка в фоне
@CapacitorPlugin(name = "Linea")
public class LineaPlugin extends Plugin {
    static LineaPlugin inst;

    @Override
    public void load() { inst = this; }

    static void share(String text) {
        if (inst == null) return;
        JSObject o = new JSObject();
        o.put("text", text);
        inst.notifyListeners("share", o, true); // страница может ещё грузиться — дождётся
    }

    // true, если страница слушает (тогда «Назад» обработает она)
    static boolean cmd(String c) {
        if (inst == null || !inst.hasListeners("cmd")) return false;
        JSObject o = new JSObject();
        o.put("cmd", c);
        inst.notifyListeners("cmd", o);
        return true;
    }

    static void rustPlaybackClosed() {
        if (inst != null) inst.notifyListeners("rustPlaybackClosed", new JSObject(), true);
    }
    private boolean isRustLab() {
        return getContext()!=null && "com.vegasdev.linea.rustlab".equals(getContext().getPackageName());
    }
    @PluginMethod
    public void rustPlaybackState(PluginCall call) {
        JSObject out = new JSObject();
        out.put("available", isRustLab() && Build.VERSION.SDK_INT>=23 && RustPlayback.AVAILABLE);
        out.put("active", isRustLab() && RustPlaybackLabActivity.isActive());
        call.resolve(out);
    }
    @PluginMethod
    public void openRustPlayback(PluginCall call) {
        if (!isRustLab() || Build.VERSION.SDK_INT<23 || !RustPlayback.AVAILABLE || getActivity()==null) {
            call.reject("Rust native playback unavailable"); return;
        }
        Activity activity=getActivity();
        activity.runOnUiThread(()->{
            if (activity.isFinishing() || RustPlaybackLabActivity.isActive()) {
                call.reject("Rust playback already open or activity closed"); return;
            }
            RustPlaybackLabActivity.setActive(true);
            try {
                getContext().stopService(new Intent(getContext(), PlayService.class));
                activity.startActivity(new Intent(activity, RustPlaybackLabActivity.class));
                call.resolve();
            } catch (RuntimeException e) {
                RustPlaybackLabActivity.setActive(false);
                call.reject("Could not open native playback lab");
            }
        });
    }

    @PluginMethod
    public void rustStatus(PluginCall call) {
        JSObject out = new JSObject();
        out.put("available", RustAudioCore.AVAILABLE);
        call.resolve(out);
    }

    @PluginMethod
    public void rustWaveform(PluginCall call) {
        String encoded = call.getString("b64", "");
        if (!RustAudioCore.AVAILABLE || encoded.length() > 2796204) { call.resolve(); return; }
        try {
            double[] result = RustAudioCore.waveform(Base64.decode(encoded, Base64.NO_WRAP));
            JSObject out = new JSObject();
            if (result != null && result.length == 200) {
                org.json.JSONArray peaks = new org.json.JSONArray();
                for (double value : result) peaks.put(value);
                out.put("peaks", peaks);
            }
            call.resolve(out);
        } catch (Exception ex) { call.resolve(); }
    }

    @PluginMethod
    public void systemBars(PluginCall call) {
        Activity activity = getActivity();
        if (!(activity instanceof MainActivity)) { call.resolve(); return; }
        MainActivity main = (MainActivity) activity;
        main.runOnUiThread(() -> {
            main.setBarAppearance(Boolean.TRUE.equals(call.getBoolean("light", false)));
            call.resolve(main.currentInsets());
        });
    }

    @PluginMethod
    public void playing(PluginCall call) {
        if (isRustLab() && RustPlaybackLabActivity.isActive()) { call.resolve(); return; }
        if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED && getActivity() != null) {
            ActivityCompat.requestPermissions(getActivity(), new String[] { Manifest.permission.POST_NOTIFICATIONS }, 7);
        }
        Intent i = new Intent(getContext(), PlayService.class);
        i.putExtra("title", call.getString("title", "Linea"));
        i.putExtra("artist", call.getString("artist", ""));
        i.putExtra("playing", Boolean.TRUE.equals(call.getBoolean("playing", false)));
        i.putExtra("pos", call.getDouble("pos", 0.0).longValue());
        i.putExtra("dur", call.getDouble("dur", 0.0).longValue());
        i.putExtra("art", call.getString("art", ""));
        try {
            ContextCompat.startForegroundService(getContext(), i);
        } catch (Exception e) {
            // Android не даёт запускать службу из фона — уведомление обновится, когда вернёшься в Linea
        }
        call.resolve();
    }

    // «Перенос»: куда сохранить файл, спрашивает сам Android — разрешения на память не нужны
    private OutputStream out;

    @PluginMethod
    public void saveOpen(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/octet-stream");
        i.putExtra(Intent.EXTRA_TITLE, call.getString("name", "Linea.linea"));
        startActivityForResult(call, i, "saveOpened");
    }

    @ActivityCallback
    private void saveOpened(PluginCall call, ActivityResult r) {
        if (call == null) return;
        Uri uri = r.getResultCode() == Activity.RESULT_OK && r.getData() != null ? r.getData().getData() : null;
        try {
            out = uri == null ? null : getContext().getContentResolver().openOutputStream(uri);
        } catch (Exception e) {
            out = null;
        }
        JSObject o = new JSObject();
        o.put("ok", out != null);
        call.resolve(o);
    }

    // файл приходит кусками в base64: целиком через мост большой не пролез бы
    @PluginMethod
    public void saveWrite(PluginCall call) {
        try {
            out.write(Base64.decode(call.getString("b64", ""), Base64.DEFAULT));
            call.resolve();
        } catch (Exception e) {
            call.reject("Не записалось");
        }
    }

    @PluginMethod
    public void saveClose(PluginCall call) {
        try {
            if (out != null) out.close();
            call.resolve();
        } catch (Exception e) {
            call.reject("Не записалось");
        } finally {
            out = null;
        }
    }

    // окно закрыли — вместе с ним закрылись страница и музыка
    @Override
    protected void handleOnDestroy() {
        if (inst == this) inst = null;
        getContext().stopService(new Intent(getContext(), PlayService.class));
    }

    @PluginMethod
    public void minimize(PluginCall call) {
        if (getActivity() != null) getActivity().moveTaskToBack(true);
        call.resolve();
    }
}
