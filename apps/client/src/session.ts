import {siteData,tabData} from './storage.ts';
import {Client,type Room} from '@colyseus/sdk';
import {ROOM_NAME,TablePacketSchema,VoiceTicketSchema, type TablePacket, type Social, type Signal, type Command, type VoiceTicket} from '@codex-table/protocol/client';
import {DramaSequencer, type Beat} from './drama.ts';
import {modes} from './presets.ts';
import {timing} from './art.ts';
import {SharedSeat} from './shared-seat.ts';

export const demo=import.meta.env.MODE==='demo';
const endpoint=import.meta.env.VITE_SERVER_URL??location.origin;
const tokenKey='codex.rejoin';
function groupKey(){
  let secret=siteData.getItem('codex.crew');
  if(!secret){
    secret=Array.from(crypto.getRandomValues(new Uint8Array(24)),b=>b.toString(16).padStart(2,'0')).join('');
    siteData.setItem('codex.crew',secret);
  }
  return secret;
}
export type TableSocial={from:number;data:Social;time:number};
export interface ConnectionState{
 packet:TablePacket|null;
 status:'idle'|'joining'|'online'|'dropped';
 notice:string;
 playing:boolean;
 beat:Beat|null;
 expiresAt:number;
}
const reconnecting='连接波动，正在尝试回到牌桌';
const initial:ConnectionState={packet:null,status:'idle',notice:'',playing:false,beat:null,expiresAt:0};
type Feed<T>=(msg:T)=>void;
export class Session{
  room:Room|null=null;
  private state={...initial};
  private listeners=new Set<()=>void>();
  private notification?:number;
  private lastGaze=0;
  private latestRevision=-1;
  private received:TablePacket|null=null;
  readonly socialEvents=new Set<Feed<TableSocial>>();
  readonly signals=new Set<Feed<{from:number;data:Signal['data']}>>();
  readonly tickets=new Set<Feed<VoiceTicket>>();
  readonly drama=new DramaSequencer((packet,beat,playing)=>{
    this.write({packet,playing,beat:beat??this.state.beat,expiresAt:playing?this.state.expiresAt:performance.now()+packet.remainingMs});
  });
  snapshot=()=>this.state;
  subscribe=(f:()=>void)=>{this.listeners.add(f);return ()=>{this.listeners.delete(f);};};
  private write(change:Partial<ConnectionState>){this.state={...this.state,...change};this.listeners.forEach(f=>f());}
  notify=(notice:string)=>{
    this.write({notice});clearTimeout(this.notification);
    this.notification=window.setTimeout(()=>this.write({notice:''}),3500);
  };
  private demoWorker:Worker|null=null;
  private demoStart(name:string,mode:'classic'|'sand'|'practice'){
    const fail=()=>{
      this.leave();
      this.notify('试玩加载失败，请刷新或换用系统浏览器');
    };
    try{
      this.practice=mode==='practice';
      const worker=new Worker(import.meta.env.BASE_URL+'solo.js',{type:'module'});
      this.demoWorker=worker;
      worker.onerror=()=>{if(this.demoWorker===worker)fail();};
      worker.onmessage=({data})=>{
        if(this.demoWorker!==worker)return;
        if(data.notice){this.notify(data.notice);return;}
        const res=TablePacketSchema.safeParse(data.packet);
        if(!res.success){fail();return;}
        this.received=res.data;
        this.drama.enqueue(res.data);
        if(this.state.status!=='online')this.write({status:'online'});
      };
      const url=new URL(location.href);
      url.searchParams.delete('practice');url.searchParams.delete('solo');
      url.searchParams.set(this.practice?'practice':'solo',mode==='sand'?'sand':'1');
      history.replaceState(null,'',url);
      worker.postMessage({name,mode});
    }catch{fail();}
  }
  private practice=false;
  private together=false;
  private readonly invitedHome=new URLSearchParams(location.search).get('party')==='1';
  private freshLaws:string[]|undefined;
  private shared=new SharedSeat();
  get sharedTable(){return this.together;}
  private async reserve(client:Client,name:string){
    const response=await fetch(new URL('/gather',location.origin),{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name}),
      cache:'no-store',signal:AbortSignal.timeout(16000)
    });
    if(response.status===409)throw Error('这桌已开局或暂时满员，稍后可再点同一链接');
    if(response.status===403)throw Error('请用完整邀请链接重新打开，并允许站点 Cookie');
    if(!response.ok)throw Error('尚未连到牌桌');
    return client.consumeSeatReservation(await response.json());
  }
  private remember(r:Room){
    const raw=JSON.stringify({code:r.roomId,token:r.reconnectionToken,practice:this.practice,together:this.together});
    tabData.setItem(tokenKey,raw);
    if(this.together)this.shared.remember(raw);
    const url=new URL(location.href);
    url.searchParams.delete('room');url.searchParams.delete('practice');url.searchParams.delete('solo');url.searchParams.delete('party');url.searchParams.delete('enter');
    if(this.practice)url.searchParams.set('practice','1');
    else if(this.together)url.searchParams.set('party','1');else url.searchParams.set('room',r.roomId);
    history.replaceState(null,'',url);
  }
  private attach(r:Room){
    this.room=r;
    r.reconnection.minUptime=0;r.reconnection.maxRetries=25;r.reconnection.maxDelay=3000;
    this.remember(r);this.latestRevision=-1;
    r.onMessage('table',(raw:unknown)=>{
      if(this.room!==r)return;
      const res=TablePacketSchema.safeParse(raw);
      if(!res.success){this.notify('桌面资料版本不符，请刷新');return;}
      const packet=res.data;
      // 只有先到、建成空桌的本人能带入首页所选剧本。后来者和重连不修改桌规。
      const chosen=this.freshLaws;
      this.freshLaws=undefined;
      if(chosen&&!packet.view&&packet.members.length===1&&packet.seat===packet.host&&
        chosen.join()!==packet.laws.join())this.send({type:'LAWS',ids:chosen});
      if(packet.view&&packet.view.revision<this.latestRevision&&packet.view.gameId===this.state.packet?.view?.gameId)return;
      this.latestRevision=packet.view?.revision??-1;
      this.received=packet;
      this.drama.enqueue(packet);
      if(this.state.notice===reconnecting){
        clearTimeout(this.notification);
        this.write({status:'online',notice:''});
      }else if(this.state.status!=='online')this.write({status:'online'});
    });
    r.onMessage('notice',this.notify);
    r.onMessage('social',(msg:TableSocial)=>this.socialEvents.forEach(f=>f({...msg,time:performance.now()})));
    r.onMessage('signal',(msg:{from:number;data:Signal['data']})=>this.signals.forEach(f=>f(msg)));
    r.onMessage('voice',(raw:unknown)=>{
      const result=VoiceTicketSchema.safeParse(raw);
      if(this.room===r&&result.success)this.tickets.forEach(f=>f(result.data));
    });
    r.onDrop(()=>{if(this.room===r){this.drama.clear();this.write({status:'dropped',playing:false,notice:''});}});
    // SDK 在 onReconnect 返回后的 finally 中才轮换票据并确认加入。
    r.onReconnect(()=>queueMicrotask(()=>{
      if(this.room===r){this.remember(r);this.send({type:'SYNC'});}
    }));
    r.onError(()=>{if(this.room===r&&this.state.status!=='dropped')this.notify(reconnecting);});
    r.onLeave(()=>{if(this.room===r){this.reset();this.notify('已离开牌桌');}});
    this.send({type:'SYNC'});
  }
  async join(name:string,{code,laws,launch,resumeOnly}:{code?:string;laws?:string[];launch?:'solo'|'practice'|'party';resumeOnly?:boolean}={}){
    if(this.state.status!=='idle')return;
    this.write({status:'joining',notice:''});
    if(demo){
      this.demoStart(name,launch==='practice'?'practice':laws?.includes('abyss')?'sand':'classic');
      return;
    }
    this.freshLaws=undefined;
    try{
      const client=new Client(endpoint);
      this.practice=launch==='practice'&&!code;
      this.together=launch==='party'&&!code;
      if(this.together&&!(await this.shared.acquire())){
        this.write({status:'idle'});this.notify('已在其他标签页入席，请回到原页');return;
      }
      if(this.together){
        const handoff=this.shared.take()??tabData.getItem(tokenKey);
        if(handoff){
          try{
            const prev=JSON.parse(handoff);
            if(prev?.together===true&&typeof prev.token==='string'){
              const room=await client.reconnect(prev.token);
              this.attach(room);return;
            }
          }catch{tabData.removeItem(tokenKey);}
        }
        if(resumeOnly){
          tabData.removeItem(tokenKey);
          this.shared.release();this.together=false;
          this.write({status:'idle'});
          this.notify('原席位已失效，请点「进入好友桌」重新入席');
          return;
        }
        this.freshLaws=laws;
      }else this.shared.release();
      const r=this.together?await this.reserve(client,name):code?await client.joinById(code,{name}):
        await client.create(ROOM_NAME,this.practice?{name,practice:true}:{name,groupKey:groupKey(),laws,...(launch==='solo'?{solo:true}:{})});
      this.attach(r);
    }catch(error){
      this.freshLaws=undefined;this.shared.release();this.write({status:'idle'});this.notify(launch==='party'?(error instanceof Error&&/^(这桌|请用完整邀请链接)/.test(error.message)?error.message:'连线超时，请重试或用系统浏览器打开邀请'):code?'无法入席，请核对桌号或确认是否已开局':'未能开桌，请检查房间服务');
    }
  }
  practiceAgain=(name:string)=>{
    this.leave();void this.join(name,{launch:'practice'});
  };
  async restore(){
    const raw=tabData.getItem(tokenKey);
    if(this.room||this.state.status!=='idle')return;
    const query=new URLSearchParams(location.search);
    const practice=query.get('practice')==='1'&&!query.has('room');
    const aliases=['秋声','惊蛰','长夜','元宵','归雁','酒客','寒露','白芷','子夜','青岚','雨生','赤檀'];
    const name=siteData.getItem('codex.name')||aliases[Math.floor(Math.random()*aliases.length)]!;
    if(demo){
      const solo=query.get('solo');
      if(practice)await this.join(name,{launch:'practice'});
      else if(solo==='1'||solo==='sand')await this.join(name,{launch:'solo',laws:solo==='sand'?modes.sand.laws:[]});
      return;
    }
    const party=query.get('party')==='1'&&!query.has('room');
    // 邀请只决定主页的主按钮。首次进入和过期票据都不得自动占座。
    if(party)siteData.setItem('lantern.introduced','yes');
    const solo=query.get('solo');
    if(!practice&&!query.has('room')&&(solo==='1'||solo==='sand')){
      await this.join(name,{launch:'solo',laws:solo==='sand'?modes.sand.laws:modes.classic.laws});
      return;
    }
    if(party){
      let wasSeated=false;
      if(raw)try{wasSeated=JSON.parse(raw)?.together===true;}catch{tabData.removeItem(tokenKey);}
      if(wasSeated||this.shared.recoverable)await this.join(name,{launch:'party',resumeOnly:true});
      return;
    }
    const begin=()=>this.join(name,{launch:'practice'});
    if(!raw){if(practice)await begin();return;}
    try{
      const prev=JSON.parse(raw) as {code:string;token:string;practice?:boolean;together?:boolean};
      if(practice&&!prev.practice){await begin();return;}
      if(!practice&&(prev.practice||prev.code!==query.get('room')))return;
      this.practice=practice;this.together=false;
      this.write({status:'joining'});
      this.attach(await new Client(endpoint).reconnect(prev.token));
    }catch{
      tabData.removeItem(tokenKey);this.write({status:'idle'});
      if(practice)await begin();else this.notify('原席位已失效，请重新入席');
    }
  }
  // 同步阶段允许边看其他人的演出边操作。过期的窗口不排队，也不跨回合补发。
  offers=(turn:string,action:Extract<Command,{type:'ACTION'}>['action'])=>{
    const latest=this.received;
    if(this.state.status!=='online'||!latest?.view||latest.turn!==turn)return false;
    return latest.view.options.some(a=>a.type===action.type&&
      (a.type==='CUT_PILES'||JSON.stringify(a)===JSON.stringify(action)));
  };
  act=(turn:string,action:Extract<Command,{type:'ACTION'}>['action'])=>{
    if(this.offers(turn,action))this.send({type:'ACTION',turn,action});
  };
  send=(c:Command)=>{
    if(demo){
      if(c.type==='LOBBY'){
        const name=this.received?.members[0]?.name??'秋声';
        const laws=this.received?.laws??[];
        this.leave();void this.join(name,{launch:'solo',laws});
      }else this.demoWorker?.postMessage(c);
      return;
    }
    if(this.room?.connection.isOpen)this.room.send('cmd',c);
  };
  social=(msg:Social)=>{
    if(this.practice||!this.room?.connection.isOpen)return;
    const now=performance.now();
    if(msg.type==='LOOK'){
      if(now-this.lastGaze<1000/timing.gesture.gazeHz)return;
      this.lastGaze=now;
    }
    this.room.send('social',msg);
    this.socialEvents.forEach(f=>f({from:this.state.packet?.seat??0,data:msg,time:now}));
  };
  signal=(msg:Signal)=>{if(this.room?.connection.isOpen)this.room.send('signal',msg);};
  private reset(){
    this.shared.release();this.room=null;this.received=null;this.practice=false;this.together=false;tabData.removeItem(tokenKey);
    const url=new URL(location.href);url.searchParams.delete('room');url.searchParams.delete('practice');url.searchParams.delete('solo');url.searchParams.delete('party');url.searchParams.delete('enter');
    if(!demo&&this.invitedHome)url.searchParams.set('party','1');
    history.replaceState(null,'',url);
    this.drama.clear();this.write(initial);
  }
  leave(){
    this.demoWorker?.terminate();this.demoWorker=null;
    const room=this.room;this.reset();
    void room?.leave();
  }
}
export const session=new Session();
