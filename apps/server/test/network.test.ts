import {afterAll,beforeAll,it,expect,vi} from 'vitest';
import {WebSocket as TestSocket} from 'ws';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {Client,type Room} from '@colyseus/sdk';
import {matchMaker, type Server} from '@colyseus/core';
import {library} from '@codex-table/rule-engine';
import {
 ROOM_NAME,TablePacketSchema,RECONNECT_SECONDS,type Command,type GameState,type Pace,type PlayerAction,type TablePacket,
} from '@codex-table/protocol';
import {turnDuration} from '../src/room.ts';
import {startServer} from '../src/server.ts';
import {ChronicleStore} from '../src/chronicle.ts';

let server:Server, address:string;
const dataDir=mkdtempSync(join(tmpdir(),'codex-crew-'));
const groupKey='a6'.repeat(20);
const clients:Room[]=[];
const frames:Buffer[]=[];
const waitMs=Number(process.env.RECONNECT_PROBE_MS??100);
async function until(condition:()=>boolean,ms=4500){
 const end=Date.now()+ms;
 while(!condition()){
   if(Date.now()>end)throw Error('等待网络事件超时 '+condition.toString());
   await delay(10);
 }
}

beforeAll(async()=>{
 server=await startServer(0,'127.0.0.1',{dataDir,botDelayMs:50});
 const a=server.transport.server?.address();
 if(!a||typeof a==='string')throw Error('端口不可用');
 address='http://127.0.0.1:'+a.port;
});
afterAll(async()=>{
 await Promise.all(clients.filter(r=>r.connection.isOpen).map(r=>r.leave()));
 await server.gracefullyShutdown(false);
 rmSync(dataDir,{recursive:true,force:true});
});
async function attach(r:Room,wire=false){
 clients.push(r);
 if(wire){
   const socket=(r.connection.transport as unknown as {ws:WebSocket}).ws;
   socket.addEventListener('message',e=>frames.push(Buffer.from(e.data as ArrayBuffer)));
 }
 const inbox:TablePacket[]=[],warnings:string[]=[];
 r.onMessage('table',raw=>inbox.push(TablePacketSchema.parse(raw)));
 r.onMessage('notice',(raw:string)=>warnings.push(raw));
 r.onMessage('*',()=>{});
 r.onError((code,message)=>warnings.push(code+' '+message));
 const send=(cmd:Command)=>r.send('cmd',cmd);
 const latest=()=>inbox.at(-1)!;
 const sync=async(cmd:Command={type:'SYNC'})=>{
   const length=inbox.length;
   send(cmd);await until(()=>inbox.length>length);
   return latest();
 };
 const act=async(action:PlayerAction)=>sync({type:'ACTION',turn:latest().turn,action});
 await sync();
 return {r,latest,sync,send,act,warnings};
}
type Peer=Awaited<ReturnType<typeof attach>>;
type ClockRoom={snapshot:GameState;tick():void;deadline:number};
async function trio(pace:Pace='relaxed'){
 const a=await attach(await new Client(address).create(ROOM_NAME,{name:'甲'}));
 if(pace!=='relaxed')await a.sync({type:'PACE',pace});
 const b=await attach(await new Client(address).joinById(a.r.roomId,{name:'乙'}));
 const c=await attach(await new Client(address).joinById(a.r.roomId,{name:'丙'}));
 await b.sync({type:'READY',ready:true});await c.sync({type:'READY',ready:true});
 await until(()=>a.latest().members.length===3&&a.latest().members.every(m=>m.ready));
 await a.sync({type:'START'});
 await until(()=>[a,b,c].every(peer=>peer.latest().view?.phase==='SPLIT'));
 const local=matchMaker.getLocalRoomById(a.r.roomId) as unknown as ClockRoom;
 return {a,b,c,local};
}

function submitFor(...peers:Peer[]){
 return async(p:Peer,test:(a:PlayerAction)=>boolean)=>{
   await until(()=>!!p.latest().view?.options.some(test));
   const revision=p.latest().view!.revision;
   const action=p.latest().view!.options.find(test)!;
   await p.act(action);
   await until(()=>peers.every(peer=>peer.latest().view?.revision===revision+1));
 };
}

