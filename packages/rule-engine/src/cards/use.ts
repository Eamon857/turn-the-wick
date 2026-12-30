import type { PlayerAction } from '@codex-table/protocol';
import { beat, gold, taint, requireRule, type Player, type Step } from '../model.ts';
import { has } from '../laws.ts';
import { face, parameters } from './card_schema.ts';
import { trigger } from './tag_bus.ts';
import { opaqueId } from '../random.ts';

export function useCard(t:Step,p:Player,action:Extract<PlayerAction,{type:'USE_CARD'}>){
  const s=t.state;
  const i=p.hand.findIndex(card=>card.cardId===action.cardId);
  requireRule(i>=0 && p.foreheadCardId!==action.cardId,'无法使用未持有或反拿的牌');
  const card=p.hand[i]!, d=face(s,card), use=action.use;
  switch(use.mode){
    case 'LOOT':
      beat(t,{type:'LOOT',seat:p.seat});
      gold(t,p,d.lootValue);
      p.crests.push(d.crest);
      taint(t,p,d.taint);
      s.followTargets.push({seat:p.seat,crest:d.crest});
      trigger(t,'onLoot',d.tags);
      break;
    case 'RELIC':
      requireRule(!p.relicSlots[use.slotIndex],'木槽已占用');
      p.relicSlots[use.slotIndex]={card,charges:d.relicAbility.charges};
      beat(t,{type:'INSTALL_RELIC',seat:p.seat,slotIndex:use.slotIndex});
      gold(t,p,1);
      break;
    case 'CRISIS_OR_INTERRUPT':
      if(use.destination==='BOX'){
        requireRule(d.crisisOrInterrupt.kind==='CRISIS','反应牌不能暗投');
        s.crisisBox.faceDown.push({...card,cardId:opaqueId(s)});
        s.lastContributor=p.seat;
        gold(t,p,parameters(s).boxGold);
        // 不公开触发牌的标签。只触发投牌者自己的祭箱遗物，事件只公布遗物所需标签。
        trigger(t,'onCrisis',d.tags,p);
      }else{
        requireRule(d.crisisOrInterrupt.kind==='INTERRUPT','这张牌无法打断');
        p.reserve.push(card);
        p.readyCount=p.reserve.length;
        if(has(s,'echo'))p.fuel++;
        gold(t,p,parameters(s).sleeveGold);
      }
      break;
  }
  p.hand.splice(i,1);
}
