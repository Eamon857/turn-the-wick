import { CRESTS, crestSetValue as setValue, type GameState } from '@codex-table/protocol';
import { type Player } from '../model.ts';
import { has } from '../laws.ts';

export { setValue };
export function scores(s:GameState,p:Player){
  const count=(crest:string)=>p.crests.filter(c=>c===crest).length;
  const suitCounts=CRESTS.map(count);
  const sets=suitCounts.reduce((sum,n)=>sum+setValue(n),0)+(has(s,'heraldry')?3*Math.min(...suitCounts):0);
  const contracts=has(s,'orders')?Number(count(p.contract)>=2)*4+Number(count(s.publicContract)>=2)*2:0;
  const territory=s.boardState?.pieces.find(c=>c.seat===p.seat)?.influence??0;
  const relics=p.sealed;
  return {sets,contracts,territory,relics,score:p.gold+sets+contracts+territory+relics};
}
