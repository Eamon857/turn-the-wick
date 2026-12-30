import {Model} from './models.tsx';
import {memo,useEffect,useMemo,useRef} from 'react';
import {useFrame,useThree} from '@react-three/fiber';
import type {Group,Points,Sprite} from 'three';
import {AdditiveBlending,Color,DoubleSide,MeshBasicMaterial,MeshStandardMaterial,Vector2,Vector3} from 'three';
import {metrics,timing} from '../art.ts';
import {useDesk} from '../desk.ts';
import {feltMark,lampHaze,lampOrigin} from './light.ts';
import {canvas,jitter,ink,ring,line,star} from './pigment.ts';
import {materials,paint,standard} from './materials.ts';
import {Ball,Block,Disk,FixedParts,Lathe,Ring,Rod,Shade} from './primitives.tsx';

function tapestry(){
  const c=canvas(512,960);
  c.fillStyle=ink.shadow;c.fillRect(0,0,512,960);
  c.fillStyle=ink.velvet;c.fillRect(17,15,478,930);
  for(let j=-2;j<17;j++)for(let i=-1;i<9;i++){
    const x=i*68+(j%2)*34,y=j*60;
    c.beginPath();c.ellipse(x,y,22,49,0,0,Math.PI*2);c.strokeStyle=ink.antique+'4d';c.lineWidth=2;c.stroke();
    star(c,x,y,15,4,ink.brass+'5c');
  }
  for(const inset of [28,36,48]){
    c.strokeStyle=ink.antique;c.lineWidth=2;c.strokeRect(inset,inset,512-2*inset,960-2*inset);
  }
  for(let i=0;i<40;i++){
    const a=i*Math.PI/20;
    line(c,256+60*Math.sin(a),297+60*Math.cos(a),256+187*Math.sin(a),297+187*Math.cos(a),ink.amber+'8a',2);
  }
  for(const r of [60,84,168,196])ring(c,256,297,r,ink.brass,2);
  star(c,256,297,137,8,ink.antique);
  star(c,256,297,89,8,ink.amber);
  // 手绣暗纹覆一层竖褶，边缘沉入木柱的背光面。
  for(let x=0;x<512;x++){
    const shadow=.11*(1+Math.cos(x*.087))+.18*(1+Math.sin(x*.045))+.4*Math.pow(Math.abs(x/256-1),6);
    c.fillStyle='rgba(0,0,0,'+Math.min(shadow,.82)+')';c.fillRect(x,0,1,960);
  }
  return paint(c);
}

const flameProfile=[
 new Vector2(0,0),new Vector2(.008,.005),new Vector2(.011,.016),
 new Vector2(.009,.027),new Vector2(.004,.043),new Vector2(0,.054),
];
function Candle({index,offset}:{index:number;offset:number}){
 const {candleHeight,candleDepth,candleHalo,candleWick}=metrics.room;
 const flame=useRef<Group>(null),glow=useRef<Sprite>(null);
 const m=materials();
 useFrame(({clock})=>{
  if(!flame.current||!glow.current)return;
  const phase=clock.elapsedTime*timing.filter.pulseHz*Math.PI*2+index*2.39;
  const flutter=metrics.lighting.candle*(Math.sin(phase)+.42*Math.sin(phase*3.61));
  flame.current.scale.set(1-flutter*.32,1+flutter,1-flutter*.32);
  flame.current.rotation.z=.17*Math.sin(phase*1.6)+flutter*.7;
  glow.current.material.opacity=.58+flutter*.4;
 });
 return <group position={[offset,candleHeight+candleWick,candleDepth]}>
  <group ref={flame}><mesh material={m.flame}><latheGeometry args={[flameProfile,12]}/></mesh></group>
  <sprite ref={glow} position={[0,.018,.015]} scale={candleHalo}>
   <spriteMaterial blending={AdditiveBlending} map={m.halo} color={ink.amber} opacity={.58} transparent depthWrite={false}/>
  </sprite>
 </group>;
}

export function Architecture(){
 const {packet}=useDesk();
 return <Panels seats={packet.members.length}/>;
}

