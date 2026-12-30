import {Mask} from './mask.tsx';
import {pleasedBy,smileAt} from './expression.ts';
import {memo,useCallback,useEffect,useMemo,useRef} from 'react';
import {useFrame,useThree} from '@react-three/fiber';
import {seatAngle} from '../desk.ts';
import type { XYZ } from './primitives.tsx';
import type {Group,MeshBasicMaterial} from 'three';
import { BufferGeometry, Float32BufferAttribute, MathUtils, MeshStandardMaterial, DoubleSide, AdditiveBlending, CatmullRomCurve3, Vector3, TubeGeometry } from 'three';
import type {Member} from '@codex-table/protocol/client';
import {metrics,radians,timing} from '../art.ts';
import {session} from '../session.ts';
import {materials,paint} from './materials.ts';
import {Ball,Disk,FixedParts,Label,Lathe,PlateInk,Ring,Rod} from './primitives.tsx';
import {canvas,ink,jitter,line,ring,star,type Pen} from './pigment.ts';

const tuned=metrics.room;
// 缎面暗纹沿褶皱排布。肩线、立领和发套分开，头部运动时不会带着肩一起转。
const g=timing.gesture;
const cloth=new Map<string,MeshStandardMaterial>();
function brocade(dark=false){
 const key=dark?'collar':'robe';
 const existing=cloth.get(key);if(existing)return existing;
 const c=canvas(768,512);
 const grad=c.createLinearGradient(0,0,0,512);
 grad.addColorStop(0,ink.velvet);grad.addColorStop(.7,ink.night);grad.addColorStop(1,ink.shadow);
 c.fillStyle=grad;c.fillRect(0,0,768,512);
 const rnd=jitter(798);
 for(let i=0;i<6200;i++){
   const x=rnd()*768,y=rnd()*512;
   line(c,x,y,x+rnd()*18,y+1,ink.bone+'1c',.64);
 }
 if(!dark){
  for(let row=0;row<6;row++)for(let col=-1;col<10;col++){
    const x=90*col+(row%2)*45,y=91*row;
    ring(c,x,y,31,ink.brass+'77',1.6);ring(c,x,y,26,ink.brass+'65',1.1);
    star(c,x,y,22,6,ink.brass+'74',.22);
  }
 }else for(const y of [6,13,493,505])line(c,0,y,768,y,ink.brass,2.6);
 const m=new MeshStandardMaterial({map:paint(c),normalMap:materials().cloth.normalMap,
   roughness:.94,metalness:.085,side:DoubleSide});
 cloth.set(key,m);return m;
}
type Row=(f:number,angle:number)=>XYZ;
function tailoring(meridian:Row,steps:number,seams:number){
 const p:number[]=[],uv:number[]=[],index:number[]=[];
 for(let i=0;i<=steps;i++)for(let j=0;j<=seams;j++){
   const u=j/seams,v=i/steps;
   p.push(...meridian(v,u*Math.PI*2-Math.PI));uv.push(u,v);
   const k=p.length/3-1;
   if(j>0&&i>0)index.push(k-seams-2,k-seams-1,k,k-seams-2,k,k-1);
 }
 const geo=new BufferGeometry();
 geo.setAttribute('position',new Float32BufferAttribute(p,3));
 geo.setAttribute('uv',new Float32BufferAttribute(uv,2));geo.setIndex(index);geo.computeVertexNormals();
 return geo;
}
function collar(v:number,a:number):XYZ{
 const h=Math.cos(a),front=Math.max(0,h);
 const peaks=.114*Math.sin(a)**4;
 const rise=tuned.collarHeight+peaks-h*.13-tuned.collarOpening*front**tuned.collarPower;
 const radius=tuned.neckWidth+v**1.62*(tuned.collarRadius-tuned.neckWidth);
 return [radius*Math.sin(a),MathUtils.lerp(-1.41,rise,v),
   h*(radius*.895+front*.12)-tuned.collarDepth-v*.078];
}
function velvet(v:number,a:number):XYZ{
 const front=Math.cos(a),ridge=Math.sin(a*tuned.cloakSeams+.85*v)+.43*Math.cos(a*21-v*.5);
 const drape=.54+.46*Math.cos(v*.76*Math.PI);
 const r=tuned.cloakWidth*(1-v**7*.69)+ridge*.069*drape;
 return [r*Math.sin(a),-4.15+3.35*v-.23*Math.sin(a)**2*v**2,.65*r*front-.154];
}
const pieces:Record<string,BufferGeometry>={};
function Seam({points,radius,metal=false}:{points:XYZ[];radius:number;metal?:boolean}){
 const id=points.join('|')+'/'+radius;
 const curve=pieces[id]??=new TubeGeometry(new CatmullRomCurve3(points.map(p=>new Vector3(...p))),Math.max(16,points.length*2),radius,6,false);
 return <mesh geometry={curve} dispose={null} material={metal?materials().highlight:materials().bronze}/>;
}
const Coat=memo(function Coat(){
 const m=materials();
 return <FixedParts>
  <mesh geometry={pieces.cloak??=tailoring(velvet,26,112)} material={brocade()} receiveShadow castShadow dispose={null}/>
  <mesh geometry={pieces.collar??=tailoring(collar,16,100)} material={brocade(true)} receiveShadow castShadow dispose={null}/>
  <Seam points={Array.from({length:61},(_,i)=>collar(1,i/30*Math.PI-Math.PI))} radius={tuned.hemDiameter} metal/>
  <Lathe mat={m.leather} position-z={-.135} path={[[.65,-1.25],[.52,-.98],[.41,-.54],[.45,-.29]]}/>
  {[-1,1].map(side=><group key={side} scale-x={side}>
    {[0,.089].map(y=><Seam key={y} radius={.013} metal={!!y}
       points={[[1.195,-1.28-y,.271],[.917,-1.33-y,.55],[.45,-1.63-y,.761],[0,-1.72-y,.829]]}/>)}
    <Ball radius={.06} position={[1.195,-1.28,.271]} mat={m.brass}/>
  </group>)}
  <Disk r={.164} h={.073} position={[0,-1.735,.825]} rotation-x={Math.PI/2} segments={8} mat={m.bronze}/>
  <Ring r={.124} t={.014} mat={m.highlight} position={[0,-1.735,.87]} rotation={[0,0,0]}/>
  <Ball radius={.088} position={[0,-1.735,.882]} mat={m.scarlet}/>
 </FixedParts>;
});
function Finger({i}:{i:number}){
 const m=materials();
 return <group rotation-y={i*.1}>
   <Ball radius={.049} position-z={.049} mat={m.brass}/>
   <Rod from={[0,0,.058]} to={[0,-.068,.237]} width={.048} mat={m.walnut}/>
   <Ball radius={.05} position={[0,-.068,.236]} mat={m.bronze}/>
   <Rod from={[0,-.068,.236]} to={[0,-.132,.397-.047*Math.abs(i)]} width={.041} mat={m.walnut}/>
 </group>;
}
type Gesture={point:number;heading:number;recoil:number};
const Hands=memo(function Hands({side,motion}:{side:number;motion:Gesture}){
 const elbow=useRef<Group>(null),palm=useRef<Group>(null),finger=useRef<Group>(null);
 const m=materials();
 useFrame(()=>{
   if(!elbow.current||!palm.current||!finger.current)return;
   const reach=(motion.heading<0?-1:1)===side?motion.point:0;
   const recoil=motion.recoil*(side<0?1:.23);
   elbow.current.rotation.set(
     -radians(tuned.pointLiftDeg)*reach-radians(tuned.knockRecoilDeg)*recoil,
     Math.min(radians(tuned.pointReachDeg),Math.abs(motion.heading)+.11)*reach,0,'YXZ');
   palm.current.rotation.x=radians(tuned.pointCurlDeg)*reach;
   finger.current.rotation.x=-palm.current.rotation.x;
 });
 // 以肘为枢轴，掌心向下收拢，食指抵消卷腕的旋转并朝向被指认者。
 return <group scale-x={side}>
  <Rod from={[1.04,-1.53,-.3]} to={[1.47,-2.12,.11]} width={.293} mat={brocade()}/>
  <group ref={elbow} position={[1.47,-2.12,.11]}>
   <FixedParts>
    <Rod from={[0,0,0]} to={[-.21,-.227,1.16]} width={.245} mat={brocade()}/>
    <Rod from={[-.16,-.19,.85]} to={[-.25,-.29,1.21]} width={.254} mat={m.leather}/>
    {[-.01,.064,.289].map(u=><Rod key={u} from={[-.17-u*.28,-.2-u*.27,.89+u]}
      to={[-.174-u*.28,-.2-u*.27,.909+u]} width={.26} mat={m.bronze}/>)}
    <Ball radius={.15} position={[-.273,-.29,1.306]} mat={m.bronze}/>
   </FixedParts>
   <group ref={palm} position={[-.31,tuned.handY+2.12,1.49]} rotation={[0,-.17,0,'YXZ']}>
    <FixedParts>
     <Ball radius={.238} scale={[1.06,.43,1.16]} mat={m.leather}/>
     {[-.5,.5,1.5].map(i=><group key={i} position={[i*.11,-.017,.127]}><Finger i={i}/></group>)}
     <Rod from={[-.154,0,-.044]} to={[-.324,-.1,.13]} width={.077} mat={m.walnut}/>
     <Ball radius={.07} position={[-.324,-.1,.13]} mat={m.bronze}/>
    </FixedParts>
    <group ref={finger} position={[-.165,-.017,.127]}><FixedParts><Finger i={-1.5}/></FixedParts></group>
   </group>
  </group>
 </group>;
});

