import {Model} from './models.tsx';
import {memo,useEffect,useRef,useState,useMemo} from 'react';
import {useFrame} from '@react-three/fiber';
import type {Group} from 'three';
import {MathUtils} from 'three';
import {Physics,CuboidCollider,CylinderCollider,RigidBody,type RapierRigidBody} from '@react-three/rapier';
import {metrics,timing} from '../art.ts';
import {useDesk} from '../desk.ts';
import {type TableSocial,session} from '../session.ts';
import {foley} from '../audio/foley.ts';
import {Disk,Lathe,Label,Ring,Shade} from './primitives.tsx';
import {Sand} from './sand.tsx';
import {materials} from './materials.ts';
import {useGrip} from './grip.ts';
import {Orbit} from './orbit.tsx';
import {cardUses} from './treasures.tsx';

const {tray:r,physics:p}=metrics;
const R=r.chipRadius,H=r.chipHeight,D=r.dishRadius;
const Token=memo(function Token(){
 const m=materials();
 return <Model name="chip" bounds={[2*R,H*1.16,2*R]}>
   <Disk mat={m.coin} r={R} h={H} segments={28}/>
   <Ring mat={m.bronze} r={R*.78} t={H*.141} position-y={H*.5} segments={26}/>
   <Disk mat={m.bronze} r={R*.389} h={H*1.09} segments={6}/>
   <Disk mat={m.highlight} r={R*.206} h={H*1.16} segments={4}/>
 </Model>;
});
const Chip=memo(function Chip({index}:{index:number}){
 const ref=useRef<RapierRigidBody>(null);
 const angle=(index%r.stacks)*Math.PI*2/r.stacks+.33;
 const base=useMemo(()=>[
   r.x+Math.cos(angle)*r.spread,
   r.base+(Math.floor(index/r.stacks)+.73)*H*r.stackStep,
   r.z+Math.sin(angle)*r.spread,
 ] as [number,number,number],[index,angle]);
 useEffect(()=>{
   function knock(msg:TableSocial){
     if(msg.data.type!=='KNOCK'||!ref.current)return;
     const gain=msg.from===session.snapshot().packet?.seat?1:.57;
     ref.current.applyImpulse({x:p.coinMass*p.knock*Math.sin(angle),y:p.coinMass*gain*p.maxKick*(.5+.48*Math.sin(index)),
       z:p.coinMass*p.knock*Math.cos(angle)},true);
     ref.current.setAngvel({x:Math.sin(angle)*p.tilt,y:Math.sin(index)*p.tilt,z:Math.cos(angle)*p.tilt},true);
   }
   session.socialEvents.add(knock);
   return ()=>{session.socialEvents.delete(knock);};
 },[index,angle]);
 return <RigidBody ref={ref} position={base} colliders={false} ccd linearDamping={1.6} angularDamping={3}>
   <CylinderCollider args={[H*.58,R]} mass={p.coinMass} restitution={p.coinBounce} friction={p.coinFriction}/>
   <Token/>
 </RigidBody>;
});

