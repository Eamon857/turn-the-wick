import {useLayoutEffect,useMemo,useRef} from 'react';
import {useFrame} from '@react-three/fiber';
import {BufferGeometry,Float32BufferAttribute,MathUtils,Mesh,MeshStandardMaterial} from 'three';
import {metrics,timing} from '../art.ts';
import {useSlot} from './models.tsx';
import {materials,paint} from './materials.ts';
import {canvas,ink} from './pigment.ts';
import {tint} from './color.ts';
import {eyelids} from './expression.ts';

const tune=metrics.room,ik=metrics.avatarIkLimits,beat=timing.gesture;
const pigments=[ink.wax,ink.antique,ink.patina,tint(ink.amber,.66),tint(ink.wax,.74),tint(ink.brass,.72)];
const accents=new Map<string,MeshStandardMaterial>();
let relief:BufferGeometry;
const bell=(x:number)=>Math.exp(-x*x);

// 低带宽下的戏曲骨瓷面具胚，与主模型保持同一修长轮廓与飞扬额角。
function carved(){
 const geometry=new BufferGeometry();
 const pos:number[]=[],uv:number[]=[],idx:number[]=[];
 const w=48,h=40;
 for(let j=0;j<=h;j++)for(let i=0;i<=w;i++){
   const u=2*i/w-1,b=Math.abs(u);
   const bottom=-94+76*b**1.72+12*b**4;
   const top=72-16*b**2.2+22*bell((b-.78)/.24)-14*MathUtils.smoothstep(b,.84,1);
   const y=MathUtils.lerp(bottom,top,j/h);
   const half=Math.max(14,69.5+3.5*bell((y-2)/30)-4.5*bell((y-42)/18)+6.5*bell((y-76)/18)-24*MathUtils.smoothstep(y,-28,-95));
   const x=u*half,ax=Math.abs(x);
   const z=58*Math.sqrt(Math.max(.02,1-.88*b*b))-11.5*(y/96)**2
     +8*bell((ax-37)/17)*bell((y+8)/16)
     +10*bell(ax/7.8)*MathUtils.smoothstep(y,30,4)*MathUtils.smoothstep(y,-34,-14);
   pos.push(x/100,(y-4)/100,z/100-tune.maskCenter);uv.push((x+80)/160,(100-y)/200);
   const a=j*(w+1)+i;
   if(i<w&&j<h)idx.push(a,a+1,a+w+2,a,a+w+2,a+w+1);
 }
 geometry.setAttribute('position',new Float32BufferAttribute(pos,3));
 geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));geometry.setIndex(idx);
 geometry.computeVertexNormals();
 return geometry;
}

function brushwork(dye:string){
 const existing=accents.get(dye);if(existing)return existing;
 const c=canvas(480,600);
 c.scale(3,3);c.translate(80,100);
 c.fillStyle=ink.bone;c.fillRect(-80,-100,160,200);
 const stroke=(path:string,color:string,width=0)=>{
   c.lineWidth=width;c.strokeStyle=c.fillStyle=color;
   const p=new Path2D(path);
   if(width)c.stroke(p);else c.fill(p);
 };
 for(const sign of [1,-1]){
   c.save();c.scale(sign,1);
   stroke('M12 -24 Q26 -29 42 -30 T66 -51',ink.shadow,3.2);
   stroke('M36 -5 L68 -16 M37 2 L70 11 M32 7 L60 31 M24 -27 L56 -49',ink.antique,1.5);
   stroke('M15 -7 Q28 -16 44 -14 Q36 -4 15 -7 Z',ink.night);
   stroke('M40 -12 Q49 -15 55 -20',dye,2.2);
   c.fillStyle=ink.amber;c.beginPath();c.arc(28,-9,2.4,0,Math.PI*2);c.fill();
   c.restore();
 }
 stroke('M0 -34 L-11 -56 L-6 -55 L0 -43 L6 -55 L11 -56 Z',dye);
 stroke('M-14 51 Q-4 47 0 49 Q4 47 14 51 Q6 56 0 57 Q-6 56 -14 51 Z',ink.wax);
 stroke('M-15 51 Q0 53 15 51',ink.night,1.6);
 const m=new MeshStandardMaterial({map:paint(c),roughness:.58,normalMap:materials().mask.normalMap});
 m.normalScale.setScalar(.22);
 accents.set(dye,m);
 return m;
}

