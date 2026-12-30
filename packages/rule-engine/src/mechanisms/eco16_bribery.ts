import type {GameState, PlayerAction} from '@codex-table/protocol';
import {active,at,beat,gold,requireRule,switchPhase,type Seat,type Step,type Pile} from '../model.ts';
import {draw,face,parameters} from '../cards/card_schema.ts';
import {opaqueId} from '../random.ts';
import {trigger} from '../cards/tag_bus.ts';
import {has} from '../laws.ts';
import {uniqueHighBid} from './auc05_cancellation.ts';

export function contenders(s:GameState,pileId=s.conflicts[0]){
  return s.pendingChoices.filter(e=>e.pileId===pileId).map(e=>e.seat);
}

export function award(t:Step,id:string,seat:Seat){
  const s=t.state, i=s.treasurePiles.findIndex(p=>p.pileId===id);
  requireRule(i>=0,'该堆已被取走');
  const pile=s.treasurePiles.splice(i,1)[0]!,p=at(s,seat);
  for(const {card} of pile.cards)p.hand.push({...card,cardId:opaqueId(s)});
  beat(t,{type:'AWARD_PILE',seat,pileId:id});
  gold(t,p,pile.bonusGold);
  s.pendingChoices=s.pendingChoices.filter(c=>c.pileId!==id);
}

function compensate(t:Step,pile:Pile,seat:Seat) {
  const s=t.state,p=at(s,seat),effect=pile.consolationEffect;
  // 每名落选者至少摸一张，燃油或情报具有下一步可用的价值。
  p.hand.push(draw(s));
  beat(t,{type:'GRANT_COMPENSATION',seat,pileId:pile.pileId});
  if(effect.type==='GOLD')gold(t,p,effect.amount);
  else if(effect.type==='FUEL'){p.fuel+=effect.amount;gold(t,p,1);}
  else{
    const top=s.crisisBox.faceDown[0];
    if(top)s.intel.push({seat,tags:[...face(s,top).tags]});
    p.shield++;gold(t,p,1);
  }
  trigger(t,'onCompensate',pile.cards.flatMap(c=>c.faceUp?face(s,c.card).tags:[]),p);
}

export function finishClaim(t:Step,pileId:string){
  const s=t.state;
  award(t,pileId,s.lampkeeperSeat);
  for(const pile of s.treasurePiles)pile.bonusGold+=2;
  s.pendingChoices=[];s.bribes=[];s.bids=[];
  switchPhase(s,'BUILD');
}

function nextConflict(t:Step){
  const s=t.state;
  s.bribes=[];s.bids=[];
  if(s.conflicts.length)switchPhase(s,'CONFLICT');
  else if(s.treasurePiles.length===1)finishClaim(t,s.treasurePiles[0]!.pileId);
  else switchPhase(s,'REMAINDER');
}

export function revealChoices(t:Step){
  const s=t.state;
  if(s.pendingChoices.length!==active(s).length-1)return;
  // 按桌面顺序处理，不依赖消息到达先后。
  s.pendingChoices.sort((a,b)=>a.seat-b.seat);
  for(const pile of [...s.treasurePiles]){
    const list=contenders(s,pile.pileId);
    if(list.length===1)award(t,pile.pileId,list[0]!);
    else if(list.length>1)s.conflicts.push(pile.pileId);
  }
  nextConflict(t);
}

function resolveContest(t:Step,winner:Seat|undefined,price:number){
  const s=t.state, id=s.conflicts.shift()!;
  const pile=s.treasurePiles.find(p=>p.pileId===id)!;
  if(winner&&price>0){
    gold(t,at(s,winner),-price);gold(t,at(s,s.lampkeeperSeat),price);
    beat(t,{type:'BRIBE',seat:winner});
    trigger(t,'onBribe',pile.cards.flatMap(c=>c.faceUp?face(s,c.card).tags:[]));
  }
  for(const seat of contenders(s,id))if(seat!==winner)compensate(t,pile,seat);
  if(winner)award(t,id,winner);
  s.pendingChoices=s.pendingChoices.filter(c=>c.pileId!==id);
  nextConflict(t);
}

export function negotiate(t:Step,a:Extract<PlayerAction,{type:'BRIBE'|'SEALED_BID'|'AWARD_PILE'}>){
  const s=t.state, contendersNow=contenders(s);
  requireRule(a.pileId===s.conflicts[0],'当前争夺的不是这一堆');
  if(a.type==='AWARD_PILE'){
    requireRule(!has(s,'cancel')&&contendersNow.includes(a.recipientSeat),'不可裁给该座');
    resolveContest(t,a.recipientSeat,s.bribes.find(b=>b.seat===a.recipientSeat)?.gold??0);
  }else if(a.type==='SEALED_BID'){
    s.bids.push({seat:a.seat,gold:a.gold});s.done.push(a.seat);
    if(s.bids.length===contendersNow.length){
      const best=uniqueHighBid(s.bids);
      resolveContest(t,best?.seat,best?.gold??0);
    }
  }else{
    const old=s.bribes.find(b=>b.seat===a.seat);
    s.bribes=s.bribes.filter(b=>b.seat!==a.seat);
    if(a.offer.status==='OFFER')s.bribes.push({seat:a.seat,pileId:a.pileId,gold:a.offer.gold,locked:false});
    if(a.offer.status==='LOCK'){
      if(old)s.bribes.push({...old,locked:true});
      s.done.push(a.seat);
    }
  }
}

export function lockVotes(s:GameState){
  return contenders(s).every(seat=>s.done.includes(seat));
}
export const maxBid=(s:GameState,seat:Seat)=>Math.min(parameters(s).startingGold,at(s,seat).gold);
