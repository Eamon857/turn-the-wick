import { randomBytes, randomInt } from 'node:crypto';
import { Room, ServerError, matchMaker, type Client } from '@colyseus/core';
import {
  CommandSchema, JoinSchema, SocialSchema, SignalSchema, TablePacketSchema, RECONNECT_SECONDS, PACE_LIMITS, type Pace,
  type Chronicle, type Command, type DramaEvent, type GameState, type Member, type PlayerAction, type TablePacket,
} from '@codex-table/protocol';
import {
  applyAction, catalog, IllegalAction, newGame, pendingSeats, selectLaws, standardLaws,
  VisibilityProjector, type Seat,
} from '@codex-table/rule-engine';
import {choose,randomStream,styles,type Strategy} from '@codex-table/sim-bots';
import { ChronicleStore } from './chronicle.ts';
import {lesson,student,tutor,guidedAction} from './practice.ts';
import { voiceTicket } from './voice.ts';

type PrivateMember=Member & {session:string; strategy:Strategy; rng:()=>number; lastLook:number; lastGesture:number};
export interface ServerSettings {dataDir:string; botDelayMs:number}
export function turnDuration(pace:Pace,phase:GameState['phase']):number{
  if(phase==='FINALE')return 0;
  const limits=PACE_LIMITS[pace];
  return phase==='REACT'?limits.reactionMs:limits.turnMs;
}
const letters='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const seats=[1,2,3,4,5,6] as const;
function invitation():string{
  let code:string;
  do {code=Array.from({length:6},()=>letters[randomInt(letters.length)]!).join('');}
  while(matchMaker.getLocalRoomById(code));
  return code;
}
class Refusal extends Error{}
function check(ok:unknown,message:string):asserts ok{if(!ok)throw new Refusal(message);}
function publicMember(p:PrivateMember):Member{
  return {seat:p.seat,name:p.name,ready:p.ready,online:p.online,bot:p.bot,mic:p.mic};
}

