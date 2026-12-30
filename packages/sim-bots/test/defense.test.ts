import {describe,expect,it} from 'vitest';
import {applyAction,newGame,project} from '@codex-table/rule-engine';
import {choose} from '../src/strategy.ts';

function risky(count:number){
 const s=newGame({count,seed:'guard-at-six',laws:['orders']});
 s.phase='BUILD';s.round=4;
 const p=s.players[0]!;
 p.powerUsed=true;p.corruption=4;
 p.hand=[{cardId:'rich',definitionId:'d04'},{cardId:'guard',definitionId:'d33'}];
 return {s,p};
}

describe('高风险下贪宝玩家会留护盾',()=>{
 it.each([3,4,5,6])('%i 人桌只使用本席合法选项，留牌不提前加盾',count=>{
   const {s,p}=risky(count);
   const v=project(s,1);
   const a=choose(v,'Greedy',()=>0);
   expect(v.options).toContain(a);
   expect(a).toMatchObject({type:'USE_CARD',cardId:'guard',use:{mode:'CRISIS_OR_INTERRUPT',destination:'HAND'}});
   const after=applyAction(s,a).state.players[0]!;
   expect(after.shield).toBe(p.shield);expect(after.gold).toBe(p.gold+2);
   expect(after.reserve[0]?.cardId).toBe('guard');
 });
 it('已有足够的护盾时按原计划卖掉高价牌',()=>{
   const {s,p}=risky(3);p.shield=1;
   expect(choose(project(s,1),'Greedy',()=>0)).toMatchObject({type:'USE_CARD',cardId:'rich',use:{mode:'LOOT'}});
 });
 it('面对反拿的牌不会读未授权的正面或打出受诅咒的反制',()=>{
   const {s,p}=risky(3);p.foreheadCardId='guard';
   const v=project(s,1);expect(v.self.hand[1]).toBe('REDACTED');
   expect(choose(v,'Greedy',()=>0)).toMatchObject({type:'USE_CARD',cardId:'rich',use:{mode:'LOOT'}});
 });
});
