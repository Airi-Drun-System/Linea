package com.vegasdev.linea;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioTrack;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.Looper;
import java.io.File;
import java.util.ArrayList;

// Preview only. All Rust and AudioTrack state are serialized on this worker.
// No app library, foreground service, or stable media session is modified.
final class RustPlayback {
    static final boolean AVAILABLE;
    static { boolean b; try {System.loadLibrary("linea_playback"); b=true;}catch(LinkageError|SecurityException e){b=false;}AVAILABLE=b; }
    private static native long nativeCreate();
    private static native void nativeDestroy(long h);
    private final long handle;
    private static native boolean nativeAppend(long h,String path);
    private static native boolean nativeStep(long h,int d);
    private static native boolean nativePlay(long h);
    private static native void nativePause(long h);
    private static native long nativeSeek(long h,long frame);
    private static native void nativeRendered(long h,long frame);
    private static native long[] nativeState(long h);
    private static native short[] nativeRead(long h,int frames);
    interface Listener { void state(long[] state,String title,String error); }
    private final HandlerThread thread=new HandlerThread("LineaRustAudio");
    private final Handler work,main=new Handler(Looper.getMainLooper());
    private final AudioManager manager;
    private final MediaSession session;
    private final AudioAttributes attrs=new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build();
    private final Listener listener;
    private final ArrayList<String> titles=new ArrayList<>();
    private AudioFocusRequest focusRequest;
    private AudioTrack output;
    private boolean hasFocus=false;
    private volatile boolean closed=false;
    private long baseFrame=0, lastRefresh=0;
    private short[] pending;
    private int offset;
    private final AudioManager.OnAudioFocusChangeListener focusListener;
    RustPlayback(Context c,Listener l){
        if(!AVAILABLE)throw new IllegalStateException("Rust library unavailable");
        listener=l;
        handle=nativeCreate();if(handle<=0)throw new IllegalStateException("Rust session unavailable");
        thread.start();work=new Handler(thread.getLooper());
        focusListener=change->{if(change<0&&!closed)work.post(this::pauseInternal);};
        manager=(AudioManager)c.getSystemService(Context.AUDIO_SERVICE);
        session=new MediaSession(c,"Linea Rust preview");
        session.setCallback(new MediaSession.Callback(){
            @Override public void onPlay(){playInternal();}
            @Override public void onPause(){pauseInternal();}
            @Override public void onSeekTo(long pos){seekInternal(pos);}
            @Override public void onSkipToNext(){stepInternal(1);}
            @Override public void onSkipToPrevious(){stepInternal(-1);}
        },work);
        session.setActive(true);work.post(()->refresh(""));
    }
    void append(File file,String title){if(!closed)work.post(()->{
        if(nativeAppend(handle,file.getAbsolutePath())){titles.add(title);refresh("");}else refresh("Rust: неподдерживаемый или повреждённый аудиофайл");
    });}
    void play(){if(!closed)work.post(this::playInternal);}
    void pause(){if(!closed)work.post(this::pauseInternal);}
    void seek(long ms){if(!closed)work.post(()->seekInternal(ms));}
    void step(int d){if(!closed)work.post(()->stepInternal(d));}
    private boolean requestFocus(){
        if(hasFocus)return true;
        int result;
        if(Build.VERSION.SDK_INT>=26){
            focusRequest=new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN).setAudioAttributes(attrs).setWillPauseWhenDucked(true).setOnAudioFocusChangeListener(focusListener,work).build();
            result=manager.requestAudioFocus(focusRequest);
        }else result=manager.requestAudioFocus(focusListener,AudioManager.STREAM_MUSIC,AudioManager.AUDIOFOCUS_GAIN);
        return hasFocus=result==AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
    }
    private void abandonFocus(){
        if(!hasFocus)return;
        hasFocus=false;
        if(Build.VERSION.SDK_INT>=26&&focusRequest!=null)manager.abandonAudioFocusRequest(focusRequest);
        else manager.abandonAudioFocus(focusListener);
        focusRequest=null;
    }
    private void openOutput(long[] s){
        if(output!=null)return;
        int rate=(int)s[0], channels=s[1]==1?AudioFormat.CHANNEL_OUT_MONO:AudioFormat.CHANNEL_OUT_STEREO;
        int min=AudioTrack.getMinBufferSize(rate,channels,AudioFormat.ENCODING_PCM_16BIT);
        if(min<=0)throw new IllegalStateException("Unsupported output format");
        // Android mixer chooses buffer size; own PCM chunk never exceeds 4096 frames.
        output=new AudioTrack.Builder().setAudioAttributes(attrs).setAudioFormat(new AudioFormat.Builder().setSampleRate(rate).setChannelMask(channels).setEncoding(AudioFormat.ENCODING_PCM_16BIT).build()).setBufferSizeInBytes(Math.max(min*2,8192)).setTransferMode(AudioTrack.MODE_STREAM).build();
        if(output.getState()!=AudioTrack.STATE_INITIALIZED){releaseOutput();throw new IllegalStateException("AudioTrack init failed");}
        baseFrame=s[4];
    }
    private void releaseOutput(){
        work.removeCallbacks(pump);pending=null;offset=0;
        if(output!=null){try{output.pause();output.flush();}catch(IllegalStateException ignored){}output.release();output=null;}
    }
    private void syncRendered(){
        if(output!=null)nativeRendered(handle,baseFrame+Integer.toUnsignedLong(output.getPlaybackHeadPosition()));
    }
    private void playInternal(){
        try{
            long[] s=nativeState(handle);
            if(s==null||s[0]==0)return;
            if(!requestFocus()){refresh("AudioFocus: отказано");return;}
            if(s[5]==4)releaseOutput(); // replay starts with a fresh AudioTrack
            if(!nativePlay(handle))throw new IllegalStateException("Rust play failed");
            openOutput(nativeState(handle));output.play();work.removeCallbacks(pump);work.post(pump);refresh("");
        }catch(RuntimeException e){fail(e.getMessage());}
    }
    private void pauseInternal(){
        work.removeCallbacks(pump);syncRendered();
        nativePause(handle);
        if(output!=null&&output.getPlayState()==AudioTrack.PLAYSTATE_PLAYING)output.pause();
        abandonFocus();refresh("");
    }
    private void seekInternal(long ms){
        long[] s=nativeState(handle);if(s==null||s[0]==0)return;
        boolean resume=s[5]==2||s[5]==3;
        releaseOutput();nativePause(handle);
        long frame=Math.min(s[2],Math.max(0,Math.min(ms,s[2]*1000/s[0]))*s[0]/1000);
        if(nativeSeek(handle,frame)<0){fail("Rust seek failed");return;}
        if(resume)playInternal();else refresh("");
    }
    private void stepInternal(int d){
        long[] s=nativeState(handle);if(s==null)return;
        boolean resume=s[5]==2||s[5]==3;
        // Check existence before stopping; queue bounds are also enforced by Rust.
        if(s[6]+d<0||s[6]+d>=s[7])return;
        releaseOutput();nativePause(handle);
        if(!nativeStep(handle,d)){fail("Rust queue failed");return;}
        if(resume)playInternal();else refresh("");
    }
    private void fail(String error){
        syncRendered();long[] s=nativeState(handle);nativePause(handle);releaseOutput();if(s!=null&&s[5]!=5)nativeSeek(handle,s[4]);abandonFocus();refresh(error==null?"Audio output error":error);
    }
    private final Runnable pump=new Runnable(){public void run(){
        if(closed||output==null)return;
        try{
            syncRendered();long[] s=nativeState(handle);if(s==null)throw new IllegalStateException("Rust state failed");
            if(s[5]==5)throw new IllegalStateException("Rust decode failed");
            if(s[5]==4){
                releaseOutput();abandonFocus();
                if(nativeStep(handle,1))playInternal();else refresh("");
                return;
            }
            if(s[5]!=2&&s[5]!=3)return;
            if(pending==null&&s[5]==2){pending=nativeRead(handle,2048);offset=0;if(pending==null)throw new IllegalStateException("Rust decode failed");}
            if(pending!=null){
                if(offset<pending.length){
                    int written=output.write(pending,offset,pending.length-offset,AudioTrack.WRITE_NON_BLOCKING);
                    if(written<0)throw new IllegalStateException("AudioTrack write error "+written);
                    offset+=written;
                }
                if(offset==pending.length){pending=null;offset=0;}
            }
            long now=android.os.SystemClock.uptimeMillis();if(now-lastRefresh>=200){lastRefresh=now;refresh("");}
            work.postDelayed(this,8);
        }catch(RuntimeException e){fail(e.getMessage());}
    }};
    private void refresh(String err){
        long[] s=nativeState(handle);if(s==null)return;
        String title=s[6]<titles.size()?titles.get((int)s[6]):"Rust Playback Lab";
        long rate=Math.max(1,s[0]),pos=s[4]*1000/rate,dur=s[2]*1000/rate;
        session.setMetadata(new MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE,title).putLong(MediaMetadata.METADATA_KEY_DURATION,dur).build());
        boolean plays=s[5]==2||s[5]==3;
        session.setPlaybackState(new PlaybackState.Builder().setActions(PlaybackState.ACTION_PLAY|PlaybackState.ACTION_PAUSE|PlaybackState.ACTION_SEEK_TO|PlaybackState.ACTION_SKIP_TO_NEXT|PlaybackState.ACTION_SKIP_TO_PREVIOUS).setState(plays?PlaybackState.STATE_PLAYING:PlaybackState.STATE_PAUSED,pos,plays?1f:0f).build());
        main.post(()->{if(!closed)listener.state(s,title,err);});
    }
    void close(Runnable done){
        if(closed)return;closed=true;
        work.post(()->{
            try{nativePause(handle);releaseOutput();abandonFocus();session.setActive(false);session.release();}
            finally{nativeDestroy(handle);thread.quitSafely();main.post(done);}
        });
    }
}
