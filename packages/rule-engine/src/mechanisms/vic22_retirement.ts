import { active, beat, taint, type Player, type Step } from '../model.ts';
import { trigger } from '../cards/tag_bus.ts';
import { parameters } from '../cards/card_schema.ts';

export function retire(t:Step,p:Player){
  const r=t.state.round;
  if(!(t.state.tutorial&&r===2)&&r!==4&&r!==5&&r!==6&&r!==7)throw new Error('撤离杆未解锁');
  trigger(t,'onRetire',undefined,p);
  p.retirement={status:'RETIRED',round:r};
  beat(t,{type:'RETIRE',seat:p.seat});
}

export function applyErosion(t:Step){
  const staying=active(t.state);
  const departed=t.state.players.length-staying.length;
  const erosion=parameters(t.state).erosion*departed;
  for(const p of staying)taint(t,p,erosion);
}
