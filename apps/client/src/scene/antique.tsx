import {Model} from './models.tsx';
import {memo,useMemo,useRef,useState} from 'react';
import {useFrame} from '@react-three/fiber';
import type {Group,MeshBasicMaterial,SpriteMaterial} from 'three';
import {AdditiveBlending,Color,DoubleSide,MathUtils,MeshStandardMaterial} from 'three';
import {metrics,timing} from '../art.ts';
import {useDesk} from '../desk.ts';
import {Orbit} from './orbit.tsx';
import {actionLabel} from '../controls.ts';
import {Label,Ball,Block,Disk,Ring,Lathe,Rod,Shade} from './primitives.tsx';
import {materials} from './materials.ts';
import {filterStrength} from './light.ts';
import {ink} from './pigment.ts';

const l=metrics.lamp,c=metrics.chest;
const warm=new Color(ink.amber),boreal=new Color(ink.blue);
const scale=l.radius;
const lampBase:[number,number][]=[
 [0,0],[.81,0],[.92,.04],[.91,.09],[.81,.17],[.59,.19],[.56,.23],[.51,.28],[.38,.31],[.31,.39],
 [.32,.48],[.46,.57],[.61,.61],[.705,.70],[.784,.92],[.78,1],[.74,1.05],[.57,1.13],[.35,1.17],[.26,1.20],[.24,1.34],[0,1.34],
];
const chimney:[number,number][]=[
 [.297,1.36],[.38,1.55],[.514,1.78],[.563,1.98],[.55,2.25],[.43,2.6],[.38,2.89],[.39,3.04],[.44,3.11]
];
const lampTop:[number,number][]=[[.45,3.04],[.48,3.09],[.415,3.16],[.235,3.24],[.19,3.30]];
const frame=Array.from({length:18},(_,i)=>i*2*Math.PI/18);
const LampMetal=memo(function LampMetal(){
 const m=materials();
 const glass=useMemo(()=>new MeshStandardMaterial({roughness:.12,metalness:.65,transparent:true,
   depthWrite:false,color:ink.parchment,opacity:.21,side:DoubleSide}),[]);
 return <group scale={scale}>
  <Lathe path={lampBase} mat={m.bronze}/>
  <Lathe path={chimney} mat={glass} castShadow={false}/>
  <Lathe path={lampTop} mat={m.brass}/>
  {[[.905,.081],[.67,.159],[.495,.247],[.377,.414],[.532,.605],[.795,.964],[.704,1.06],[.28,1.213],
    [.328,1.38],[.397,1.52],[.433,3.124],[.267,3.23]].map(([r,y],i)=><Ring key={i} r={r!} t={i%2?.022:.034} position-y={y!} mat={m.brass}/>)}
  {frame.map((a,i)=><group key={i} rotation-y={a}>
    <Ball radius={.087} scale={[.98,1.6,.5]} mat={m.highlight} position={[0,.818,.747]} rotation-z={.52}/>
    <Ball radius={.042} mat={m.bronze} position={[0,1.57,.412]}/>
    {i%2===0&&<Disk r={.049} top={.007} h={.171} mat={m.highlight} position={[0,1.65,.422]} segments={6}/>}
  </group>)}
  {[-1,1].map(a=><group key={a} scale-x={a}>
   <Rod from={[.61,.961,0]} to={[.723,1.33,0]} mat={m.highlight} width={.043}/>
   <Rod from={[.723,1.33,0]} to={[.723,2.72,0]} mat={m.brass} width={.037}/>
   <Rod from={[.723,2.72,0]} to={[.416,3.09,0]} mat={m.brass} width={.038}/>
   <Ball radius={.078} position={[.723,2.72,0]} mat={m.bronze}/>
  </group>)}
  <Disk r={.155} h={.41} position-y={1.469} mat={m.obsidian}/>
  <Disk r={.173} h={.04} position-y={1.622} mat={m.brass}/>
  <Disk r={.064} h={.19} position-y={1.7} mat={m.soot}/>
 </group>;
});

