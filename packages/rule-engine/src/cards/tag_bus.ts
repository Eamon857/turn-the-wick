import { TAGS, type CardDefinition, type Tag } from '@codex-table/protocol';
import { active, beat, gold, taint, type Player, type Step } from '../model.ts';
import { has } from '../laws.ts';
import { face } from './card_schema.ts';
import { spendCharge } from '../mechanisms/act24_expiring.ts';

export type Hook=CardDefinition['relicAbility']['hook'];
// 所有联动按座位、槽位稳定结算。一次源事件对同一槽最多触发一次，衍生收入不递归。
export function trigger(t:Step,hook:Hook,tags:readonly Tag[]=TAGS,only?:Player){
  const s=t.state;
  const actors=only?[only]:hook==='onEndGame'?s.players:active(s);
  for(const p of actors){
    for(const index of [0,1,2] as const){
      const slot=p.relicSlots[index];
      if(!slot)continue;
      const d=face(s,slot.card);
      const skill=d.relicAbility;
      if(skill.hook!==hook)continue;
      const tag=tags.find(tag=>tag===skill.match || (has(s,'guild')&&d.tags.includes(tag)));
      if(!tag)continue;
      beat(t,{type:'APPLY_TAG_COMBO',seat:p.seat,tag});
      switch(skill.effectId){
        case 'GOLD':gold(t,p,2);break;
        case 'CLEANSE':taint(t,p,-2);break;
        case 'OIL':p.fuel++;gold(t,p,1);break;
        case 'CREST':p.crests.push(d.crest);break;
      }
      spendCharge(t,p,index);
    }
  }
}
