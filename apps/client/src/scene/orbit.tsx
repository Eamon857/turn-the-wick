import {useRef} from 'react';
import {useFrame} from '@react-three/fiber';
import {AdditiveBlending,MathUtils,type Group,type MeshBasicMaterial} from 'three';
import {metrics,timing} from '../art.ts';
import {canvas,ink,line,ring,star} from './pigment.ts';
import {paint} from './materials.ts';

const marks=metrics.actions;
let atlas:ReturnType<typeof paint>;
function zodiak(){
 if(atlas)return atlas;
 const c=canvas(512);
 c.translate(256,256);
 const g=c.createRadialGradient(0,0,0,0,0,256);
 for(const [stop,opacity] of [[0,0],[.56,.028],[.69,.12],[.78,.55],[.82,.18],[1,0]] as const)
   g.addColorStop(stop,'rgba(255,255,255,'+opacity+')');
 c.fillStyle=g;c.fillRect(-256,-256,512,512);
 for(const r of [188,201,215])ring(c,0,0,r,ink.bone,r===201?3.9:1.5);
 for(let i=0;i<72;i++){
   c.rotate(Math.PI/36);
   if(i%6===0){
     star(c,0,202,i%18?16:24,4,ink.bone,.27);
     line(c,-13,215,0,231,ink.parchment,2);line(c,0,231,13,215,ink.parchment,2);
   }else line(c,0,209,0,i%3===0?227:215,ink.parchment,2.8);
 }
 return atlas=paint(c);
}
export function Orbit({radius,hot,blue=false,y=metrics.table.contactHeight,depth=1}:{radius:number;hot:boolean;blue?:boolean;y?:number;depth?:number}){
 const light=useRef<MeshBasicMaterial>(null);
 const wheel=useRef<Group>(null);
 useFrame(({clock},dt)=>{
   if(!wheel.current||!light.current)return;
   const t=clock.elapsedTime;
   wheel.current.rotation.z=t*timing.filter.runeSpeed;
   const grow=MathUtils.damp(wheel.current.scale.x,hot?marks.orbitHover:1,timing.motionDamping,dt);
   wheel.current.scale.setScalar(grow);
   const pulse=Math.sin(t*timing.filter.pulseHz*Math.PI*2)*marks.orbitPulse;
   light.current.opacity=MathUtils.damp(light.current.opacity,hot?1:marks.orbitGlow+pulse,timing.motionDamping,dt);
 });
 const side=radius*marks.orbitScale*2;
 return <group position-y={y} scale-z={depth}>
   <group rotation-x={-Math.PI/2}><group ref={wheel}>
     <mesh renderOrder={2} raycast={()=>null}><planeGeometry args={[side,side]}/>
      <meshBasicMaterial ref={light} map={zodiak()} color={blue?ink.blue:ink.amber} opacity={0}
       transparent blending={AdditiveBlending} depthWrite={false} toneMapped={false}/>
     </mesh>
   </group></group>
 </group>;
}