export function roomClass(settings:ServerSettings){
 const store=new ChronicleStore(settings.dataDir);
 return class CodexTable extends Room {
  // 永远不给 Colyseus 的自动广播 state 赋权威数据。唯一出口是逐座投影后的包。
  snapshot:GameState|null=null;
  private roster:PrivateMember[]=[];
  private attached=new Set<string>();
  private owner:Seat=1;
  private founder='';
  private history!:Chronicle;
  private inscribed=false;
  private practice=false;
  private pace:Pace='relaxed';
  private solo=false;
  private laws=[...standardLaws];
  private ticker?:ReturnType<typeof setInterval>;
  private turn='lobby';
  private deadline=0;
  private nextBot=0;
  private voiceRoom=randomBytes(16).toString('hex');

  override async onCreate(input:unknown){
    const options=JoinSchema.safeParse(input);
    if(!options.success)throw new ServerError(400,'创建参数无效');
    this.roomId=invitation();
    this.practice=options.data.practice===true;
    if(this.practice)this.laws=[];
    this.solo=options.data.solo===true;
    this.maxClients=this.practice?1:6;
    this.maxMessagesPerSecond=80;
    this.patchRate=null;
    await this.setPrivate(true);
    if(options.data.laws&&!this.practice){
      if(options.data.laws.some(id=>!catalog.some(l=>l.id===id)))throw new ServerError(400,'未知桌规');
      this.laws=options.data.laws;
    }
    this.history=this.practice?{groupId:'practice',revision:0,patches:[]}:store.load(store.group(options.data.groupKey??randomBytes(24).toString('hex')));
    this.onMessage('cmd',(c,raw:unknown)=>{
      const packet=CommandSchema.safeParse(raw);
      if(!packet.success){c.send('notice','无法识别的操作');return;}
      try{this.handle(c,packet.data);}catch(e){
        if(!(e instanceof IllegalAction||e instanceof Refusal))console.error('command failure',e);
        c.send('notice',e instanceof IllegalAction||e instanceof Refusal?e.message:'操作失败，请重试');
      }
    });
    this.onMessage('social',(c,raw:unknown)=>{
      const msg=SocialSchema.safeParse(raw);
      const p=this.member(c);
      if(!msg.success||!p)return;
      const key=msg.data.type==='LOOK'?'lastLook':'lastGesture';
      const now=Date.now();
      if(now-p[key]<(key==='lastLook'?65:220)&&msg.data.type!=='MIC')return;
      p[key]=now;
      if(msg.data.type==='MIC')p.mic=msg.data.enabled;
      this.broadcast('social',{from:p.seat,data:msg.data},{except:c});
    });
    this.onMessage('signal',(c,raw:unknown)=>{
      const msg=SignalSchema.safeParse(raw),p=this.member(c);
      if(!msg.success||!p?.mic||p.seat===msg.data.to)return;
      const peer=this.roster.find(m=>m.seat===msg.data.to&&!m.bot&&m.online&&m.mic);
      if(peer)this.clients.find(c=>c.sessionId===peer.session)?.send('signal',{from:p.seat,data:msg.data.data});
    });
    this.ticker=setInterval(()=>this.tick(),60);
  }

  private member(client:Client){return this.roster.find(p=>p.session===client.sessionId&&!p.bot);}
  private addMember(name:string,session:string,bot:boolean){
    const seat=seats.find(n=>!this.roster.some(p=>p.seat===n));
    check(seat,'没有空位了');
    if(!bot&&this.roster.some(p=>p.name===name)){
      const base=name.slice(0,8).replace(/[\uD800-\uDBFF]$/,'');
      let suffix=2;
      while(this.roster.some(p=>p.name===base+'·'+suffix))suffix++;
      name=base+'·'+suffix;
    }
    const m:PrivateMember={name,session,seat,ready:bot||seat===this.owner,online:true,bot,mic:false,
      strategy:styles[(seat-1)%3]!,rng:randomStream(randomInt(1,2147483646)),lastLook:0,lastGesture:0};
    this.roster.push(m); // 服务器分配座位，入席者不能指定序号。
    this.roster.sort((a,b)=>a.seat-b.seat);
  }

  private addBot(){
    const names=['铜雀','寒鸦','守夜客','织梦人','赤狐','渡船人'];
    this.addMember(names.find(name=>!this.roster.some(m=>m.name===name))??'纸偶','',true);
  }
  private begin(){
    check(this.roster.length>=3&&this.roster.every(m=>m.online&&m.ready),'至少三席且全部准备才能开局');
    this.history=store.load(this.history.groupId);
    this.snapshot=newGame({count:this.roster.length,seed:randomBytes(32).toString('hex'),
      gameId:randomBytes(8).toString('hex'),laws:this.laws,chronicle:this.history});
    this.inscribed=false;void this.lock();this.schedule();
  }

  override onJoin(client:Client,raw:unknown){
    const parsed=JoinSchema.safeParse(raw);
    if(!parsed.success||this.snapshot||this.roster.length>=6)throw new ServerError(403,'本桌已开局或满员');
    if(!this.roster.length)this.founder=client.sessionId;
    this.addMember(parsed.data.name,client.sessionId,false);
    if(this.practice){
      this.addMember('铜雀','',true);this.addMember('寒鸦','',true);
      this.snapshot=lesson(randomBytes(8).toString('hex'));
      void this.lock();this.schedule();
    }else if(this.solo){
      this.solo=false;
      for(let i=0;i<3;i++)this.addBot();
      this.begin();
    }
    this.publish();
  }
  override onDrop(client:Client){
    const p=this.member(client);
    if(!p)return;
    p.online=false;p.mic=false;
    this.attached.delete(client.sessionId);
    // 由 Colyseus 判定握手是否完成。刚确认但尚未来得及发 SYNC 的席位也能重连。
    void this.allowReconnection(client,RECONNECT_SECONDS).catch((reason:unknown)=>{
      // 连接在确认前关闭会立即拒绝，逾期会延迟拒绝。两种情况都由框架调用
      // onLeave 收尾，不能在这里再次删座、切换桌主或抛出未处理的拒绝。
      if(reason!==false&&!(reason instanceof ServerError)&&!(reason instanceof Error&&reason.message==='disposing')){
        console.warn('本次席位未能保留，由房间执行离席清理');
      }
    });
    this.publish();
  }
  override onReconnect(client:Client){
    const p=this.member(client);
    if(!p)return;
    p.online=true;
    this.attached.add(client.sessionId);
    this.publish();
  }
  override onLeave(client:Client){
    const p=this.member(client);
    this.attached.delete(client.sessionId);
    if(!p)return;
    if(this.snapshot){p.bot=true;p.mic=false;p.online=true;p.session='';p.name=p.name.slice(0,8).replace(/[\uD800-\uDBFF]$/,'')+'·托管';}
    else this.roster=this.roster.filter(m=>m!==p);
    if(p.seat===this.owner){
      const next=this.roster.find(m=>!m.bot&&m.online)??this.roster.find(m=>!m.bot);
      if(next){this.owner=next.seat;next.ready=true;}
    }
    if(!this.snapshot)this.reseat();
    this.publish();
  }
  override onDispose(){clearInterval(this.ticker);}
  private reseat(){
    const host=this.roster.find(m=>m.seat===this.owner);
    this.roster.forEach((p,i)=>{p.seat=seats[i]!;});
    this.owner=host?.seat??1;
  }
  private canInscribe(p:PrivateMember){
    const won=this.snapshot?.results.filter(r=>r.won).map(r=>r.seat)??[];
    return !this.practice&&!this.inscribed&& (won.includes(p.seat)||p.seat===this.owner&&this.roster.some(m=>m.bot&&won.includes(m.seat)));
  }
  private sendView(client:Client,events:DramaEvent[]){
    const p=this.member(client);
    if(!p||!this.attached.has(client.sessionId))return;
    const s=this.snapshot;
    const packet:TablePacket={
      ...(this.practice?{practice:true as const}:{}),code:this.roomId,seat:p.seat,host:this.owner,members:this.roster.map(publicMember),
      catalog,pace:this.pace,laws:this.laws,chronicle:this.history,canInscribe:this.canInscribe(p),
      turn:this.turn,remainingMs:Math.max(0,this.deadline-Date.now()),
      view:s?(this.practice?student(s):VisibilityProjector.project(s,p.seat)):null,
      beats:s?VisibilityProjector.projectEvents(s,events,p.seat):[],
    };
    client.send('table',TablePacketSchema.parse(packet));
  }
  private publish(events:DramaEvent[]=[]){for(const client of this.clients)this.sendView(client,events);}

  private handle(c:Client,cmd:Command){
    const p=this.member(c);
    check(p&&p.online,'席位不存在');
    if(cmd.type==='SYNC'){this.attached.add(c.sessionId);this.sendView(c,[]);return;}
    check(!this.practice||cmd.type==='ACTION','练习桌不参与联机或传承');
    if(cmd.type==='VOICE'){
      void voiceTicket(this.voiceRoom,p.seat).then(ticket=>c.send('voice',ticket)).catch(()=>c.send('voice',{type:'mesh'}));
      return;
    }
    if(cmd.type==='ACTION'){
      check(this.snapshot&&cmd.turn===this.turn&&(!this.deadline||Date.now()<this.deadline),'这个行动窗口已经关闭');
      check(cmd.action.seat===p.seat,'只能操作自己的座位');
      check(!this.practice||guidedAction(this.snapshot,cmd.action),'请先完成本步练习');
      this.advance(cmd.action);return;
    }
    if(cmd.type==='MEMORIAL'){
      check(this.canInscribe(p),'本局不可再刻印');
      this.history=store.save(this.history.groupId,cmd.patch);
      this.inscribed=true;this.publish();return;
    }
    if(cmd.type==='LOBBY'){
      check(this.owner===p.seat&&this.snapshot?.phase==='FINALE','请等待终局');
      this.snapshot=null;this.turn='lobby';this.deadline=0;
      for(const m of this.roster)m.ready=m.bot||m.seat===this.owner;
      void this.unlock();this.publish();return;
    }
    check(!this.snapshot,'本局已经开始');
    if(cmd.type==='RENAME'){
      check(!this.roster.some(m=>m!==p&&m.name===cmd.name),'此名已有客人使用');
      p.name=cmd.name;this.publish();return;
    }
    if(cmd.type==='READY'){p.ready=cmd.ready;this.publish();return;}
    check(p.seat===this.owner,'仅桌主能更改此项');
    switch(cmd.type){
      case 'RESET_HISTORY':
        check(c.sessionId===this.founder,'仅创建者可重置桌史');
        this.history=store.save(this.history.groupId,null);break;
      case 'PACE':case 'LAWS':
        if(cmd.type==='PACE')this.pace=cmd.pace;
        else {selectLaws(cmd.ids);this.laws=cmd.ids;}
        for(const m of this.roster)if(!m.bot&&m!==p)m.ready=false;
        break;
      case 'ADD_BOT':this.addBot();break;
      case 'REMOVE_BOT':
        this.roster=this.roster.filter(m=>m.seat!==cmd.seat||!m.bot);
        this.reseat();break;
      case 'START':this.begin();break;
    }
    this.publish();
  }

  private schedule(){
    const s=this.snapshot!;
    const voting=s.phase==='CONFLICT'&&pendingSeats(s).includes(s.lampkeeperSeat);
    const turn=[s.gameId,s.round,s.phase,s.windowId??'0',s.conflicts[0]??'0',voting?'rule':'choose'].join('-');
    const now=Date.now();
    // 同一暗选/报价窗口内追加消息不能重置超时。
    if(this.turn!==turn){
      this.turn=turn;
      const duration=this.practice?0:turnDuration(this.pace,s.phase);
      this.deadline=duration>0?now+duration:0;
    }
    const seated=this.roster.some(m=>!m.bot&&s.players[m.seat-1]?.retirement.status==='ACTIVE');
    this.nextBot=now+(seated?settings.botDelayMs:90);
  }
  private advance(action:PlayerAction){
    const step=applyAction(this.snapshot!,action);
    this.snapshot=step.state;
    this.schedule();this.publish(step.events);
  }
  private tick(){
    const s=this.snapshot;
    if(!s||s.phase==='FINALE'||!this.clients.length)return;
    if(this.practice&&(!this.roster[0]?.online||!this.attached.size))return;
    const now=Date.now(),timeout=this.deadline>0&&now>=this.deadline;
    if(!timeout&&now<this.nextBot)return;
    const pending=pendingSeats(s);
    const actor=this.roster.find(p=>pending.includes(p.seat)&&(p.bot||timeout));
    if(!actor)return;
    const v=VisibilityProjector.project(s,actor.seat);
    if(this.practice){this.advance(tutor(v));return;}
    const options=v.options;
    // 反应超时一律放弃。普通阶段采用保守托管，不自行支付贿金或释放绝招。
    const fallback=options.find(a=>a.type==='PASS_INTERRUPT'||a.type==='PASS_BUILD'||a.type==='BRIBE'&&a.offer.status==='LOCK'||
      a.type==='SEALED_BID'&&a.gold===0||a.type==='PACT'&&a.decision==='GUARD'||a.type==='STAY')??options[0]!;
    this.advance(timeout?fallback:choose(v,actor.strategy,actor.rng));
  }
 };
}
