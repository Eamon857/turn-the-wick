import {it,expect} from 'vitest';
import {ScorePlan,type Scene} from '../src/audio/plan.ts';

const scene=(phase:Scene['phase'],round=1,gameId='test')=>({phase,round,gameId});

it('只随公开阶段变化，应对同一轮内的反复同步和多次碰撞',()=>{
 const p=new ScorePlan();
 expect(p.step(null,0)).toBe('overture');
 expect(p.step(null,1)).toBeNull();
 expect(p.step(scene('SPLIT'),4)).toBe('invitation');
 expect(p.step(scene('SPLIT'),5)).toBeNull();
 expect(p.step(scene('CLAIM'),17)).toBeNull();
 expect(p.step(scene('CONFLICT'),30)).toBe('quiet');
 expect(p.step(scene('BUILD'),33)).toBeNull();
 expect(p.step(scene('OPEN'),34)).toBe('quiet');
 expect(p.step(scene('REACT'),36)).toBe('quiet');
 expect(p.step(scene('PACT'),39)).toBe('quiet');
 expect(p.step(scene('SPLIT',2),42)).toBeNull();
 expect(p.step(scene('CONFLICT',2),61)).toBe('quiet');
 expect(p.step(scene('BUILD',2),66)).toBe('counteroffer');
 expect(p.step(scene('SPLIT',3),91)).toBeNull();
 expect(p.step(scene('SPLIT',4),124)).toBe('secrets');
 expect(p.step(scene('SPLIT',5),191)).toBeNull();
 expect(p.step(scene('CONFLICT',5),205)).toBe('quiet');
 expect(p.step(scene('BUILD',5),235)).toBeNull();
});
it('禁用期间不会补播开场，终局只奏一次，同桌重开可以再触发',()=>{
 const p=new ScorePlan();
 expect(p.step(scene('BUILD'),9)).toBe('quiet');
 expect(p.step(scene('SPLIT',3),42)).toBe('secrets');
 expect(p.step(scene('FINALE',3),43)).toBe('verdict');
 expect(p.step(scene('FINALE',3),45)).toBeNull();
 expect(p.step(null,46)).toBe('quiet');
 expect(p.step(null,48)).toBeNull();
 expect(p.step(scene('SPLIT',1,'newgame'),53)).toBe('invitation');
 expect(p.step(scene('FINALE',4,'newgame'),98)).toBe('verdict');
});
it('无争抢时构筑保持安静，开箱停止前一段',()=>{
 const p=new ScorePlan();
 expect(p.step(scene('SPLIT',2),1)).toBe('quiet');
 expect(p.step(scene('BUILD',2),137)).toBeNull();
 expect(p.step(scene('OPEN',2),142)).toBe('quiet');
});