const Panels=memo(function Panels({seats}:{seats:number}){
 const m=materials(),r=metrics.room.radius,h=metrics.room.height;
 const {tapestryCount:num,candleSplay,candleHeight,candleDepth,candleWick}=metrics.room;
 const portrait=useThree(s=>s.size.width<s.size.height);
 const textile=useMemo(tapestry,[]);
 const fabric=useMemo(()=>new MeshBasicMaterial({map:textile,color:new Color(.72,.58,.43).multiplyScalar(portrait?metrics.room.portraitTapestryContrast:1)}),[portrait,textile]);
 const pipe=useMemo(()=>standard(ink.iron,.5,.65),[]);
 useEffect(()=>()=>fabric.dispose(),[fabric]);
 useEffect(()=>()=>{textile.dispose();pipe.dispose();},[textile,pipe]);
 return <group>
   <mesh><cylinderGeometry args={[r*1.07,r*1.07,h,36,1,true]}/><meshBasicMaterial color={ink.shadow} side={DoubleSide}/></mesh>
   <Disk r={r} h={h*.012} position-y={-metrics.tableHeightMeters} mat={m.leather}/>
   {Array.from({length:num},(_,index)=>{
     const a=index*2*Math.PI/num;
     if(Math.cos(a)<-.15)return null;
     const span=Math.sin(Math.PI/num)*r*2;
     // 让烛焰落在两席之间。三人桌侧席更靠中，五人桌正中则是空位。
     const outer=portrait||seats===3?-candleSplay*.28:candleSplay;
     const inner=!portrait&&seats===5?candleSplay*.54:0;
     const splay=index===1?outer:index===num-2?-outer:index===0?inner:index===num-1?-inner:0;
     return <group rotation-y={a} key={index}>
      <group position-z={-r*.948}>
       <mesh position-y={h*.22} material={fabric}><planeGeometry args={[span,h*.72]}/></mesh>
       <FixedParts key={splay}>
       <Block mat={m.leather} size={[span,.72,.08]} position-y={-.19}/>
       {[-1,0,1].map(k=><group position={[k*span/3,-.18,metrics.room.panelInset]} key={k}>
         <Block mat={m.walnut} size={[span*.309,metrics.room.panelHeight,.041]}/>
         <Block mat={m.leather} size={[span*.275,metrics.room.panelHeight*.907,.044]}/>
         <Block mat={m.walnut} size={[span*.258,metrics.room.panelHeight*.863,.045]}/>
         <Block mat={m.bronze} size={[span*.129,span*.129,.048]} rotation-z={Math.PI/4}/>
         <Block mat={m.leather} size={[span*.116,span*.116,.049]} rotation-z={Math.PI/4}/>
       </group>)}
       <Block mat={m.walnut} size={[span,.046,.194]} position-y={.165}/>
       <Block mat={m.brass} size={[span,.008,.12]} position-y={.177}/>
       <group position-x={-span/2}>
         <Lathe mat={pipe} path={[[.118,-.6],[.118,.14],[.09,.15],[.11,.197],[.076,.225],[.07,1.34],[.119,1.41]]}/>
         {[.14,.225,.25,.48,1.31].map(y=><Ring key={y} r={y<.21?.119:.076} t={.008} mat={m.brass} position-y={y}/>)}
         <group rotation-y={Math.PI/num}>
          <Rod mat={m.brass} from={[0,candleHeight-.085,.047]} to={[splay,candleHeight-.046,candleDepth]} width={.012}/>
          <group position={[splay,candleHeight,candleDepth]}>
           <Lathe mat={m.brass} path={[[0,-.064],[.021,-.058],[.015,-.028],[.047,-.009],[.052,.006],[.052,.011],[.041,.011],[.036,.004],[0,.004]]}/>
           <Lathe mat={m.page} path={[[.018,.004],[.019,candleWick-.011],[.018,candleWick],[.01,candleWick-.005],[0,candleWick-.007]]}/>
          </group>
         </group>
       </group>
       </FixedParts>
       <group position-x={-span/2} rotation-y={Math.PI/num}><Candle index={index} offset={splay}/></group>
      </group>
     </group>;
   })}
 </group>;
});

export function LightWell(){
 const {v}=useDesk();
 const l=metrics.lighting;
 const authorized=v.treasurePiles.some(p=>p.cards.some(c=>c.visibility==='HINT'));
 return <>
  <mesh position={[l.key[0]!*.43,l.veilHeight*.5,l.key[2]!*.43]} material={lampHaze()}>
   <cylinderGeometry args={[l.veilRadius*.16,l.veilRadius,l.veilHeight,64,1,true]}/>
  </mesh>
  {authorized&&<mesh position-y={metrics.table.runeHeight} rotation-x={-Math.PI/2} material={feltMark()}>
   <planeGeometry args={[metrics.table.feltRadius*2,metrics.table.feltRadius*2]}/>
  </mesh>}
 </>;
}