function Hairpin({id,head,angle}:{id:number;angle:number;head:{current:Group|null}}){
 const tassel=useRef<Group>(null);
 const lag=useRef(0),side=Math.abs(angle)<.1?(id%2===0?1:-1):Math.sign(angle);
 const m=materials();
 useFrame(({clock},dt)=>{
  if(!tassel.current||!head.current)return;
  const tilt=head.current.rotation;
  lag.current=MathUtils.damp(lag.current,tilt.y,timing.motionDamping*.5,dt);
  const swing=MathUtils.clamp((lag.current-tilt.y)*side,-g.sway*2,g.sway*2);
  tassel.current.rotation.z=Math.sin(clock.elapsedTime*g.tasselSpeed+id)*g.sway-tilt.z*side;
  tassel.current.rotation.x=-tilt.x+swing;
 });
 return <group scale-x={side}>
   <FixedParts>
   <Lathe mat={m.obsidian} position-z={-.27} scale-z={.92}
     path={[[.32,-.94],[.578,-.61],[.717,-.23],[.764,.18],[.705,.648],[.51,.889],[.286,.986],[.001,1.015]]}/>
   <Lathe mat={m.leather} position={[.048,.678,-.563]} scale-z={.97}
     path={[[.33,-.27],[.583,-.04],[.552,.172],[.33,.329],[.013,.37]]}/>
   {[-1,1].map(side=><group key={side} scale-x={side}>
    {[0,.076,.15].map(u=><Seam key={u} radius={.014}
     points={[[.035,.976-u*.12,.032],[.315,.894-u,.091],[.597,.688-u,.043],[.721,.501-u,-.169]]}/>)}
   </group>)}
   <Seam radius={.017} metal points={[[-.748,.638,-.326],[-.29,.77,-.183],[.416,.865,-.108],[.892,.988,.024],[1.103,1.138,.055]]}/>
   <Seam radius={.014} points={[[.189,.805,-.127],[.69,.86,-.055],[.988,1.002,.032]]}/>
   <Ball radius={.07} position={[.892,.988,.024]} mat={m.brass}/>
   </FixedParts>
   <group ref={tassel} position={[.892,.966,.024]}>
    <FixedParts>
    <Rod from={[0,0,0]} to={[0,-.245,0]} width={.01} mat={m.bronze}/>
    <Ball radius={.055} position-y={-.25} mat={m.scarlet}/>
    <Disk r={.051} top={.034} h={.09} position-y={-.338} mat={m.highlight}/>
    {[-2,-1,0,1,2].map(n=><Rod key={n} from={[n*.017,-.382,0]}
       to={[n*.031,-.338-tuned.tasselLength+.014*n,.041]} width={.019} mat={m.scarlet}/>)}
    </FixedParts>
   </group>
 </group>;
}

