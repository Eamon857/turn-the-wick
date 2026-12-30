import {strict as assert} from 'node:assert';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {randomBytes} from 'node:crypto';
import {Client,type Room} from '@colyseus/sdk';
import {ROOM_NAME,TablePacketSchema,type TablePacket,type Command} from '@codex-table/protocol';
import {styles,choose,randomStream} from '@codex-table/sim-bots';
import {standardLaws,sandboxLaws} from '@codex-table/rule-engine';
import {startServer} from '../src/server.ts';

// 六个独立 SDK 连接。用真实封包交互，不调用房间内部接口，不领取全知状态。
const seconds=Number(process.env.SOAK_SECONDS??10800);
const gap=Number(process.env.SOAK_DELAY_MS??725);
assert(seconds>=0&&Number.isFinite(seconds)&&gap>=0&&gap<=1500);
const n=6;
const dir=mkdtempSync(join(tmpdir(),'codex-long-'));
const server=await startServer(0,'127.0.0.1',{dataDir:dir});
const address=server.transport.server!.address();
assert(address&&typeof address!=='string');
const origin='http://127.0.0.1:'+address.port;
const options=[standardLaws,sandboxLaws,['traitor','cancel','guild'],['abyss','control','follow'],['outcast','pact','echo']];
const rng=randomStream(315357);
const signature=randomBytes(24).toString('hex');
const latencies:number[]=[];
const issues:string[]=[];
const begin=performance.now();
const metrics={games:0,rejoins:0,packets:0,looks:0,actions:0,viewChecks:0,sequence:0};
let checking=false;
let lastOutput=begin;
let validated=false;
type Play={room:Room;latest:TablePacket;online:boolean;seq:number;send:(s:Command)=>void};
const players:Play[]=[];
async function until(f:()=>boolean,operation:string){
 const t=performance.now();
 while(!f()){
   if(issues.length||performance.now()-t>7500)throw Error(operation+' '+JSON.stringify(issues.slice(0,4)));
   await delay(3);
 }
 assert.deepEqual(issues,[]);
}
async function attach(room:Room){
 const side:Play={room,latest:null as unknown as TablePacket,online:true,seq:0,send:msg=>room.send('cmd',msg)};
 room.onMessage('table',packet=>{
   const decoded=TablePacketSchema.safeParse(packet);
   if(!decoded.success){issues.push(decoded.error.message);return;}
   const prev=side.latest?.view;
   const next=decoded.data.view;
   if(prev?.gameId!==next?.gameId)side.seq=0;
   if(checking&&prev&&next&&prev.gameId===next.gameId){
     if(next.revision<prev.revision||next.revision>prev.revision+1)issues.push('快照不连续');
   }
   for(const event of decoded.data.beats){
    if(event.seq<=side.seq)issues.push('重复演出');
    side.seq=event.seq;metrics.sequence++;
   }
   side.latest=decoded.data;metrics.packets++;
 });
 room.onMessage('social',m=>{if(m.data.type==='LOOK')metrics.looks++;});
 room.onMessage('notice',note=>issues.push(String(note)));
 room.onError(code=>issues.push('WS '+code));
 room.onLeave(()=>{if(side.online)issues.push('意外离席');});
 room.reconnection.enabled=false;
 side.send({type:'SYNC'});
 await until(()=>!!side.latest,'接收席位');
 return side;
}
function compare(){
 const focus=players[0]!.latest;
 assert(focus.view);
 const v=focus.view;
 const hidden=players.map(p=>[...p.latest.view!.self.hand,...p.latest.view!.self.reserve]
   .flatMap(c=>c==='REDACTED'?[]:[c.cardId]));
 const fingerprint=(a:typeof v)=>[a.revision,a.round,a.phase,a.lampkeeperSeat,a.lampMode,a.gameId,a.publicContract,
    a.crisisLevel,a.crisisBox,a.activeLaws,a.pendingSeats,a.bribes,a.results,
    [a.self,...a.opponents].sort((x,y)=>x.seat-y.seat).map(p=>[p.seat,p.gold,p.fuel,p.retirement,p.crests,p.relicSlots]),
    a.boardState?.tiles];
 const ref=JSON.stringify(fingerprint(v));
 for(const [i,p] of players.entries()){
   assert.equal(p.latest.seat,i+1);
   assert.equal(p.latest.turn,focus.turn);
   assert.equal(JSON.stringify(fingerprint(p.latest.view!)),ref,'公开桌面必须一致');
   const msg=JSON.stringify(p.latest);
   for(const [j,hand] of hidden.entries())if(i!==j){
      for(const id of hand)assert(!msg.includes(id),'他人的暗牌进入本席封包');
   }
   metrics.viewChecks++;
 }
}
async function rejoin(seat:number){
 const old=players[seat]!;
 const view=old.latest.view!;
 const token=old.room.reconnectionToken;
 old.online=false;
 old.room.connection.close();
 await until(()=>players[0]!.latest.members[seat]?.online===false,'离线通知');
 await delay(Math.min(800,gap*1.35));
 const replacement=await attach(await new Client(origin).reconnect(token));
 players[seat]=replacement;
 await until(()=>players.every(p=>p.latest.members[seat]?.online),'恢复在线标记');
 assert.deepEqual(replacement.latest.view,view,'旧席位重连后视图改变');
 compare();metrics.rejoins++;
}
function report(){
 const sorted=latencies.slice().sort((a,b)=>a-b);
 const pct=(p:number)=>Number((sorted[Math.floor((sorted.length-1)*p)]??0).toFixed(2));
 lastOutput=performance.now();
 console.log(JSON.stringify({elapsedSeconds:Math.round((lastOutput-begin)/1000),...metrics,
    latencyMs:{p50:pct(.5),p95:pct(.95),p99:pct(.99),max:pct(1)},heapMB:Math.round(process.memoryUsage().heapUsed/1048576),
    errors:issues.length,complete:validated}));
}
let pulse:ReturnType<typeof setInterval>|undefined;
try{
 const host=await attach(await new Client(origin).create(ROOM_NAME,{name:'元灯',groupKey:signature}));
 players.push(host);
 for(let i=1;i<n;i++)players.push(await attach(await new Client(origin).joinById(host.room.roomId,{name:'初灯'+i})));
 let wave=0;
 pulse=setInterval(()=>{
   const t=++wave*.06;
   for(const [i,p] of players.entries())if(p.online&&p.room.connection.isOpen){
     p.room.send('social',{type:'LOOK',x:Math.sin(t+i),y:Math.cos(t-i)});
   }
 },1000/15);
 do{
   const laws=options[metrics.games%options.length]!;
   host.send({type:'LAWS',ids:[...laws]});
   await until(()=>players.every(p=>p.latest.laws.join()===laws.join()),'同步法则');
   for(const p of players.slice(1))p.send({type:'READY',ready:true});
   await until(()=>players.every(p=>p.latest.members.every(m=>m.ready)),'准备');
   host.send({type:'START'});
   await until(()=>players.every(p=>p.latest.view?.phase==='SPLIT'),'开局');
   checking=true;compare();
   if(metrics.games%4===0)await rejoin(1+Math.floor(rng()*5));
   let steps=0;
   while(host.latest.view!.phase!=='FINALE'){
     assert(++steps<750,'动作上限');
     const waiting=players.filter(p=>p.latest.view!.options.length);
     assert(waiting.length,'状态阻塞');
     const actor=waiting[Math.floor(rng()*waiting.length)]!;
     const v=actor.latest.view!,rev=v.revision;
     const strategy=styles[(metrics.games+v.self.seat)%4]!;
     const action=choose(v,strategy,rng);
     await delay(v.phase==='REACT'||v.phase==='CONFLICT'?Math.min(115,gap):gap);
     const start=performance.now();
     actor.send({type:'ACTION',turn:actor.latest.turn,action});
     await until(()=>players.every(p=>p.latest.view!.revision===rev+1),'全席同步 '+v.phase);
     latencies.push(performance.now()-start);
     compare();metrics.actions++;
     if(performance.now()-lastOutput>60000)report();
   }
   checking=false;
   assert(host.latest.view!.results.some(r=>r.won));
   const winner=players.find(p=>p.latest.canInscribe);
   if(winner){
    const old=host.latest.chronicle.revision;
    winner.send({type:'MEMORIAL',patch:{type:'CARVE',inscription:'灯火'+metrics.games}});
    await until(()=>players.every(p=>p.latest.chronicle.revision===old+1),'传承落盘');
   }
   host.send({type:'LOBBY'});
   await until(()=>players.every(p=>!p.latest.view),'重回大厅');
   metrics.games++;
   if(metrics.games<=2)report();
 }while(performance.now()-begin<seconds*1000);
 assert.deepEqual(issues,[]);
 assert(metrics.looks>0&&metrics.actions>0&&metrics.rejoins>0);
 validated=true;
}finally{
 clearInterval(pulse);
 report();
 await Promise.all(players.map(p=>{p.online=false;return p.room.connection.isOpen?p.room.leave():Promise.resolve();}));
 await server.gracefullyShutdown(false);
 rmSync(dir,{recursive:true,force:true});
}
