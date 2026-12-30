import {describe,it,expect} from 'vitest';
import {GameStateSchema,PlayerViewStateSchema,PlayerActionSchema,type PlayerAction} from '@codex-table/protocol';
import {applyAction,project,pendingSeats} from '@codex-table/rule-engine';
import {guidedAction,lesson,student,tutor} from '../src/practice.ts';

describe('两轮教学桌的所有关键分支',()=>{
 it.each([0,1,2,3,4,5,6,7,8,9,10,11])('换堆、改变裁决、早晚出手都能学完卖牌、技能和反制 · %i',variant=>{
   let s=lesson('practice-'+variant);
   const seen:string[]=[];
   for(let i=0;i<98&&s.phase!=='FINALE';i++){
     GameStateSchema.parse(s);
     const seats=pendingSeats(s);
     const seat=variant%2?seats.at(-1)!:seats[0]!;
     const view=seat===1?student(s):project(s,seat);
     PlayerViewStateSchema.parse(view);
     const opts=view.options;
     expect(opts.length,s.phase+' r'+s.round+' seat'+seat).toBeGreaterThan(0);
     let action:PlayerAction;
     if(seat===1){
       action=opts.find(a=>a.type==='BRIBE'&&a.offer.status==='LOCK')??opts[variant%opts.length]!;
       if(action.type==='CUT_PILES'){
         expect(guidedAction(s,action)).toBe(false);
         const p=action.partitions.map(g=>g.slice());
         const source=variant%p.length;
         const target=(source+1)%p.length;
         while(p[source]!.length>1)p[target]!.push(p[source]!.pop()!);
         action={...action,partitions:p};
       }
       expect(guidedAction(s,PlayerActionSchema.parse(action))).toBe(true);
       seen.push(action.type==='USE_CARD'?action.use.mode:action.type);
     }else action=tutor(view);
     s=applyAction(s,action).state;
   }
   expect(s.phase).toBe('FINALE');expect(s.round).toBe(2);
   GameStateSchema.parse(s);
   expect(GameStateSchema.safeParse({...s,tutorial:undefined}).success).toBe(false);
   const lost=s.results.find(r=>r.eliminated)!;
   expect(lost.seat).toBe(3);
   expect(lost.gold).toBeGreaterThan(s.players[0]!.gold);
   expect(s.players[0]!.corruption).toBe(0);
   expect(seen).toEqual(expect.arrayContaining(['SET_LAMP_FILTER','CUT_PILES','AWARD_PILE','TAKE_PILE',
     'RELIC','OPEN_BOX','SELECT_PILE','BRIBE','INTERRUPT','LOOT','PULL_LEVER']));
   expect(s.players[0]!.retirement.status).toBe('RETIRED');
 });
});
