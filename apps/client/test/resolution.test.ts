import {it,expect} from 'vitest';
import {resolution,ResolutionGovernor} from '../src/scene/resolution.ts';
const phone={area:390*844,pixelRatio:3,compact:true};
it('全帧时按手机真实像素渲染，画质手动档不受上一次卡顿影响',()=>{
 const initial=resolution(phone,'auto',0);
 expect(initial).toMatchObject({dpr:3,high:true});
 expect(resolution(phone,'high',3)).toEqual(initial);
 expect(resolution(phone,'standard',0)).toMatchObject({dpr:1.75,high:false});
 expect(resolution({...phone,pixelRatio:2},'auto',0).dpr).toBe(2);
});
it('高分屏像素上限与降档下限，回稳后可自动恢复，低分屏仍可简化阴影',()=>{
 const huge={area:1024*1400,pixelRatio:3,compact:true};
 expect(resolution(huge,'auto',0).dpr**2*huge.area).toBeLessThanOrEqual(3000001);
 const adaptive=new ResolutionGovernor();
 const {maxStep}=resolution(phone,'auto',0);
 for(let i=0;i<10;i++)adaptive.sample(31,maxStep);
 expect(resolution(phone,'auto',adaptive.step).dpr).toBe(1.5);
 for(let i=0;i<5;i++)adaptive.sample(60,maxStep);
 expect(adaptive.step).toBe(maxStep);
 for(let i=0;i<25;i++)adaptive.sample(60,maxStep);
 expect(adaptive.step).toBe(0);
 const ldpi={...phone,compact:false,pixelRatio:1};
 expect(resolution(ldpi,'auto',adaptive.sample(26,1))).toMatchObject({high:false,dpr:1});
});
