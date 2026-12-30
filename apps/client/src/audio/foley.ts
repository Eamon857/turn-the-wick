import { timing } from '../art.ts';
import { roomTone,woodImpulse } from './room.ts';

export type Cue='paper'|'slam'|'chip'|'lever'|'lamp'|'bell'|'seal'|'knock'|'sand';
export interface SoundDesk {
  play(cue:Cue,semitones?:number):void;
  duck():void;
}

// 声场和短拟音共享总开关，语音、配乐各自独立。进入牌桌前不启动底噪。
class Foley implements SoundDesk {
  context?:AudioContext;
  private main?:GainNode;
  private details?:GainNode;
  private noise?:AudioBuffer;
  private muted=true;
  private paused=false;
  private seated=false;
  private blue=false;
  private speaking=false;
  private tone:ReturnType<typeof roomTone>|null=null;
  private prepare(ctx:AudioContext){
    const gain=this.main=ctx.createGain();
    const limiter=ctx.createDynamicsCompressor();
    limiter.threshold.value=-15;limiter.ratio.value=8;
    gain.gain.value=timing.audio.effectsGain;
    gain.connect(limiter).connect(ctx.destination);
    const details=this.details=ctx.createGain();
    const warmth=ctx.createBiquadFilter();
    warmth.type='lowpass';warmth.frequency.value=3600;warmth.Q.value=.65;
    const dry=ctx.createGain(),wet=ctx.createGain();
    dry.gain.value=1-timing.audio.roomWet;wet.gain.value=timing.audio.roomWet;
    const reverb=ctx.createConvolver();
    const ir=ctx.createBuffer(2,Math.floor(ctx.sampleRate*timing.audio.roomTailSeconds),ctx.sampleRate);
    for(let channel=0;channel<ir.numberOfChannels;channel++)woodImpulse(ir.getChannelData(channel),ctx.sampleRate,channel);
    reverb.normalize=false;
    reverb.buffer=ir;
    details.connect(warmth);
    warmth.connect(dry).connect(gain);
    warmth.connect(reverb).connect(wet).connect(gain);
    const buf=this.noise=ctx.createBuffer(1,Math.floor(ctx.sampleRate*3),ctx.sampleRate);
    const data=buf.getChannelData(0);
    for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
  }
  unlock(independent=false){
    if((this.muted&&!independent)||!globalThis.AudioContext||document.hidden)return;
    if(!this.context){
      try{this.context=new AudioContext();}catch{return;}
    }
    if(!independent&&(!this.main||this.paused)){
      if(!this.main)this.prepare(this.context);
      this.paused=false;
      this.mute(false);
    }
    if(this.context.state==='suspended')void this.context.resume().catch(()=>undefined);
  }
  mute(value:boolean){
    this.muted=value;
    if(this.main&&this.context)this.main.gain.setTargetAtTime(value||this.paused?0:timing.audio.effectsGain,this.context.currentTime,.008);
    this.room(this.seated,this.blue);
  }
  pause(){
    this.paused=true;
    this.mute(this.muted);
  }
  room(active:boolean,blue=false){
    this.seated=active;this.blue=blue;
    if(!active||this.muted||this.paused||document.hidden){
      this.tone?.stop();this.tone=null;return;
    }
    if(this.tone)this.tone.light(blue);
    else if(this.context&&this.noise&&this.main)this.tone=roomTone(this.context,this.noise,this.main,blue,this.speaking);
  }
  conversation(active:boolean){
    this.speaking=active;
    this.tone?.conversation(active);
  }
  duck(){
    this.tone?.duck();
    const ctx=this.context,amp=this.details;
    if(!ctx||!amp)return;
    const time=ctx.currentTime;
    amp.gain.cancelScheduledValues(time);
    amp.gain.setTargetAtTime(timing.audio.duckFloor,time,.018);
    amp.gain.setTargetAtTime(1,time+timing.suspenseSilenceLeadMs/1000,.046);
  }
  play(cue:Cue,semitones=0){
    const ctx=this.context,bus=this.details;
    if(this.muted||this.paused||document.hidden||!ctx||!bus)return;
    const k=Math.pow(2,semitones/12)*(1+timing.audio.pitchVariance*(2*Math.random()-1));
    const start=ctx.currentTime;
    function envelope(t:number,peak:number,duration:number){
      const g=ctx!.createGain();g.connect(bus!);
      g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(peak,t+.004);
      g.gain.exponentialRampToValueAtTime(.0001,t+duration);
      return g;
    }
    const hit=(hz:number,volume:number,duration:number,after=0)=>{
      const t=start+after;
      const osc=ctx.createOscillator();osc.frequency.setValueAtTime(hz*k,t);
      osc.frequency.exponentialRampToValueAtTime(hz*k*.88,t+duration);
      osc.connect(envelope(t,volume,duration));osc.start(t);osc.stop(t+duration+.01);
    };
    const scrape=(hz:number,volume:number,duration:number,after=0,q=.8)=>{
      const t=start+after;
      const source=ctx.createBufferSource();source.buffer=this.noise!;
      const band=ctx.createBiquadFilter();band.type='bandpass';band.Q.value=q;
      band.frequency.setValueAtTime(hz*k,t);band.frequency.exponentialRampToValueAtTime(hz*k*.4,t+duration);
      source.connect(band);band.connect(envelope(t,volume,duration));source.start(t,Math.random());source.stop(t+duration+.01);
    };
    const wooden=(after:number,power:number)=>{
      scrape(1420,.26*power,.082,after);hit(296,.18*power,.105,after);
      hit(timing.audio.woodHz,.48*power,.30,after+.004);
    };
    switch(cue){
      case 'paper':scrape(1950,.18,.15);scrape(2850,.09,.082,.03);break;
      case 'slam':scrape(2350,.12,.11);wooden(.034,.84);break;
      case 'knock':wooden(0,1.25);wooden(.118,.68);break;
      case 'chip':case 'bell':
        hit(880,.14,.28);hit(1680,.075,.16);hit(2340,.038,.18,.008);
        scrape(1950,.14,.038);if(cue==='chip')wooden(.026,.44);else hit(528,.13,.78,.018);break;
      case 'lever':
        for(let i=0;i<5;i++){scrape(1120+i*85,.20,.052,i*.047);hit(340,.085,.046,i*.047);}
        wooden(.24,1.05);break;
      case 'lamp':scrape(430,.32,.58);scrape(620,.16,.36,.08,3.2);hit(156,.08,.44);break;
      case 'seal':scrape(860,.22,.17);wooden(.03,.70);break;
      case 'sand':for(let i=0;i<7;i++)wooden(Math.random()*.3,.34);break;
    }
  }
}
export const foley=new Foley();
