import timing from '../../../../specs/tech-art/juice_timings.json' with {type:'json'};

const cfg=timing.audio;

// 直达声另走干声通道。木墙的头几次反射错开左右耳，后面只留下迅速衰减的暗尾音。
export function woodImpulse(samples:Float32Array,rate:number,channel:number,random=Math.random){
  const first=Math.round(rate*cfg.reflectionsMs[0]!/1000);
  let low=0,energy=0;
  for(let i=first;i<samples.length;i++){
    low=.71*low+.29*(2*random()-1);
    samples[i]=low*.17*(1-i/samples.length)**3;
  }
  cfg.reflectionsMs.forEach((ms,n)=>{
    const offset=Math.round(rate*(ms+channel*.57)/1000);
    samples[offset]=(n%2?-1:1)*.78**n;
  });
  // 单位能量使不同设备的湿声比例一致。
  for(const v of samples)energy+=v*v;
  const scale=1/Math.sqrt(energy);
  for(let i=first;i<samples.length;i++)samples[i]=samples[i]!*scale;
}

// 两层气流共用一段无音高的噪声。慢振荡器只接音量参数，不进入听觉通道。
export function roomTone(ctx:AudioContext,noise:AudioBuffer,out:GainNode,blue:boolean,speaking:boolean){
  const wind=ctx.createBufferSource();
  wind.buffer=noise;
  wind.loop=true;
  const volume=ctx.createGain(),hush=ctx.createGain();
  volume.gain.value=0;
  volume.connect(hush).connect(out);
  const sources:AudioScheduledSourceNode[]=[wind];
  function layer(hz:number,gain:number,rate:number,depth:number){
    const band=ctx.createBiquadFilter();
    band.type='bandpass';band.frequency.value=hz;band.Q.value=.74;
    const level=ctx.createGain();
    level.gain.value=gain;
    wind.connect(band).connect(level).connect(volume);
    const lfo=ctx.createOscillator(),amount=ctx.createGain();
    lfo.frequency.value=rate;
    amount.gain.value=gain*depth;
    lfo.connect(amount).connect(level.gain);
    lfo.start();
    sources.push(lfo);
    return band.frequency;
  }
  const air=layer(blue?cfg.blueAirHz:cfg.airHz,1,cfg.breathHz,.14);
  const wick=layer(blue?cfg.blueWickHz:cfg.wickHz,cfg.wickGain,cfg.flutterHz,.08);
  const gain=()=>cfg.roomGain*(speaking?timing.score.voiceGain:1);
  volume.gain.setTargetAtTime(gain(),ctx.currentTime,cfg.roomFadeSeconds);
  wind.onended=()=>{
    for(const source of sources)source.disconnect();
    volume.disconnect();hush.disconnect();
  };
  wind.start();
  return {
    light(next:boolean){
      if(blue===next)return;
      blue=next;
      const t=ctx.currentTime,glide=timing.filterFadeMs/3000;
      air.setTargetAtTime(blue?cfg.blueAirHz:cfg.airHz,t,glide);
      wick.setTargetAtTime(blue?cfg.blueWickHz:cfg.wickHz,t,glide);
    },
    conversation(active:boolean){
      if(speaking===active)return;
      speaking=active;
      volume.gain.setTargetAtTime(gain(),ctx.currentTime,active?timing.score.speechAttackSeconds:timing.score.speechReleaseSeconds);
    },
    duck(){
      // 开箱留白和语音压低使用两个增益，恢复时不会盖过仍在说话的玩家。
      const t=ctx.currentTime;
      hush.gain.cancelScheduledValues(t);
      hush.gain.setTargetAtTime(0,t,cfg.duckAttackSeconds);
      hush.gain.setTargetAtTime(1,t+timing.suspenseSilenceLeadMs/1000,cfg.duckReleaseSeconds);
    },
    stop(){
      const t=ctx.currentTime;
      volume.gain.cancelScheduledValues(t);
      volume.gain.setTargetAtTime(0,t,.004);
      for(const source of sources)source.stop(t+.024);
    }
  };
}