export function Lamp(){
 const {v,send,preview}=useDesk();
 const m=materials(),fire=useRef<Group>(null),switcher=useRef<Group>(null);
 const wick=useRef<MeshBasicMaterial>(null),haze=useRef<SpriteMaterial>(null);
 const [over,focus]=useState(false);
 const a=v.options.find(a=>a.type==='SET_LAMP_FILTER');
 useFrame(({clock},dt)=>{
   const t=clock.elapsedTime;
   const f=filterStrength.value;
   const sway=Math.sin(t*6.8)*.073+Math.sin(t*14.5)*.042;
   if(fire.current){fire.current.rotation.z=sway;fire.current.scale.y=1+sway*.72;}
   if(haze.current){
     haze.current.opacity=(over?.81:.63)+sway;
     haze.current.color.copy(warm).lerp(boreal,f);
   }
   if(wick.current)wick.current.color.copy(warm).lerp(boreal,f).multiplyScalar(metrics.lighting.flameGain);
   if(switcher.current)switcher.current.rotation.z=MathUtils.damp(switcher.current.rotation.z,.56-f*1.36,timing.motionDamping,dt);
 });
 return <group position={[l.x,0,l.z]} onClick={e=>{e.stopPropagation();if(a)send(a);}}
    onPointerOver={e=>{e.stopPropagation();focus(true);preview({title:'双色油灯',hint:a?actionLabel(a,v)+' · 灯油 '+v.self.fuel:'掌灯人可以花1点灯油偷看暗牌标记'});}}
    onPointerOut={()=>{focus(false);preview(null);}}>
  <Shade x={0} z={0} w={scale*3}/>
  <Model name="lamp" bounds={[l.radius*2,l.bodyHeight,l.radius*2]} anchor={-1}><LampMetal/></Model>
  <group ref={fire} position={[0,l.flameHeight-l.wickOffset,0]} userData={{hit:'lamp'}}>
   <mesh scale={[scale*.211,scale*.46,scale*.21]} position-y={scale*.283}>
    <sphereGeometry args={[1,20,12]}/>
    <meshBasicMaterial ref={wick} color={ink.amber} blending={AdditiveBlending} transparent toneMapped={false} depthWrite={false}/>
   </mesh>
   <mesh position={[0,scale*.244,scale*.157]} scale={[.12,.28,.14]} material={m.flame}>
    <sphereGeometry args={[scale,16,8]}/>
   </mesh>
   <mesh position={[-.052*scale,.804*scale,0]} rotation-z={.196} material={m.flame}>
    <coneGeometry args={[.142*scale,.664*scale,10]}/>
   </mesh>
   <sprite position={[0,l.wickOffset,scale*.55]} scale={l.glow}>
    <spriteMaterial ref={haze} color={ink.amber} map={m.halo} depthWrite={false} opacity={.63} blending={AdditiveBlending} transparent/>
   </sprite>
  </group>
  <group ref={switcher} position={[scale*.73,scale*.99,scale*.194]} scale={scale}>
    <Rod from={[0,0,0]} to={[.56,0,0]} width={.048} mat={m.brass}/>
    <Ball radius={.132} position={[.53,0,0]} mat={m.scarlet}/>
  </group>
  {a&&<Label plain text={v.lampMode==='BLUE'?'切回暖灯':'点亮蓝灯'} width={l.radius*1.64} font={84} active={over} position={[0,l.radius*.33,l.radius*.991]} rotation-x={-.36}/>}
 </group>;
}

