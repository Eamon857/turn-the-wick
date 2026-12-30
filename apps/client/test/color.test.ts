import {it,expect} from 'vitest';
import {Color} from 'three';
import {tint} from '../src/scene/color.ts';
import {readFileSync} from 'node:fs';
const palette=readFileSync(new URL('../../../specs/tech-art/shader_specs.md',import.meta.url),'utf8').match(/#[a-f0-9]{6}/gi)??[];
it('两种桌面的五色油墨在 sRGB 输出上逐色一致',()=>{
 expect(palette).toHaveLength(5);
 for(const hex of palette){
   for(const [value,amount] of [[.19,1],[.35,1],[3.25,1.1],[.44,1],[3.15,1],[.4,.65],[.8,.72],[.47,.7],[1.38,.47],[1.78,.54],[2.1,.8],[1.5,.4]] as const){
     const color=new Color(hex),hsl={h:0,s:0,l:0};
     color.getHSL(hsl);color.setHSL(hsl.h,hsl.s*amount,Math.min(.96,hsl.l*value));
     expect(tint(hex,value,amount)).toBe('#'+color.getHexString());
   }
 }
});
