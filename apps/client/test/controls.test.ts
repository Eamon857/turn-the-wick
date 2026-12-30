import {describe,expect,it} from 'vitest';
import {applyAction,catalog,library,newGame,project,sandboxLaws,standardLaws} from '../../../packages/rule-engine/src/index.ts';
import {finale} from '../../../packages/rule-engine/src/mechanisms/vic08_corruption.ts';
import {actionLabel,cutReady,eliminationReason,faceFor,forecasts,guide,powerHint,saleText} from '../src/controls.ts';
import {modes,quickRules} from '../src/presets.ts';
import {publicSubtotal} from '@codex-table/protocol/client';

describe('终局判负说明与实际裁决一致',()=>{
 it.each([
   [7,6,null,null,9,8,'虽有 9 金币，仍遭吞噬'],
   [7,7,null,6,5,9,'对方已撤离，自己还在桌上'],
   [7,7,6,4,5,9,'并列者中撤离最晚'],
   [7,7,6,6,9,8,'同轮撤离，金币更多者出局'],
   [7,7,null,null,9,8,'都没撤离，金币更多者出局'],
   [7,7,6,6,9,9,'金币也相同，按掌灯顺序出局'],
 ] as const)('%s 对 %s，撤离 %s / %s，金币 %s / %s',(a,b,x,y,g,h,reason)=>{
   const s=newGame({seed:'tie',count:3,laws:[]});
   s.round=7;s.lampkeeperSeat=1;
   const [one,two]=s.players;
   one!.corruption=a;two!.corruption=b;
   one!.gold=g;two!.gold=h;
   if(x)one!.retirement={status:'RETIRED',round:x};
   if(y)two!.retirement={status:'RETIRED',round:y};
   expect(eliminationReason(project(s,1))).toBe('');
   finale({state:s,events:[]});
   expect(s.results.find(r=>r.eliminated)?.seat).toBe(1);
   for(const p of s.players)expect(eliminationReason(project(s,p.seat))).toBe(reason);
 });
});

describe('详看使用本席收到的牌面和合法行动',()=>{
 it('金币与成套增量包含第五枚之后的分数，护盾单列',()=>{
  for(const [count,extra] of [0,3,5,7,4,4].entries()){
   const s=newGame({seed:'marginal',count:4,laws:[]});
   s.phase='BUILD';
   const p=s.players[0]!;
   p.crests=Array(count).fill('鸦');p.sealed=2;p.shield=1;
   p.hand=[{cardId:'mine',definitionId:'d04'}];
   const v=project(s,1);
   const sale=forecasts(faceFor(v,'mine')!,v)[0];
   expect(sale.brief).toBe('基础+'+(6+extra)+'分 · 耗1盾');
   const next=applyAction(s,v.options.find(o=>o.type==='USE_CARD'&&o.use.mode==='LOOT')!).state;
   const shown=publicSubtotal(project(next,2).opponents.find(q=>q.seat===1)!);
   expect(shown-publicSubtotal(v.self)).toBe(6+extra);
   finale({state:next,events:[]});
   expect(next.results.find(q=>q.seat===1)!.score).toBe(shown);
  }
 });
 it.each([3,4,5,6])('%i 人桌全部 48 张牌的三项预览与实际收益一致',count=>{
  const s=newGame({seed:'printed',count,laws:['echo']});
  s.phase='BUILD';
  const me=s.players[0]!;
  me.shield=1;
  for(const card of library){
    me.hand=[{cardId:'mine',definitionId:card.id}];
    const v=project(s,1);
    const face=faceFor(v,'mine')!;
    expect(faceFor(v,s.players[1]!.hand[0]!.cardId)).toBeUndefined();
    expect(saleText(face)).toBe('+'+face.lootValue+'金币，'+(face.taint?'+'+face.taint+'暗蚀':'无暗蚀'));
    const uses=v.options.filter(a=>a.type==='USE_CARD');
    const rows=forecasts(face,v);
    const third=card.crisisOrInterrupt.kind==='CRISIS'?'塞暗箱':'留作反制';
    expect(rows.map(row=>row.name)).toEqual(['卖掉','装技能',third]);
    for(const [i,mode] of (['LOOT','RELIC','CRISIS_OR_INTERRUPT'] as const).entries()){
      const action=uses.find(o=>o.use.mode===mode)!;
      const row=rows[i]!;
      expect(actionLabel(action,v)).toContain(row.name);
      const next=applyAction(s,action).state.players[0]!;
      const gold=next.gold-me.gold;
      expect(row.value+row.note,card.id).toContain('立刻 +'+gold+'金币');
      if(mode==='LOOT'){
        expect(row.value).toContain(next.corruption?'+'+next.corruption+'暗蚀':'无新增暗蚀');
        expect(row.note).toContain('获得1个'+next.crests[0]+'纹章');
        expect(row.note.includes('护盾')).toBe(next.shield<me.shield);
      }else if(mode==='RELIC'){
        const single=['onEndGame','onRetire'].includes(card.relicAbility.hook);
        expect(row.note).toContain(single?'只触发一次':'最多触发'+next.relicSlots[0]!.charges+'次');
      }else{
        expect(row.value).toContain(card.crisisOrInterrupt.text);
        expect(row.note.includes('+1灯油')).toBe(next.fuel>me.fuel);
      }
    }
  }
 });

 it('技能预览说明明牌限制、同业标签、木槽满和反制奖励',()=>{
  const s=newGame({seed:2,count:3,laws:['guild']});
  s.phase='BUILD';
  const me=s.players[0]!;
  me.hand=[{cardId:'a',definitionId:'d05'},{cardId:'b',definitionId:'d17'},{cardId:'c',definitionId:'d48'}];
  for(const i of [0,1,2] as const)me.relicSlots[i]={card:{cardId:'slot'+i,definitionId:'d0'+(i+1)},charges:1};
  const v=project(s,1);
  const inspect=(id:string)=>forecasts(faceFor(v,id)!,v);
  expect(inspect('a')[1].value).toContain('花钱抢到[血契/秘灯/机关]明牌');
  expect(inspect('b')[1].value).toContain('没抢到[血契/机关/暗蚀]明牌');
  expect(inspect('c')[1].note).toContain('木槽已满');
  expect(inspect('c')[2].note).not.toContain('灯油');
  expect(v.options.some(o=>o.type==='USE_CARD'&&o.use.mode==='RELIC')).toBe(false);
 });

 it('没有个人目标规则时，刻印师也能知道会拿到哪一种纹章',()=>{
  const s=newGame({seed:5,count:3,laws:[]});
  s.phase='BUILD';
  s.players[0]!.role='刻印师';
  const next=applyAction(s,{type:'POWER',seat:1}).state;
  expect(powerHint(project(s,1))).toBe('获得1个'+next.players[0]!.crests[0]+'纹章');
 });
});

