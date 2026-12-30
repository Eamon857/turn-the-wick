import type { GameState } from '@codex-table/protocol';
import {active,at,beat,requireRule,switchPhase,type Step,type Pile,type Source} from '../model.ts';
import {has} from '../laws.ts';
import {nextInt} from '../random.ts';
import {draw,face,parameters} from '../cards/card_schema.ts';
import {trigger} from '../cards/tag_bus.ts';

function fresh(s:GameState,i:number):Pile{
  const kind=nextInt(s,3);
  return {pileId:'r'+s.round+'g'+i,bonusGold:0,cards:[],
    consolationEffect:kind===0?{type:'INTEL'}:kind===1?{type:'FUEL',amount:1}:{type:'GOLD',amount:parameters(s).consolation}};
}

export function layOut(t:Step) {
  const s=t.state;
  const n=active(s).length;
  switchPhase(s,'SPLIT');
  s.lampMode='AMBER';
  s.bribes=[];s.votes=[];s.pendingChoices=[];s.intel=[];
  s.followTargets=[];s.lastContributor=null;
  // ECO-17 保留残堆的实体牌和赏金。撤离使桌面收窄时合并末两堆，赏金不消失。
  const piles=s.treasurePiles;
  while(piles.length>n+1){
    const last=piles.pop()!;
    piles[0]!.cards.push(...last.cards);
    piles[0]!.bonusGold+=last.bonusGold;
  }
  while(piles.length<n+1)piles.push(fresh(s,piles.length));
  for(const pile of piles){
    if(!pile.cards.some(c=>c.faceUp))pile.cards.unshift({card:draw(s),faceUp:true});
    if(!pile.cards.some(c=>!c.faceUp))pile.cards.push({card:draw(s),faceUp:false});
  }
  const keeper=at(s,s.lampkeeperSeat);
  if(has(s,'lens'))keeper.fuel++;
  s.crisisBox.faceDown.push(draw(s,true));
  beat(t,{type:'SET_LAMP',mode:'AMBER'});
}

export function defaultCut(s:GameState):Source{
  const n=active(s).length;
  const result:Source=Array.from({length:n},()=>[]);
  // 前 N 堆保留原位，把余下的散牌轮流补在牌最少的堆上。
  s.treasurePiles.forEach((pile,i)=>pile.cards.forEach((_,index)=>{
    const target=result[i]??result.reduce((a,b)=>a.length<=b.length?a:b);
    target.push({pileId:pile.pileId,index});
  }));
  return result;
}

export function cut(t:Step,partitions:Source){
  const s=t.state, piles=s.treasurePiles;
  const size=piles.reduce((sum,p)=>sum+p.cards.length,0);
  requireRule(partitions.length===active(s).length && partitions.flat().length===size,'必须分完全部牌，每位在桌者一堆');
  // 双重检查来源，绝不接受客户端指定的牌面或插入的牌。
  const seen=new Set<string>();
  const result=partitions.map((positions,index):Pile=>{
    requireRule(positions.length>0,'不得保留空堆');
    const pile=fresh(s,index);
    pile.pileId='r'+s.round+'p'+index;
    for(const pos of positions){
      const group=piles.find(p=>p.pileId===pos.pileId);
      const item=group?.cards[pos.index];
      const key=pos.pileId+'/'+pos.index;
      requireRule(group&&item&&!seen.has(key),'未知或重复的切牌位置');
      seen.add(key);
      pile.cards.push(item);
      // 赏金和补偿签跟随原堆首张牌，不能借重新切分复制。
      if(pos.index===0){
        pile.bonusGold+=group.bonusGold;
        pile.consolationEffect=group.consolationEffect;
      }
    }
    return pile;
  });
  s.treasurePiles=result;
  trigger(t,'onSplit',result.flatMap(p=>p.cards.flatMap(c=>c.faceUp?face(s,c.card).tags:[])),at(s,s.lampkeeperSeat));
  if(s.lampMode!=='AMBER')beat(t,{type:'SET_LAMP',mode:'AMBER'});
  s.lampMode='AMBER';
  switchPhase(s,'CLAIM');
}