it('本机连接在入席确认前关闭会释放座位，同桌可继续开局',async()=>{
 const a=await attach(await new Client(address).create(ROOM_NAME,{name:'夕照'}));
 const code=a.r.roomId;
 // 只在测试进程的临时回环端口上复现手机切后台，等待正常问候帧后关闭测试连接。
 const reservation=await matchMaker.joinById(code,{name:'未入席'});
 const url=new URL(address);
 expect(url.hostname).toBe('127.0.0.1');
 url.protocol='ws:';
 url.pathname='/'+reservation.processId+'/'+code;
 url.searchParams.set('sessionId',reservation.sessionId);
 const probe=new TestSocket(url);
 try{
   await once(probe,'message');
   await until(()=>a.latest().members.length===2);
   const closed=once(probe,'close');
   probe.close();
   await closed;
   await until(()=>a.latest().members.length===1);
   expect(a.latest().members[0]?.name).toBe('夕照');
   const b=await attach(await new Client(address).joinById(code,{name:'新客'}));
   expect(b.latest().seat).toBe(2);
   await b.sync({type:'READY',ready:true});
   await a.sync({type:'ADD_BOT'});
   await a.sync({type:'START'});
   await until(()=>!!a.latest().view&&!!b.latest().view);
   expect(b.latest().view?.gameId).toBe(a.latest().view?.gameId);
   await b.r.leave();
 }finally{probe.terminate();await a.r.leave();}
},15000);

it('握手确认后即使尚未来得及请求首帧，也可以用原票恢复',async()=>{
 const a=await attach(await new Client(address).create(ROOM_NAME,{name:'旧灯'}));
 const b=await new Client(address).joinById(a.r.roomId,{name:'渡口'});
 clients.push(b);
 b.reconnection.enabled=false;
 const token=b.reconnectionToken;
 b.connection.close();
 await until(()=>a.latest().members[1]?.online===false);
 const back=await attach(await new Client(address).reconnect(token));
 expect(back.latest().seat).toBe(2);
 expect(back.latest().members).toHaveLength(2);
 expect(back.latest().members[1]).toMatchObject({name:'渡口',online:true,bot:false});
 await back.r.leave();await a.r.leave();
},15000);