function Treasury(){
 const {v,selected,bid,bet,send,preview}=useDesk();
 const m=materials(),slider=useRef<Group>(null);
 const [drag,setDrag]=useState(0);
 const [hot,hover]=useState(false);
 const dish=useRef<Group>(null);
 const offered=v.bribes.find(b=>b.seat===v.self.seat)?.gold??0;
 const bribe=v.options.filter(o=>o.type==='BRIBE');
 const sealed=v.options.filter(o=>o.type==='SEALED_BID');
 const trade=bribe.length>0||sealed.length>0;
 const max=Math.max(0,offered,...sealed.map(o=>o.gold),...bribe.map(o=>o.offer.status==='OFFER'?o.offer.gold:0));
 const current=bribe.length?offered:bid;
 const {forGold}=cardUses(v,selected);
 const coins=Math.min(r.maxCoins,Math.ceil(Math.max(0,v.self.gold-current)/r.goldPerChip));
 const down=useGrip({
   move(t){if(trade)setDrag(MathUtils.clamp(Math.ceil(-t.dy/r.pushStepPx),0,max));},
   drop(t){
     if(trade){
       const price=t.dragged?MathUtils.clamp(Math.ceil(-t.dy/r.pushStepPx),0,max):(current+1)%(max+1);
       setDrag(0);
       foley.play('chip');
       const option=bribe.find(o=>o.offer.status==='OFFER'?o.offer.gold===price:o.offer.status==='WITHDRAW'&&price===0);
       if(option)send(option);else if(sealed.length)bet(price);
     }else if(forGold)send(forGold);
   },cancel(){setDrag(0);},
 });
 useFrame((_,dt)=>{
   if(dish.current)dish.current.position.y=MathUtils.damp(dish.current.position.y,hot&&forGold?metrics.actions.tokenLift:0,timing.motionDamping,dt);
   if(!slider.current)return;
   const k=timing.motionDamping;
   const amount=drag||current;
   slider.current.position.z=MathUtils.damp(slider.current.position.z,-r.push*(amount/Math.max(1,max)),k,dt);
   slider.current.position.y=MathUtils.damp(slider.current.position.y,amount?r.base+H:r.base+H*6,k,dt);
   slider.current.rotation.y+=dt*(drag?4:1);
 });
 return <>
   <RigidBody type="fixed" position={[r.x,r.base-H,r.z]} colliders={false}>
     <CylinderCollider args={[H,D]}/>
     {Array.from({length:16},(_,i)=>{
       const a=i*Math.PI/8;
       return <CuboidCollider key={i} args={[D*.21,H*5,H]} position={[Math.sin(a)*D*.89,H,Math.cos(a)*D*.89]} rotation={[0,a,0]}/>;
     })}
   </RigidBody>
   {Array.from({length:coins},(_,i)=><Chip index={i} key={i}/>)}
   <group position={[r.x,0,r.z]}>
    <Shade x={0} z={0} w={D*2.98}/>
    {(forGold||trade)&&<Orbit radius={D} hot={hot}/>}
    <group ref={dish} userData={{hit:'coins-'+coins}}
     onPointerDown={down} onClick={e=>e.stopPropagation()}
     onPointerOver={e=>{e.stopPropagation();hover(true);preview(forGold?{title:'卖掉',effect:'sale'}:
        {title:'金盘',hint:trade?'向上推，最多出'+max+'金币':'每枚金币算1分'});}}
     onPointerOut={()=>{hover(false);preview(null);}}>
     <Lathe mat={m.walnut} path={[[0,0],[D*.96,0],[D,r.base],[D*.99,r.base+H*3],[D*.85,r.base+H*3],[D*.812,r.base],[D*.797,r.base-H*.42],[0,r.base-H*.42]]}/>
     <Ring r={D*.876} t={H*.528} mat={m.brass} position-y={r.base+H*3}/>
     <Ring r={D*.98} t={H*.47} mat={m.bronze} position-y={r.base+H*3}/>
     <Ring r={D*.76} t={H*.145} mat={m.bronze} position-y={r.base}/>
     <Disk r={D*.808} h={H} mat={m.cloth} position-y={r.base-H*.5} userData={{hit:'tray'}}/>
     {trade&&<group ref={slider} position-y={r.base+H*5}>
       {Array.from({length:Math.max(1,drag||current)},(_,i)=><group key={i} position-y={i*H*1.16} userData={i?{}:{hit:'chip'}}><Token/></group>)}
     </group>}
     {(trade||forGold)&&<Label plain font={80} text={trade?'推 '+(drag||current)+' 金币':'卖掉'} width={metrics.actions.labelSize}
       userData={forGold?{hit:'redeem'}:{}} active position={[0,r.captionHeight,r.captionZ]} rotation-order="YXZ" rotation-y={.29} rotation-x={-.53}/>}
    </group>
   </group>
 </>;
}
export default function Mechanics(){
 return <Physics gravity={[0,-p.gravity,0]} timeStep={p.step} colliders={false} allowedLinearError={p.error}>
   <Treasury/><Sand/>
 </Physics>;
}
