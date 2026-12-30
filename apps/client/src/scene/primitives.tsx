import {useCallback,useLayoutEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {Vector2,Vector3,Quaternion,DoubleSide,SRGBColorSpace,type CanvasTexture,type Material,type Group} from 'three';
import {batchParts,type Part} from './batches.ts';
import type {ThreeElements} from '@react-three/fiber';
import {materials} from './materials.ts';
import {drawPlaque} from './print.ts';
import {canvas,type Pen} from './pigment.ts';
import {metrics} from '../art.ts';

// 子树必须由静态、不透明的刚性零件组成，互动事件和动画挂在外层。更改零件时更换 key。
export function FixedParts({children}:{children:ReactNode}){
 const source=useRef<Group>(null);
 const [parts,setParts]=useState<Part[]|null>(null);
 useLayoutEffect(()=>{
   const batch=source.current&&batchParts(source.current);
   if(!batch)return;
   setParts(batch.parts);
   return batch.release;
 },[]);
 return parts?<>{parts.map((part,i)=><mesh key={i} {...part} dispose={null}/>)}</>:<group ref={source}>{children}</group>;
}

export type XYZ=[number,number,number];
type MeshProps=Omit<ThreeElements['mesh'],'material'|'args'>;
type Form=MeshProps&{mat:Material};
export function Block({size,mat,...props}:Form&{size:XYZ}){
 return <mesh material={mat} castShadow receiveShadow {...props}><boxGeometry args={size}/></mesh>;
}
export function Disk({r,h,mat,segments=48,top=r,...props}:Form&{r:number;h:number;segments?:number;top?:number}){
 return <mesh material={mat} castShadow receiveShadow {...props}><cylinderGeometry args={[top,r,h,segments]}/></mesh>;
}
export function Ring({r,t,mat,segments=80,...props}:Form&{r:number;t:number;segments?:number}){
 return <mesh material={mat} rotation-x={-Math.PI/2} {...props}><torusGeometry args={[r,t,6,segments]}/></mesh>;
}
export function Ball({radius,mat,...props}:Form&{radius:number}){
 return <mesh material={mat} castShadow {...props}><sphereGeometry args={[radius,18,12]}/></mesh>;
}
export function Lathe({path,mat,...props}:Form&{path:[number,number][]}){
 const points=useMemo(()=>path.map(([r,h])=>new Vector2(r,h)),[path]);
 return <mesh material={mat} castShadow receiveShadow {...props}><latheGeometry args={[points,48]}/></mesh>;
}
export function Rod({from,to,width,mat,...props}:Form&{from:XYZ;to:XYZ;width:number}){
 const a=new Vector3(...from), b=new Vector3(...to);
 const midway=a.clone().lerp(b,.5);
 const q=new Quaternion().setFromUnitVectors(new Vector3(0,1,0),b.clone().sub(a).normalize());
 return <mesh position={midway} quaternion={q} material={mat} {...props}><cylinderGeometry args={[width,width,b.distanceTo(a),10]}/></mesh>;
}
export function Shade({x,z,y=.002,w,d=w}:{x:number;z:number;y?:number;w:number;d?:number}){
 return <mesh rotation-x={-Math.PI/2} position={[x,y,z]} material={materials().shade}>
   <planeGeometry args={[w,d]}/>
 </mesh>;
}
// 一块铭牌只用一张画布。座位、金额、按钮文案发生变化时原位重绘，
// 与铭牌一起卸载的纹理由 R3F 释放，避免把历次报价跨局保留。
export function PlateInk({width,height,draw}:{width:number;height:number;draw:(c:Pen)=>void}){
 const pen=useMemo(()=>canvas(width,height),[width,height]);
 const texture=useRef<CanvasTexture>(null);
 useLayoutEffect(()=>{
   pen.clearRect(0,0,width,height);
   pen.save();draw(pen);pen.restore();
   if(texture.current)texture.current.needsUpdate=true;
 },[pen,width,height,draw]);
 return <canvasTexture ref={texture} attach="map" args={[pen.canvas]}
   colorSpace={SRGBColorSpace} anisotropy={metrics.quality.anisotropy}/>;
}
export function Label({text,width,active=false,children,ratio=.2734,font=67,plain=false,...props}:MeshProps&{plain?:boolean;text:string;width:number;active?:boolean;children?:ReactNode;ratio?:number;font?:number}){
 const draw=useCallback((pen:Pen)=>drawPlaque(pen,text,active,font,plain),[text,active,font,plain]);
 return <mesh {...props}>
   <planeGeometry args={[width,width*ratio]}/>
   <meshBasicMaterial transparent={plain} depthWrite={!plain} toneMapped={false} side={DoubleSide}>
     <PlateInk width={512} height={140} draw={draw}/>
   </meshBasicMaterial>
   {children}
 </mesh>;
}