function drawName(c:Pen,label:string){
 const grad=c.createLinearGradient(0,0,0,132);
 grad.addColorStop(0,ink.antique);grad.addColorStop(.07,ink.iron);grad.addColorStop(.45,ink.shadow);grad.addColorStop(.92,ink.iron);grad.addColorStop(1,ink.antique);
 c.fillStyle=grad;c.fillRect(0,0,720,132);
 const rand=jitter(701);
 for(let i=0;i<275;i++){const x=rand()*730,y=rand()*132;line(c,x,y,x-rand()*150,y+rand(),ink.amber+'17',.8);}
 for(const x of [21,698])ring(c,x,66,8,ink.antique,3.5);
 c.fillStyle=ink.bone;
 c.font='600 72px "Noto Serif SC Variable","Songti SC",serif';c.textAlign='center';c.textBaseline='middle';c.fillText(label,360,64,623);
}
function Nameplate({label,hot,angle,crowd,speech,id}:{label:string;hot:boolean;angle:number;crowd:boolean;speech:()=>number;id:number}){
 const draw=useCallback((pen:Pen)=>drawName(pen,label),[label]);
 const lit=useRef<MeshBasicMaterial>(null),aura=useRef<MeshBasicMaterial>(null);
 const m=materials();
 const w=tuned.plateWidth,h=tuned.plateHeight;
 const portrait=useThree(s=>s.size.width<s.size.height);
 useFrame((_,dt)=>{
    if(!lit.current||!aura.current)return;
    const gain=Math.min(1,(hot?tuned.plateActiveGain:0)+speech()*6);
    lit.current.opacity=MathUtils.damp(lit.current.opacity,gain,timing.motionDamping,dt);
    aura.current.opacity=lit.current.opacity*.58;
 });
 return <group userData={{hit:'name-'+id}} position={[0,portrait?tuned.portraitPlateLift:tuned.plateLift,portrait?tuned.portraitPlateInset:tuned.plateInset]}
   rotation={[portrait?tuned.portraitPlatePitch:tuned.platePitch,-angle*tuned.plateYaw,0,'YXZ']} scale={crowd?tuned.portraitPlateScale:1}>
   <mesh position-z={-.001}><planeGeometry args={[tuned.plateGlowWidth,h*2.2]}/>
    <meshBasicMaterial ref={aura} color={ink.amber} map={m.halo} transparent opacity={0} blending={AdditiveBlending} depthWrite={false}/>
   </mesh>
   <mesh position-z={-.0025}><boxGeometry args={[w+.005,h+.004,.004]}/><meshStandardMaterial color={ink.antique} metalness={.7} roughness={.58}/></mesh>
   <mesh><planeGeometry args={[w,h]}/><meshBasicMaterial toneMapped={false}>
     <PlateInk width={720} height={132} draw={draw}/>
   </meshBasicMaterial></mesh>
   <mesh position={[0,-h/2,.0005]}><planeGeometry args={[w,.0026]}/><meshBasicMaterial ref={lit} transparent depthWrite={false}
     opacity={0} color={ink.amber} blending={AdditiveBlending}/></mesh>
 </group>;
}

