import {memo,useMemo,useRef,useState} from 'react';
import {useFrame} from '@react-three/fiber';
import type {Group} from 'three';
import {MathUtils,MeshStandardMaterial,SRGBColorSpace,Vector3} from 'three';
import type {CardDefinition} from '@codex-table/protocol/client';
import {type GroupCard,useDesk,type Inspection} from '../desk.ts';
import {metrics,radians,timing} from '../art.ts';
import {foley} from '../audio/foley.ts';
import {type Touch,isGripping,useGrip} from './grip.ts';
import {materials} from './materials.ts';
import {lampBack} from './light.ts';
import {cardPrint} from './print.ts';
import {illustration,printKey} from './card-art.ts';
import {Block,type XYZ} from './primitives.tsx';

const {width:W,height:H,thickness:T}=metrics.cardDimensionsMeters;
const {handSpring:spring,cardSlam:slam,cardHover:hover}=timing;
const {handMotion:motion}=metrics;
let back:MeshStandardMaterial|undefined;
// 正面只在真实牌片的生命周期内持有 GPU 资源。同一张牌收到新快照时保留画稿，
// 改版、移出桌面或退出本局时由 R3F 释放本片的纹理与材质，不销毁共享的纸纤维法线。
function PrintedFace({face}:{face:CardDefinition}){
 const [image]=useState(()=>illustration(face).canvas);
 return <mesh rotation-x={-Math.PI/2} position-y={T*.534} receiveShadow>
   <planeGeometry args={[W,H]}/>
   <meshStandardMaterial roughness={.889} normalMap={materials().page.normalMap}>
     <canvasTexture attach="map" args={[image]} colorSpace={SRGBColorSpace} anisotropy={metrics.quality.anisotropy}/>
   </meshStandardMaterial>
 </mesh>;
}
export const Sheet=memo(function Sheet({face,hint}:{face?:CardDefinition|undefined;hint?:GroupCard|undefined}){
 const reverse=back??=new MeshStandardMaterial({map:cardPrint(),roughness:.889,normalMap:materials().page.normalMap});
 const mark=hint?.visibility==='HINT'?lampBack(hint.tags.join('·'),hint.corruptionMark):undefined;
 return <group>
   <Block mat={materials().page} size={[W,T,H]} castShadow receiveShadow={false}/>
   {face&&!mark?<PrintedFace key={printKey(face)} face={face}/>:
     <mesh rotation-x={-Math.PI/2} position-y={T*.534} material={mark??reverse} receiveShadow>
       <planeGeometry args={[W,H]}/>
     </mesh>}
   <mesh rotation-x={Math.PI/2} position-y={-T*.534} material={reverse}>
     <planeGeometry args={[W,H]}/>
   </mesh>
 </group>;
});
type Props={
 hit:string;
 position:XYZ;
 yaw?:number;
 pitch?:number;
 size?:number;
 face:CardDefinition|undefined;
 hint?:GroupCard;
 active?:boolean;
 drag?:boolean;
 pulse?:number;
 describe?:Inspection;
 onEnter?:(focus:boolean)=>void;
 start?:()=>void;
 onTap?:()=>void;
 onDrop?:(p:Touch)=>void;
};
function jitter(){
 const [lo,hi]=slam.randomYawDegRange;
 return radians(MathUtils.lerp(lo!,hi!,Math.random()));
}

export function Paper({hit,position,yaw=0,pitch=0,size=1,face,hint,active,drag,pulse=0,describe,onEnter,start,onTap,onDrop}:Props){
 const ref=useRef<Group>(null);
 const {preview}=useDesk();
 const [over,focus]=useState(false);
 const grip=useRef<Touch|null>(null);
 const lean=useRef(0),landed=useRef(0),deviation=useRef(jitter());
 const target=useMemo(()=>new Vector3(),[]),velocity=useMemo(()=>new Vector3(),[]);
 const impulse=useMemo(()=>new Vector3(),[]);
 const initialized=useRef(false);
 const born=useRef(performance.now());
 const down=useGrip({
   start(){if(drag){foley.play('paper');start?.();}},
   move(t){if(drag&&t.dragged){
     grip.current=t;
     lean.current=MathUtils.clamp(-t.vx*spring.velocityToTilt,-radians(spring.maxTiltDeg),radians(spring.maxTiltDeg));
   }},
   drop(t){
     grip.current=null;
     if(t.dragged&&drag){deviation.current=jitter();landed.current=performance.now();onDrop?.(t);preview(null);}
     else if(!t.dragged)onTap?.();
   },
   cancel(){grip.current=null;},
 });
 useFrame((_,delta)=>{
   const card=ref.current;if(!card)return;
   const now=performance.now(),dt=Math.min(.05,delta);
   const raised=over&&!isGripping();
   const touch=grip.current;
   const pop=Math.max(0,1-(now-born.current)/slam.flightMs);
   const t=Math.max(0,1-(now-landed.current)/slam.flightMs);
   const lift=active?metrics.hand.selectedLift:raised?hover.liftMeters:0;
   const height=pop*slam.arcHeightMeters+Math.abs(Math.sin(t*Math.PI*2))*t*hover.liftMeters;
   const pitchAim=touch?.dragged?hover.tiltDeg*Math.PI/180:pitch+(raised||active?radians(hover.tiltDeg):0);
   if(touch)target.set(touch.x,motion.dragY,touch.z+motion.grab);
   else target.set(position[0],position[1]+lift+height,position[2]-(active?hover.liftMeters:0));
   if(!initialized.current){card.position.copy(target);initialized.current=true;}
   // 半隐式阻尼弹簧。拆小步，低帧率或从后台恢复时保持稳定。
   const count=Math.ceil(dt*120)||1;
   for(let n=0;n<count;n++){
     const step=dt/count;
     impulse.subVectors(target,card.position);
     velocity.addScaledVector(impulse,spring.stiffness*(touch?4.2:1)*step).multiplyScalar(Math.exp(-spring.damping*(touch?1.8:1)*step));
     card.position.addScaledVector(velocity,step);
   }
   const speed=1-Math.exp(-dt*3000/hover.durationMs);
   const r=card.rotation;
   r.order='YXZ';r.x=MathUtils.lerp(r.x,pitchAim+pop*.24,speed);
   r.y=MathUtils.lerp(r.y,yaw+(pitch?0:deviation.current),speed);
   r.z=MathUtils.lerp(r.z,lean.current,speed);
   lean.current*=Math.exp(-dt*timing.motionDamping);
   const beat=pulse?Math.max(0,1-(now-pulse)/timing.dramaCascade.initialIntervalMs):0;
   const jump=1+Math.sin(Math.PI*beat)*(motion.pulse-1);
   card.scale.setScalar(MathUtils.lerp(card.scale.x,size*(touch?1.22:active?1.12:raised?1.085:1)*jump,speed));
 });
 const inspect:Inspection=describe??(face?{title:face.name,face}:hint?.visibility==='HINT'?
   {title:'暗牌标记',hint:hint.tags.join(' · ')+(hint.corruptionMark?'　有暗蚀':'　无暗蚀')}:{title:'暗牌',hint:'掌灯人点蓝灯后能偷看标记'});
 return <group ref={ref} userData={{hit}} onPointerDown={down}
    onPointerOver={e=>{e.stopPropagation();if(isGripping())return;
      focus(true);preview(inspect);onEnter?.(true);}}
    onPointerOut={()=>{focus(false);preview(null);onEnter?.(false);}}
    onClick={e=>{e.stopPropagation();}}>
   <Sheet face={face} hint={hint}/>
 </group>;
}