function marquetry(){
  const c=canvas(256);
  c.fillStyle=ink.wood;c.fillRect(0,0,256,256);
  for(let k=0;k<4;k++)for(let j=0;j<4;j++){
    const x=k*64+32,y=j*64+32;
    star(c,x,y,31,8,ink.antique);star(c,x,y,24,8,ink.wood);ring(c,x,y,12,ink.brass,2);
  }
  return paint(c);
}
export const TableWood=memo(function TableWood(){
 const m=materials(),r=metrics.tableRadiusMeters,fr=metrics.table.feltRadius,t=metrics.table.trimWidth;
 const border=useMemo(()=>new MeshStandardMaterial({map:marquetry()}),[]);
 useEffect(()=>()=>{border.map?.dispose();border.dispose();},[border]);
 return <group>
   <Model name="table" bounds={[r*2,metrics.table.bodyDepth,r*2]} anchor={1}>
   <Lathe mat={m.walnut} path={[[0,-.2],[r*.52,-.2],[r*.56,-.13],[r*.94,-.11],[r,-.076],[r,-.018],[r*.988,.004],[r*.964,.009],[fr,.009],[fr*.99,0],[0,0]]}/>
   <mesh rotation-x={-Math.PI/2} position-y={.01} receiveShadow>
     <ringGeometry args={[fr+.006,r*.96,144]}/>
     <meshStandardMaterial map={m.walnut.map} normalMap={m.walnut.normalMap} roughness={.61}/>
   </mesh>
   <FixedParts>
    {[-.1,-.064,-.028].map(y=><Ring key={y} r={r*.998} mat={m.bronze} t={t*1.4} position-y={y} segments={144}/>)}
    {[fr,fr+.012,r*.95,r*.974].map((x,i)=><Ring key={x} r={x} mat={i%2?m.bronze:m.brass} t={i%2?t*.5:t} position-y={.012} segments={144}/>)}
    {Array.from({length:48},(_,i)=><group key={i} rotation-y={i*Math.PI/24}>
     <group position={[0,.011,r*.922]}>
       {i%4===0?<mesh rotation={[-Math.PI/2,0,Math.PI/4]} material={border}>
        <planeGeometry args={[.041,.041]}/>
       </mesh>:<Disk r={.0045} h={.0022} mat={m.brass} segments={8} castShadow={false}/>}
     </group>
    </group>)}
   </FixedParts>
   </Model>
   <Disk mat={m.felt} r={fr} h={t*.7} segments={128} position-y={-t*.23} castShadow={false}/>
 </group>;
});

// 两股细烟沿不同的弧线升起。共用一张软边纹理，透明粒子不写深度。
function Incense({sign}:{sign:number}){
 const l=metrics.lighting;
 const root=useRef<Group>(null);
 const points=useMemo(()=>{
   const rng=jitter(sign>0?143:724);
   return Array.from({length:l.smokeMotes},(_,i)=>({
     offset:i/l.smokeMotes,phase:rng()*.37,size:.72+rng()*.41,
   }));
 },[sign]);
 useFrame(({clock})=>{
   const t=clock.elapsedTime;
   root.current?.children.forEach((child,i)=>{
     const dot=child as Sprite;
     const r=points[i]!;
     const u=(t/timing.filter.incensePeriod+r.offset)%1;
     const curl=Math.sin(u*11-t*.55+r.phase)*.49+Math.cos(u*7+sign+t*.37)*.39;
     const w=l.incenseWidth*(.22+u*1.66)*r.size;
     dot.position.set(sign*curl*l.smokeDrift*u,u*l.incenseHeight,.054*u*Math.sin(t*.46+u*4));
     dot.scale.set(w,w*2.54,1);
     dot.material.opacity=l.smokeAlpha*Math.sin(Math.PI*u)**.64*(1-u*.52);
     dot.material.rotation=.43*Math.sin(u*11-t*.39);
   });
 });
 const m=materials();
 const r=l.incenseWidth;
 return <group position={[sign*l.incenseX,0,l.incenseZ]}>
   <Shade x={0} z={0} w={r*1.83}/>
   <group position-y={r*l.incenseRod} ref={root}>{points.map((_,i)=><sprite key={i}>
     <spriteMaterial transparent color={ink.blue} map={materials().halo} depthWrite={false} blending={AdditiveBlending}/>
   </sprite>)}</group>
   <group scale={r}>
     <Lathe path={[[.04,.02],[.42,.02],[.42,.09],[.27,.15],[.26,.19],[.45,.23],[.57,.36],[.57,.47],[.47,.56],[.49,.62],[.41,.62],[.4,.5],[.06,.41]]} mat={m.obsidian}/>
     <Ring r={.415} t={.033} mat={m.bronze} position-y={.068}/>
     <Ring r={.565} t={.022} mat={m.bronze} position-y={.381}/>
     <Ring r={l.incenseBowlRim} t={.048} mat={m.brass} position-y={.605}/>
     <Disk r={.416} h={.04} mat={m.soot} position-y={.51}/>
     <Disk r={.031} h={l.incenseRod-.49} position-y={(l.incenseRod+.49)*.5} mat={m.scarlet}/>
     <Ball radius={.05} position-y={l.incenseRod} mat={m.flame}/>
   </group>
 </group>;
}

