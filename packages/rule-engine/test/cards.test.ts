import {it,describe,expect} from 'vitest';
import {CardDefinitionSchema,GameStateSchema,DramaEventSequenceSchema,type GameState} from '@codex-table/protocol';
import {newGame,applyAction,library,optionsFor} from '../src/index.ts';
import {trigger} from '../src/cards/tag_bus.ts';
import {fork} from '../src/model.ts';
import {openBox,respond} from '../src/turn/interrupt_stack.ts';
import {face} from '../src/cards/card_schema.ts';

function deal(definitionId:string){
 const s=newGame({count:4,seed:'desk'});s.phase='BUILD';
 s.players[0]!.hand=[{cardId:'example',definitionId}];
 return s;
}

describe('48 个牌面，144 条互斥的主用途',()=>{
 it('纹章与稀缺标签真实存在，刻字限长',()=>{
  expect(new Set(library.map(c=>c.name)).size).toBe(48);
  expect(new Set(library.map(c=>c.crest)).size).toBe(4);
  expect(new Set(library.flatMap(c=>c.tags)).size).toBe(5);
  for (const c of library)expect(CardDefinitionSchema.parse(JSON.parse(JSON.stringify(c)))).toEqual(c);
 });
 it.each(library)('$id $name 卖掉、装技能、塞暗箱或留作反制',d=>{
  const s=deal(d.id);
  const options=optionsFor(s,1).filter(a=>a.type==='USE_CARD');
  const test=(mode:'LOOT'|'RELIC'|'CRISIS_OR_INTERRUPT')=>{
    const a=options.find(o=>o.use.mode===mode)!;
    const t=applyAction(s,a);
    expect(t.state.players[0]!.hand).toHaveLength(0);
    expect(()=>applyAction(t.state,a)).toThrow();
    GameStateSchema.parse(t.state);
    return t.state;
  };
  const loot=test('LOOT').players[0]!;
  expect(loot.gold).toEqual(s.players[0]!.gold+d.lootValue);
  expect(loot.crests).toEqual([d.crest]);
  expect(loot.corruption).toEqual(d.taint);
  const relic=test('RELIC').players[0]!.relicSlots[0]!;
  expect(relic.card.definitionId).toBe(d.id);
  expect(relic.charges).toBe(d.relicAbility.charges);
  const third=test('CRISIS_OR_INTERRUPT');
  const box=d.crisisOrInterrupt.kind==='CRISIS';
  expect((box?third.crisisBox.faceDown:third.players[0]!.reserve).at(-1)!.definitionId).toBe(d.id);
  expect(()=>applyAction(s,{type:'USE_CARD',seat:1,cardId:'example',use:{mode:'CRISIS_OR_INTERRUPT',destination:box?'HAND':'BOX'}})).toThrow();
 });
 it.each([3,4,5,6])('%i 人卖价与牌面一致，只有三人局的高风险牌多给两金',count=>{
  const s=newGame({count,seed:'risk'});s.phase='BUILD';
  for(const card of library){
   const player=s.players[0]!;
   player.hand=[{cardId:'offer',definitionId:card.id}];
   const price=card.lootValue+((count===3&&card.taint===2)?2:0);
   expect(face(s,player.hand[0]!).lootValue).toBe(price);
   const sold=applyAction(s,{type:'USE_CARD',seat:1,cardId:'offer',use:{mode:'LOOT'}});
   expect(sold.state.players[0]!.gold-player.gold).toBe(price);
   expect(card.relicAbility.text.length).toBeLessThanOrEqual(16);
   expect(card.crisisOrInterrupt.text.length).toBeLessThanOrEqual(16);
  }
 });
 it('每张牌印出的技能收益与实际结算一致',()=>{
  for(const d of library){
    const s=deal(d.id);
    s.players[0]!.corruption=3;
    const t=applyAction(s,optionsFor(s,1).find(a=>a.type==='USE_CARD'&&a.use.mode==='RELIC'));
    const p=t.state.players[0]!;
    const {fuel,gold,corruption}=p;
    const {text,hook,match}=d.relicAbility;
    trigger(t,hook,[match],p);
    const reward=[
      p.fuel>fuel?'+'+(p.fuel-fuel)+'灯油':'',
      p.gold>gold?'+'+(p.gold-gold)+'金币':'',
      p.corruption<corruption?(p.corruption-corruption)+'暗蚀':'',
      p.crests.length?'+'+p.crests.length+p.crests[0]+'纹章':'',
    ].join('');
    expect(reward,d.id).not.toBe('');
    expect(text.split(' ').at(-1),d.id).toBe(reward);
    if(hook!=='onEndGame'&&hook!=='onRetire')expect(text,d.id).toContain('['+match+']');
  }
 });
 // 撤离、终局只触发一次，不能靠重复手动触发这两种钩子凑耐久测试。
 const repeatable=library.filter(c=>!['onEndGame','onRetire'].includes(c.relicAbility.hook));
 const pairs=[...new Map(repeatable.map(c=>[c.tags[0]+'-'+c.relicAbility.match,c])).values()];
 it('至少 15 种定向跨标签配对',()=>expect(pairs.length).toBeGreaterThanOrEqual(15));
 it.each(pairs)('跨标签 $name 逐拍触发直至封存',d=>{
  const s=deal(d.id);
  const step=applyAction(s,optionsFor(s,1).find(a=>a.type==='USE_CARD'&&a.use.mode==='RELIC'));
  const skill=d.relicAbility;
  const source=library.find(c=>c.tags.includes(skill.match))!;
  step.events=[];
  for(let i=0;i<skill.charges;i++)trigger(step,skill.hook,source.tags);
  const types=step.events.map(e=>e.type);
  expect(types[0]).toBe('APPLY_TAG_COMBO');
  expect(types.slice(-2)).toEqual(['SPEND_CHARGE','RELIC_SHATTERED']);
  expect(types.filter(k=>k==='SPEND_CHARGE')).toHaveLength(skill.charges);
  expect(step.state.players[0]!.sealed).toBe(1);
  expect(step.state.players[0]!.relicSlots[0]).toBeNull();
  trigger(step,skill.hook,source.tags);
  expect(step.events).toHaveLength(types.length);
  DramaEventSequenceSchema.parse(step.events);
 });
});

