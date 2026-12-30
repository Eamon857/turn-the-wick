import {AdditiveBlending,BackSide,Vector3} from 'three';
import {MeshBasicNodeMaterial,MeshStandardNodeMaterial} from 'three/webgpu';
import {uniform, texture, positionWorld, smoothstep, float, color, normalWorld, time, uv, mix, cameraPosition} from 'three/tsl';
import {metrics} from '../art.ts';
import {canvas,ink,line,star,moon,ring,jitter} from './pigment.ts';
import {materials,paint} from './materials.ts';
import {cardPrint, maskPrint} from './print.ts';

// 灯身、火焰和桌面的波纹必须沿同一条轨迹移动，窄屏还要让开铭牌。
export function lampMount(people:number,portrait:boolean,board:boolean){
 const {camera:c,board:b}=metrics;
 if(board)return {x:-b.accessoryOffset,z:-b.accessoryBack};
 if(portrait&&people>=5)return {x:-c.portraitCrowdedLampShift,z:c.portraitLampSetback};
 const shift=portrait?(people===3?c.portraitThreeLampShift:0):
    people===5?c.desktopFiveLampShift:people===6?c.desktopSixLampShift:0;
 return {x:shift,z:0};
}

export const filterStrength=uniform(0);
const memo=new Map<string,MeshStandardNodeMaterial>();
const {x,z,innerCone,outerCone}=metrics.lamp;
export const lampOrigin=uniform(new Vector3(x,metrics.tableHeightMeters,z));
export const wavePosition=uniform(0);
const table=metrics.table;
const distance=positionWorld.sub(lampOrigin).length();
const cone=float(1).sub(smoothstep(innerCone,outerCone,distance));
// 桌毡与每一张已授权的暗牌都在世界空间采样同一个波前。
const behind=wavePosition.sub(distance);
const reveal=smoothstep(-table.waveDelay,table.waveWidth,behind).mul(cone).mul(filterStrength);
const core=float(1).sub(smoothstep(0,table.waveRim,behind.abs()));
const edge=float(1).sub(smoothstep(0,table.waveWidth,behind.abs()));
const tail=float(1).sub(smoothstep(0,table.waveTail,behind.abs())).pow(2).mul(behind.smoothstep(-table.waveWidth,0));
const wave=core.add(edge.mul(.36)).add(tail.mul(.27)).mul(table.waveGlow).mul(filterStrength);


// 提示来自该席合法视图。暖光下系数为零，未授权的牌绝不创建遮罩。
export function lampBack(tag:string,tainted:boolean){
  const key=tag+tainted;
  if(memo.has(key))return memo.get(key)!;
  const target=new MeshStandardNodeMaterial({roughness:.88,normalMap:materials().page.normalMap});
  const uvRevealMask=texture(maskPrint(tag,tainted)).r;
  const alpha=reveal.mul(uvRevealMask);
  target.colorNode=texture(cardPrint()).rgb.mul(float(1).sub(alpha));
  target.emissiveNode=color(ink.blue).mul(alpha).mul(wave.add(1).mul(3.6));
  memo.set(key,target);
  return target;
}

// 桌毡的第二层印刷只含纹饰，不编码任何牌或玩家的信息。
let hidden:MeshBasicNodeMaterial|undefined;
export function feltMark(){
 if(hidden)return hidden;
 const px=metrics.quality.maskPixels;
 const c=canvas(px),random=jitter(139);
 c.translate(px/2,px/2);c.scale(px/1024,px/1024);
 c.fillStyle=ink.bone;
 for(const r of [102,110,223,234,348,349,377,406,455]){
   ring(c,0,0,r,ink.bone,r===223?2.9:1.3);
 }
 moon(c,0,0,79,ink.bone);
 for(let n=0;n<13;n++){
   c.save();c.rotate(n*2*Math.PI/13);
   star(c,0,-207,17,4,ink.bone,.23);
   c.strokeStyle=ink.bone;
   c.beginPath();c.moveTo(0,-193);c.lineTo(104,72);c.lineTo(-104,72);c.closePath();c.stroke();
   line(c,0,-232,0,-325,ink.bone,1.35);
   for(const d of [-1,1]){
    line(c,0,-251,d*24,-280,ink.bone,2.3);
    line(c,0,-267,d*11,-283,ink.bone,1.9);
    line(c,d*12,-301,0,-319,ink.bone,2);
   }
   ring(c,0,-328,6,ink.bone,1.5);
   for(let j=0;j<7;j++){
     c.save();c.rotate(j*2*Math.PI/91);
     star(c,0,-365,random()*5+2,4,ink.bone);
     const b=386+random()*10;
     line(c,0,-383,0,-b,ink.bone,2);
     line(c,0,-b,6,-b-4,ink.bone,2);
     line(c,-6,-b-4,0,-b,ink.bone,2);
     c.restore();
   }
   c.restore();
 }
 const mat=new MeshBasicNodeMaterial({transparent:true,blending:AdditiveBlending,depthWrite:false});
 const uvRevealMask=texture(paint(c,true)).a;
 mat.colorNode=color(ink.blue);
 const globe=float(1).sub(uv().sub(.5).length().smoothstep(.483,.499));
 const inkLayer=uvRevealMask.mul(reveal).mul(table.markGlow).mul(distance.mul(24).sub(time.mul(2)).sin().mul(.16).add(.84));
 mat.opacityNode=inkLayer.add(wave).mul(globe);
 return hidden=mat;
}

// 单次背面光程近似。视线擦过光柱时渐隐，消除圆锥网格的硬边。
let haze:MeshBasicNodeMaterial|undefined;
export function lampHaze(){
 if(haze)return haze;
 const mat=new MeshBasicNodeMaterial({side:BackSide,transparent:true,depthWrite:false,blending:AdditiveBlending});
 const length=cameraPosition.sub(positionWorld).normalize().dot(normalWorld).abs();
 const height=uv().y;
 const fade=height.smoothstep(0,.27).mul(float(1).sub(height.smoothstep(.8,1)));
 mat.opacityNode=length.mul(fade).mul(metrics.lighting.veilIntensity);
 mat.colorNode=mix(color(ink.amber),color(ink.blue),filterStrength);
 return haze=mat;
}
