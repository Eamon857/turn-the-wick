import {Model} from './models.tsx';
import {useRef,useState} from 'react';
import {useFrame,useThree} from '@react-three/fiber';
import type {Group} from 'three';
import {MathUtils} from 'three';
import {useDesk} from '../desk.ts';
import {actionLabel,type Act,powerHint,cutReady} from '../controls.ts';
import {metrics,timing} from '../art.ts';
import {foley} from '../audio/foley.ts';
import {session} from '../session.ts';
import {Ball,Block,Disk,Label,Lathe,Ring,Rod,Shade} from './primitives.tsx';
import {materials} from './materials.ts';
import {useGrip} from './grip.ts';

const {actions:a,lever:l}=metrics;

type Button={text:string;hit:string;run:()=>void;hint?:string;active?:boolean};
type Row={keys:Button[];z:number};
export function Key({x,z,width,button}:{x:number;z:number;width:number;button:Button}){
 const m=materials(),root=useRef<Group>(null);
 const [hot,hover]=useState(false);
 const {preview}=useDesk();
 const r=a.baseHeight;
 useFrame((_,dt)=>{
   if(root.current)root.current.position.y=MathUtils.damp(root.current.position.y,(hot?a.hintLift:0)+r*1.8,timing.motionDamping,dt);
 });
 return <group position={[x,0,z]}>
  <Shade x={0} z={0} w={width*1.64} d={a.depth*2.19}/>
  <group ref={root} position-y={r*1.8} rotation-x={a.angle}
    onPointerOver={e=>{e.stopPropagation();hover(true);if(button.hint)preview({title:button.text,hint:button.hint});}}
    onPointerOut={()=>{hover(false);if(button.hint)preview(null);}}
    onClick={e=>{e.stopPropagation();foley.play('seal');button.run();}}>
   <Block mat={m.walnut} size={[width,a.depth,r]}/>
   <Block mat={m.brass} size={[width*1.023,width*.288,r*.54]} position-z={r*.39}/>
   <Label width={width} text={button.text} active={hot||!!button.active} position-z={r*.75} userData={{hit:button.hit}}/>
  </group>
 </group>;
}
function KeyboardRow({keys,z}:Row){
 const spread=Math.min(a.space,metrics.lots.width/(keys.length+1));
 return <group>{keys.map((button,i)=><Key key={button.hit} x={(i-(keys.length-1)/2)*spread} z={z}
  width={Math.min(a.width,spread*.93)} button={button}/>)}</group>;
}
export function Choices(){
 const {v,selected,send,packet,bid,stealth,hide,partitions,touchBoard}=useDesk();
 const phone=useThree(s=>s.size.width<=s.size.height)&&!packet.practice;
 const options=v.options;
 const keys:Button[]=[],above:Button[]=[],upper:Button[]=[];
 function add(act:Act,text=actionLabel(act,v),hit:string=act.type,active=true,to=keys,hint=''){
   to.push({text,hit,active,run:()=>send(act),hint});
 }
 for(const option of options){
  switch(option.type){
   case 'CUT_PILES':if(cutReady(v,partitions))add(option,'确认分堆','cut');break;
   case 'AWARD_PILE':{
    const n=option.recipientSeat;
    add(option,actionLabel(option,v,packet.members),'award-'+n,true,keys,'把这堆给 '+packet.members.find(m=>m.seat===n)?.name);
    break;
   }
   case 'SEALED_BID':if(option.gold===bid)add(option,'出价 '+bid+' 金币','bid');break;
   case 'BRIBE':
    if(option.offer.status==='WITHDRAW')add(option,'撤回','withdraw',false);
    if(option.offer.status==='LOCK')add(option,'确认报价','lock');
    break;
   case 'POWER':add(option,'技能 · '+v.self.role,'power',false,above,powerHint(v));break;
   case 'FOLLOW':add(option,'花1金跟风 · '+option.target+'席','follow-'+option.target,false,upper,'复制对方卖牌得到的纹章');break;
   case 'PASS_BUILD':add(option,'跳过（留牌）','save',false,above,'不出牌，获得1点护盾');break;
   case 'PASS_INTERRUPT':add(option,'跳过反制','pass');break;
   case 'PACT':add(option,actionLabel(option,v),'pact-'+option.decision,option.decision==='GIVE');break;
   case 'STAY':add(option,'继续留桌','stay');break;
  }
 }
 // 选牌时留出中央星盘，三种用途直接落在各自的实体目标上。
 if(v.phase==='BUILD'&&options.some(o=>o.type==='USE_CARD'&&o.cardId===selected))return null;
 const hidden=options.find(a=>a.type==='MOVE'&&a.hidden);
 const alternate=options.some(a=>a.type==='MOVE'&&!a.hidden);
 if(!touchBoard&&hidden&&alternate)keys.push({text:stealth?'隐身中':'隐身移动',hit:'stealth',run:()=>hide(!stealth),active:stealth});
 if(v.phase==='REACT'){
   options.forEach((option,i)=>{if(option.type==='INTERRUPT')add(option,actionLabel(option,v),'interrupt-'+i,true,above);});
 }
 return <>
   <group position-x={v.phase==='BOARD'?metrics.board.moveSwitchX:0}>
     <KeyboardRow z={v.phase==='BOARD'?metrics.board.moveSwitchZ:a.z} keys={phone?keys.filter(k=>k.hit==='stealth'||k.hit==='bid'):keys}/>
   </group>
   <KeyboardRow z={a.rowZ} keys={phone?[]:above}/>
   <KeyboardRow z={a.tabZ} keys={upper}/>
 </>;
}

