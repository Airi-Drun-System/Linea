//! Streaming Symphonia 0.5.5 backend for MP3, FLAC and AAC in ISO MP4.
//! Exact PCM-frame seek. FLAC attempts indexed seek; lossy codecs decode-preroll
//! from start to preserve bit-reservoir/overlap state. No whole-song PCM cache.
use crate::playback::{Format,MAX_FRAMES};
use std::{fs::File,io,path::{Path,PathBuf}};
use symphonia::core::{
    audio::SampleBuffer,
    codecs::{Decoder,DecoderOptions,CodecType,CODEC_TYPE_MP3,CODEC_TYPE_FLAC,CODEC_TYPE_AAC},
    errors::Error,
    formats::{FormatOptions,FormatReader,SeekMode,SeekTo},
    io::{MediaSourceStream,MediaSourceStreamOptions},
    meta::{MetadataOptions,Limit},
    probe::Hint,
    units::TimeBase,
};
const MAX_FILE:u64=256*1024*1024;
const MAX_PACKET_BYTES:usize=1024*1024;
const MAX_PACKET_FRAMES:usize=65536;
const MAX_NON_AUDIO_PACKETS:usize=1024;
fn invalid(s:impl Into<String>)->io::Error{io::Error::new(io::ErrorKind::InvalidData,s.into())}
fn fail(e:Error)->io::Error{invalid(e.to_string())}
fn ts_to_frames(n:u64,t:Option<TimeBase>,rate:u32)->io::Result<u64>{
    match t{
        Some(t) if t.numer>0&&t.denom>0=>u64::try_from(u128::from(n)*u128::from(t.numer)*u128::from(rate)/u128::from(t.denom)).map_err(|_|invalid("duration overflow")),
        Some(_)=>Err(invalid("invalid timebase")),
        None=>Ok(n)
    }
}
pub struct Compressed{
    path:PathBuf,reader:Box<dyn FormatReader>,decoder:Box<dyn Decoder>,
    track:u32,codec:CodecType,time_base:Option<TimeBase>,start_ts:u64,
    format:Format,declared:u64,strict_duration:bool,position:u64,
    pending:Vec<i16>,offset:usize,eof:bool,expected_ts:Option<u64>,
}
impl Compressed{
    pub fn open(path:&Path)->io::Result<Self>{
        let source=File::open(path)?;
        let size=source.metadata()?.len();
        if size==0||size>MAX_FILE{return Err(invalid("compressed lab file size unsupported"));}
        let mss=MediaSourceStream::new(Box::new(source),MediaSourceStreamOptions{buffer_len:64*1024});
        // Probe bytes rather than filename: Android scratch document names are generic.
        let opts=FormatOptions{enable_gapless:true,..Default::default()};
        let meta=MetadataOptions{limit_metadata_bytes:Limit::Maximum(64*1024),limit_visual_bytes:Limit::Maximum(256*1024)};
        let reader=symphonia::default::get_probe().format(&Hint::new(),mss,&opts,&meta).map_err(fail)?.format;
        let track=reader.tracks().iter().find(|t|matches!(t.codec_params.codec,CODEC_TYPE_MP3|CODEC_TYPE_FLAC|CODEC_TYPE_AAC)).ok_or_else(||invalid("no supported compressed audio track"))?;
        let p=&track.codec_params;let decoder=symphonia::default::get_codecs().make(p,&DecoderOptions::default()).map_err(fail)?;let spec=*decoder.last_decoded().spec();let rate=p.sample_rate.unwrap_or(spec.rate);
        let channels=p.channels.or_else(||p.channel_layout.map(|l|l.into_channels())).unwrap_or(spec.channels).count();
        if !matches!(channels,1|2)||!(8000..=192000).contains(&rate){return Err(invalid("unsupported compressed PCM output"));}
        if p.max_frames_per_packet.is_some_and(|n|n>MAX_PACKET_FRAMES as u64){return Err(invalid("packet frame limit"));}
        let declared=ts_to_frames(p.n_frames.ok_or_else(||invalid("duration unavailable"))?,p.time_base,rate)?;
        if declared==0||declared>u64::from(rate)*4*3600{return Err(invalid("unsupported preview duration"));}

        let track_id=track.id;let codec=p.codec;let time_base=p.time_base;let start_ts=p.start_ts;
        let strict_duration=codec==CODEC_TYPE_FLAC||(codec==CODEC_TYPE_MP3&&p.delay.is_some()&&p.padding.is_some());
        let format=Format{rate,channels:channels as u16,bits:16,frames:declared,float:false};
        Ok(Self{path:path.to_owned(),reader,decoder,track:track_id,codec,time_base,start_ts,format,declared,strict_duration,position:0,pending:vec![],offset:0,eof:false,expected_ts:None})
    }
    pub fn format(&self)->Format{self.format}
    pub fn position(&self)->u64{self.position}
    pub fn is_eof(&self)->bool{self.eof}
    fn refill(&mut self)->io::Result<()>{
        self.pending.clear();self.offset=0;
        for _ in 0..MAX_NON_AUDIO_PACKETS{
            let packet=match self.reader.next_packet(){
                Ok(p)=>p,
                Err(Error::IoError(e)) if e.kind()==io::ErrorKind::UnexpectedEof=>{
                    // FLAC and gapless-tagged MPEG have exact frame counts. Other
                    // containers/CBR estimates tolerate one codec block plus a small
                    // percentage difference; larger undershoots are truncation.
                    let tolerance=if self.strict_duration{0}else{2048.max(self.declared/20)};
                    if self.position.saturating_add(tolerance)<self.declared{return Err(invalid("compressed stream ended early"));}
                    if self.position==0{return Err(invalid("empty compressed audio"));}
                    self.format.frames=self.position;self.eof=true;return Ok(());
                }
                Err(e)=>return Err(fail(e)),
            };
            if packet.track_id()!=self.track{continue;}
            if let Some(ts)=self.expected_ts.take(){if packet.ts()!=ts{return Err(invalid("seek point mismatch"));}}
            if packet.data.len()>MAX_PACKET_BYTES{return Err(invalid("compressed packet too large"));}
            let decoded=self.decoder.decode(&packet).map_err(fail)?;
            let spec=*decoded.spec();
            if spec.rate!=self.format.rate||spec.channels.count()!=self.format.channels as usize{return Err(invalid("midstream format change"));}
            if decoded.capacity()>MAX_PACKET_FRAMES||decoded.frames()>MAX_PACKET_FRAMES{return Err(invalid("decoded packet too large"));}
            if decoded.frames()==0{continue;}
            let mut pcm=SampleBuffer::<i16>::new(decoded.capacity() as u64,spec);
            // MP3 decoder already applies packet trim; avoid trimming twice.
            pcm.copy_interleaved_ref(decoded);
            self.pending.extend_from_slice(pcm.samples());
            if self.pending.len()%self.format.channels as usize!=0{return Err(invalid("unaligned decoded audio"));}
            return Ok(());
        }
        Err(invalid("no decodable audio packets"))
    }
    pub fn read_pcm(&mut self,n:usize)->io::Result<Vec<i16>>{
        let channels=self.format.channels as usize;let count=n.min(MAX_FRAMES)*channels;
        let mut out=Vec::with_capacity(count);
        while out.len()<count&&!self.eof{
            if self.offset==self.pending.len(){self.refill()?;if self.eof{break;}}
            let take=(count-out.len()).min(self.pending.len()-self.offset);
            out.extend_from_slice(&self.pending[self.offset..self.offset+take]);
            self.offset+=take;self.position+=u64::try_from(take/channels).map_err(|_|invalid("position overflow"))?;
            self.format.frames=self.format.frames.max(self.position);
            if self.position>u64::from(self.format.rate)*4*3600{return Err(invalid("decoded duration limit"));}
        }
        Ok(out)
    }
    fn discard(&mut self,target:u64)->io::Result<u64>{
        while self.position<target&&!self.eof{
            let step=(target-self.position).min(MAX_FRAMES as u64) as usize;
            if self.read_pcm(step)?.is_empty(){break;}
        }
        Ok(self.position)
    }
    pub fn seek_frame(&mut self,frame:u64)->io::Result<u64>{
        let target=frame.min(self.format.frames);
        if target==self.position{return Ok(target);}
        // Exact lossless indexed seek where v0.5.5 returns an earlier/equal frame.
        // If a bad seek point/packet is encountered use reset+streaming preroll.
        if self.codec==CODEC_TYPE_FLAC&&self.start_ts==0&&self.time_base.is_some_and(|t|t.numer==1&&t.denom==self.format.rate)&&target>0&&target<self.format.frames{
            let mut fast=Self::open(&self.path)?;
            if let Ok(at)=fast.reader.seek(SeekMode::Accurate,SeekTo::TimeStamp{ts:target,track_id:fast.track}){
                if at.actual_ts<=target&&at.track_id==fast.track{
                    fast.decoder.reset();fast.position=at.actual_ts;fast.expected_ts=Some(at.actual_ts);
                    if let Ok(actual)=fast.discard(target){if actual==target{*self=fast;return Ok(actual);}}
                }
            }
        }
        // Compressed codecs have history (e.g. MP3 reservoir / AAC overlap).
        // Recreate decoder, discard at most 4096 frames per read, never buffer song.
        // Do this transactionally: on error old decoder remains valid.
        let mut fresh=Self::open(&self.path)?;
        let actual=fresh.discard(target)?;
        *self=fresh;Ok(actual)
    }
}

