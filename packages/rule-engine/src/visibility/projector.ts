import type { CardDefinition,GameState,PlayerViewState,DramaEvent } from '@codex-table/protocol';
import {at,type Card,type Player,type Seat} from '../model.ts';
import {face} from '../cards/card_schema.ts';
import {optionsFor,pendingSeats} from '../turn/options.ts';

function visible(p:Player){
  return {seat:p.seat,playerId:p.playerId,gold:p.gold,fuel:p.fuel,role:p.role,
    powerUsed:p.powerUsed,readyCount:p.readyCount,crests:p.crests,sealed:p.sealed,
    relicSlots:p.relicSlots,retirement:p.retirement};
}

export function project(s:GameState,seat:Seat):PlayerViewState{
  const p=at(s,seat);
  const faces=new Map<string,CardDefinition>();
  const include=(c:Card)=>{faces.set(c.definitionId,face(s,c));return c;};
  const light=s.lampMode==='BLUE'&&p.seat===s.lampkeeperSeat;
  for(const actor of s.players)for(const slot of actor.relicSlots)if(slot)include(slot.card);
  const result:PlayerViewState={
    ...(s.tutorial?{tutorial:true as const}:{}),
    gameId:s.gameId,round:s.round,phase:s.phase,revision:s.revision,
    lampkeeperSeat:s.lampkeeperSeat,lampMode:s.lampMode,activeLaws:s.activeLaws,chronicle:s.chronicle,
    publicContract:s.publicContract,crisisLevel:s.crisisLevel,results:s.results,
    self:{
      ...visible(p),corruption:p.corruption,traitor:p.traitor,contract:p.contract,shield:p.shield,
      hand:p.hand.map(c=>c.cardId===p.foreheadCardId?'REDACTED':include(c)),reserve:p.reserve.map(include),
    },
    opponents:s.players.filter(q=>q.seat!==seat).map(q=>{
      const flipped=q.hand.find(c=>c.cardId===q.foreheadCardId);
      return {...visible(q),handCount:q.hand.length,
        foreheadFace:flipped?{definitionId:include(flipped).definitionId}:null,
        corruptionHint:q.corruption<3?'CLEAR':q.corruption<7?'HAZE':'DENSE'};
    }),
    treasurePiles:s.treasurePiles.map(pile=>({
      pileId:pile.pileId,bonusGold:pile.bonusGold,consolationEffect:pile.consolationEffect,
      cards:pile.cards.map(item=>{
        if(item.faceUp)return {visibility:'PUBLIC',card:include(item.card)};
        if(light&&s.phase==='SPLIT'){
          const d=face(s,item.card);
          return {visibility:'HINT',tags:[d.tags[0]!],corruptionMark:d.taint>0};
        }
        return {visibility:'HIDDEN'};
      }),
    })),
    deckCount:s.treasureDeck.length,
    crisisBox:{faceDownCount:s.crisisBox.faceDown.length,revealed:s.crisisBox.revealed.map(include)},
    options:optionsFor(s,seat),
    contestedPile:s.conflicts[0]??null,
    pendingSeats:pendingSeats(s),
    myChoice:s.pendingChoices.find(c=>c.seat===seat)?.pileId??null,
    intel:s.intel.filter(i=>i.seat===seat).map(i=>i.tags),
    bribes:s.bribes.map(({seat,gold,locked})=>({seat,gold,locked})),
    faces:[...faces.values()],
  };
  if(s.boardState){
    const {radius,tiles,pieces,version}=s.boardState;
    result.boardState={version,radius,tiles,pieces:pieces.map(piece=>({
      ...piece,at:piece.hidden&&piece.seat!==seat?null:piece.at,
    }))};
  }
  return result;
}

// 二次约束只允许公开翻出的危机牌进入逐拍流。暗行者从自己的快照获取落点。
export function projectEvents(s:GameState,events:DramaEvent[],seat:Seat):DramaEvent[]{
  const known=new Set(s.crisisBox.revealed.map(c=>c.cardId));
  return events.filter(e=>e.type!=='REVEAL_CARD'||known.has(e.card.cardId)).map(e=>{
    if(e.type==='MOVE' && e.seat!==seat && s.boardState?.pieces.find(p=>p.seat===e.seat)?.hidden){
      return {...e,to:null};
    }
    return e;
  });
}

export const VisibilityProjector={project,projectEvents};
