import type { GameState, PlayerAction } from '@codex-table/protocol';
import { active, at, beat, clockwise, gold, requireRule, switchPhase, taint, type Player, type Step } from '../model.ts';
import { draw, face } from '../cards/card_schema.ts';
import { trigger } from '../cards/tag_bus.ts';
import { opaqueId, shuffled } from '../random.ts';

export function reactors(s:GameState){
  return active(s).filter(p=>p.reserve.length>0&&!s.done.includes(p.seat));
}
function curse(t:Step,p:Player){
  const c=draw(t.state);
  p.hand.push(c);
  p.foreheadCardId=c.cardId;
  beat(t,{type:'TRIGGER_CURSE',seat:p.seat});
}

// 每张危机独立开窗，打断后进先出。反制可以反制反制，不会无限递归。
function resolveTop(t:Step){
  const s=t.state;
  const card=s.crisisBox.revealed.at(-1)!;
  const players=active(s).sort((a,b)=>b.gold-a.gold||a.seat-b.seat);
  let target=players[0]!,cancel=false,ignore=false;
  const lowest=players.at(-1)!;
  while(s.stack.length){
    const action=s.stack.pop()!;
    const p=at(s,action.seat);
    beat(t,{type:'INTERRUPT',seat:p.seat});
    if(ignore){ignore=false;continue;}
    switch(face(s,action.card).crisisOrInterrupt.effectId){
      case 'COUNTER': if(s.stack.length)ignore=true;else p.shield++;break;
      case 'CANCEL':cancel=true;break;
      case 'REDIRECT':target=clockwise(s,target.seat)[0]!;break;
      case 'SHIELD':p.shield+=2;break;
    }
  }
  s.windowId=null;
  if(cancel)return;
  switch(face(s,card).crisisOrInterrupt.effectId){
    case 'CURSE':curse(t,target);break;
    case 'TAX':gold(t,target,-2);break;
    case 'STORM':for(const p of players)taint(t,p,1);break;
    case 'NEIGHBOR':{
      const order=clockwise(s,target.seat);
      const neighbors=new Set([order[0]!,order[order.length-2]??target]);
      for(const p of neighbors)if(p!==target)taint(t,p,1);
      break;
    }
    case 'BARGAIN':gold(t,lowest,2);break;
    case 'HOT':{
      if(lowest!==target && lowest.corruption>0){
        taint(t,lowest,-1);
        beat(t,{type:'TRANSFER_CORRUPTION',fromSeat:lowest.seat,toSeat:target.seat});
      }
      taint(t,target,1);break;
    }
  }
}

function revealNext(t:Step):boolean{
  const s=t.state;
  while(s.crisisBox.faceDown.length){
    const card=s.crisisBox.faceDown.shift()!;
    s.crisisBox.revealed.push(card);
    beat(t,{type:'REVEAL_CARD',card});
    trigger(t,'onCrisisReveal',face(s,card).tags);
    switchPhase(s,'REACT');
    if(reactors(s).length){
      s.windowId='w'+s.round+'-'+s.seq;
      return false;
    }
    resolveTop(t);
  }
  if(s.lastContributor!==null){
    gold(t,at(s,s.lastContributor),1);
    s.lastContributor=null;
  }
  return true;
}
export function openBox(t:Step){
  const s=t.state;
  beat(t,{type:'OPEN_BOX'});
  s.crisisBox.faceDown=shuffled(s,s.crisisBox.faceDown);
  return revealNext(t);
}
export function respond(t:Step,a:Extract<PlayerAction,{type:'INTERRUPT'|'PASS_INTERRUPT'}>){
  const s=t.state,p=at(s,a.seat);
  requireRule(a.windowId===s.windowId,'反应窗口已关闭');
  if(a.type==='INTERRUPT'){
    const i=p.reserve.findIndex(c=>c.cardId===a.cardId);
    requireRule(i>=0,'未准备此反应牌');
    const card=p.reserve.splice(i,1)[0]!;
    s.stack.push({seat:p.seat,card:{...card,cardId:opaqueId(s)}});
    p.readyCount=p.reserve.length;
  }
  s.done.push(a.seat);
  if(reactors(s).length)return false;
  resolveTop(t);
  return revealNext(t);
}