it(`真实三客户端：跨席隔离、伪造拒绝、断线重连与 ${waitMs<25000?3:5} 秒反制托管`,async()=>{
 let a=await attach(await new Client(address).create(ROOM_NAME,{name:'一篆',groupKey,laws:['orders','follow','pact']}),true);
 if(waitMs<25000)await a.sync({type:'PACE',pace:'standard'});
 const room=a.r.roomId;
 expect(room).toMatch(/^[A-Z2-9]{6}$/);
 const b=await attach(await new Client(address).joinById(room,{name:'二更'}));
 const c=await attach(await new Client(address).joinById(room,{name:'三秋'}));
 await b.sync({type:'READY',ready:true});await c.sync({type:'READY',ready:true});
 await a.sync({type:'START'});
 await until(()=>!!a.latest().view&&!!b.latest().view&&!!c.latest().view);
 const local=matchMaker.getLocalRoomById(room) as unknown as {snapshot:GameState};
 const raw=local.snapshot;
 const hidden='private-983121-test';
 // 使用足够大的独特整数，使 MessagePack 字节检查不受常见 0、1 的误报影响。
 const marker=0x3b674951;
 raw.players[1]!.hand[0]!.cardId=hidden;
 raw.players[1]!.corruption=marker;
 raw.players[0]!.hand[0]!.definitionId='d03';
 const dark=raw.crisisBox.faceDown[0]!.cardId;
 await a.sync();await b.sync();
 expect(b.latest().view!.self.corruption).toBe(marker);
 expect(JSON.stringify(b.latest().view)).toContain(hidden);
 expect(a.latest().view!.opponents[0]).not.toHaveProperty('corruption');
 a.send({type:'ACTION',turn:a.latest().turn,action:{type:'PULL_LEVER',seat:2}});
 await until(()=>a.warnings.length===1);
 expect(local.snapshot.revision).toBe(0);
 await a.act({type:'SET_LAMP_FILTER',seat:1,mode:'BLUE'});
 await until(()=>b.latest().view?.lampMode==='BLUE');
 expect(a.latest().view!.treasurePiles[0]!.cards.some(c=>c.visibility==='HINT')).toBe(true);
 expect(b.latest().view!.treasurePiles[0]!.cards.some(c=>c.visibility==='HINT')).toBe(false);

 const old=a.latest().view!,token=a.r.reconnectionToken;
 a.r.reconnection.enabled=false;
 a.r.connection.close();
 await until(()=>!b.latest().members[0]!.online);
 expect(RECONNECT_SECONDS).toBe(60);
 await delay(waitMs);
 a=await attach(await new Client(address).reconnect(token),true);
 expect(a.latest().seat).toBe(1);
 expect(a.latest().view).toStrictEqual(old);
 expect(frames.length).toBeGreaterThan(5);
 const packed=Buffer.alloc(4);
 packed.writeUInt32BE(marker);
 for(const frame of frames){
   for(const key of [hidden,dark,groupKey,raw.seed,...raw.players[1]!.hand.map(c=>c.cardId),String(marker)]){
     expect(frame.includes(key)).toBe(false);
   }
   expect(frame.includes(packed)).toBe(false);
   expect(frame.includes(Buffer.from(packed).reverse())).toBe(false);
 }
 const submit=submitFor(a,b,c);
 await submit(a,o=>o.type==='CUT_PILES');
 await submit(b,o=>o.type==='SELECT_PILE');
 await submit(c,o=>o.type==='SELECT_PILE');
 await submit(b,o=>o.type==='BRIBE'&&o.offer.status==='OFFER'&&o.offer.gold===2);
 await submit(b,o=>o.type==='BRIBE'&&o.offer.status==='LOCK');
 await submit(c,o=>o.type==='BRIBE'&&o.offer.status==='LOCK');
 await submit(a,o=>o.type==='AWARD_PILE'&&o.recipientSeat===2);
 await submit(a,o=>o.type==='TAKE_PILE');
 await submit(a,o=>o.type==='USE_CARD'&&o.use.mode==='CRISIS_OR_INTERRUPT'&&o.use.destination==='HAND');
 await submit(b,o=>o.type==='PASS_BUILD');
 await submit(c,o=>o.type==='PASS_BUILD');
 for(const frame of frames)expect(frame.includes(hidden)||frame.includes(dark)||frame.includes(packed)).toBe(false);
 const start=Date.now();
 await submit(a,o=>o.type==='OPEN_BOX');
 expect(a.latest().view!.phase).toBe('REACT');
 await until(()=>a.latest().view?.phase==='PACT',waitMs<25000?5500:7500);
 expect(Date.now()-start).toBeGreaterThanOrEqual(waitMs<25000?2950:4950);
 expect(a.latest().view!.self.reserve).toHaveLength(1);
 expect(a.latest().view!.crisisBox.revealed[0]!.cardId).toBe(dark);
 expect(a.warnings).toEqual([]);
},waitMs+18000);

it('好友嘴炮默认不限时、只有房主能改节奏，开局后锁定',async()=>{
 const a=await attach(await new Client(address).create(ROOM_NAME,{name:'甲'}));
 const b=await attach(await new Client(address).joinById(a.r.roomId,{name:'乙'}));
 await until(()=>a.latest().members.length===2);
 expect(b.latest()).toMatchObject({pace:'relaxed',laws:[]});
 b.send({type:'PACE',pace:'brisk'});
 await until(()=>b.warnings.length===1);
 expect(a.latest().pace).toBe('relaxed');
 await b.sync({type:'READY',ready:true});
 await until(()=>a.latest().members[1]!.ready);
 await a.sync({type:'PACE',pace:'brisk'});
 await until(()=>b.latest().pace==='brisk');
 expect(b.latest().members[1]!.ready).toBe(false);
 await a.sync({type:'PACE',pace:'relaxed'});
 await until(()=>b.latest().pace==='relaxed');
 await b.sync({type:'READY',ready:true});
 await until(()=>a.latest().members[1]!.ready);
 await a.sync({type:'ADD_BOT'});
 const snap=await a.sync({type:'START'});
 expect(snap.remainingMs).toBe(0);
 a.send({type:'PACE',pace:'brisk'});await until(()=>a.warnings.length===1);
 const local=matchMaker.getLocalRoomById(a.r.roomId) as unknown as ClockRoom;
 expect(local.deadline).toBe(0);
 local.tick();
 expect(local.snapshot.revision).toBe(0);
 expect((await a.sync()).pace).toBe('relaxed');
 await b.r.leave();await a.r.leave();
});
it.each(['relaxed','standard','brisk'] as const)('%s 设置正确的普通时限和反制时限',pace=>{
 for(const phase of ['SPLIT','CLAIM','CONFLICT','REMAINDER','BUILD','OPEN','BOARD','RETIRE','PACT'] as const)
   expect(turnDuration(pace,phase)).toBe(({relaxed:0,standard:30000,brisk:15000})[pace]);
 expect(turnDuration(pace,'REACT')).toBe(pace==='relaxed'?5000:3000);
 expect(turnDuration(pace,'FINALE')).toBe(0);
});

