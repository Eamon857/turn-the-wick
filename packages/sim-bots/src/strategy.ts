import type { CardDefinition, PlayerAction, PlayerViewState } from '@codex-table/protocol/client';

export const styles=['Greedy','Cautious','Manipulator','Random'] as const;
export type Strategy=typeof styles[number];
type View=PlayerViewState;
type List=PlayerAction[];
export function randomStream(seed:number){
  let x=seed|0;
  return ()=>{
    x=x+0x6d2b79f5|0;
    let t=Math.imul(x^x>>>15,1|x);
    t=t+Math.imul(t^t>>>7,61|t)^t;
    return ((t^t>>>14)>>>0)/4294967296;
  };
}

function highest<T>(items:readonly T[],rate:(item:T)=>number){
  let best:T=items[0]!,value=-Infinity;
  for(const item of items){
    const score=rate(item);
    if(score>value){value=score;best=item;}
  }
  return best;
}
function visibleValue(d:CardDefinition,v:View,style:Strategy){
  const n=v.self.crests.filter(c=>c===d.crest).length;
  const risk=style==='Cautious'?1.35:style==='Greedy'?.44:.93;
  const premium=d.crest===v.self.contract||d.crest===v.publicContract?1:0;
  return d.lootValue+(n===0?0:Math.min(n+1,5))+premium-d.taint*(risk+v.self.corruption*.13);
}

function split(v:View,style:Strategy,rng:()=>number){
  const cut=v.options.find(a=>a.type==='CUT_PILES')!;
  const blue=v.options.find(a=>a.type==='SET_LAMP_FILTER'&&a.mode==='BLUE');
  if(blue&&(style==='Manipulator'||rng()<.4))return blue;
  const partitions=cut.partitions.map(group=>[...group]);
  // 平分各堆的可见价值。蓝灯下也只知道暗纹提示。
  const rate=(ref:typeof partitions[number][number])=>{
    const c=v.treasurePiles.find(p=>p.pileId===ref.pileId)!.cards[ref.index]!;
    if(c.visibility==='HINT')return c.corruptionMark?2:4;
    if(c.visibility==='HIDDEN')return 3;
    return visibleValue(v.faces.find(d=>d.id===c.card.definitionId)!,v,style);
  };
  const values=partitions.map(group=>group.reduce((n,c)=>n+rate(c),0));
  const richest=values.indexOf(Math.max(...values)),poorest=values.indexOf(Math.min(...values));
  const group=partitions[richest]!;
  if(group.length>1&&values[richest]!-values[poorest]!>4){
    const index=group.indexOf(highest(group,c=>-Math.abs(rate(c)-(values[richest]!-values[poorest]!)/2)));
    partitions[poorest]!.push(...group.splice(index,1));
  }
  return {...cut,partitions};
}

function pickPile(v:View,style:Strategy,random:()=>number){
  return highest(v.options,a=>{
    if(a.type!=='SELECT_PILE'&&a.type!=='TAKE_PILE')return -Infinity;
    const p=v.treasurePiles.find(p=>p.pileId===a.pileId)!;
    const worth=p.cards.reduce((sum,c)=>sum+(c.visibility==='PUBLIC'?
      visibleValue(v.faces.find(d=>d.id===c.card.definitionId)!,v,style):3),p.bonusGold);
    const hedge=style==='Manipulator'&&p.consolationEffect.type==='GOLD'?2:0;
    return worth/Math.sqrt(p.cards.length)+hedge+random()*(style==='Greedy'?1.5:4);
  });
}
function settle(v:View,style:Strategy,rng:()=>number){
  const a=v.options[0]!;
  const mine=v.bribes.find(b=>b.seat===v.self.seat);
  if(a.type==='AWARD_PILE')return highest(v.options,action=>{
    if(action.type!=='AWARD_PILE')return -Infinity;
    const gold=v.bribes.find(b=>b.seat===action.recipientSeat)?.gold??0;
    const price=v.opponents.find(p=>p.seat===action.recipientSeat)!.gold;
    return gold-price*.04+rng()*.3;
  });
  const lock=v.options.find(a=>a.type==='BRIBE'&&a.offer.status==='LOCK');
  if(mine&&lock)return lock;
  const bid=style==='Cautious'?0:style==='Greedy'?1:2+Math.floor(rng()*2);
  return v.options.find(a=>a.type==='BRIBE'&&a.offer.status==='OFFER'&&a.offer.gold===bid||
    a.type==='SEALED_BID'&&a.gold===bid)??lock??a;
}
function build(v:View,style:Strategy,rng:()=>number){
  const p=v.self;
  const power=v.options.find(a=>a.type==='POWER');
  if(power&&(v.round>=4 || p.corruption>=3 || (p.role!=='赎罪师'&&rng()<.4)))return power;
  const visible=(id:string)=>{
    const ref=p.hand.find(c=>c!=='REDACTED'&&c.cardId===id);
    return ref&&ref!=='REDACTED'?v.faces.find(d=>d.id===ref.definitionId):undefined;
  };
  const preferred=highest(v.options,a=>{
    if(a.type==='FOLLOW')return 1+rng()*3;
    if(a.type==='PASS_BUILD')return 1;
    if(a.type!=='USE_CARD')return -Infinity;
    const d=visible(a.cardId);
    if(!d)return -Infinity;
    const noise=rng()*1.4;
    if(a.use.mode==='LOOT')return visibleValue(d,v,style)+noise;
    if(a.use.mode==='RELIC'){
      const hook=d.relicAbility.hook;
      const productive=hook==='onLoot'||hook==='onCrisisReveal';
      return (productive?4.7:2.2)+(style==='Manipulator'?.4:0)-.6*(v.round-1)+noise;
    }
    return (a.use.destination==='BOX'?3:2)+(style==='Manipulator'?1:style==='Cautious'?.5:0)+noise;
  });
  // 贪宝玩家通常先拿金币。接近撤离警戒线时，留一张能在开箱时补盾的牌。
  // 只比较本席手牌与服务器允许的用途，不按对手的隐藏暗蚀或暗箱内容决策。
  if(style==='Greedy'&&preferred.type==='USE_CARD'&&preferred.use.mode==='LOOT'){
    const sale=visible(preferred.cardId);
    if(sale&&p.corruption+Math.max(0,sale.taint-p.shield)>=6){
      const cover=v.options.find(o=>o.type==='USE_CARD'&&o.use.mode==='CRISIS_OR_INTERRUPT'&&
         o.use.destination==='HAND'&&visible(o.cardId)?.crisisOrInterrupt.effectId==='SHIELD');
      if(cover)return cover;
    }
  }
  return preferred;
}