export function ExitLever(){
 const {v,send,preview}=useDesk();
 const m=materials(),arm=useRef<Group>(null);
 const a=v.options.find(o=>o.type==='PULL_LEVER');
 const spent=v.self.retirement.status==='RETIRED';
 const grip=useRef(0),teeth=useRef(0);
 const travel=Math.min(l.holdTravelPx,innerHeight*.073);
 const down=useGrip({
   start(){if(a){grip.current=.05;teeth.current=0;foley.play('chip');}},
   move(t){
    if(!a)return;
    grip.current=MathUtils.clamp(t.dy/travel,0,1);
    if(Math.floor(grip.current*4)>teeth.current){foley.play('chip',-4);teeth.current++;}
   },
   drop(t){
    if(a&&t.dy>=travel&&t.held>=timing.gesture.leverHoldMs){send(a);foley.play('lever');}
    else if(a)session.notify('按稳拉杆，向下拉到底');
    else if(!spent)session.notify('第四轮起可撤离');
    grip.current=0;
   },
   cancel(){grip.current=0;},
 });
 useFrame((_,dt)=>{
  if(arm.current)arm.current.rotation.x=MathUtils.damp(arm.current.rotation.x,-.31+(spent?1:grip.current)*(l.travel/l.length+.38),timing.motionDamping*2,dt);
 });
 const w=l.socketWidth,h=l.handle,length=l.length;
 return <group position={[l.x,0,l.z]} rotation-y={l.tilt} onPointerDown={down} onClick={e=>e.stopPropagation()}
    onPointerOver={e=>{e.stopPropagation();preview({title:'撤离杆',hint:a?'按住，下拉到底撤离':spent?'已离桌':'第四轮起可拉下'});}}
    onPointerOut={()=>preview(null)}>
   <Shade x={0} z={l.travel*.26} w={w*1.86} d={w*2.94}/>
   <Block mat={m.walnut} size={[w,h*1.72,l.travel*1.39]} position={[0,h*.89,l.travel*.26]}/>
   <Block mat={m.bronze} size={[w*.89,h*.39,l.travel*1.31]} position={[0,h*1.77,l.travel*.26]}/>
   <Block mat={m.obsidian} size={[w*.338,h*.24,l.travel]} position={[0,h*1.92,l.travel*.37]}/>
   {[-1,1].map(d=><group key={d} position-x={w*d*.35}>
     <Disk r={h*.982} h={h*.637} rotation-z={Math.PI/2} position-y={h*1.923} mat={m.brass}/>
     {[0,1,2,3,4].map(i=><Block key={i} mat={m.highlight} size={[w*.157,h*.1,h*.12]} position={[0,h*1.98,h*(i*.682+1.43)]}/>)}
   </group>)}
   <group ref={arm} position-y={h*1.98}>
     <Lathe mat={m.brass} path={[[h*.54,0],[h*.43,length*.24],[h*.32,length*.74],[h*.58,length*.81],[h*.42,length]]}/>
     <Rod from={[-w*.51,length,0]} to={[w*.51,length,0]} width={h*.41} mat={m.bronze}/>
     <group position-y={length} userData={{hit:'lever'}}>
       <Model name="lever" bounds={[w*.86,h*2,h*2]}>
         <Disk r={h} h={w*.86} rotation-z={Math.PI/2} mat={m.scarlet}/>
       </Model>
     </group>
     {[-1,1].map(d=><group key={d} position={[d*w*.437,length,0]}>
       <Ring r={h} t={h*.18} mat={m.brass} rotation={[0,Math.PI/2,0]}/>
       <Ball radius={h*.59} mat={m.brass}/>
     </group>)}
   </group>
   {a&&<Label plain width={w*1.53} font={81} position={[0,h*2.65,l.travel*.65]} text="撤离" active rotation-x={-.55}/>}
 </group>;
}
