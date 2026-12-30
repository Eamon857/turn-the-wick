import {expect,it} from 'vitest';
import {eyelids,pleasedBy,smileAt} from '../src/scene/expression.ts';
import timing from '../../../specs/tech-art/juice_timings.json' with {type:'json'};
import metrics from '../../../specs/tech-art/table_metrics.json' with {type:'json'};

it('狐面只响应本席已经公开的进账、连击和胜出',()=>{
 const gain={type:'CHANGE_GOLD',seq:1,seat:2,delta:3} as const;
 expect(pleasedBy(gain,2)).toBe(true);
 expect(pleasedBy(gain,1)).toBe(false);
 expect(pleasedBy({...gain,delta:-2},2)).toBe(false);
 expect(pleasedBy({type:'SPREAD_TAINT',seq:2,seat:2},2)).toBe(false);
 expect(pleasedBy({type:'AWARD_PILE',seq:3,seat:2,pileId:'secret'},2)).toBe(false);
 expect(pleasedBy({type:'CROWN',seq:4,seat:2},2)).toBe(true);
});

it('眯眼与眨眼叠加不翻转，点头结束后完全回正',()=>{
 const {smilePeakMs,smileMs,blinkMs}=timing.gesture;
 expect(smileAt(-1)).toBe(0);
 expect(smileAt(0)).toBe(0);
 expect(smileAt(smilePeakMs)).toBe(1);
 expect(smileAt(smileMs)).toBe(0);
 expect(smileAt(10000)).toBe(0);
 expect(eyelids(blinkMs/2,1)).toBe(1);
 expect(eyelids(blinkMs,1)).toBe(metrics.avatarIkLimits.smileEyeClosure);
 expect(eyelids(blinkMs,0)).toBe(0);
});
