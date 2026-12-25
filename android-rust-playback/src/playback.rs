//! Local, bounded-memory PCM transport. No network, no stable library writes.
use std::{fs::File, io::{self, Read, Seek, SeekFrom}, path::{Path, PathBuf}};
pub(crate) const MAX_FRAMES: usize=4096;
const MAX_TRACKS:usize=64;
const MAX_CHUNKS:usize=4096;
fn invalid(s:&'static str)->io::Error{io::Error::new(io::ErrorKind::InvalidData,s)}
fn le16(x:&[u8])->u16{u16::from_le_bytes([x[0],x[1]])}
fn le32(x:&[u8])->u32{u32::from_le_bytes([x[0],x[1],x[2],x[3]])}

#[derive(Clone,Copy,Debug,PartialEq,Eq)]
pub struct Format{pub rate:u32,pub channels:u16,pub bits:u16,pub frames:u64,pub float:bool}
pub struct Wav<R:Read+Seek>{source:R,format:Format,data:u64,position:u64}
impl<R:Read+Seek> Wav<R>{
    pub fn new(mut source:R)->io::Result<Self>{
        let size=source.seek(SeekFrom::End(0))?;
        source.seek(SeekFrom::Start(0))?;
        let mut head=[0;12];source.read_exact(&mut head)?;
        if &head[..4]!=b"RIFF"||&head[8..]!=b"WAVE"{return Err(invalid("not RIFF WAVE"));}
        let end=8+le32(&head[4..8]) as u64;
        if end<12||end>size{return Err(invalid("RIFF length"));}
        let mut at=12;let mut fmt=None;let mut data=None;let mut chunks=0;
        while at<end{
            chunks+=1;
            if chunks>MAX_CHUNKS||end-at<8{return Err(invalid("invalid chunk table"));}
            source.seek(SeekFrom::Start(at))?;
            let mut ch=[0;8];source.read_exact(&mut ch)?;
            let n=le32(&ch[4..]) as u64;
            let off=at+8;
            let stop=off.checked_add(n).ok_or_else(||invalid("chunk overflow"))?;
            let next=stop.checked_add(n&1).ok_or_else(||invalid("chunk overflow"))?;
            if next>end{return Err(invalid("truncated chunk"));}
            if &ch[..4]==b"fmt "{
                if n<16||fmt.is_some(){return Err(invalid("invalid format chunk"));}
                let mut f=[0;16];source.read_exact(&mut f)?;
                let tag=le16(&f[..2]);let channels=le16(&f[2..4]);let rate=le32(&f[4..8]);let bytes=le32(&f[8..12]);let align=le16(&f[12..14]);let bits=le16(&f[14..16]);
                let supported=(tag==1&&matches!(bits,8|16|24|32))||(tag==3&&bits==32);
                if !supported||!matches!(channels,1|2)||!(8000..=192000).contains(&rate)||align!=channels*(bits/8)||bytes!=rate*u32::from(align){return Err(invalid("unsupported PCM format"));}
                fmt=Some((Format{rate,channels,bits,frames:0,float:tag==3},u64::from(align)));
            }else if &ch[..4]==b"data"{
                if data.is_some(){return Err(invalid("duplicate data"));}
                data=Some((off,n));
            }
            at=next;
        }
        let (mut format,align)=fmt.ok_or_else(||invalid("missing format"))?;
        let (data,bytes)=data.ok_or_else(||invalid("missing data"))?;
        if bytes==0||bytes%align!=0{return Err(invalid("unaligned/empty PCM"));}
        format.frames=bytes/align;
        source.seek(SeekFrom::Start(data))?;
        Ok(Self{source,format,data,position:0})
    }
    pub fn format(&self)->Format{self.format}
    pub fn position(&self)->u64{self.position}
    pub fn seek_frame(&mut self,frame:u64)->io::Result<u64>{
        let f=frame.min(self.format.frames);
        let bytes=u64::from(self.format.channels*self.format.bits/8);
        self.source.seek(SeekFrom::Start(self.data+f*bytes))?;
        self.position=f;Ok(f)
    }
    pub fn read_pcm(&mut self,request:usize)->io::Result<Vec<i16>>{
        let f=self.format;
        let n=(request.min(MAX_FRAMES) as u64).min(f.frames-self.position) as usize;
        let stride=(f.bits/8) as usize;let samples=n*f.channels as usize;
        let mut buf=[0u8;MAX_FRAMES*2*4];
        self.source.read_exact(&mut buf[..samples*stride])?;
        let mut out=Vec::with_capacity(samples);
        for s in buf[..samples*stride].chunks_exact(stride){
            let v=if f.float {
                let x=f32::from_le_bytes(s.try_into().unwrap());
                if !x.is_finite(){return Err(invalid("nonfinite PCM"));}
                (x.clamp(-1.,1.)*32768.).round().clamp(-32768.,32767.) as i16
            }else{match f.bits{
                8=>((s[0] as i32-128)*256) as i16,
                16=>i16::from_le_bytes(s.try_into().unwrap()),
                24=>(i32::from_le_bytes([0,s[0],s[1],s[2]])>>16) as i16,
                32=>(i32::from_le_bytes(s.try_into().unwrap())>>16) as i16,
                _=>return Err(invalid("unsupported bits"))
            }};
            out.push(v);
        }
        self.position+=n as u64;Ok(out)
    }
}

#[derive(Clone,Copy,Debug,Eq,PartialEq)]
#[repr(i64)]
pub enum State{Empty=0,Paused=1,Playing=2,Draining=3,Ended=4,Error=5}
enum Backend{Wav(Wav<File>),Compressed(crate::compressed::Compressed)}
impl Backend{
    fn open(path:&Path)->io::Result<Self>{
        let mut f=File::open(path)?;
        let mut h=[0;12];f.read_exact(&mut h)?;f.seek(SeekFrom::Start(0))?;
        if &h[..4]==b"RIFF"&&&h[8..]==b"WAVE"{return Ok(Self::Wav(Wav::new(f)?));}
        drop(f);Ok(Self::Compressed(crate::compressed::Compressed::open(path)?))
    }
    fn format(&self)->Format{match self{Self::Wav(w)=>w.format(),Self::Compressed(c)=>c.format()}}
    fn position(&self)->u64{match self{Self::Wav(w)=>w.position(),Self::Compressed(c)=>c.position()}}
    fn is_eof(&self)->bool{match self{Self::Wav(w)=>w.position()==w.format().frames,Self::Compressed(c)=>c.is_eof()}}
    fn seek_frame(&mut self,frame:u64)->io::Result<u64>{match self{Self::Wav(w)=>w.seek_frame(frame),Self::Compressed(c)=>c.seek_frame(frame)}}
    fn read_pcm(&mut self,frames:usize)->io::Result<Vec<i16>>{match self{Self::Wav(w)=>w.read_pcm(frames),Self::Compressed(c)=>c.read_pcm(frames)}}
}
pub struct Player{queue:Vec<PathBuf>,index:usize,decoder:Option<Backend>,state:State,rendered:u64}
impl Default for Player{fn default()->Self{Self{queue:vec![],index:0,decoder:None,state:State::Empty,rendered:0}}}
impl Player{
    pub fn clear(&mut self){*self=Self::default();}
    pub fn append(&mut self,path:&Path)->io::Result<()>{
        if self.queue.len()>=MAX_TRACKS{return Err(invalid("queue limit"));}
        let wav=Backend::open(path)?;
        self.queue.push(path.to_owned());
        if self.decoder.is_none(){self.index=self.queue.len()-1;self.decoder=Some(wav);self.state=State::Paused;self.rendered=0;}
        Ok(())
    }
    pub fn select(&mut self,index:usize)->io::Result<()>{
        let p=self.queue.get(index).ok_or_else(||invalid("queue bounds"))?;
        let wav=Backend::open(p)?;
        self.decoder=Some(wav);self.state=State::Paused;self.index=index;self.rendered=0;Ok(())
    }
    pub fn step(&mut self,d:i32)->io::Result<bool>{
        let Some(i)=self.index.checked_add_signed(d as isize) else{return Ok(false)};
        if i>=self.queue.len(){return Ok(false);}
        self.select(i)?;Ok(true)
    }
    pub fn play(&mut self)->io::Result<()>{
        let wav=self.decoder.as_mut().ok_or_else(||invalid("no local track"))?;
        if self.state==State::Error{return Err(invalid("decoder failed"));}
        if self.state==State::Ended{wav.seek_frame(0)?;self.rendered=0;}
        self.state=if wav.is_eof(){State::Draining}else{State::Playing};Ok(())
    }
    pub fn pause(&mut self){if matches!(self.state,State::Playing|State::Draining){self.state=State::Paused;}}
    pub fn seek(&mut self,frame:u64)->io::Result<u64>{
        let wav=self.decoder.as_mut().ok_or_else(||invalid("no local track"))?;
        let remain_playing=matches!(self.state,State::Playing|State::Draining);
        self.rendered=wav.seek_frame(frame)?;
        self.state=if remain_playing{if wav.is_eof(){State::Draining}else{State::Playing}}else{State::Paused};
        Ok(self.rendered)
    }
    pub fn pull(&mut self,frames:usize)->io::Result<Vec<i16>>{
        if self.state!=State::Playing{return Ok(vec![]);}
        let wav=self.decoder.as_mut().ok_or_else(||invalid("no local track"))?;
        match wav.read_pcm(frames){
            Ok(pcm)=>{if wav.is_eof(){self.state=State::Draining;}Ok(pcm)}
            Err(e)=>{self.state=State::Error;Err(e)}
        }
    }
    // OS supplies rendered (not merely submitted) frame position, relative to file start.
    pub fn report_rendered(&mut self,absolute:u64){
        if let Some(wav)=&self.decoder{
            self.rendered=absolute.min(wav.position()).max(self.rendered);
            if self.state==State::Draining&&self.rendered>=wav.format().frames{self.state=State::Ended;}
        }
    }
    pub fn snapshot(&self)->[i64;8]{
        let (rate,channels,total,decode)=self.decoder.as_ref().map(|d|{let f=d.format();(f.rate as i64,f.channels as i64,f.frames as i64,d.position() as i64)}).unwrap_or((0,0,0,0));
        [rate,channels,total,decode,self.rendered as i64,self.state as i64,self.index as i64,self.queue.len() as i64]
    }
}

#[cfg(test)]
mod tests{
use super::*;use std::io::Cursor;
fn wave(rate:u32,ch:u16,bits:u16,tag:u16,data:&[u8])->Vec<u8>{
    let mut b=vec![];b.extend(b"RIFF");b.extend((36+data.len() as u32+(data.len()&1) as u32).to_le_bytes());b.extend(b"WAVEfmt ");b.extend(16u32.to_le_bytes());
    let align=ch*(bits/8);b.extend(tag.to_le_bytes());b.extend(ch.to_le_bytes());b.extend(rate.to_le_bytes());b.extend((rate*u32::from(align)).to_le_bytes());b.extend(align.to_le_bytes());b.extend(bits.to_le_bytes());b.extend(b"data");b.extend((data.len() as u32).to_le_bytes());b.extend(data);if data.len()&1!=0{b.push(0);}b
}
#[test]fn chunk_and_seek(){
    let samples:Vec<i16>=(0..20_000).map(|x|x as i16-10000).collect();
    let bytes=samples.iter().flat_map(|x|x.to_le_bytes()).collect::<Vec<_>>();
    let mut w=Wav::new(Cursor::new(wave(48_000,2,16,1,&bytes))).unwrap();
    assert_eq!(w.format().frames,10_000);assert_eq!(w.format().rate,48000);
    assert_eq!(w.read_pcm(usize::MAX).unwrap(),samples[..8192]);assert_eq!(w.position(),4096);
    assert_eq!(w.seek_frame(1234).unwrap(),1234);assert_eq!(w.read_pcm(11).unwrap(),samples[2468..2490]);
    assert_eq!(w.seek_frame(u64::MAX).unwrap(),10_000);assert!(w.read_pcm(1).unwrap().is_empty());
}
#[test]fn pcm_formats(){
    for (bits,tag,bytes) in [(8,1,vec![0,128,255]),(16,1,vec![0,128,0,0,255,127]),(24,1,vec![0,0,128,0,0,0,0,255,127]),(32,1,vec![0,0,0,128,0,0,0,0,0,0,255,127]),(32,3,[-1f32,0.,1.].iter().flat_map(|x|x.to_le_bytes()).collect())]{
        let mut w=Wav::new(Cursor::new(wave(8000,1,bits,tag,&bytes))).unwrap();
        let out=w.read_pcm(3).unwrap();assert_eq!(out[0],-32768);assert_eq!(out[1],0);assert_eq!(out[2],if bits==8{32512}else if bits==24||tag==1&&bits==32{32767}else{32767});
    }
}
#[test]fn malformed_truncated(){
    let w=wave(8000,1,16,1,&[0,1,2,3]);
    for n in 0..w.len(){assert!(Wav::new(Cursor::new(w[..n].to_vec())).is_err());}
    let mut a=w.clone();a[40..44].copy_from_slice(&u32::MAX.to_le_bytes());assert!(Wav::new(Cursor::new(a)).is_err());
    assert!(Wav::new(Cursor::new(wave(8000,3,16,1,&[0;6]))).is_err());
    assert!(Wav::new(Cursor::new(wave(8000,1,16,1,&[0]))).is_err());
}
#[test]fn nonfinite_pcm(){
    let mut w=Wav::new(Cursor::new(wave(8000,1,32,3,&f32::NAN.to_le_bytes()))).unwrap();assert!(w.read_pcm(1).is_err());
}
#[test]fn queue_transport_and_drain(){
    let root=std::env::temp_dir().join(format!("linea-rust-playback-{}",std::process::id()));std::fs::create_dir_all(&root).unwrap();
    let a=root.join("a.wav");let b=root.join("b.wav");
    std::fs::write(&a,wave(8000,1,16,1,&[1,0,2,0,3,0,4,0])).unwrap();
    std::fs::write(&b,wave(48000,2,16,1,&[5,0,6,0,7,0,8,0])).unwrap();
    let mut p=Player::default();assert!(p.play().is_err());p.append(&a).unwrap();p.append(&b).unwrap();
    assert_eq!(p.snapshot(),[8000,1,4,0,0,1,0,2]);p.play().unwrap();assert_eq!(p.pull(2).unwrap(),[1,2]);p.report_rendered(1);
    p.pause();assert!(p.pull(2).unwrap().is_empty());assert_eq!(p.snapshot()[4],1);
    p.seek(2).unwrap();p.play().unwrap();assert_eq!(p.pull(99).unwrap(),[3,4]);assert_eq!(p.snapshot()[5],3);
    p.report_rendered(3);assert_eq!(p.snapshot()[5],3);p.report_rendered(4);assert_eq!(p.snapshot()[5],4);
    assert!(p.step(1).unwrap());assert_eq!(p.snapshot(),[48000,2,2,0,0,1,1,2]);p.play().unwrap();assert_eq!(p.pull(1).unwrap(),[5,6]);assert!(!p.step(1).unwrap());
    p.clear();std::fs::remove_dir_all(root).unwrap();
}
#[test]fn mixed_queue_and_compressed_drain(){
    let base=Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures");
    let mut p=Player::default();for n in ["probe.wav","probe.mp3","probe.flac","probe.m4a"]{p.append(&base.join(n)).unwrap();}
    for i in 0..4{
        p.select(i).unwrap();p.play().unwrap();
        let mut frames=0u64;while p.snapshot()[5]==2{
            let out=p.pull(MAX_FRAMES).unwrap();frames+=out.len() as u64;
            assert!(frames<20000);
        }
        assert_eq!(p.snapshot()[5],3);assert_eq!(p.snapshot()[2],frames as i64);
        p.report_rendered(frames-1);assert_eq!(p.snapshot()[5],3);
        p.report_rendered(frames);assert_eq!(p.snapshot()[5],4);
    }
}

}
