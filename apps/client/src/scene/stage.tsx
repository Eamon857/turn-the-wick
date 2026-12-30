import {useRef,useEffect,lazy,Suspense,Component,useState,type ReactNode} from 'react';
import {Canvas,useThree,useFrame} from '@react-three/fiber';
import {MathUtils,type Group} from 'three';
import {metrics,radians,timing} from '../art.ts';
import {seatAngle,useDesk} from '../desk.ts';
import {voice} from '../audio/voice.ts';
import {session} from '../session.ts';
import {Architecture,Dust,Flash,TableWood,LightWell} from './chamber.tsx';
import {Avatar} from './avatar.tsx';
import {CameraRig,Lighting,Film,createDevice} from './optics.tsx';
import {lampMount} from './light.ts';
import {Lamp,Chest} from './antique.tsx';
import {Lots,Slots,Hand} from './treasures.tsx';
import {Choices,ExitLever} from './press.tsx';
import {Reveal} from './reveal.tsx';
import {Models} from './models.tsx';
import {ink} from './pigment.ts';
import {type Quality,ResolutionGovernor,resolution} from './resolution.ts';

const Mechanics=lazy(()=>import('./physics.tsx'));
const C=metrics.camera;
const initialCamera={position:[0,metrics.tableHeightMeters+C.playHeight,C.playDistance] as [number,number,number],
 rotation:[radians(C.playPitchDeg),0,0] as [number,number,number],near:C.near,far:C.far,fov:C.defaultFov};
class LostContext extends Component<{children:ReactNode;onLost:()=>void},{lost:boolean}>{
 override state={lost:false};
 static getDerivedStateFromError(){return {lost:true};}
 override componentDidCatch(){this.props.onLost();}
 override render(){return this.state.lost?null:this.props.children;}
}

function Rails(){
 const {v,packet}=useDesk(),left=useRef<Group>(null),right=useRef<Group>(null),hand=useRef<Group>(null);
 const mount=lampMount(packet.members.length,useThree(s=>s.size.width<s.size.height),v.phase==='BOARD');
 useFrame((_,dt)=>{
   const b=metrics.board;
   if(!left.current||!right.current||!hand.current)return;
   const k=v.phase==='BOARD'?1:0;
   const step=1-Math.exp(-dt*timing.motionDamping);
   left.current.position.x=MathUtils.lerp(left.current.position.x,mount.x,step);
   right.current.position.x=MathUtils.lerp(right.current.position.x,b.accessoryOffset*k,step);
   left.current.position.z=MathUtils.lerp(left.current.position.z,mount.z,step);
   right.current.position.z=MathUtils.lerp(right.current.position.z,-b.accessoryBack*k,step);
   hand.current.position.y=MathUtils.lerp(hand.current.position.y,-b.sink*k,step);
   hand.current.visible=hand.current.position.y>-b.sink*.99;
 });
 return <>
   <group ref={left}><Lamp/></group>
   <group ref={right}><Chest/></group>
   <group ref={hand}><Hand/></group>
 </>;
}
function Players(){
 const {v,packet,send}=useDesk();
 const portrait=useThree(s=>s.size.width<s.size.height);
 const arc=portrait?(packet.members.length>4?C.portraitCrowdedArc:C.portraitArc)/metrics.room.opponentArcDeg:1;
 return <>{v.opponents.map(p=>{
   const member=packet.members.find(m=>m.seat===p.seat)!;
   const curse=v.faces.find(f=>f.id===p.foreheadFace?.definitionId)?.name??'';
   const offer=v.bribes.find(b=>b.seat===p.seat);
   const selected=v.pendingSeats.includes(p.seat)||!!offer;
   const contrast=p.retirement.status==='RETIRED'?'已撤离':offer?'出'+offer.gold+'金':p.gold+'金币';
   const choice=v.options.find(a=>a.type==='AWARD_PILE'&&a.recipientSeat===p.seat);
   return <Avatar key={p.seat} member={member} angle={arc*seatAngle(p.seat,v.self.seat,packet.members.length)}
    crowd={portrait&&packet.members.length>4} arc={arc} self={v.self.seat} count={packet.members.length}
    contrast={contrast} curse={curse} selected={selected} aim={v.lampkeeperSeat} speech={()=>voice.level(p.seat)}
    press={()=>choice?send(choice):session.social({type:'POINT',to:p.seat})}/>;
 })}</>;
}

export type {Quality} from './resolution.ts';
function displaySize(){
 const {innerWidth:w,innerHeight:h,devicePixelRatio:pixelRatio}=window;
 return {compact:Math.min(w,h)<=C.phoneWidth||matchMedia('(pointer: coarse)').matches,area:w*h,pixelRatio};
}
export function Stage({quality,onLost}:{quality:Quality;onLost:()=>void}){
 const {state}=useDesk();
 const [screen,resize]=useState(displaySize);
 const governor=useRef(new ResolutionGovernor());
 const [drop,degrade]=useState(0);
 useEffect(()=>{
   const change=()=>resize(displaySize());
   window.addEventListener('resize',change);
   return ()=>window.removeEventListener('resize',change);
 },[]);
 useEffect(()=>{
   governor.current=new ResolutionGovernor();
   degrade(0);
 },[screen.compact,screen.pixelRatio,quality]);
 const {dpr,maxStep,high}=resolution(screen,quality,drop);
 const flash=state.beat?.event.type==='APPLY_TAG_COMBO'?state.beat.time:0;
 return <LostContext onLost={onLost}>
  <div className="world" data-quality={high?'high':'standard'} onPointerMove={e=>{
    const {left,top,width,height}=e.currentTarget.getBoundingClientRect();
    session.social({type:'LOOK',x:MathUtils.clamp(2*(e.clientX-left)/width-1,-1,1),y:MathUtils.clamp(2*(e.clientY-top)/height-1,-1,1)});
   }}>
   <Canvas gl={createDevice} camera={initialCamera} shadows="percentage" dpr={dpr}>
    <color attach="background" args={[ink.night]}/>
    <fogExp2 attach="fog" args={[ink.night,metrics.lighting.fog]}/>
    <CameraRig/>
    <Models><group position-y={metrics.tableHeightMeters}>
     <Lighting high={high}/>
     <Architecture/>
     <TableWood/><LightWell/>
     <Rails/><Reveal/>
     <Lots/><Slots/><Choices/><ExitLever/>
     <Suspense fallback={null}><Mechanics/></Suspense>
     <Players/>
     <Dust high={high}/>
     <Flash stamp={flash}/>
    </group></Models>
    <Film onSample={fps=>{if(quality==='auto')degrade(governor.current.sample(fps,maxStep));}}/>
   </Canvas>
  </div>
 </LostContext>;
}
