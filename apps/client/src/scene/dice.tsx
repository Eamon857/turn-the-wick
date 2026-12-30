import {Model} from './models.tsx';
import {memo,useMemo,useRef} from 'react';
import {useFrame} from '@react-three/fiber';
import {Euler,MathUtils,Quaternion,Vector3,type Group} from 'three';
import {RigidBody,CylinderCollider,CuboidCollider,RoundCuboidCollider,interactionGroups,useRapier,type RapierRigidBody} from '@react-three/rapier';
import type {BoardView,Workshop} from '@codex-table/protocol/client';
import {metrics,timing} from '../art.ts';
import {actionLabel} from '../controls.ts';
import {useDesk} from '../desk.ts';
import {foley} from '../audio/foley.ts';
import {materials} from './materials.ts';
import {useGrip} from './grip.ts';
import {Ball,Block,Disk,Label,Lathe,Ring,Shade,type XYZ} from './primitives.tsx';

const {board:b,tableHeightMeters:floor}=metrics;
const {die:d,cupRadius:r,cupBase:base,cupX:x,cupZ:z,jobWidth:w,jobDepth:h,jobGap,workshopZ:station}=b;
const jobs:Workshop[]=['MINT','GEAR','WARD'];
const names:Record<Workshop,string>={MINT:'铸币',GEAR:'齿轮',WARD:'净化'};
const extra:Record<Workshop,string>={MINT:'获得2金币',GEAR:'获得1灯油，多走一步',WARD:'减少2暗蚀'};
const cubeMask=interactionGroups([4],[4]);
const turns:XYZ[]=[[0,0,0],[Math.PI/2,0,0],[0,0,-Math.PI/2],[0,0,Math.PI/2],[-Math.PI/2,0,0],[Math.PI,0,0]];
const patterns=[
 [[0,0]], [[-1,-1],[1,1]], [[-1,-1],[0,0],[1,1]],
 [[-1,-1],[-1,1],[1,1],[1,-1]], [[-1,-1],[-1,1],[1,1],[1,-1],[0,0]],
 [[-1,-1],[-1,0],[-1,1],[1,1],[1,0],[1,-1]],
];
const orientation=turns.map(rotation=>new Quaternion().setFromEuler(new Euler(...rotation)).invert());
const BoneDie=memo(function BoneDie(){
 const m=materials();
 return <Model name="die" bounds={[d,d,d]}><group>
   <Block size={[d*.998,d*.93,d*.93]} mat={m.page}/>
   <Block size={[d*.93,d,d*.93]} mat={m.page}/>
   <Block size={[d*.93,d*.93,d]} mat={m.page}/>
   {turns.map((rotation,i)=><group rotation={rotation} key={i}>
     {patterns[i]!.map(([x,y],k)=><Disk key={k} mat={i===0||i===3?m.scarlet:m.leather}
       position={[x!*d*.247,d*.501,y!*d*.247]} r={d*(i?.082:.138)} h={d*.021} segments={12}/>)}
   </group>)}
 </group></Model>;
});
function jobX(job:Workshop){return (jobs.indexOf(job)-1)*jobGap;}
function Slot({job,board}:{job:Workshop;board:BoardView}){
 const {v,preview,send}=useDesk();
 const m=materials();
 const workers=board.pieces.filter(p=>p.worker===job);
 const allowed=v.options.find(a=>a.type==='PLACE_WORKER'&&a.workshop===job);
 const info=workers.map(person=>person.seat+'席·'+person.die+'点').join(' ／ ');
 return <group position={[jobX(job),0,station]} onClick={e=>{e.stopPropagation();if(allowed)send(allowed);}}
    onPointerOver={e=>{e.stopPropagation();preview({title:names[job]+'　'+extra[job],hint:info||'大点优先，同点看掌灯顺位'});}}
    onPointerOut={()=>preview(null)}>
   <Shade x={0} z={0} w={w*1.6} d={h*1.51}/>
   <Block mat={m.walnut} size={[w,base,h]} position-y={base/2}/>
   <Block mat={m.leather} size={[w*.86,base*.12,h*.67]} position={[0,base,-h*.098]}/>
   {[-1,1].map(a=><Block key={a} mat={m.bronze} size={[w*.059,base*.89,h]} position={[a*w*.463,base,0]}/>)}
   <Label text={allowed?actionLabel(allowed,v):names[job]} width={w*.85} active={!!allowed}
      position={[0,base*1.55,h*.37]} rotation-x={-.85} userData={{hit:'work-'+job}}/>
   {workers.filter(p=>p.seat!==v.self.seat).map((p,i)=>
     <group key={p.seat} position={[(i%2?1:-1)*w*.303,base+d*.24,h*(-.328+Math.floor(i/2)*.21)]} scale={.392}
       quaternion={orientation[(p.die??1)-1]!}><BoneDie/></group>)}
 </group>;
}

