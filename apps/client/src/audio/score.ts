import {timing} from '../art.ts';
import {siteData} from '../storage.ts';
import {foley} from './foley.ts';
import {ScorePlan,type Scene} from './plan.ts';

const cfg=timing.score;
type Track=keyof typeof cfg.tracks;
type Playback={source:AudioBufferSourceNode;envelope:GainNode;ends:number};
type ScoreState={
  auto:boolean; title:Track|null; loading:boolean; level:number; failure:string;
};
const idle={title:null,loading:false,failure:''};
const savedLevel=Number(siteData.getItem('lantern.musicLevel')??cfg.volumePercent);

// 共享 AudioContext，但配乐、动作拟音、人声各有自己的增益，互不打开。
// 首页只在有效入席手势中解锁，拿到首份桌面快照才选曲。原始 PCM 仅在内存缓存。
class Score {
  private state:ScoreState={...idle,level:Number.isInteger(savedLevel)&&savedLevel>=0&&savedLevel<=100?savedLevel:cfg.volumePercent,auto:false};
  private listeners=new Set<()=>void>();
  private plan=new ScorePlan();
  private cancel:AbortController|null=null;
  private active:Playback|null=null;
  private fading=new Set<Playback>();
  private buffers=new Map<Track,AudioBuffer>();
  private output:GainNode|null=null;
  private voice:GainNode|null=null;
  private speaking=false;
  private fadeEnd=0;
  private pending=0;
  private awaitingGesture=true;
  snapshot=()=>this.state;
  subscribe=(listener:()=>void)=>{
    this.listeners.add(listener);return ()=>{this.listeners.delete(listener);};
  };
  private write(change:Partial<ScoreState>){
    this.state={...this.state,...change};
    this.listeners.forEach(f=>f());
  }
  private unlock(){
    foley.unlock(true);
    const ctx=foley.context;
    if(!ctx)throw Error('当前浏览器没有音频服务');
    if(!this.output){
      const silk=ctx.createBiquadFilter();
      silk.type='lowpass';silk.frequency.value=6400;silk.Q.value=.55;
      this.output=ctx.createGain();
      this.output.gain.value=this.state.level/100;
      this.voice=ctx.createGain();
      this.voice.gain.value=this.speaking?cfg.voiceGain:1;
      this.output.connect(silk).connect(this.voice).connect(ctx.destination);
    }
    return ctx;
  }
  volume=(percent:number)=>{
    if(!Number.isFinite(percent))return;
    const level=Math.max(0,Math.min(100,Math.round(percent)));
    siteData.setItem('lantern.musicLevel',String(level));
    this.write({level});
    const ctx=foley.context;
    if(ctx&&this.output)this.output.gain.setTargetAtTime(level/100,ctx.currentTime,cfg.volumeGlideSeconds);
  };
  conversation=(active:boolean)=>{
    if(this.speaking===active)return;
    this.speaking=active;
    const ctx=foley.context;
    if(!ctx||!this.voice)return;
    this.voice.gain.setTargetAtTime(active?cfg.voiceGain:1,ctx.currentTime,active?cfg.speechAttackSeconds:cfg.speechReleaseSeconds);
  };
  private hush(seconds:number){
    ++this.pending;
    this.cancel?.abort();this.cancel=null;
    const ctx=foley.context;
    if(ctx){
      const t=ctx.currentTime;
      if(this.active)this.fading.add(this.active);
      this.active=null;
      this.fadeEnd=t;
      for(const tail of this.fading){
        const {source,envelope}=tail;
        tail.ends=Math.max(t,Math.min(tail.ends,t+seconds));
        const value=envelope.gain.value;
        envelope.gain.cancelScheduledValues(t);
        envelope.gain.setValueAtTime(value,t);
        if(tail.ends>t)envelope.gain.linearRampToValueAtTime(0,tail.ends);
        else envelope.disconnect();
        source.stop(tail.ends);
        this.fadeEnd=Math.max(this.fadeEnd,tail.ends);
      }
    }
    if(this.state.loading||this.state.title||this.state.failure)this.write(idle);
  }
  stop=()=>{
    this.awaitingGesture=false;
    this.hush(document.hidden?0:cfg.pauseMs/1000);
    if(this.state.auto)this.write({auto:false});
    this.plan=new ScorePlan();
  };
  // 断线、退到后台会打断播放。只记住之前的随局模式，试听和主动关闭都不会自动续播。
  pause=()=>{
    const follow=this.state.auto||this.awaitingGesture;
    this.stop();
    this.awaitingGesture=follow;
  };
  resume=(scene:Scene|null)=>{
    if(!this.awaitingGesture||document.hidden)return;
    this.arm();
    this.follow(scene);
  };
  suspense=()=>{
    if(this.state.auto)this.hush(timing.suspenseSilenceLeadMs/1000);
  };
  follow=(scene:Scene|null)=>{
    if(!this.state.auto)return;
    const cue=this.plan.step(scene,performance.now()/1000);
    if(!cue)return;
    if(cue==='quiet'){this.hush(cfg.releaseSeconds);return;}
    if(cue==='overture')void this.play('halfmoon');
    else {
      const [start,end]=cfg.phrases[cue];
      void this.play('intrigue',start!,end!);
    }
  };
  private begin(){
    try{this.unlock();}
    catch{this.write({failure:'此浏览器暂时无法播放'});return false;}
    this.write({auto:true,failure:''});
    return true;
  }
  arm=()=>{
    this.awaitingGesture=false;
    if(this.state.auto||this.state.title||!this.state.level)return;
    const pref=siteData.getItem('lantern.music');
    // 旧版只有音效开关。尊重已经选择安静的玩家，明确开启过音乐后再分开记忆。
    if(pref==='off'||(pref===null&&siteData.getItem('lantern.effects')==='off'))return;
    if(this.begin())siteData.setItem('lantern.music','on');
  };
  manual=(enabled:boolean,scene:Scene|null=null)=>{
    siteData.setItem('lantern.music',enabled?'on':'off');
    this.stop();
    if(enabled&&this.begin())this.follow(scene);
  };
  preview=(track:Track,position=0)=>{
    this.stop();
    void this.play(track,position);
  };
  private async play(track:Track,position=0,end=cfg.tracks[track].seconds){
    this.hush(this.state.auto?cfg.releaseSeconds:cfg.pauseMs/1000);
    const id=this.pending;
    const controller=this.cancel=new AbortController();
    this.write({title:track,loading:true,failure:''});
    const timeout=window.setTimeout(()=>controller.abort(),cfg.loadWaitMs);
    try{
      const ctx=this.unlock();
      if(ctx.state!=='running'){
        await Promise.race([ctx.resume(),new Promise<never>((_,reject)=>{
          controller.signal.addEventListener('abort',()=>reject(Error('播放已取消')),{once:true});
        })]);
      }
      if(id!==this.pending)return;
      let buffer=this.buffers.get(track);
      if(!buffer){
        const resp=await fetch(import.meta.env.BASE_URL+cfg.tracks[track].src.replace(/^\//,''),{signal:controller.signal});
        if(!resp.ok)throw Error('音轨加载失败');
        buffer=await ctx.decodeAudioData(await resp.arrayBuffer());
        if(id!==this.pending)return;
        this.buffers.set(track,buffer);
      }
      if(id!==this.pending)return;
      if(document.hidden||controller.signal.aborted||ctx.state!=='running')throw Error('页面已离开');
      const source=ctx.createBufferSource();
      const envelope=ctx.createGain();
      source.buffer=buffer;
      const start=Math.max(ctx.currentTime,this.fadeEnd);
      const duration=Math.min(end,buffer.duration)-position;
      const ends=start+duration;
      const level=this.state.auto?cfg.inGameGain:1;
      const attackEnd=start+Math.min(cfg.attackSeconds,duration*.3);
      const releaseStart=Math.max(attackEnd,ends-Math.min(cfg.releaseSeconds,duration*.4));
      envelope.gain.setValueAtTime(0,start);
      envelope.gain.linearRampToValueAtTime(level,attackEnd);
      envelope.gain.setValueAtTime(level,releaseStart);
      envelope.gain.linearRampToValueAtTime(0,ends);
      source.connect(envelope).connect(this.output!);
      const playback={source,envelope,ends};
      source.onended=()=>{
        this.fading.delete(playback);
        source.disconnect();envelope.disconnect();
        if(this.active?.source!==source)return;
        this.active=null;this.write(idle);
      };
      source.start(start,position,duration);
      this.active=playback;
      this.write({loading:false});
    }catch{
      if(id===this.pending)this.write({...idle,failure:'未能播放，请再点一次',auto:false});
    }finally{
      window.clearTimeout(timeout);
      if(id===this.pending)this.cancel=null;
    }
  }
}
export const score=new Score();