#[cfg(test)]
mod tests{
use super::*;
use crate::playback::Wav;
fn fixture(n:&str)->PathBuf{Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures").join(n)}
fn all(d:&mut Compressed)->Vec<i16>{let mut x=vec![];loop{let chunk=d.read_pcm(usize::MAX).unwrap();assert!(chunk.len()<=MAX_FRAMES*d.format().channels as usize);if chunk.is_empty(){break;}x.extend(chunk);}x}
#[test]fn formats_and_exact_seek(){
    for n in ["probe.mp3","probe.flac","probe.m4a"] {
        let mut d=Compressed::open(&fixture(n)).unwrap();
        let f=d.format();assert_eq!(f.rate,16000,"{}",n);assert_eq!(f.channels,1,"{}",n);
        assert!((9600..=14000).contains(&f.frames),"{} duration {}",n,f.frames);
        let pcm=all(&mut d);assert!((9600..=14000).contains(&pcm.len()),"{} decoded {}",n,pcm.len());
        assert_eq!(d.format().frames,pcm.len() as u64);assert!(d.is_eof());
        let target=4771;
        assert_eq!(d.seek_frame(target).unwrap(),target,"{}",n);
        assert_eq!(d.read_pcm(777).unwrap(),pcm[target as usize..target as usize+777],"{}",n);
        assert_eq!(d.seek_frame(100).unwrap(),100,"{}",n);assert_eq!(d.read_pcm(333).unwrap(),pcm[100..433],"{}",n);
        assert_eq!(d.seek_frame(0).unwrap(),0);assert_eq!(d.read_pcm(32).unwrap(),pcm[..32]);
        eprintln!("{} {} frames {} Hz {}ch",n,pcm.len(),f.rate,f.channels);
        if n.ends_with("flac"){
            let mut wave=Wav::new(File::open(fixture("probe.wav")).unwrap()).unwrap();
            let mut exact=vec![];loop{let part=wave.read_pcm(MAX_FRAMES).unwrap();if part.is_empty(){break;}exact.extend(part);}
            assert_eq!(pcm,exact,"FLAC lossless samples must match WAV");
        }
    }
}
#[test]fn bad_files(){
    let dir=std::env::temp_dir().join(format!("linea-compressed-{}",std::process::id()));std::fs::create_dir_all(&dir).unwrap();
    let bad=dir.join("bad.mp3");std::fs::write(&bad,[0;32]).unwrap();assert!(Compressed::open(&bad).is_err());
    let path=dir.join("truncated.flac");let bytes=std::fs::read(fixture("probe.flac")).unwrap();std::fs::write(&path,&bytes[..bytes.len()-300]).unwrap();
    let result=(||->io::Result<()>{let mut x=Compressed::open(&path)?;loop{if x.read_pcm(MAX_FRAMES)?.is_empty(){return Ok(());}}})();
    assert!(result.is_err(),"truncation must not look like complete FLAC");
    std::fs::remove_dir_all(dir).unwrap();
}
#[test]fn stereo_rate_and_frame_units(){
    for n in ["stereo.mp3","stereo.flac","stereo.m4a"]{
        let mut d=Compressed::open(&fixture(n)).unwrap();
        assert_eq!(d.format().rate,44100);assert_eq!(d.format().channels,2);
        let pcm=all(&mut d);
        assert_eq!(d.format().frames,pcm.len() as u64/2);
        assert!((8000..=12000).contains(&(pcm.len()/2)),"{}",n);
        assert!(pcm.chunks_exact(2).any(|x|x[0]!=x[1]),"stereo not downmixed: {}",n);
        d.seek_frame(4501).unwrap();
        assert_eq!(d.read_pcm(77).unwrap(),pcm[9002..9156],"{}",n);
    }
}

}