it('其他人卖牌也触发技能，暗箱只触发塞牌者自己的技能',()=>{
 const s=deal('d01');
 const buyer=s.players[1]!;
 buyer.corruption=3;
 buyer.relicSlots[0]={card:{cardId:'key',definitionId:'d13'},charges:3};
 buyer.relicSlots[1]={card:{cardId:'ring',definitionId:'d15'},charges:2};
 s.players[0]!.relicSlots[0]={card:{cardId:'mask',definitionId:'d06'},charges:2};
 const sold=applyAction(s,{type:'USE_CARD',cardId:'example',seat:1,use:{mode:'LOOT'}});
 expect(sold.state.players[1]!.corruption).toBe(1);
 const boxed=applyAction(s,{type:'USE_CARD',cardId:'example',seat:1,use:{mode:'CRISIS_OR_INTERRUPT',destination:'BOX'}});
 expect(boxed.state.players[0]!.fuel).toBe(s.players[0]!.fuel+1);
 expect(boxed.state.players[1]).toEqual(buyer);
 expect(boxed.events.filter(e=>e.type==='APPLY_TAG_COMBO').map(e=>e.seat)).toEqual([1]);
});

it('付钱抢牌触发全桌对应技能，落选补偿只触发本人的技能，两者都只看明牌',()=>{
 const s=deal('d04');
 s.phase='CONFLICT';
 const pile=s.treasurePiles[0]!,id=pile.pileId;
 pile.cards[0]!.card.definitionId='d01'; // 血契
 pile.cards[1]!.card.definitionId='d02'; // 机关
 s.conflicts=[id];
 s.pendingChoices=[{seat:2,pileId:id},{seat:3,pileId:id}];
 s.done=[2,3];
 const spectator=s.players[3]!,loser=s.players[2]!;
 spectator.corruption=3;
 spectator.relicSlots[0]={card:{cardId:'stamp',definitionId:'d05'},charges:2};
 loser.relicSlots[0]={card:{cardId:'map',definitionId:'d17'},charges:2};
 const award=()=>applyAction(s,{type:'AWARD_PILE',seat:1,pileId:id,recipientSeat:2}).state;
 expect(award().players[3]!.corruption).toBe(3);
 s.bribes=[{seat:2,pileId:id,gold:1,locked:true}];
 const paid=award();
 expect(paid.players[3]!.corruption).toBe(1);
 expect(paid.players[2]!.relicSlots[0]?.charges).toBe(1);
 pile.cards.reverse();
 pile.cards[0]!.faceUp=true;
 pile.cards[1]!.faceUp=false;
 const hidden=award();
 expect(hidden.players[3]!.corruption).toBe(3);
 expect(hidden.players[2]!.relicSlots[0]?.charges).toBe(2);
});

