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
import java.io.File;
import java.io.FileOutputStream;

// мост страница ↔ Android: ссылки из «Поделиться», кнопки уведомления, «Назад», музыка в фоне
@CapacitorPlugin(name = "Linea")
public class LineaPlugin extends Plugin {
    static LineaPlugin inst;
    static volatile String requestedToken = "";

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

    static void nativeState(String token, String event, int pos, int dur, boolean playing) {
        if(inst==null) return;
        JSObject o=new JSObject(); o.put("token",token); o.put("event",event); o.put("pos",pos); o.put("dur",dur); o.put("playing",playing);
        inst.notifyListeners("nativeState",o);
    }
    private File nativeFile(PluginCall call) {
        String token=call.getString("token","");
        if(!token.matches("[a-zA-Z0-9_-]{1,80}")) throw new IllegalArgumentException("Invalid audio token");
        return new File(getContext().getCacheDir(),"linea-audio-"+token);
    }
    @PluginMethod public void nativeWrite(PluginCall call) {
        try {
            File file=nativeFile(call);
            byte[] data=Base64.decode(call.getString("b64",""),Base64.DEFAULT);
            if(data.length>524288) throw new IllegalArgumentException("Chunk too large");
            boolean first=Boolean.TRUE.equals(call.getBoolean("first",false));
            try(FileOutputStream out=new FileOutputStream(file,!first)) { out.write(data); }
            call.resolve();
        } catch(Exception e) { call.reject("Не удалось сохранить аудио"); }
    }
    @PluginMethod public void nativeDiscard(PluginCall call) {
        try { nativeFile(call).delete(); call.resolve(); } catch(Exception e) { call.reject("Invalid audio token"); }
    }
    @PluginMethod public void nativeOpen(PluginCall call) {
        try {
            if(!nativeFile(call).isFile()) throw new IllegalArgumentException("Audio missing");
            Intent i=new Intent(getContext(),PlayService.class).setAction("nativeOpen");
            i.putExtra("token",call.getString("token")); i.putExtra("title",call.getString("title","Linea")); i.putExtra("artist",call.getString("artist",""));
            i.putExtra("volume",call.getDouble("volume",.8).floatValue()); i.putExtra("rate",call.getDouble("rate",1.0).floatValue()); i.putExtra("seek",call.getDouble("seek",0.0).intValue());
            requestedToken=call.getString("token","");
            ContextCompat.startForegroundService(getContext(),i); call.resolve();
        } catch(Exception e) { call.reject("Не удалось запустить фоновый плеер"); }
    }
    @PluginMethod public void nativeControl(PluginCall call) {
        if(getActivity()==null) { call.resolve(); return; }
        getActivity().runOnUiThread(() -> {
            PlayService s=PlayService.instance;
            String token=call.getString("token",""), act=call.getString("act","");
            if ("stop".equals(act) && token.equals(requestedToken)) requestedToken="";
            if(s!=null && s.owns(token)) s.control(act,call.getDouble("value",0.0));
            call.resolve();
        });
    }

    @PluginMethod
    public void playing(PluginCall call) {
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
        i.putExtra("nativeToken",call.getString("nativeToken",""));
        try {
            if (!call.getString("nativeToken","").isEmpty()) { if(PlayService.instance != null) getContext().startService(i); }
            else if (Boolean.TRUE.equals(call.getBoolean("playing",false))) ContextCompat.startForegroundService(getContext(), i);
            else if (PlayService.instance != null) getContext().startService(i);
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
