import type {Room as LiveRoom} from 'livekit-client';
import type {Signal,VoiceTicket} from '@codex-table/protocol/client';
import {foley} from './foley.ts';
import {session,type TableSocial} from '../session.ts';
import {seatAngle} from '../desk.ts';
import {timing} from '../art.ts';

type Seat=Signal['to'];
type State='off'|'starting'|'mesh'|'livekit';
type Link={pc:RTCPeerConnection;waiting:RTCIceCandidateInit[];timer:number;track?:MediaStreamTrack};
type Outlet={analyser:AnalyserNode;level:Uint8Array<ArrayBuffer>;clear:()=>void};

// 不收集录音。声道在本地按观察者所在席旋转，人声与拟音独立静音。
export class VoiceBus{
  private stream:MediaStream|null=null;
  private client:LiveRoom|null=null;
  private state:State='off';
  private links=new Map<Seat,Link>();
  private outlets=new Map<number,Outlet>();
  private listeners=new Set<()=>void>();
  private generation=0;
  private releaseTicket:(()=>void)|null=null;
  private paused=false;
  private relay?:RTCIceServer|undefined;
  private joinedSeat=0;
  private side():Seat{return session.snapshot().packet!.seat;}
  private change(state:State){this.state=state;this.listeners.forEach(f=>f());}
  snapshot=()=>this.state;
  subscribe=(f:()=>void)=>{this.listeners.add(f);return ()=>{this.listeners.delete(f);};};
  count=()=>this.outlets.size;
  muted=()=>this.paused;
  private changed(){this.listeners.forEach(f=>f());}
  private panner(ctx:AudioContext,seat:number){
    const packet=session.snapshot().packet!;
    const angle=seatAngle(seat,packet.seat,packet.members.length);
    const p=ctx.createPanner();
    p.panningModel='HRTF';p.distanceModel='inverse';p.refDistance=1;p.maxDistance=4;
    p.positionX.value=-Math.sin(angle);p.positionY.value=.04;p.positionZ.value=-Math.cos(angle);
    p.connect(ctx.destination);
    return p;
  }
  level=(seat:number)=>{
    const outlet=this.outlets.get(seat);
    if(!outlet)return 0;
    outlet.analyser.getByteTimeDomainData(outlet.level);
    let energy=0;
    for(const value of outlet.level)energy+=(value-128)**2;
    return Math.min(1,Math.sqrt(energy/outlet.level.length)/17);
  };
  private remove(n:number){
    this.outlets.get(n)?.clear();this.outlets.delete(n);this.changed();
  }
  private route(n:number,track:MediaStreamTrack){
    const ctx=foley.context;
    if(!ctx||track.kind!=='audio'||!this.stream||!session.snapshot().packet?.members.some(m=>m.seat===n&&!m.bot))return;
    this.remove(n);
    const media=new MediaStream([track]),keepAlive=new Audio();
    // Chromium 的远端 RTC 流需要挂载到 media element 才会驱动 WebAudio。输出只走空间声道。
    keepAlive.muted=true;keepAlive.srcObject=media;
    void keepAlive.play().catch(()=>undefined);
    const analyser=ctx.createAnalyser();analyser.fftSize=256;
    const source=ctx.createMediaStreamSource(media),panner=this.panner(ctx,n);
    source.connect(analyser);analyser.connect(panner);
    const end=()=>this.remove(n);
    track.addEventListener('ended',end);
    this.outlets.set(n,{analyser,level:new Uint8Array(analyser.fftSize),clear(){
      track.removeEventListener('ended',end);source.disconnect();analyser.disconnect();panner.disconnect();
      keepAlive.pause();keepAlive.srcObject=null;
    }});
    this.changed();
  }
  // 仅本机播放空间试音，无麦克风授权、网络或外部音源。
  test=()=>{
    foley.unlock(true);
    const ctx=foley.context,packet=session.snapshot().packet;
    if(!ctx||!packet)return;
    const others=packet.members.filter(m=>m.seat!==packet.seat);
    others.forEach((m,i)=>{
      const t=ctx.currentTime+.36*i;
      const dot=this.panner(ctx,m.seat);
      const ping=ctx.createOscillator();
      const damp=ctx.createGain();
      ping.frequency.setValueAtTime(610,t);ping.frequency.exponentialRampToValueAtTime(289,t+.108);
      damp.gain.setValueAtTime(.0001,t);damp.gain.linearRampToValueAtTime(.175,t+.009);
      damp.gain.exponentialRampToValueAtTime(.0001,t+.276);
      ping.connect(damp);damp.connect(dot);ping.start(t);ping.stop(t+.285);
      ping.onended=()=>{ping.disconnect();damp.disconnect();dot.disconnect();};
    });
    session.notify('正在试听各席方位 · 麦克风状态不变');
  };
  private ticket(){
    return new Promise<VoiceTicket>(resolve=>{
      const finish=(t:VoiceTicket)=>{
        window.clearTimeout(timeout);session.tickets.delete(finish);this.releaseTicket=null;resolve(t);
      };
      const timeout=window.setTimeout(()=>finish({type:'mesh'}),3500);
      this.releaseTicket=()=>finish({type:'mesh'});
      session.tickets.add(finish);session.send({type:'VOICE'});
    });
  }
  start=async()=>{
    if(this.state!=='off')return;
    if(!navigator.mediaDevices?.getUserMedia){session.notify('请通过 HTTPS 或本机打开语音，也可先试听');return;}
    foley.unlock(true);
    this.change('starting');
    const run=++this.generation;
    try{
      const capture=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
      if(this.generation!==run){capture.getTracks().forEach(t=>t.stop());return;}
      this.stream=capture;
      this.joinedSeat=this.side();
      const first=capture.getAudioTracks()[0]!;
      first.addEventListener('ended',()=>{if(this.stream===capture)this.stop();});
      const ticket=await this.ticket();
      if(this.generation!==run)return;
      this.relay=ticket.relay;
      if(ticket.type==='livekit'){
        try{
          const {Room,RoomEvent,Track,ConnectionError,ConnectionErrorReason}=await import('livekit-client');
          if(this.generation!==run)return;
          const room=this.client=new Room();
          const current=()=>this.client===room&&this.generation===run;
          let admitted=false;
          room.once(RoomEvent.SignalConnected,()=>{admitted=true;});
          room.on(RoomEvent.TrackSubscribed,(track,_,p)=>{
            if(current())this.route(Number(p.identity),track.mediaStreamTrack);
          });
          room.on(RoomEvent.TrackUnsubscribed,(_,__,p)=>{if(current())this.remove(Number(p.identity));});
          room.on(RoomEvent.Disconnected,()=>{if(current()&&this.state==='livekit')this.stop();});
          const connect=(peerConnectionTimeout:number)=>room.connect(ticket.url,ticket.token,{peerConnectionTimeout});
          // 只在信令已通过、首次媒体通路建立失败时重拨一次。沿用原麦克风与授权。
          // 用户取消、票据拒绝、发布失败均不重拨。SDK 会在重入前重建传输层。
          try{await connect(timing.audio.firstVoiceIceMs);}
          catch(error){
            if(!current()||first.readyState!=='live'||!admitted||!(error instanceof ConnectionError)||
               (error.reason!==ConnectionErrorReason.InternalError&&error.reason!==ConnectionErrorReason.Timeout))throw error;
            await connect(timing.audio.retryVoiceIceMs);
          }
          if(this.generation!==run){await room.disconnect();return;}
          await room.localParticipant.publishTrack(first,{source:Track.Source.Microphone});
          if(this.generation!==run){await room.disconnect();return;}
          this.change('livekit');
        }catch{
          if(this.generation!==run)return;
          const old=this.client;this.client=null;void old?.disconnect(false);
          for(const seat of this.outlets.keys())this.remove(seat);
        }
      }
      if(!this.client){
        if(!globalThis.RTCPeerConnection)throw Error('无法建立语音连接');
        session.signals.add(this.receive);session.socialEvents.add(this.social);
        this.change('mesh');
      }
      session.social({type:'MIC',enabled:true});
      session.notify('麦克风已开启 · '+(this.client?'LiveKit':'WebRTC'));
    }catch{
      if(this.generation!==run)return;
      this.stop();session.notify('未启用麦克风，可检查权限或试听方位');
    }
  };
  private forget(n:Seat){
    const link=this.links.get(n);this.links.delete(n);
    if(link){clearTimeout(link.timer);link.pc.onconnectionstatechange=null;link.pc.close();}
    this.remove(n);
  }
  private peer(to:Seat):Link{
    const found=this.links.get(to);if(found)return found;
    const stun=import.meta.env.VITE_STUN_URL;
    const iceServers:RTCIceServer[]=stun?[{urls:stun}]:[];
    if(this.relay)iceServers.push(this.relay);
    const pc=new RTCPeerConnection({iceServers});
    const link:Link={pc,waiting:[],timer:0};
    const unavailable=()=>{
      if(this.links.get(to)!==link)return;
      this.forget(to);session.notify('有一席语音未接通，可重入语音');
    };
    link.timer=window.setTimeout(unavailable,16000);
    const connect=()=>{
      if(this.links.get(to)!==link||!link.track||pc.connectionState!=='connected'||this.outlets.has(to))return;
      clearTimeout(link.timer);
      this.route(to,link.track);
    };
    this.stream!.getAudioTracks().forEach(t=>pc.addTrack(t,this.stream!));
    pc.ontrack=e=>{link.track=e.track;connect();};
    pc.onicecandidate=({candidate:c})=>{
      if(c&&this.links.get(to)?.pc===pc)session.signal({to,data:{type:'ice',candidate:c.candidate,sdpMid:c.sdpMid,sdpMLineIndex:c.sdpMLineIndex}});
    };
    pc.onconnectionstatechange=()=>{
      if(pc.connectionState==='connected')connect();
      if(pc.connectionState==='disconnected'){
        this.remove(to);
        clearTimeout(link.timer);link.timer=window.setTimeout(unavailable,9500);
      }
      if(pc.connectionState==='failed'||pc.connectionState==='closed')unavailable();
    };
    this.links.set(to,link);return link;
  }
  private sendDescription=async(to:Seat,pc:RTCPeerConnection)=>{
    await pc.setLocalDescription();
    const desc=pc.localDescription;
    if(!desc||this.links.get(to)?.pc!==pc)return;
    if(desc.type==='offer'||desc.type==='answer')session.signal({to,data:{type:desc.type,sdp:desc.sdp}});
  };
  private social=(m:TableSocial)=>{
    if(m.data.type!=='MIC'||m.from===this.side()||this.state!=='mesh')return;
    const peer=session.snapshot().packet?.members.find(p=>p.seat===m.from&&!p.bot);
    if(!peer)return;
    const to=peer.seat;
    if(!m.data.enabled){this.forget(to);return;}
    if(this.links.has(to))return;
    // 座次小的一端发起提议，避免同时开麦造成 SDP 竞态。
    if(this.side()<to){
      const {pc}=this.peer(to);
      void this.sendDescription(to,pc).catch(()=>this.forget(to));
    }else session.social({type:'MIC',enabled:true});
  };
  private receive=({from,data}:{from:number;data:Signal['data']})=>{
    const n=session.snapshot().packet?.members.find(p=>p.seat===from&&!p.bot)?.seat;
    if(!n||this.state!=='mesh'||n===this.side())return;
    const link=this.peer(n);
    void (async()=>{
      const {pc,waiting}=link;
      if(data.type==='ice'){
        const next={candidate:data.candidate,sdpMid:data.sdpMid,sdpMLineIndex:data.sdpMLineIndex};
        if(pc.remoteDescription)await pc.addIceCandidate(next);
        else if(waiting.length<64)waiting.push(next);
        return;
      }
      if((data.type==='offer')!==(from<this.side()))return;
      await pc.setRemoteDescription(data);
      for(const candidate of waiting.splice(0))await pc.addIceCandidate(candidate);
      if(data.type==='offer')await this.sendDescription(n,pc);
    })().catch(()=>{if(this.links.get(n)===link)this.forget(n);});
  };
  mute=()=>{
    if(!this.stream)return;
    this.paused=!this.paused;
    this.stream.getAudioTracks().forEach(t=>{t.enabled=!this.paused;});
    this.changed();
  };
  sync=()=>{
    const snapshot=session.snapshot();
    if(!snapshot.packet||snapshot.status!=='online'){this.stop();return;}
    if(this.joinedSeat&&this.joinedSeat!==snapshot.packet.seat){
      this.stop();
      session.notify('席位已变，重新开麦即可通话');
      return;
    }
    for(const seat of this.links.keys()){
       if(!snapshot.packet.members.some(m=>m.seat===seat&&!m.bot&&m.online))this.forget(seat);
    }
  };
  stop=()=>{
    if(this.state==='off')return;
    this.generation++;this.releaseTicket?.();
    this.paused=false;this.relay=undefined;this.joinedSeat=0;
    session.socialEvents.delete(this.social);session.signals.delete(this.receive);
    session.social({type:'MIC',enabled:false});
    for(const n of this.links.keys())this.forget(n);
    for(const n of this.outlets.keys())this.remove(n);
    const room=this.client;this.client=null;void room?.disconnect();
    this.stream?.getTracks().forEach(t=>t.stop());this.stream=null;
    this.change('off');
  };
}
export const voice=new VoiceBus();