it('撤离和结算分别触发一次，撤离者的终局技能仍生效',()=>{
 let s=deal('d04');
 s.round=4;s.phase='RETIRE';
 const p=s.players[0]!;
 p.corruption=4;
 p.relicSlots[0]={card:{cardId:'bag',definitionId:'d11'},charges:2};
 p.relicSlots[1]={card:{cardId:'watch',definitionId:'d48'},charges:2};
 for(const seat of [1,2,3,4] as const){
  s=applyAction(s,{type:'PULL_LEVER',seat}).state;
  expect(s.players[0]!.corruption).toBe(seat===4?0:2);
 }
 expect(s.phase).toBe('FINALE');
 expect(s.players[0]!.relicSlots.map(slot=>slot?.charges)).toEqual([1,1,undefined]);
});

function ref(effect:string,postfix='0'){
 return {cardId:'token'+postfix,definitionId:library.find(c=>c.crisisOrInterrupt.effectId===effect)!.id};
}
function windowWith(s:GameState,effect:string){
 const t=fork(s);
 t.state.crisisBox.faceDown=[ref('TAX')];
 t.state.players[0]!.reserve=[ref('CANCEL','1')];
 t.state.players[1]!.reserve=[ref(effect,'2')];
 for(const p of t.state.players)p.readyCount=p.reserve.length;
 expect(openBox(t)).toBe(false);
 return t;
}
it('LIFO 反制先于封印生效，危机牌翻开后才扣金',()=>{
 const s=newGame({count:3,seed:9});
 const t=windowWith(s,'COUNTER');
 for(const seat of [1,2] as const)respond(t,{type:'INTERRUPT',cardId:'token'+seat,windowId:t.state.windowId!,seat});
 expect(t.events.filter(e=>e.type==='INTERRUPT').map(e=>e.seat)).toEqual([2,1]);
 expect(t.events[0]!.type).toBe('OPEN_BOX');
 expect(t.events[1]!.type).toBe('REVEAL_CARD');
 expect(t.events.at(-1)!.type).toBe('CHANGE_GOLD');
 expect(t.state.players[0]!.gold).toBe(s.players[0]!.gold-2);
 expect(t.state.stack).toHaveLength(0);
 expect(()=>applyAction(t.state,{type:'PASS_INTERRUPT',seat:2,windowId:'expired'})).toThrow();
});
it('转嫁从受灾人算起，第一张就取消反制时改为加盾',()=>{
 const s=newGame({count:4,seed:9});
 s.players[0]!.gold=12;
 const redirect=windowWith(s,'REDIRECT');
 const shield=windowWith(s,'COUNTER');
 for(const t of [redirect,shield]){
  respond(t,{type:'PASS_INTERRUPT',seat:1,windowId:t.state.windowId!});
  respond(t,{type:'INTERRUPT',seat:2,cardId:'token2',windowId:t.state.windowId!});
 }
 expect(redirect.state.players.map(p=>p.gold)).toEqual([12,4,6,6]);
 expect(shield.state.players.map(p=>p.gold)).toEqual([10,6,6,6]);
 expect(shield.state.players[1]!.shield).toBe(1);
});
it('三人局加价和桌史叠加，火漆降低暗蚀后不丢失高风险补价',()=>{
 const s=newGame({count:3,seed:18});
 const card={cardId:'flute',definitionId:'d04'};
 const printed=library.find(d=>d.id===card.definitionId)!;
 for(const stamp of ['SILVER','WAX'] as const){
   s.chronicle.patches=[{type:'STAMP',stamp,definitionId:card.definitionId}];
   expect(face(s,card)).toMatchObject({
     lootValue:printed.lootValue+2+Number(stamp==='SILVER'),
     taint:printed.taint-Number(stamp==='WAX'),
   });
 }
});
it('传承印章叠加在目录上，重置时不会污染基础牌库',()=>{
 const s=deal('d02');
 const card=s.players[0]!.hand[0]!;
 const base=face(s,card);
 s.chronicle.patches.push({type:'STAMP',stamp:'SILVER',definitionId:'d02'});
 expect(face(s,card).lootValue).toBe(base.lootValue+1);
 s.chronicle.patches=[];
 expect(face(s,card)).toEqual(base);
});