it('不限时桌真人可一直商量，先跳过一次反制，下一次有独立的 5 秒窗口',async()=>{
 const {a,b,c,local}=await trio();
 const submit=submitFor(a,b,c);
 const checkUnlimited=(phase:GameState['phase'])=>{
   const rev=local.snapshot.revision;
   for(const peer of [a,b,c]){
     expect(peer.latest()).toMatchObject({pace:'relaxed',remainingMs:0,view:{phase,revision:rev}});
   }
   expect(local.deadline).toBe(0);
   // 只在同步执行这个房间的计时器时快进一小时，SDK 连接和其他房间保持真实时钟。
   const clock=vi.spyOn(Date,'now').mockReturnValue(Date.now()+3600000);
   try{local.tick();}finally{clock.mockRestore();}
   expect(local.snapshot.revision).toBe(rev);
 };
 // 只从牌库换入所需类型，保留实体、原有牌数和每座手牌数量。
 for(const [i,kind] of ['INTERRUPT','CRISIS'].entries()){
   const {treasureDeck,players}=local.snapshot;
   const j=treasureDeck.findIndex(card=>library.find(d=>d.id===card.definitionId)!.crisisOrInterrupt.kind===kind);
   const hand=players[i]!.hand;
   [hand[0],treasureDeck[j]]=[treasureDeck[j]!,hand[0]!];
 }
 checkUnlimited('SPLIT');
 await submit(a,o=>o.type==='CUT_PILES');
 await submit(b,o=>o.type==='SELECT_PILE');
 checkUnlimited('CLAIM');
 await submit(c,o=>o.type==='SELECT_PILE');
 await submit(b,o=>o.type==='BRIBE'&&o.offer.status==='OFFER'&&o.offer.gold===2);
 checkUnlimited('CONFLICT');
 await submit(b,o=>o.type==='BRIBE'&&o.offer.status==='LOCK');
 await submit(c,o=>o.type==='BRIBE'&&o.offer.status==='LOCK');
 checkUnlimited('CONFLICT');
 await submit(a,o=>o.type==='AWARD_PILE'&&o.recipientSeat===2);
 checkUnlimited('REMAINDER');
 await submit(a,o=>o.type==='TAKE_PILE');
 await submit(a,o=>o.type==='USE_CARD'&&o.use.mode==='CRISIS_OR_INTERRUPT'&&o.use.destination==='HAND');
 checkUnlimited('BUILD');
 await submit(b,o=>o.type==='USE_CARD'&&o.use.mode==='CRISIS_OR_INTERRUPT'&&o.use.destination==='BOX');
 await submit(c,o=>o.type==='PASS_BUILD');
 checkUnlimited('OPEN');
 await submit(a,o=>o.type==='OPEN_BOX');
 const first=a.latest();
 expect(first.view!.phase).toBe('REACT');
 expect(first.remainingMs).toBeGreaterThan(4500);
 const pass=first.view!.options.find(o=>o.type==='PASS_INTERRUPT')!;
 const started=Date.now();
 await submit(a,o=>o.type==='PASS_INTERRUPT');
 const second=a.latest();
 expect(second.turn).not.toBe(first.turn);
 expect(second.view!.phase).toBe('REACT');
 expect(second.remainingMs).toBeGreaterThan(4500);
 expect(second.remainingMs).toBeLessThanOrEqual(5000);
 expect(second.view!.crisisBox.revealed).toHaveLength(2);
 const deadline=local.deadline;
 a.send({type:'ACTION',turn:first.turn,action:pass});
 await until(()=>a.warnings.length===1);
 await a.sync();
 expect(local.deadline).toBe(deadline);
 expect(a.latest().view).toEqual(second.view);
 await until(()=>[a,b,c].every(peer=>peer.latest().view?.round===2),7200);
 expect(Date.now()-started).toBeGreaterThanOrEqual(4950);
 expect(a.latest().view!.self.reserve).toEqual(first.view!.self.reserve);
 checkUnlimited('SPLIT');
 await Promise.all([a,b,c].map(p=>p.r.leave()));
},12000);

