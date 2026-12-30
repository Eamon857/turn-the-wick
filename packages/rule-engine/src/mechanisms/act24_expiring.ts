import { beat, type Player, type Step } from '../model.ts';

export function spendCharge(t:Step,p:Player,index:0|1|2){
  const slot=p.relicSlots[index];
  if(!slot)return;
  beat(t,{type:'SPEND_CHARGE',seat:p.seat,slotIndex:index});
  if(slot.charges===1){
    p.relicSlots[index]=null;
    p.sealed++;
    beat(t,{type:'RELIC_SHATTERED',seat:p.seat,slotIndex:index});
  }else p.relicSlots[index]={card:slot.card,charges:slot.charges===3?2:1};
}