export function Dice({board}:{board:BoardView}){
 const {v,send,state,preview}=useDesk();
 const m=materials(),{rapier}=useRapier();
 const rigid=useRef<RapierRigidBody>(null);
 const die=useRef<Group>(null);
 const self=board.pieces.find(p=>p.seat===v.self.seat)!;
 const event=state.playing?state.beat?.event:null;
 const roll=v.options.find(a=>a.type==='ROLL_DIE');
 const face=self.die??(event?.type==='ROLL_DIE'&&event.seat===v.self.seat?event.die:null);
 const target=self.worker??(event?.type==='PLACE_WORKER'&&event.seat===v.self.seat?event.workshop:null);
 const anim=useRef({launched:0,stopped:0,moved:0});
 const ptr=useRef<{x:number;z:number}|null>(null);
 const q=useMemo(()=>new Quaternion(),[]),goal=useMemo(()=>new Vector3(),[]),p=useMemo(()=>new Vector3(),[]);
 const down=useGrip({
  move(t){if(face&&!target&&t.dragged)ptr.current={x:t.x,z:t.z};},
  drop(t){
    ptr.current=null;
    if(roll){send(roll);return;}
    const choice=jobs[MathUtils.clamp(Math.round(t.x/jobGap)+1,0,2)];
    const option=v.options.find(a=>a.type==='PLACE_WORKER'&&a.workshop===choice);
    if(t.dragged&&option&&Math.abs(t.z-station)<h)send(option);
  },cancel(){ptr.current=null;},
 });
 useFrame((_,dt)=>{
   const rb=rigid.current;
   if(!rb||!face)return;
   const now=performance.now();
   const {launched,stopped,moved}=anim.current;
   if(!launched){
     anim.current.launched=now;
     rb.setBodyType(rapier.RigidBodyType.Dynamic,true);
     rb.setLinvel({x:-.128,y:1.24,z:.109},true);
     rb.setAngvel({x:16.92,y:11.5,z:20.7},true);
     return;
   }
   if(now-launched<timing.sand.tossMs&&!target)return;
   // Rapier 负责离手、碰撞和弹跳。落稳时对齐服务端已掷出的面，绝不回传本地物理结果。
   if(!stopped){
     anim.current.stopped=now;
     rb.setBodyType(rapier.RigidBodyType.KinematicPositionBased,true);
   }
   const origin=rb.translation(),rot=rb.rotation();
   const k=1-Math.exp(-dt*5000/timing.sand.settleMs);
   q.set(rot.x,rot.y,rot.z,rot.w).slerp(orientation[face-1]!,k);
   rb.setNextKinematicRotation(q);
   goal.set(x,floor+base+d*.52,z);
   if(target){
     if(!moved)anim.current.moved=now;
     const t=MathUtils.clamp((now-anim.current.moved)/timing.sand.diceMoveMs,0,1);
     goal.x=MathUtils.lerp(x,jobX(target),t);
     goal.z=MathUtils.lerp(z,station-h*.068,t);
     goal.y+=Math.sin(Math.PI*t)*timing.cardSlam.arcHeightMeters;
   }else if(ptr.current)goal.set(ptr.current.x,floor+metrics.handMotion.dragY,ptr.current.z);
   p.set(origin.x,origin.y,origin.z).lerp(goal,k);
   rb.setNextKinematicTranslation(p);
 });
 return <>
   <group position={[x,0,z]}>
     <Shade x={0} z={0} w={r*3}/>
     <Lathe mat={m.walnut} path={[[0,0],[r*.97,0],[r,base],[r,base*2.2],[r*.88,base*2.2],[r*.85,base],[0,base]]}/>
     <Disk r={r*.85} h={base} mat={m.scarlet} position-y={base*.522}/>
     {[.66,.72].map(k=><Ring key={k} r={r*k} t={base*.034} mat={m.bronze} position-y={base*1.036}/>)}
     <Ring r={r*.953} t={base*.214} position-y={base*2.21} mat={m.brass}/>
     <Label width={metrics.board.cupLabelWidth} font={metrics.board.cupLabelFont} ratio={metrics.board.cupLabelRatio} text={face?face+' 点':'投骰'} active={!!roll}
       rotation={[metrics.board.cupLabelPitch,metrics.board.cupLabelYaw,0,'YXZ']} position={[0,base*2.56,r*1.21]}
       userData={{hit:'roll'}} onClick={e=>{e.stopPropagation();if(roll)send(roll);}}/>
   </group>
   <RigidBody type="fixed" colliders={false} position={[x,0,z]}>
    <CylinderCollider args={[base/2,r]} position={[0,base/2,0]} collisionGroups={cubeMask}/>
    {[-1,1].map(n=><group key={n}>
      <CuboidCollider args={[r*.05,r*1.5,r]} position={[r*n*.86,0,0]} collisionGroups={cubeMask}/>
      <CuboidCollider args={[r,r*1.5,r*.05]} position={[0,0,r*n*.86]} collisionGroups={cubeMask}/>
    </group>)}
   </RigidBody>
   <RigidBody ref={rigid} colliders={false} type="kinematicPosition" ccd position={[x,base+d*.51,z]}
     onCollisionEnter={()=>foley.play('knock',5)} angularDamping={1.5}>
     <RoundCuboidCollider args={[d*.45,d*.45,d*.45,d*.047]} mass={.024} friction={.7} restitution={.38} collisionGroups={cubeMask}/>
     <group ref={die} userData={{hit:'die'}} onPointerDown={down}
       onPointerOver={()=>preview({title:'象牙骰',hint:roll?'点一下投骰':face+' 点 · 拖到想抢的位置'})} onPointerOut={()=>preview(null)}>
       <BoneDie/>
     </group>
   </RigidBody>
   {jobs.map(job=><Slot key={job} board={board} job={job}/>)}
   {board.pieces.filter(q=>q.die&&!q.worker&&q.seat!==v.self.seat).map((p,i)=>
     <Ball key={p.seat} radius={d*.085} position={[x+(i-2)*d*.29,base*2.41,z-r*.86]} mat={m.brass}/>)}
 </>;
}
