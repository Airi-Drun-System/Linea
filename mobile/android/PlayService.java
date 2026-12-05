package com.vegasdev.linea;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.os.Handler;
import android.os.Looper;
import android.media.MediaPlayer;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.PlaybackParams;
import java.io.File;
import android.support.v4.media.MediaMetadataCompat;
import android.support.v4.media.session.MediaSessionCompat;
import android.support.v4.media.session.PlaybackStateCompat;
import android.util.Base64;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;

// служба «играет музыка»: держит Linea живой в фоне, показывает плеер в шторке и на экране блокировки.
// MediaSession — это то, что видят система, «динамический остров», часы и наушники: название, обложка, время, кнопки
public class PlayService extends Service {
    private static final String CH = "linea_play";
    private static MediaSessionCompat session;
    private String artSrc = "";
    private Bitmap art;
    static PlayService instance;
    private MediaPlayer player;
    private File nativeFile;
    private String token = "", title = "Linea", artist = "";
    private boolean ready, wanted, ended, focused;
    private int seek;
    private float volume = .8f, speed = 1f;
    private final Handler clock = new Handler(Looper.getMainLooper());
    private final Runnable tick = new Runnable() { public void run() { if (player != null && ready) { emit("timeupdate"); clock.postDelayed(this, 750); } } };
    private final AudioManager.OnAudioFocusChangeListener focus = change -> { if (change == AudioManager.AUDIOFOCUS_LOSS || change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT || change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK) control("pause", 0); };
    @Override public void onCreate() { super.onCreate(); instance = this; }
    private boolean active() { try { return player != null && ready && player.isPlaying(); } catch(Exception e) { return false; } }
    private int position() { try { return ready && player != null ? player.getCurrentPosition() : seek; } catch(Exception e) { return seek; } }
    private int duration() { try { return ready && player != null ? player.getDuration() : 0; } catch(Exception e) { return 0; } }
    private void emit(String event) { if (!token.isEmpty()) LineaPlugin.nativeState(token, event, position(), duration(), active()); }
    private void releasePlayer() {
        clock.removeCallbacks(tick);
        if (player != null) { player.release(); player = null; }
        if (nativeFile != null) { nativeFile.delete(); nativeFile = null; }
        if (focused) { ((AudioManager)getSystemService(AUDIO_SERVICE)).abandonAudioFocus(focus); focused = false; }
        ready = wanted = ended = false; token = ""; seek = 0;
    }
    private void nativeFailure() { wanted=false; if (player!=null) { try { if(active()) player.pause(); } catch(Exception ignored){} } emit("error"); releasePlayer(); stopForeground(true); stopSelf(); }
    private void applySpeed() {
        if (!ready || player == null) return;
        try { player.setPlaybackParams(new PlaybackParams().setSpeed(speed).setPitch(speed)); } catch (Exception ignored) {}
    }
    private void startNative() {
        if (!ready || player == null) return;
        AudioManager am = (AudioManager)getSystemService(AUDIO_SERVICE);
        if (!focused) focused = am.requestAudioFocus(focus, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
        if (!focused) { wanted = false; emit("pause"); display(false, title, artist, position(), duration()); return; }
        try { if (ended) { player.seekTo(0); ended = false; } applySpeed(); player.start(); display(true,title,artist,position(),duration()); emit("play"); } catch (Exception e) { nativeFailure(); }
    }
    void control(String act, double value) {
        if (player == null) { LineaPlugin.cmd(act); return; }
        try {
            switch (act) {
                case "play": wanted = true; if (ready) startNative(); break;
                case "toggle": control(wanted ? "pause" : "play", 0); break;
                case "pause": wanted = false; if (active()) player.pause(); if(focused) { ((AudioManager)getSystemService(AUDIO_SERVICE)).abandonAudioFocus(focus); focused=false; } display(false,title,artist,position(),duration()); emit("pause"); break;
                case "seek": seek = Math.max(0,(int)value); ended = false; if (ready) player.seekTo(Math.min(seek,duration())); break;
                case "volume": volume = (float)Math.max(0,Math.min(1,value)); player.setVolume(volume,volume); break;
                case "rate": speed = (float)Math.max(.5,Math.min(2,value)); if (active()) applySpeed(); break;
                case "stop": releasePlayer(); stopForeground(true); ((NotificationManager)getSystemService(NOTIFICATION_SERVICE)).cancel(1); LineaWidget.show(this,null,null,false,null); break;
                default: LineaPlugin.cmd(act);
            }
        } catch(Exception e) { nativeFailure(); }
    }
    boolean owns(String id) { return player != null && token.equals(id); }
    void dispatch(String act) { if (player != null && act.startsWith("seek:")) { try { control("seek",Long.parseLong(act.substring(5))); } catch(Exception ignored){} } else if (player != null) control(act,0); else LineaPlugin.cmd(act); }
    private void openNative(Intent i) {
        String requested=i.getStringExtra("token");
        if (!requested.equals(LineaPlugin.requestedToken)) { new File(getCacheDir(),"linea-audio-"+requested).delete(); if(player==null) stopSelf(); return; }
        releasePlayer(); token=requested; title=i.getStringExtra("title"); artist=i.getStringExtra("artist");
        volume=i.getFloatExtra("volume",.8f); speed=i.getFloatExtra("rate",1f); seek=i.getIntExtra("seek",0); wanted=true;
        nativeFile=new File(getCacheDir(),"linea-audio-"+token); art=null; artSrc="";
        display(true,title,artist,seek,0); // foreground before asynchronous preparation
        try {
            MediaPlayer p = new MediaPlayer(); player=p;
            p.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build());
            p.setWakeMode(this,PowerManager.PARTIAL_WAKE_LOCK); p.setVolume(volume,volume); p.setDataSource(nativeFile.getAbsolutePath());
            p.setOnPreparedListener(mp -> { if (player != mp) return; ready=true; if(seek>0) mp.seekTo(Math.min(seek,duration())); if(wanted) startNative(); else { display(false,title,artist,position(),duration()); emit("pause"); } clock.removeCallbacks(tick); clock.post(tick); });
            p.setOnSeekCompleteListener(mp -> { if(player==mp) { emit("seeked"); display(active(),title,artist,position(),duration()); } });
            p.setOnCompletionListener(mp -> { if(player!=mp) return; wanted=false; ended=true; display(false,title,artist,duration(),duration()); emit("ended"); });
            p.setOnErrorListener((mp,w,e) -> { if(player==mp) nativeFailure(); return true; });
            p.prepareAsync();
        } catch(Exception e) { nativeFailure(); }
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }

