/* Microphone capture only while explicit command recording is active. */
class LnVoicePcm extends AudioWorkletProcessor {
  constructor(){super();this.pending=new Float32Array(1600);this.used=0;this.port.onmessage=e=>{if(e.data==='flush'){this.send();this.port.postMessage({done:true});}};}
  send(){if(this.used){const data=this.pending.slice(0,this.used);this.pending.fill(0);this.used=0;this.port.postMessage({pcm:data.buffer},[data.buffer]);}}
  process(inputs){const in0=inputs[0]?.[0];if(in0){for(let i=0;i<in0.length;i++){this.pending[this.used++]=in0[i];if(this.used===this.pending.length)this.send();}}return true;}
}
registerProcessor('ln-voice-pcm',LnVoicePcm);
