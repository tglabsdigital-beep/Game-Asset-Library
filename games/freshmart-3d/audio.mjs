import data from './audio.generated.json';
export class StoreAudio{
 constructor(){this.ctx=null;this.buffers=new Map();this.active=new Set();this.music=null;this.ready=false;this.vol={master:.8,music:.35,sfx:.65};try{Object.assign(this.vol,JSON.parse(localStorage.getItem('freshmart-audio')||'{}'))}catch{}}
 async unlock(){if(!this.ctx){this.ctx=new AudioContext();this.master=this.ctx.createGain();this.sfx=this.ctx.createGain();this.bgm=this.ctx.createGain();this.sfx.connect(this.master);this.bgm.connect(this.master);this.master.connect(this.ctx.destination);this.apply();this.loading=Promise.all(Object.entries(data).map(async([k,v])=>{const b=Uint8Array.from(atob(v.split(',')[1]),c=>c.charCodeAt(0));this.buffers.set(k,await this.ctx.decodeAudioData(b.buffer))})).then(()=>{this.ready=true;document.body.dataset.audio='ready';return true}).catch(e=>{document.body.dataset.audio='error';console.error(e);return false})}await this.ctx.resume();return this.loading}
 apply(){if(!this.ctx)return;for(const [k,n] of [['master',this.master],['sfx',this.sfx],['music',this.bgm]])n.gain.setTargetAtTime(this.vol[k],this.ctx.currentTime,.05)}
 set(k,v){this.vol[k]=Math.max(0,Math.min(1,v));this.apply();try{localStorage.setItem('freshmart-audio',JSON.stringify(this.vol))}catch{}}
 play(k,volume=1,rate=1){if(!this.ready||this.ctx.state!=='running'||this.active.size>=12||!this.buffers.has(k))return;const src=this.ctx.createBufferSource(),gain=this.ctx.createGain();src.buffer=this.buffers.get(k);src.playbackRate.value=rate;gain.gain.value=volume;src.connect(gain);gain.connect(this.sfx);this.active.add(src);src.onended=()=>{this.active.delete(src);src.disconnect();gain.disconnect()};src.start()}
 startMusic(){if(!this.ready||this.music)return;const src=this.ctx.createBufferSource();src.buffer=this.buffers.get('musicMenu');src.loop=true;src.connect(this.bgm);src.start();this.music=src}
 suspend(){this.ctx?.suspend()}
 resume(){this.ctx?.resume()}
}