it.each([['standard',30000],['brisk',15000]] as const)('%s 拨灯和断线不重置倒计时，截止后不能抢在托管前行动',async(pace,ms)=>{
 const {a,b,c,local}=await trio(pace);
 expect(a.latest().remainingMs).toBeGreaterThan(ms-500);
 expect(a.latest().remainingMs).toBeLessThanOrEqual(ms);
 const deadline=local.deadline;
 await submitFor(a,b,c)(a,o=>o.type==='SET_LAMP_FILTER');
 expect(local.deadline).toBe(deadline);
 const token=a.r.reconnectionToken;
 a.r.reconnection.enabled=false;a.r.connection.close();
 await until(()=>!b.latest().members[0]!.online);
 const back=await attach(await new Client(address).reconnect(token));
 expect(back.latest().pace).toBe(pace);
 expect(back.latest().view).toEqual(a.latest().view);
 expect(local.deadline).toBe(deadline);
 // 故意延后定时器，模拟服务端刚过截止时间、尚未来得及执行托管的间隙。
 const tick=vi.spyOn(local,'tick').mockImplementation(()=>{});
 try{
   local.deadline=Date.now()-1;
   const action=back.latest().view!.options.find(o=>o.type==='SET_LAMP_FILTER')!;
   back.send({type:'ACTION',turn:back.latest().turn,action});
   await until(()=>back.warnings.length===1);
   expect(local.snapshot.revision).toBe(1);
   expect(local.snapshot.lampMode).toBe('BLUE');
 }finally{tick.mockRestore();}
 await until(()=>[back,b,c].every(p=>p.latest().view?.phase==='CLAIM'));
 expect(back.latest().view!.revision).toBe(2);
 expect(b.latest().remainingMs).toBeGreaterThan(ms-500);
 expect(c.latest().remainingMs).toBeLessThanOrEqual(ms);
 const play=submitFor(back,b,c);
 await play(b,o=>o.type==='SELECT_PILE');
 await play(c,o=>o.type==='SELECT_PILE');
 const bidding=local.deadline,turn=back.latest().turn;
 await play(b,o=>o.type==='BRIBE'&&o.offer.status==='OFFER');
 await play(b,o=>o.type==='BRIBE'&&o.offer.status==='WITHDRAW');
 await play(b,o=>o.type==='BRIBE'&&o.offer.status==='LOCK');
 expect(local.deadline).toBe(bidding);
 expect(back.latest().turn).toBe(turn);
 await play(c,o=>o.type==='BRIBE'&&o.offer.status==='LOCK');
 expect(back.latest().view!.options[0]!.type).toBe('AWARD_PILE');
 expect(back.latest().turn).not.toBe(turn);
 expect(local.deadline).toBeGreaterThan(bidding);
 await Promise.all([back,b,c].map(p=>p.r.leave()));
},10000);

it('不限时局断线先保留座位，到期后托管原掌灯人并移交房主',async()=>{
 const {a,b,c}=await trio();
 const room=matchMaker.getLocalRoomById(a.r.roomId)!;
 // 常规回归缩短 SDK 的实际等待，但检查房间请求的保留时间。长测按真实 60 秒执行。
 const reserve=room.allowReconnection.bind(room);
 const duration=waitMs>=25000?RECONNECT_SECONDS:.45;
 const grace=vi.spyOn(room,'allowReconnection').mockImplementationOnce(client=>reserve(client,duration));
 try{
   a.r.reconnection.enabled=false;a.r.connection.close();
   await until(()=>!b.latest().members[0]!.online);
   expect(grace).toHaveBeenCalledWith(expect.anything(),60);
   expect(b.latest().members[0]!.bot).toBe(false);
   expect(b.latest().host).toBe(1);
   expect(b.latest().view!.revision).toBe(0);
   await until(()=>[b,c].every(p=>p.latest().view?.phase==='CLAIM'),duration*1000+4000);
   for(const peer of [b,c]){
     expect(peer.latest()).toMatchObject({host:2,pace:'relaxed',remainingMs:0});
     expect(peer.latest().members[0]).toMatchObject({online:true,bot:true});
     expect(peer.latest().view!.pendingSeats).toEqual([2,3]);
   }
 }finally{grace.mockRestore();await Promise.all([b.r.leave(),c.r.leave()]);}
},70000);