// 模型入参刻意只有已投影的视图和局外的随机流。没有 seed、GameState 或内部牌表。
export function choose(v:View,style:Strategy,rng:()=>number):PlayerAction{
  const opts=v.options;
  if(!opts.length)throw new Error('当前座位无行动');
  const random=(list:List)=>list[Math.floor(rng()*list.length)]!;
  if(opts.length===1)return opts[0]!;
  if(v.phase==='CONFLICT' && v.bribes.some(b=>b.seat===v.self.seat))
    return opts.find(a=>a.type==='BRIBE'&&a.offer.status==='LOCK')??settle(v,style,rng);
  if(style==='Random')return random(opts);
  switch(v.phase){
    case 'SPLIT':return split(v,style,rng);
    case 'CLAIM':case 'REMAINDER':return pickPile(v,style,rng);
    case 'CONFLICT':return settle(v,style,rng);
    case 'BUILD':return build(v,style,rng);
    case 'RETIRE':{
      const others=v.opponents.filter(p=>p.retirement.status==='RETIRED').length;
      const target=(style==='Cautious'?5:style==='Greedy'?7:6);
      const escape=v.round>=target||v.self.corruption>=7||others>=2&&v.round>=5;
      return opts.find(a=>a.type===(escape?'PULL_LEVER':'STAY'))!;
    }
    case 'PACT':{
      const crowd=v.opponents.filter(p=>p.retirement.status==='ACTIVE');
      const exposed=crowd.every(p=>p.corruptionHint==='CLEAR')&&v.self.corruption>=2;
      const strategy=v.self.traitor||v.self.corruption<2?'TAKE':v.self.corruption>3||exposed?'GIVE':style==='Greedy'?'TAKE':style==='Manipulator'?'GUARD':'GIVE';
      return opts.find(a=>a.type==='PACT'&&a.decision===strategy)!;
    }
    case 'BOARD':{
      if(opts[0]!.type==='PLACE_WORKER'){
        const job=v.self.corruption>=4?'WARD':style==='Manipulator'?'GEAR':'MINT';
        return opts.find(a=>a.type==='PLACE_WORKER'&&a.workshop===job)!;
      }
      return highest(opts,a=>a.type==='MOVE'?rng()*2-(Math.abs(a.to.q)+Math.abs(a.to.r))+(a.hidden?(v.self.corruption>=4?1:-2):0):0);
    }
    case 'REACT':return opts.find(a=>a.type==='INTERRUPT')??opts[0]!;
    case 'OPEN':case 'FINALE':return opts[0]!;
  }
}

export class GreedyBot { decide(v:View,rng:()=>number){return choose(v,'Greedy',rng);} }
export class CautiousBot { decide(v:View,rng:()=>number){return choose(v,'Cautious',rng);} }
export class ManipulatorBot { decide(v:View,rng:()=>number){return choose(v,'Manipulator',rng);} }
export class RandomBot { decide(v:View,rng:()=>number){return choose(v,'Random',rng);} }
