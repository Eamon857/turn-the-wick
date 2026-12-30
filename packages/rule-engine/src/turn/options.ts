import type { GameState, PlayerAction } from '@codex-table/protocol';
import {active,at,type Seat} from '../model.ts';
import {has} from '../laws.ts';
import {boardOptions} from '../extensions/board_v15/board.ts';
import {face} from '../cards/card_schema.ts';
import {defaultCut} from '../mechanisms/eco09_icyc.ts';
import {contenders,lockVotes,maxBid} from '../mechanisms/eco16_bribery.ts';
import {reactors} from './interrupt_stack.ts';

export function pendingSeats(s:GameState):Seat[]{
  const people=active(s).map(p=>p.seat);
  const keeper=s.lampkeeperSeat;
  const remaining=people.filter(n=>!s.done.includes(n));
  switch(s.phase){
    case 'FINALE':return [];
    case 'SPLIT':case 'REMAINDER':case 'OPEN':return [keeper];
    case 'CLAIM':return people.filter(n=>n!==keeper&&!s.pendingChoices.some(c=>c.seat===n));
    case 'CONFLICT':return lockVotes(s)?[keeper]:contenders(s).filter(n=>!s.done.includes(n));
    case 'REACT':return reactors(s).map(p=>p.seat);
    case 'BOARD':return people.filter(n=>boardOptions(s,n).length>0);
    case 'BUILD':case 'PACT':case 'RETIRE':return remaining;
  }
}

// 选项只引用已授权的信息。此处同时为机器人、桌面交互和服务端裁决提供合法动作。
export function optionsFor(s:GameState,seat:Seat):PlayerAction[]{
  const p=at(s,seat);
  if(!pendingSeats(s).includes(seat))return [];
  const result:PlayerAction[]=[];
  switch(s.phase){
    case 'SPLIT':
      result.push({type:'CUT_PILES',seat,partitions:defaultCut(s)});
      if(s.lampMode==='BLUE'||p.fuel>0)result.push({type:'SET_LAMP_FILTER',seat,mode:s.lampMode==='BLUE'?'AMBER':'BLUE'});
      break;
    case 'CLAIM':
      for(const pile of s.treasurePiles)result.push({type:'SELECT_PILE',seat,pileId:pile.pileId});
      break;
    case 'REMAINDER':
      for(const pile of s.treasurePiles)result.push({type:'TAKE_PILE',seat,pileId:pile.pileId});
      break;
    case 'CONFLICT':{
      const pileId=s.conflicts[0]!;
      const max=maxBid(s,seat);
      if(has(s,'cancel')){
        for(let gold=0;gold<=max;gold++)result.push({type:'SEALED_BID',pileId,seat,gold});
      }else if(s.lampkeeperSeat===seat){
        for(const recipientSeat of contenders(s))result.push({type:'AWARD_PILE',pileId,seat,recipientSeat});
      }else{
        const old=s.bribes.find(b=>b.seat===seat);
        for(let gold=1;gold<=max;gold++)if(old?.gold!==gold)result.push({type:'BRIBE',seat,pileId,offer:{status:'OFFER',gold}});
        if(old)result.push({type:'BRIBE',seat,pileId,offer:{status:'WITHDRAW'}});
        result.push({type:'BRIBE',seat,pileId,offer:{status:'LOCK'}});
      }
      break;
    }
    case 'BUILD':
      if(!p.powerUsed)result.push({type:'POWER',seat});
      for(const card of p.hand){
        if(card.cardId===p.foreheadCardId)continue;
        const base={type:'USE_CARD',seat,cardId:card.cardId} as const;
        result.push({...base,use:{mode:'LOOT'}});
        for(const slotIndex of [0,1,2] as const)if(!p.relicSlots[slotIndex])result.push({...base,use:{mode:'RELIC',slotIndex}});
        const destination=face(s,card).crisisOrInterrupt.kind==='CRISIS'?'BOX':'HAND';
        result.push({...base,use:{mode:'CRISIS_OR_INTERRUPT',destination}});
      }
      if(has(s,'follow')&&p.gold>=1)for(const f of s.followTargets)if(f.seat!==seat)result.push({type:'FOLLOW',seat,target:f.seat});
      result.push({type:'PASS_BUILD',seat});
      break;
    case 'OPEN':result.push({type:'OPEN_BOX',seat});break;
    case 'REACT':
      for(const card of p.reserve)result.push({type:'INTERRUPT',seat,cardId:card.cardId,windowId:s.windowId!});
      result.push({type:'PASS_INTERRUPT',seat,windowId:s.windowId!});break;
    case 'PACT':
      for(const decision of ['GIVE','TAKE','GUARD'] as const)result.push({type:'PACT',seat,decision});
      break;
    case 'BOARD':return boardOptions(s,seat);
    case 'RETIRE':return s.tutorial?[{type:'PULL_LEVER',seat}]:[{type:'PULL_LEVER',seat},{type:'STAY',seat}];
    case 'FINALE':break;
  }
  return result;
}
