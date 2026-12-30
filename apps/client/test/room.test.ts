import {it,expect} from 'vitest';
import timing from '../../../specs/tech-art/juice_timings.json' with {type:'json'};
import {woodImpulse} from '../src/audio/room.ts';

it.each([32000,44100,48000,96000])('木腔反射在 %i Hz 保持短尾、立体声和单位能量',rate=>{
 const cfg=timing.audio;
 const frameCount=Math.floor(rate*cfg.roomTailSeconds);
 const channels=[0,1].map(channel=>{
   const samples=new Float32Array(frameCount);
   let seed=123456+channel;
   woodImpulse(samples,rate,channel,()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32));
   const energy=(data:Float32Array)=>data.reduce((sum,x)=>sum+x*x,0);
   expect(energy(samples)).toBeCloseTo(1,5);
   expect(energy(samples.subarray(0,Math.round(rate*cfg.reflectionsMs[0]!/1000)))).toBe(0);
   expect(energy(samples.subarray(-Math.round(frameCount*.2)))).toBeLessThan(.0001);
   return samples;
 });
 const peaks=channels.map(samples=>samples.indexOf(samples.reduce((a,b)=>Math.max(a,b),0)));
 expect(peaks[0]).toBeLessThan(peaks[1]!);
 expect(cfg.roomTailSeconds).toBeLessThan(.2);
 expect(cfg.roomWet).toBeCloseTo(.15);
});