// 六席共用同一骨瓷面具胚，按席位施以古釉与暗漆釉色，不改金丝、杏眼与额印。
function underglaze(node:Mesh,id:number){
 const geo=node.geometry.clone();
 const p=geo.getAttribute('position'),c=geo.getAttribute('color');
 const s=MathUtils.smoothstep;
 const seat=id%6;
 for(let i=0;i<p.count;i++){
   const x=p.getX(i)*1000,y=p.getY(i)*1000,u=Math.abs(x);
   const wing=s(y+u*.45,32,88);
   const outer=s(u,34,70);
   const brow=s(y,18,68);
   const cheek=s(u,24,66)*(1-s(y,20,70));
   let r=1,g=1,b=1;
   if(seat===0){
     // 素骨古瓷：眉角略带烟熏包浆
     const smoke=wing*.24+outer*.12;
     r-=smoke*.16;g-=smoke*.21;b-=smoke*.27;
   }else if(seat===1){
     // 乌漆描金（呼应主视觉暗漆面具）：眉颧大面积乌漆，留出鼻梁与下颌古瓷光影
     const obsidian=(.72*wing+.52*outer+.25*brow)*(1-.62*bell(u/16));
     r-=obsidian*.66;g-=obsidian*.69;b-=obsidian*.71;
   }else if(seat===2){
     // 宋窑灰青瓷：冷玉清雅，额角青黛渐深
     const celadon=.42+.36*wing+.18*outer;
     r-=celadon*.30;g-=celadon*.17;b-=celadon*.13;
   }else if(seat===3){
     // 熏珀古陶：暖琥珀釉与深褐颧影
     const amber=.36+cheek*.32+wing*.24;
     r-=amber*.09;g-=amber*.24;b-=amber*.44;
   }else if(seat===4){
     // 朱漆眉冠：上额暗朱漆过渡至骨白面颊
     const lacquer=wing*.78+brow*.22*outer;
     r-=lacquer*.22;g-=lacquer*.58;b-=lacquer*.64;
   }else{
     // 黛墨骨瓷：额角至两鬓冷墨渐变
     const slate=.22+wing*.56+outer*.28;
     r-=slate*.48;g-=slate*.44;b-=slate*.34;
   }
   c.setXYZ(i,Math.max(.16,c.getX(i)*r),Math.max(.14,c.getY(i)*g),Math.max(.13,c.getZ(i)*b));
 }
 node.geometry=geo;
 return geo;
}

export type Glance={x:number;y:number;smile:number};
export function Mask({id,glance}:{id:number;glance:Glance}){
 const [x,y,z]=tune.maskBounds;
 const slot=useSlot('mask',[x!,y!,z!]);
 const clone=slot?.clone;
 const dye=pigments[id%pigments.length]!;
 const eyes=useRef<Mesh|null>(null);
 const period=useMemo(()=>beat.blinkIntervalMs+Math.cos(id*1.82)*beat.blinkJitterMs,[id]);
 useLayoutEffect(()=>{
   if(!clone)return;
   const restore:Array<()=>void>=[];
   clone.traverse(node=>{
     if(node instanceof Mesh&&node.material instanceof MeshStandardMaterial&&node.material.name==='Vigil.Gaze')eyes.current=node;
   });
   clone.traverse(node=>{
     if(!(node instanceof Mesh)||!(node.material instanceof MeshStandardMaterial))return;
     if(eyes.current&&node.material.name==='Vigil.Porcelain'&&node.geometry.hasAttribute('color')){
       const base=node.geometry;
       const surface=underglaze(node,id);
       restore.push(()=>{node.geometry=base;surface.dispose();});
     }
     if(node.material.name!=='Vigil.Lacquer')return;
     const original=node.material;
     const accent=original.clone();accent.color.set(dye);
     node.material=accent;
     restore.push(()=>{node.material=original;accent.dispose();});
   });
   return ()=>{eyes.current=null;for(const reset of restore)reset();};
 },[clone,dye,id]);
 useFrame(({clock})=>{
   const target=eyes.current;if(!target)return;
   const t=(clock.elapsedTime*1000+period*(.124+id*.262))%period;
   const blink=eyelids(t,glance.smile);
   target.scale.y=1-blink*.94;
   target.position.x=glance.x*ik.eyeMotionX;
   target.position.y=glance.y*ik.eyeMotionY+blink*ik.blinkLift;
 });
 return <group position-z={tune.maskCenter} dispose={null}>
   {slot?<group scale={slot.ratio} userData={{slot:'mask'}}><primitive object={slot.clone}/></group>:
     <mesh geometry={relief??=carved()} material={brushwork(dye)} castShadow/>}
 </group>;
}
