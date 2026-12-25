package com.vegasdev.linea;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.Build;
import android.widget.*;
import android.graphics.Color;
import java.io.*;
import java.util.ArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

// Standalone preview panel. User explicitly picks test files using SAF.
// Imports are ephemeral scratch files; no IndexedDB or main music library access.
public class RustPlaybackLabActivity extends Activity {
    private static volatile boolean active=false;
    private static long generation=0;
    private long token=0;
    static boolean isActive(){return active;}
    static synchronized void setActive(boolean value){active=value;generation++;}
    private static synchronized long activate(){active=true;return ++generation;}
    private static synchronized void leave(long owner){
        if(owner!=generation)return;
        active=false;LineaPlugin.rustPlaybackClosed();
    }
    private static final int PICK=71;
    private static final long LIMIT=256L*1024*1024;
    private static final int MAX_FILES=12;
    private final ExecutorService io=Executors.newSingleThreadExecutor();
    private final ArrayList<File> files=new ArrayList<>();
    private volatile boolean alive=true;
    private RustPlayback engine;
    private TextView state;
    private SeekBar slider;
    private boolean dragging=false;
    private long durationMs;
    private File folder;
    @Override public void onCreate(Bundle b){
        super.onCreate(b);
        // Ensure this entry cannot run in a production install.
        if(!getPackageName().equals("com.vegasdev.linea.rustlab")){finish();return;}
        token=activate();
        LinearLayout panel=new LinearLayout(this);panel.setOrientation(LinearLayout.VERTICAL);panel.setPadding(32,40,32,40);panel.setBackgroundColor(Color.rgb(23,24,29));
        TextView title=new TextView(this);title.setText("Linea Rust · Native Playback Lab");title.setTextSize(24);title.setTextColor(Color.WHITE);panel.addView(title);
        state=new TextView(this);state.setTextColor(Color.WHITE);state.setPadding(0,24,0,24);panel.addView(state);
        if(Build.VERSION.SDK_INT<23||!RustPlayback.AVAILABLE){state.setText("Rust library unavailable. Return to normal Linea.");setContentView(panel);return;}
        folder=new File(getCacheDir(),"rust_playback_lab");if(!folder.exists()&&!folder.mkdirs()){state.setText("Cannot create isolated scratch directory");setContentView(panel);return;}
        try{engine=new RustPlayback(this,this::update);}catch(LinkageError|RuntimeException ex){state.setText("Rust init: "+ex.getMessage());setContentView(panel);return;}
        add(panel,"Добавить WAV / MP3 / FLAC / M4A",()->startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("audio/*").addCategory(Intent.CATEGORY_OPENABLE),PICK));
        add(panel,"Сгенерировать тестовый сигнал",()->enqueue(null));
        LinearLayout buttons=new LinearLayout(this);panel.addView(buttons);
        add(buttons,"Назад",()->engine.step(-1));add(buttons,"Играть",()->engine.play());add(buttons,"Пауза",()->engine.pause());add(buttons,"Дальше",()->engine.step(1));
        slider=new SeekBar(this);slider.setMax(1000);panel.addView(slider);
        slider.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener(){
            @Override public void onStartTrackingTouch(SeekBar bar){dragging=true;}
            @Override public void onStopTrackingTouch(SeekBar bar){dragging=false;engine.seek(durationMs*bar.getProgress()/1000);}
            @Override public void onProgressChanged(SeekBar bar,int p,boolean fromUser){}
        });
        add(panel,"Закрыть лабораторию",this::finish);
        setContentView(panel);
    }
    private void add(LinearLayout p,String title,Runnable action){
        Button b=new Button(this);b.setText(title);b.setOnClickListener(v->action.run());
        if(p.getOrientation()==LinearLayout.HORIZONTAL){b.setTextSize(12);b.setMinWidth(0);b.setMinimumWidth(0);p.addView(b,new LinearLayout.LayoutParams(0,LinearLayout.LayoutParams.WRAP_CONTENT,1f));}
        else p.addView(b);
    }
    @Override protected void onActivityResult(int req,int result,Intent data){
        super.onActivityResult(req,result,data);
        if(req==PICK&&result==RESULT_OK&&data!=null&&data.getData()!=null)enqueue(data.getData());
    }
    private void enqueue(Uri uri){
        io.execute(()->{
            if(!alive)return;
            if(files.size()>=MAX_FILES){runOnUiThread(()->state.setText("Лимит тестовой очереди"));return;}
            File f=null;
            try{
                f=File.createTempFile("track-",".audio",folder);
                if(uri==null)tone(f);
                else try(InputStream in=getContentResolver().openInputStream(uri);OutputStream out=new BufferedOutputStream(new FileOutputStream(f))){
                    if(in==null)throw new IOException("No document stream");
                    byte[] buf=new byte[65536];long total=0;int n;
                    while(alive&&(n=in.read(buf))>=0){total+=n;if(total>LIMIT)throw new IOException("Lab file exceeds 256 MiB");out.write(buf,0,n);}
                    if(!alive)throw new IOException("Activity closed");
                }
                if(!alive){f.delete();return;}files.add(f);
                engine.append(f,uri==null?"Synthetic tone 440 Hz":"Local test audio "+files.size());
            }catch(Exception ex){if(f!=null)f.delete();runOnUiThread(()->{if(alive)state.setText(ex.getMessage());});}
        });
    }
    private static void ascii(DataOutputStream d,String s)throws IOException{d.writeBytes(s);}
    private static void le32(DataOutputStream d,int v)throws IOException{d.writeInt(Integer.reverseBytes(v));}
    private static void le16(DataOutputStream d,int v)throws IOException{d.writeShort(Short.reverseBytes((short)v));}
    private static void tone(File f)throws IOException{
        final int rate=48000,frames=rate*3,bytes=frames*2;
        try(DataOutputStream d=new DataOutputStream(new BufferedOutputStream(new FileOutputStream(f)))){
            ascii(d,"RIFF");le32(d,36+bytes);ascii(d,"WAVEfmt ");le32(d,16);le16(d,1);le16(d,1);le32(d,rate);le32(d,rate*2);le16(d,2);le16(d,16);ascii(d,"data");le32(d,bytes);
            for(int i=0;i<frames;i++)le16(d,(int)(Math.sin(i*2*Math.PI*440/rate)*4000*Math.min(1,Math.min(i,frames-1-i)/400.0)));
        }
    }
    private void update(long[] s,String title,String error){
        if(!alive)return;long rate=Math.max(1,s[0]);durationMs=s[2]*1000/rate;long ms=s[4]*1000/rate;
        if(slider!=null&&!dragging)slider.setProgress(durationMs==0?0:(int)(ms*1000/durationMs));
        String[] states={"EMPTY","PAUSED","PLAYING","DRAINING","ENDED","ERROR"};
        String status=states[(int)Math.max(0,Math.min(5,s[5]))];
        state.setText(title+"\nRust: "+status+" · "+s[0]+" Hz · "+s[1]+" ch\n"+ms+" / "+durationMs+" ms\nQueue "+(s[7]==0?0:s[6]+1)+"/"+s[7]+(error.isEmpty()?"":"\n"+error));
    }
    @Override protected void onStop(){if(engine!=null)engine.pause();super.onStop();} // no background claim in this lab
    @Override protected void onDestroy(){
        alive=false;if(engine!=null)engine.close(()->leave(token));else leave(token);
        io.execute(()->{for(File f:files)f.delete();files.clear();});io.shutdown();
        super.onDestroy();
    }
}
