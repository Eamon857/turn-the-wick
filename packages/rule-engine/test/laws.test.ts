import {describe,expect,it} from 'vitest';
import {applyAction,newGame,optionsFor,project} from '../src/index.ts';
import {scores} from '../src/scoring/set_valuation.ts';

describe('堂规的组合和临界值',()=>{
 it('公开与个人目标可以重合，四印按整套计数',()=>{
  const s=newGame({count:4,seed:'crest',laws:['orders','heraldry']});
  const p=s.players[0]!;
  p.contract=s.publicContract='蛇';
  p.crests=['月','鸦','钥','蛇'];
  expect(scores(s,p)).toMatchObject({sets:3,contracts:0});
  p.crests.push('蛇');
  expect(scores(s,p)).toMatchObject({sets:6,contracts:6});
  p.crests.push('鸦','月','钥');
  expect(scores(s,p)).toMatchObject({sets:18,contracts:6});
 });

 it('跟风花1金币，复制纹章后不能再出牌',()=>{
  let s=newGame({count:3,seed:'follow',laws:['follow']});
  s.phase='BUILD';
  const me=s.players[1]!;
  const sale=optionsFor(s,1).find(o=>o.type==='USE_CARD'&&o.use.mode==='LOOT');
  s=applyAction(s,sale).state;
  s=applyAction(s,{type:'FOLLOW',seat:2,target:1}).state;
  expect(s.players[1]).toMatchObject({hand:me.hand,gold:me.gold-1,crests:s.players[0]!.crests});
  expect(optionsFor(s,2)).toEqual([]);
 });

 it('复眼只给每轮新掌灯人加油',()=>{
  let s=newGame({count:3,seed:'oil',laws:['lens']});
  const base=s.players[2]!.fuel;
  expect(s.players.map(p=>p.fuel)).toEqual([base+1,base,base]);
  s.phase='OPEN';s.crisisBox.faceDown=[];
  s=applyAction(s,{type:'OPEN_BOX',seat:1}).state;
  expect(s.lampkeeperSeat).toBe(2);
  expect(s.players.map(p=>p.fuel)).toEqual([base+1,base+1,base]);
 });

 it.each([false,true])('回声开启 %s 时核对灯油，跳过反制仍能把牌留到下一轮',echo=>{
  let s=newGame({count:3,seed:'sleeve',laws:echo?['echo']:[]});
  s.phase='BUILD';
  const player=s.players[0]!;
  player.hand=[{cardId:'counter',definitionId:'d03'}];
  const reserve=optionsFor(s,1).find(o=>o.type==='USE_CARD'&&o.use.mode==='CRISIS_OR_INTERRUPT');
  s=applyAction(s,reserve).state;
  expect(s.players[0]!.fuel).toBe(player.fuel+Number(echo));
  for(const seat of [2,3] as const)s=applyAction(s,{type:'PASS_BUILD',seat}).state;
  s=applyAction(s,{type:'OPEN_BOX',seat:1}).state;
  s=applyAction(s,{type:'PASS_INTERRUPT',seat:1,windowId:s.windowId!}).state;
  expect(s.round).toBe(2);
  expect(s.players[0]!.reserve).toEqual(player.hand);
  expect(s.players[0]!.fuel).toBe(player.fuel+Number(echo));
 });

 it.each([false,true])('捐钱与偷钱人数打平 %s 时，金币和暗蚀按不同结果结算',tie=>{
  let s=newGame({count:3,seed:'pact',laws:['pact']});
  s.phase='PACT';s.crisisLevel=2;
  for(const p of s.players)p.corruption=3;
  s=applyAction(s,{type:'PACT',seat:1,decision:'GIVE'}).state;
  s=applyAction(s,{type:'PACT',seat:2,decision:'TAKE'}).state;
  s=applyAction(s,{type:'PACT',seat:3,decision:tie?'GUARD':'TAKE'}).state;
  expect(s.crisisLevel).toBe(tie?1:4);
  expect(s.players.map(p=>p.gold)).toEqual(tie?[7,9,6]:[5,7,7]);
  expect(s.players.map(p=>p.corruption)).toEqual(tie?[1,4,3]:[2,5,5]);
  expect(s.players[2]!.shield).toBe(Number(tie));
 });

 it('同业允许技能牌本身的标签，两个标签同时匹配也只触发一次',()=>{
  const sell=(laws:string[],definitionId:string)=>{
   const s=newGame({count:3,seed:'guild',laws});
   s.phase='BUILD';
   s.players[0]!.relicSlots[0]={card:{cardId:'bird',definitionId:'d01'},charges:3};
   s.players[1]!.hand=[{definitionId,cardId:'sale'}];
   const t=applyAction(s,{type:'USE_CARD',seat:2,cardId:'sale',use:{mode:'LOOT'}});
   return t.state.players[0]!.gold-s.players[0]!.gold;
  };
  expect(sell([],'d03')).toBe(0); // 走私
  expect(sell(['guild'],'d03')).toBe(2);
  expect(sell(['guild'],'d21')).toBe(2); // 血契、走私
 });

 it.each([false,true])('消标取消同价出价，全部同价 %s 时核对牌堆和补偿',tie=>{
  let s=newGame({count:4,seed:'cancel',laws:['cancel']});
  s=applyAction(s,optionsFor(s,1).find(o=>o.type==='CUT_PILES')).state;
  const pileId=s.treasurePiles[0]!.pileId;
  const keeper=s.players[0]!.gold;
  for(const seat of [2,3,4] as const)s=applyAction(s,{type:'SELECT_PILE',seat,pileId}).state;
  const compensated:number[]=[];
  for(const seat of [2,3,4] as const){
   const t=applyAction(s,{type:'SEALED_BID',seat,pileId,gold:seat===4&&!tie?1:2});
   s=t.state;
   compensated.push(...t.events.filter(e=>e.type==='GRANT_COMPENSATION').map(e=>e.seat));
   expect(project(s,1).bribes).toEqual([]);
  }
  expect(s.players[0]!.gold).toBe(keeper+(tie?0:1));
  expect(compensated).toEqual(tie?[2,3,4]:[2,3]);
  expect(s.treasurePiles.some(p=>p.pileId===pileId)).toBe(tie);
 });

 it.each([3,4,5,6])('%i 人桌内鬼的额外胜法要求终局危机达到人数加2且自己存活',count=>{
  const finish=(level:number,eliminate:boolean)=>{
   let s=newGame({seed:3,count,laws:['traitor']});
   const spy=s.players.find(p=>p.traitor)!;
   const other=s.players.find(p=>!p.traitor)!;
   spy.gold=1;
   other.gold=25;
   (eliminate?spy:s.players.find(p=>!p.traitor&&p!==other)!).corruption=6;
   s.phase='PACT';s.round=7;s.crisisLevel=level;
   for(const {seat} of s.players)s=applyAction(s,{type:'PACT',seat,decision:'GUARD'}).state;
   expect(s.phase).toBe('FINALE');
   return s.results.find(r=>r.traitor)!;
  };
  expect(finish(count+1,false)).toMatchObject({won:false,eliminated:false});
  expect(finish(count+2,false)).toMatchObject({won:true,eliminated:false});
  expect(finish(count+2,true)).toMatchObject({won:false,eliminated:true});
 });

 it('末席只淘汰一人，即使全桌暗蚀相同也让其余人共同获胜',()=>{
  const s=newGame({count:6,seed:78,laws:['outcast']});
  s.phase='OPEN';s.round=7;s.crisisBox.faceDown=[];
  const end=applyAction(s,{type:'OPEN_BOX',seat:1}).state;
  expect(end.results.filter(p=>p.won)).toHaveLength(5);
  expect(end.results.filter(p=>!p.eliminated)).toEqual(end.results.filter(p=>p.won));
 });

 it('熔断把第6轮提前结算的门槛降至30金币，不影响前五轮',()=>{
  const finish=(laws:string[],gold:number,round:number)=>{
   const s=newGame({count:3,seed:'fuse',laws});
   s.phase='OPEN';s.round=round;s.crisisBox.faceDown=[];s.players[0]!.gold=gold;
   return applyAction(s,{type:'OPEN_BOX',seat:1}).state.phase;
  };
  expect(finish(['fuse'],30,5)).toBe('RETIRE');
  expect(finish(['fuse'],29,6)).toBe('RETIRE');
  expect(finish(['fuse'],30,6)).toBe('FINALE');
  expect(finish([],43,6)).toBe('RETIRE');
  expect(finish([],44,6)).toBe('FINALE');
 });
});