    private MediaSessionCompat session() {
        if (session != null) return session;
        session = new MediaSessionCompat(this, "Linea");
        session.setCallback(new MediaSessionCompat.Callback() {
            @Override public void onPlay() { dispatch("play"); }
            @Override public void onPause() { dispatch("pause"); }
            @Override public void onSkipToNext() { dispatch("next"); }
            @Override public void onSkipToPrevious() { dispatch("prev"); }
            @Override public void onSeekTo(long pos) { dispatch("seek:" + pos); }
        });
        session.setActive(true);
        return session;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String act = intent == null ? null : intent.getAction();
        if ("nativeOpen".equals(act)) { openNative(intent); return START_NOT_STICKY; }
        if (act != null) { // нажали кнопку в уведомлении
            dispatch(act);
            return START_NOT_STICKY;
        }
        if (intent == null) { stopSelf(); return START_NOT_STICKY; }
        String nativeToken = intent.getStringExtra("nativeToken");
        if (nativeToken != null && !nativeToken.isEmpty() && !nativeToken.equals(token)) return START_NOT_STICKY;
        if (player != null && (nativeToken == null || nativeToken.isEmpty())) releasePlayer();
        boolean playing = player != null ? (active() || (!ready && wanted)) : intent.getBooleanExtra("playing", false);
        String title = intent.getStringExtra("title"), artist = intent.getStringExtra("artist");
        long pos = player != null ? position() : intent.getLongExtra("pos", 0), dur = player != null ? duration() : intent.getLongExtra("dur", 0);
        this.title=title; this.artist=artist;
        String a = intent.getStringExtra("art");
        if (a != null && !a.isEmpty() && !a.equals(artSrc)) {
            try { byte[] b = Base64.decode(a, Base64.DEFAULT); art = BitmapFactory.decodeByteArray(b, 0, b.length); artSrc = a; } catch (Exception e) { art = null; }
        }

        display(playing,title,artist,pos,dur);
        return START_NOT_STICKY;
    }

    private void display(boolean playing, String title, String artist, long pos, long dur) {
        MediaSessionCompat s = session();
        MediaMetadataCompat.Builder md = new MediaMetadataCompat.Builder()
            .putString(MediaMetadataCompat.METADATA_KEY_TITLE, title)
            .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, artist)
            .putLong(MediaMetadataCompat.METADATA_KEY_DURATION, dur > 0 ? dur : -1);
        if (art != null) md.putBitmap(MediaMetadataCompat.METADATA_KEY_ALBUM_ART, art);
        s.setMetadata(md.build());
        s.setPlaybackState(new PlaybackStateCompat.Builder()
            .setActions(PlaybackStateCompat.ACTION_PLAY | PlaybackStateCompat.ACTION_PAUSE | PlaybackStateCompat.ACTION_PLAY_PAUSE
                | PlaybackStateCompat.ACTION_SKIP_TO_NEXT | PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS | PlaybackStateCompat.ACTION_SEEK_TO)
            .setState(playing ? PlaybackStateCompat.STATE_PLAYING : PlaybackStateCompat.STATE_PAUSED, pos, playing ? 1f : 0f)
            .build());

        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CH) == null) {
            NotificationChannel c = new NotificationChannel(CH, "Музыка", NotificationManager.IMPORTANCE_LOW);
            c.setShowBadge(false);
            nm.createNotificationChannel(c);
        }
        int fl = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), fl);
        Notification n = new NotificationCompat.Builder(this, CH)
            .setSmallIcon(R.drawable.ic_stat_linea)
            .setLargeIcon(art)
            .setContentTitle(title)
            .setContentText(artist)
            .setContentIntent(open)
            .setOngoing(playing)
            .setSilent(true)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .addAction(android.R.drawable.ic_media_previous, "Назад", btn("prev", 1))
            .addAction(playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play, playing ? "Пауза" : "Играть", btn("toggle", 2))
            .addAction(android.R.drawable.ic_media_next, "Дальше", btn("next", 3))
            .setStyle(new androidx.media.app.NotificationCompat.MediaStyle().setMediaSession(s.getSessionToken()).setShowActionsInCompactView(0, 1, 2))
            .build();
        if (playing) {
            if (Build.VERSION.SDK_INT >= 29) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            else startForeground(1, n);
        } else {
            ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_DETACH);
            nm.notify(1,n);
        }
        LineaWidget.show(this, title, artist, playing, art);
    }

    @Override
    public void onDestroy() {
        releasePlayer(); if(instance==this) instance=null;
        if (session != null) { session.release(); session = null; }
        // Linea закрыли — плеер в шторке и на виджете больше ничем не управляет
        ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).cancel(1);
        LineaWidget.show(this, null, null, false, null);
        super.onDestroy();
    }

    private PendingIntent btn(String act, int code) {
        return PendingIntent.getService(this, code, new Intent(this, PlayService.class).setAction(act), PendingIntent.FLAG_IMMUTABLE);
    }
}