it('判给谁同时显示名字和金额，重名与零报价仍能区分',()=>{
 const s=newGame({seed:'bids',count:3});
 const pileId=s.treasurePiles[0]!.pileId;
 s.phase='CONFLICT';
 s.pendingChoices=[{seat:2,pileId},{seat:3,pileId}];
 s.conflicts=[pileId];
 s.players[1]!.gold=0;
 s.bribes=[{seat:3,pileId,gold:2,locked:false}];
 expect(guide(project(s,2))).toContain('0金币');
 expect(guide(project(s,3))).toContain('2金币');
 expect(guide(project(s,2),true)).toContain('0金币');
 expect(guide(project(s,3),true)).toContain('2金币');
 s.done=[2,3];s.bribes[0]!.locked=true;
 expect(guide(project(s,2))).toContain('等掌灯人决定');
 const v=project(s,1);
 const names=[{seat:2,name:'春生'},{seat:3,name:'冬至'}] as const;
 expect(v.options.map(o=>actionLabel(o,v,names))).toEqual(['给春生 · 我收0金','给冬至 · 我收2金']);
 const shared=[{seat:2,name:'东风第二席'},{seat:3,name:'东风第三席'}] as const;
 expect(v.options.map(o=>actionLabel(o,v,shared))).toEqual(['给2席东风第 · 我收0金','给3席东风第 · 我收2金']);
});

it('小横屏只给当前掌灯人显示一行分堆提示，蓝灯亮起后解释星点',()=>{
 const s=newGame({seed:'short',count:6});
 expect(guide(project(s,1),true)).toContain('点灯看暗牌');
 expect(guide(project(s,2),true)).toContain('等第1席');
 const next=applyAction(s,{type:'SET_LAMP_FILTER',seat:1,mode:'BLUE'}).state;
 const line=guide(project(next,1),true);
 expect(line).toContain('星点代表暗蚀');
 expect(line).toContain('确认分堆');
 expect(line.length).toBeLessThanOrEqual(17);
});

it('练习桌只有移走蓝灯揭示的暗牌才算完成分堆',()=>{
 const s=newGame({seed:'practice',count:3,tutorial:true,laws:[],chronicle:{groupId:'practice',revision:0,patches:[]}});
 const v=project(applyAction(s,{type:'SET_LAMP_FILTER',seat:1,mode:'BLUE'}).state,1);
 const original=v.options.find(a=>a.type==='CUT_PILES')!.partitions;
 expect(cutReady(v,original)).toBe(false);
 const move=(index:number)=>{
  const copy=structuredClone(original);
  copy[1]!.push(copy[0]!.splice(index,1)[0]!);
  return copy;
 };
 expect(cutReady(v,move(0))).toBe(false);
 expect(cutReady(v,move(1))).toBe(true);
});

it('默认标准局和两个预设与服务器目录一致',()=>{
 expect(modes.classic.laws).toEqual(standardLaws);
 expect(modes.sand.laws).toEqual(sandboxLaws);
 expect(quickRules.map(p=>p.laws)).toEqual([['orders','follow','pact'],['traitor','cancel','lens']]);
 for(const p of quickRules){
  expect(p.laws.map(id=>catalog.find(l=>l.id===id)!.name).join('·')).toBe(p.hint);
 }
});