it('车队盖印跨房间生效，重开和重置都会持久化',async()=>{
 const key='b'.repeat(48);
 const store=new ChronicleStore(dataDir);
 const crew=store.group(key);
 const a=await attach(await new Client(address).create(ROOM_NAME,{name:'掌灯',groupKey:key}));
 await a.sync({type:'ADD_BOT'});await a.sync({type:'ADD_BOT'});
 await a.sync({type:'START'});
 let sent=-1;
 const preferred=(opts:PlayerAction[])=>opts.find(o=>o.type==='PULL_LEVER'||o.type==='PASS_BUILD'||o.type==='PASS_INTERRUPT'||o.type==='BRIBE'&&o.offer.status==='LOCK')??opts[0]!;
 await until(()=>{
   const v=a.latest().view!;
   if(v.phase==='FINALE')return true;
   if(v.options.length && sent!==v.revision){sent=v.revision;a.send({type:'ACTION',turn:a.latest().turn,action:preferred(v.options)});}
   return false;
 },25000);
 expect(a.latest().canInscribe).toBe(true);
 await a.sync({type:'MEMORIAL',patch:{type:'STAMP',definitionId:'d02',stamp:'WAX'}});
 expect(store.load(crew).patches).toHaveLength(1);
 const next=await attach(await new Client(address).create(ROOM_NAME,{name:'重开',groupKey:key}));
 expect(next.latest().chronicle.patches[0]).toMatchObject({stamp:'WAX'});
 await next.sync({type:'ADD_BOT'});await next.sync({type:'ADD_BOT'});
 await next.sync({type:'START'});
 expect(next.latest().view?.chronicle.patches[0]).toMatchObject({definitionId:'d02'});
 const fresh=await attach(await new Client(address).create(ROOM_NAME,{name:'重置',groupKey:key}));
 await fresh.sync({type:'RESET_HISTORY'});
 expect(new ChronicleStore(dataDir).load(crew)).toStrictEqual({groupId:crew,patches:[],revision:2});
 expect(()=>store.load('../bad')).toThrow();
},30000);

it('练习桌隔离真实来客，不能写入车队桌史或冒充跳步',async()=>{
 const key='c'.repeat(48);
 const store=new ChronicleStore(dataDir);
 const crew=store.group(key);
 const a=await attach(await new Client(address).create(ROOM_NAME,{name:'灯客',practice:true,groupKey:key,laws:['traitor']}));
 const start=a.latest();
 expect(start.practice).toBe(true);
 expect(start.chronicle.groupId).toBe('practice');
 expect(start.laws).not.toContain('traitor');
 expect(start.members.map(m=>m.bot)).toEqual([false,true,true]);
 expect(start.remainingMs).toBe(0);
 expect(start.view!.options.map(o=>o.type)).toEqual(['SET_LAMP_FILTER']);
 await expect(new Client(address).joinById(a.r.roomId,{name:'第三人'})).rejects.toThrow();
 a.send({type:'ACTION',turn:start.turn,action:{type:'POWER',seat:1}});
 await until(()=>a.warnings.length===1);
 a.send({type:'MEMORIAL',patch:{type:'CARVE',inscription:'练习刻痕'}});
 await until(()=>a.warnings.length===2);
 a.send({type:'LOBBY'});await until(()=>a.warnings.length===3);
 a.send({type:'PACE',pace:'brisk'});await until(()=>a.warnings.length===4);
 await a.sync();
 expect(a.latest().view).toEqual(start.view);
 expect(a.latest().pace).toBe('relaxed');
 expect(store.load(crew).patches).toHaveLength(0);
 expect(a.latest().canInscribe).toBe(false);
 const b=await a.act(start.view!.options[0]!);
 expect(b.view!.lampMode).toBe('BLUE');
 expect(b.view!.options.map(o=>o.type)).toEqual(['CUT_PILES']);
 const cut=b.view!.options.find(o=>o.type==='CUT_PILES')!;
 // 仅移动一张明牌符合正式局规则，却不能跳过「移动暗牌」教学。
 const partitions=structuredClone(cut.partitions);
 const open=partitions[0]!.shift()!;
 expect(b.view!.treasurePiles.find(p=>p.pileId===open.pileId)!.cards[open.index]!.visibility).toBe('PUBLIC');
 partitions[1]!.push(open);
 a.send({type:'ACTION',turn:b.turn,action:{...cut,partitions}});
 await until(()=>a.warnings.length===5);
 expect((await a.sync()).view).toEqual(b.view);
 await a.r.leave();
});