function Motes(){
 const l=metrics.lighting;
 const dots=useRef<Points>(null);
 const pos=useMemo(()=>{
   const rand=jitter(865),points:number[]=[];
   for(let i=0;i<l.wickDustCount;i++){
     const u=rand()*Math.PI*2,r=(.17+rand()*.83)*l.wickDustRadius;
     points.push(r*Math.cos(u),rand()*l.wickDustHeight,r*Math.sin(u));
   }
   return new Float32Array(points);
 },[]);
 useFrame(({clock},dt)=>{
   if(!dots.current)return;
   dots.current.rotation.y+=dt*timing.filter.amberDriftSpeed;
   dots.current.position.set(lampOrigin.value.x,.035+.026*Math.sin(clock.elapsedTime*.67),lampOrigin.value.z);
 });
 return <points ref={dots} frustumCulled={false}>
   <bufferGeometry><bufferAttribute attach="attributes-position" args={[pos,3]}/></bufferGeometry>
   <pointsMaterial size={l.dustSize} color={ink.amber} opacity={.66} transparent blending={AdditiveBlending} depthWrite={false}/>
 </points>;
}
export function Dust({high}:{high:boolean}){
 const ref=useRef<Points>(null);
 const count=high?metrics.lighting.dust:Math.round(metrics.lighting.dust/3);
 const data=useMemo(()=>{
   const rand=jitter(399),points:number[]=[];
   for(let i=0;i<count;i++)points.push((rand()-.5)*2.8,rand()*1.3,(rand()-.75)*2.3);
   return new Float32Array(points);
 },[count]);
 useFrame((s,dt)=>{if(ref.current){ref.current.rotation.y+=dt*.025;ref.current.position.y=Math.sin(s.clock.elapsedTime*.51)*.04;}});
 return <><Incense sign={1}/><Incense sign={-1}/><Motes/><points ref={ref} frustumCulled={false}>
  <bufferGeometry><bufferAttribute attach="attributes-position" args={[data,3]}/></bufferGeometry>
  <pointsMaterial size={.0048} color={ink.amber} transparent opacity={.65} blending={AdditiveBlending} depthWrite={false}/>
 </points></>;
}

export function Flash({stamp}:{stamp:number}){
 const ref=useRef<Group>(null);
 const parts=useMemo(()=>{
   const rng=jitter(9471);
   return Array.from({length:24},()=>new Vector3(rng()-.5,rng()*.7,rng()-.5));
 },[]);
 useFrame(()=>{
   const t=(performance.now()-stamp)*.001;
   const root=ref.current;
   if(!root)return;
   root.visible=stamp>0&&t<.65;
   if(root.visible)root.children.forEach((piece,i)=>{
     const v=parts[i]!;
     piece.position.set(v.x*t,v.y*t-.94*t*t,v.z*t);
     piece.scale.setScalar(Math.max(.001,.012*(1-t/.66)));
   });
 });
 return <group ref={ref} position={[0,.05,.24]}>
   {parts.map((_,i)=><sprite key={i}><spriteMaterial map={materials().halo} depthWrite={false} color={ink.amber} transparent/></sprite>)}
 </group>;
}