const tw=c.width,th=c.height,td=c.depth;
function ChestLid(){
 const m=materials();
 return <group position={[0,0,td*.5]}>
   <Block mat={m.walnut} size={[tw,th*.19,td]}/>
   <Block mat={m.bronze} size={[tw*1.02,th*.055,td*1.026]} position-y={-th*.082}/>
   {[-1,1].map(dir=><group key={dir} position-x={tw*dir*.36}>
     <Block mat={m.brass} size={[tw*.083,th*.23,td*1.021]}/>
     <Block mat={m.obsidian} size={[tw*.031,th*.234,td*1.029]}/>
     {[-1,1].map(s=><Ball key={s} radius={th*.036} mat={m.brass} position={[0,th*.103,td*.38*s]}/>)}
   </group>)}
   <Disk r={th*.31} h={th*.064} mat={m.bronze} position-y={th*.12} segments={8}/>
   <Ring r={th*.212} t={th*.024} mat={m.brass} position-y={th*.168}/>
   <Disk r={th*.143} h={th*.063} mat={m.scarlet} position-y={th*.166}/>
   <Block mat={m.brass} size={[tw*.154,th*.415,td*.044]} position={[0,-th*.12,td*.523]}/>
   <Disk r={th*.114} h={th*.095} mat={m.scarlet} position={[0,-th*.218,td*.591]} rotation-x={Math.PI/2}/>
 </group>;
}
export function Chest(){
 const m=materials(),lid=useRef<Group>(null),caseRef=useRef<Group>(null);
 const {v,selected,send,preview,state}=useDesk();
 const open=v.options.find(a=>a.type==='OPEN_BOX'||a.type==='USE_CARD'&&a.cardId===selected&&a.use.mode==='CRISIS_OR_INTERRUPT'&&a.use.destination==='BOX');
 const opening=state.playing&&['OPEN_BOX','REVEAL_CARD','APPLY_TAG_COMBO','TRANSFER_CORRUPTION','TRIGGER_CURSE','BAR_THE_DOOR'].includes(state.beat?.event.type??'');
 const raised=opening||v.phase==='REACT';
 const [over,focus]=useState(false);
 useFrame((_,dt)=>{
  if(caseRef.current)caseRef.current.position.y=MathUtils.damp(caseRef.current.position.y,over&&open?metrics.actions.tokenLift:0,timing.motionDamping,dt);
  if(lid.current)lid.current.rotation.x=MathUtils.damp(lid.current.rotation.x,raised?c.hingeAngle:over?-.09:0,timing.motionDamping,dt);
 });
 return <group position={[c.x,0,c.z]} rotation-y={-.235} onClick={e=>{e.stopPropagation();if(open)send(open);}}
    onPointerOver={e=>{e.stopPropagation();focus(true);preview(open?.type==='USE_CARD'?{title:'塞暗箱',effect:'secret'}:{title:'暗箱',hint:open?'打开暗箱':'箱内有'+v.crisisBox.faceDownCount+'张暗牌'});}}
    onPointerOut={()=>{focus(false);preview(null);}}>
    <Shade x={0} z={0} w={tw*1.79} d={td*1.83}/>
    {open&&<Orbit radius={tw*.59} hot={over} blue depth={.916}/>}
    <group ref={caseRef}>
    <Model name="chest" bounds={[tw,th,td]} anchor={-1}>
    <Block mat={m.leather} size={[tw*1.021,th*.18,td*1.019]} position-y={th*.12}/>
    <Block mat={m.soot} size={[tw*.926,th*.16,td*.873]} position-y={th*.58}/>
    {[-1,1].map(s=><group key={s}>
      <Block mat={m.walnut} size={[tw,th*.83,td*.097]} position={[0,th*.47,s*td*.453]}/>
      <Block mat={m.walnut} size={[tw*.049,th*.83,td]} position={[s*tw*.478,th*.47,0]}/>
      <Block mat={m.bronze} size={[tw,th*.064,td*.119]} position={[0,th*.87,s*td*.453]}/>
      <Block mat={m.brass} size={[tw*.072,th*.823,td*.021]} position={[s*tw*.36,th*.48,td*.506]}/>
      {[.17,.74].map(y=><Ball key={y} mat={m.bronze} radius={th*.039} position={[s*tw*.36,th*y,td*.533]}/>)}
      <Block mat={m.highlight} size={[tw*.052,th*.069,td]} position={[s*tw*.478,th*.87,0]}/>
    </group>)}
    </Model>
    <group ref={lid} position={[0,th,-td*.5]}>
     <group position-z={td*.5}><Model name="lid" bounds={[tw,th*.28,td]}>
       <group position-z={-td*.5}><ChestLid/></group>
     </Model></group>
    </group>
    <Label plain text={open?actionLabel(open,v):'暗箱 · '+v.crisisBox.faceDownCount} width={tw*.85} font={82}
     position={[0,th*.38,td*.581]} userData={{hit:'chest'}} active={!!open||over}/>
    {open?.type==='USE_CARD'&&<group position={[0,th*.67,td*.57]} userData={{hit:'third'}}/>}
    </group>
 </group>;
}