export const Avatar=memo(function Avatar({member,angle,contrast,curse,speech,selected,aim,press,crowd,arc,self,count}:{
 member:Member;angle:number;contrast:string;curse:string;selected:boolean;aim:number;press:()=>void;speech:()=>number;
 crowd:boolean;arc:number;self:number;count:number;
}){
 const head=useRef<Group>(null),torso=useRef<Group>(null);
 const motion=useMemo<Gesture>(()=>({point:0,heading:0,recoil:0}),[]);
 const glance=useMemo(()=>({x:0,y:0,smile:0}),[]);
 const smileStart=useRef(-Infinity);
 const look=useRef({x:0,y:0,shake:0,knock:0,point:0,seat:0});
 const id=member.seat;
 const {maxYawDeg,maxPitchDeg,damping}=metrics.avatarIkLimits;
 const bodyAngle=-angle*tuned.bodyAngleFactor;
 useEffect(()=>{
   const track=(msg:Parameters<Parameters<typeof session.socialEvents.add>[0]>[0])=>{
     if(msg.from!==id)return;
     const state=look.current;
     const gesture=msg.data;
     if(gesture.type==='LOOK'){state.x=gesture.x;state.y=gesture.y;}
     if(gesture.type==='KNOCK')state.knock=msg.time;
     if(gesture.type==='SHAKE')state.shake=msg.time;
     if(gesture.type==='POINT'){state.point=msg.time;state.seat=gesture.to;}
   };
   session.socialEvents.add(track);return ()=>{session.socialEvents.delete(track);};
 },[id]);
 useFrame(({clock},delta)=>{
   if(!head.current||!torso.current)return;
   const t=clock.elapsedTime,now=performance.now(),q=look.current;
   const a=1-Math.pow(1-damping,delta*60);
   const beat=session.snapshot().beat;
   if(beat&&beat.time-smileStart.current>g.smileMs&&pleasedBy(beat.event,id))smileStart.current=beat.time;
   glance.smile=smileAt(now-smileStart.current);
   const point=q.point>0&&now-q.point<g.pointMs;
   const x=member.bot?.42*Math.sin(t*g.glanceSpeed+id*4.33):q.x;
   const y=member.bot?.24*Math.cos(t+id)+.21:q.y;
   const shake=q.shake>0?Math.max(0,1-(now-q.shake)/g.shakeMs)*Math.sin((now-q.shake)*.025)*.68:0;
   const knock=q.knock>0?Math.max(0,1-(now-q.knock)/g.knockMs):0;
   // 从自身到被指认者的弦向量转为颈部的局部偏航角。
   const target=point?(q.seat===self?Math.PI:arc*seatAngle(q.seat,self,count)):0;
   const lookAt=Math.atan2(Math.sin(angle-target),1-Math.cos(target-angle))-bodyAngle;
   const phase=(now-q.point)/g.pointMs;
   motion.point=point?MathUtils.smoothstep(phase,0,.21)*(1-MathUtils.smoothstep(phase,.66,1)):0;
   motion.heading=lookAt;
   // 拍桌消息与撞击声同一拍到达，只有触桌后的反弹，指尖永不沉进桌板。
   motion.recoil=knock*knock*Math.abs(Math.sin((1-knock)*Math.PI*1.82));
   const bias=-angle*(tuned.headTurnFactor-tuned.bodyAngleFactor);
   const profile=radians(metrics.avatarIkLimits.maxProfileDeg);
   const yaw=MathUtils.clamp((point?lookAt:bias-x*.48)+shake,
      Math.max(-radians(maxYawDeg),-profile-angle-bodyAngle),
      Math.min(radians(maxYawDeg),profile-angle-bodyAngle));
   const pitch=MathUtils.clamp(radians(tuned.headPitchDeg)+(y*.43+knock*.4)*radians(maxPitchDeg)+glance.smile*radians(metrics.avatarIkLimits.smileNodDeg),-radians(maxPitchDeg),radians(maxPitchDeg));
   head.current.rotation.y=MathUtils.lerp(head.current.rotation.y,yaw,a);
   head.current.rotation.x=MathUtils.lerp(head.current.rotation.x,pitch,a);
   head.current.rotation.z=Math.sin(t*.54+id*8)*.033+glance.smile*(id%2?1:-1)*radians(metrics.avatarIkLimits.smileTiltDeg);
   glance.x=MathUtils.lerp(glance.x,Math.sin(yaw)-x*.27,a);
   glance.y=MathUtils.lerp(glance.y,-y,a);
   torso.current.position.y=Math.sin(t*g.nodSpeed+id)*g.breath-knock*.05;
 });
 return <group rotation-y={angle}>
  <group position={[0,0,-tuned.seatRadius]} onClick={e=>{e.stopPropagation();press();}}>
   <group position-y={tuned.headHeight} rotation-y={bodyAngle} scale={tuned.faceScale*(crowd?tuned.portraitScale:1)}>
    <group scale-y={crowd?1/tuned.portraitScale:1}>
      <Hands side={-1} motion={motion}/><Hands side={1} motion={motion}/>
    </group>
    <group ref={torso}>
      <Coat/>
      <group ref={head} position-z={tuned.maskAdvance} scale={.97} userData={{hit:'mask-'+id}}>
       <Hairpin id={id} head={head} angle={angle}/>
       <Mask id={id} glance={glance}/>
       {curse&&<Label text={curse} width={1.15} position={[0,.65,.665]} active/>}
      </group>
    </group>
   </group>
   <Nameplate id={id} label={member.name.slice(0,6)+' · '+(member.online?contrast:'暂离')}
     angle={angle} hot={selected||aim===id} crowd={crowd} speech={speech}/>
  </group>
 </group>;
});
