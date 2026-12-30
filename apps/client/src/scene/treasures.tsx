import {Orbit} from './orbit.tsx';
import {useFrame,useThree} from '@react-three/fiber';
import {useRef,useState} from 'react';
import {MathUtils,type Group} from 'three';
import type {CardDefinition} from '@codex-table/protocol/client';
import {metrics,radians,timing} from '../art.ts';
import {useDesk,type GroupCard,type View} from '../desk.ts';
import {faceFor,type Intent} from '../controls.ts';
import {Paper, Sheet} from './paper.tsx';
import {Block,Disk,Label,Shade} from './primitives.tsx';
import {materials} from './materials.ts';
import {type Touch} from './grip.ts';
import {session} from '../session.ts';

const {lots:l,hand:h,slots:s,cardDimensionsMeters:card}=metrics;
const numerals=['壹','贰','叁','肆','伍','陆','柒'];
const center=(i:number,n:number)=>i-(n-1)*.5;
function place(i:number,n:number){
 const step=Math.min(l.width/Math.max(1,n-1),l.spread),delta=center(i,n);
 return {x:delta*step,z:l.z-l.arcDepth*(2*delta/Math.max(1,n-1))**2,step};
}
export function Lots(){
 const {v,partitions,move,send,preview,selected,choose}=useDesk();
 const phone=useThree(s=>s.size.width<s.size.height);
 if(!['SPLIT','CLAIM','CONFLICT','REMAINDER'].includes(v.phase))return null;
 const dividing=!!partitions.length;
 const source=dividing&&selected.startsWith('lot:')?selected.split(':').slice(1).map(Number):null;
 const shift=(i:number)=>{
   if(!source)return false;
   move(source[0]!,source[1]!,i);
   choose('');
   preview(null);
   return true;
 };
 const lots=dividing?partitions:v.treasurePiles.map(p=>p.cards.map((_,index)=>({pileId:p.pileId,index})));
 const piles=new Map(v.treasurePiles.map(p=>[p.pileId,p]));
 const originals=(id:string,index:number)=>piles.get(id)!.cards[index]!;
 return <group>
   {lots.map((group,i)=>{
     const n=group.length,pile=v.treasurePiles[i]!;
     const {x,z,step}=place(i,lots.length);
     const pick=v.options.find(a=>(a.type==='SELECT_PILE'||a.type==='TAKE_PILE')&&a.pileId===pile.pileId);
     const bright=pile.pileId===v.contestedPile||pile.pileId===v.myChoice;
     const gilded=group.reduce((sum,b)=>sum+(b.index===0?piles.get(b.pileId)!.bonusGold:0),0);
     const bonus=gilded?' +'+gilded+' 金':'';
     const subtitle=numerals[i]!+' · '+n+' 张'+bonus;
     const dx=Math.min(l.offset,(step*.95-l.scale*card.width)/Math.max(1,n-1));
     const dz=Math.min(l.stagger,l.maxDepth/Math.max(1,n-1));
     const placement=z+l.captionZ+Math.min(.025,Math.max(0,n-2)*dz*.34);
     const compensation=pile.consolationEffect;
     const help=compensation.type==='INTEL'?'查看暗箱标签，加1金币和1护盾':compensation.type==='FUEL'?'加1灯油和1金币':compensation.amount+'金币';
     return <group key={i}>
       <Shade x={x} z={z} w={(card.width*l.scale+dx*(n-1))*metrics.table.contactWidth} d={card.height*1.51+dz*(n-1)}/>
       {group.map(({pileId,index},j)=>{
        const ref='lot:'+i+':'+j;
        const source=originals(pileId,index);
        const face=source.visibility==='PUBLIC'?v.faces.find(f=>f.id===source.card.definitionId):undefined;
        return <Paper key={pileId+'/'+index} hit={'lot-'+i+'-'+j}
          position={[x+dx*center(j,n),l.clearance+j*card.thickness*l.scale*1.36,z+dz*center(j,n)]}
          size={l.scale} yaw={-center(j,n)*.046} hint={source} face={face}
          active={dividing&&selected===ref}
          drag={dividing} onDrop={t=>{choose('');if(t.z<metrics.actions.z)move(i,j,MathUtils.clamp(Math.round(t.x/step+(lots.length-1)/2),0,lots.length-1));}}
          onTap={()=>{
            if(pick){send(pick);return;}
            if(dividing&&shift(i))return;
            if(dividing)choose(ref);
            inspect(face,source,preview);
          }}/> ;
       })}
       <Label plain font={78} text={phone?numerals[i]+'·'+n+(gilded?' +'+gilded:''):subtitle}
          {...phone?{font:l.phoneCaptionFont,ratio:l.phoneCaptionRatio}:{}}
          width={phone?Math.min(l.phoneCaptionWidth,step*.94):l.captionWidth} rotation-x={phone?l.phonePitch:-.95} position={[x,l.clearance*2,placement]}
          active={bright||!!pick} userData={{hit:'pile-'+i}}
          onPointerOver={e=>{e.stopPropagation();if(!dividing)preview({title:subtitle,hint:'落选补偿 · '+help});}}
          onPointerOut={()=>preview(null)}
          onClick={e=>{e.stopPropagation();if(pick)send(pick);else shift(i);}}/>
     </group>;
   })}
 </group>;
}

function inspect(face:CardDefinition|undefined,source:GroupCard,preview:ReturnType<typeof useDesk>['preview']){
 if(face)preview({title:face.name,face});
 else if(source.visibility==='HINT')preview({title:'暗牌标记',hint:source.tags.join(' · ')+(source.corruptionMark?'　有暗蚀':'　无暗蚀')});
 else preview({title:'暗牌',hint:'掌灯人可以点蓝灯看标记'});
}
export function cardUses(v:View,id:string){
 const uses=v.options.filter((a):a is Intent<'USE_CARD'>=>a.type==='USE_CARD'&&a.cardId===id);
 return {
   forGold:uses.find(a=>a.use.mode==='LOOT'),
   third:uses.find(a=>a.use.mode==='CRISIS_OR_INTERRUPT'),
   install:(n:number)=>uses.find(a=>a.use.mode==='RELIC'&&a.use.slotIndex===n),
 };
}
export const slotX=(i:number)=>s.x+s.gap*(i-1);
export function Hand(){
 const {v,send,selected,choose,preview,state}=useDesk();
 const [hover,setHover]=useState(-1);
 const [reserveHot,setReserveHot]=useState(false);
 const {third}=cardUses(v,selected);
 const reserve=third?.use.mode==='CRISIS_OR_INTERRUPT'&&third.use.destination==='HAND'?third:null;
 const held=useRef('');
 const hand=v.phase==='REACT'?v.self.reserve:v.self.hand;
 const count=useThree(s=>s.size.width<s.size.height?h.phonePageSize:h.pageSize);
 const [page,setPage]=useState({turn:'',number:0});
 const pages=Math.ceil(hand.length/count);
 const turn=[v.gameId,v.round,v.phase].join('-');
 const current=Math.min(Math.max(0,pages-1),page.turn===turn?page.number:0);
 const cards=hand.slice(current*count,(current+1)*count);
 const total=cards.length;
 const phone=count===h.phonePageSize;
 const scale=phone?total>4?h.phoneCondensed:h.phoneScale:total>4?h.condensed:h.scale;
 function changePage(d:number){
   choose('');preview(null);setHover(-1);
   setPage({turn,number:(pages+current+d)%pages});
 }
 const gap=Math.min(phone?h.phoneGap:h.spread,(phone?h.phoneWidth:h.width)/Math.max(1,total-1));
 const combo=state.beat?.event.type==='APPLY_TAG_COMBO'&&state.beat.event.seat===v.self.seat?state.beat.time:0;
 function drop(t:Touch,id:string){
   const acts=cardUses(v,id);
   const slot=Math.round((t.x-s.x)/s.gap)+1;
   const isReserve=acts.third?.use.mode==='CRISIS_OR_INTERRUPT'&&acts.third.use.destination==='HAND';
   const onReserve=isReserve&&Math.hypot(t.x-h.reserveTargetX,t.z-h.reserveTargetZ)<metrics.actions.labelSize*.56;
   const action=onReserve?acts.third:t.x>0&&t.z<0?acts.third:
     t.x>s.x-1.85*s.gap&&t.z>metrics.actions.z*.91?acts.install(MathUtils.clamp(slot,0,2)):
     t.x<-.24&&t.z>0?acts.forGold:
     t.z<metrics.actions.z&&(Math.abs(t.x)<.24||t.z>0)?
       (t.x<0?acts.forGold:acts.third):undefined;
   if(action)send(action);
   else if(t.z<.4)session.notify('把牌拖到金盘、空木槽或暗箱，也可以直接点它们');
 }
 return <>
  {cards.map((piece,i)=>{
    const n=center(i,total),fraction=2*n/Math.max(total,3);
    const face=piece==='REDACTED'?undefined:faceFor(v,piece.cardId);
    const id=piece==='REDACTED'?'':piece.cardId;
    const focus=!!id&&selected===id;
    const usable=v.options.some(a=>a.type==='USE_CARD'&&a.cardId===id);
    const interrupt=v.options.find(a=>a.type==='INTERRUPT'&&a.cardId===id);
    const apart=hover>=0&&hover!==i?Math.sign(i-hover)*h.spread*.235:0;
    const x=n*gap+apart;
    const z=(phone?h.phoneZ:h.z)+h.stackDelta*fraction**2;
    const y=h.elevation+i*card.thickness*h.scale+.008*(1-fraction**2);
    return <group key={id||'curse'}>
      <Shade x={n*gap} z={z} w={card.width*h.scale*1.78} d={card.height*h.scale*1.41}/>
      <Paper face={face} hit={'hand-'+(current*count+i)} size={scale} position={[x,y,z]} pitch={h.pitch}
       yaw={-fraction*radians(h.fanDegrees)*.5} active={focus} pulse={combo}
       describe={face?{title:face.name,face}:{title:'被诅咒的牌',hint:'只有对手能看，下次开箱后你就能用。'}}
       onEnter={hot=>setHover(hot?i:-1)} drag={usable}
       start={()=>{held.current=selected;choose(id);}} onDrop={t=>drop(t,id)}
       onTap={()=>{
         if(interrupt)send(interrupt);
         else if(face){
           const cancel=usable?held.current===id:focus;
           choose(cancel?'':id);preview(cancel?null:{face,title:face.name});
         }
       }}/>
    </group>;
  })}
  {pages>1&&[-1,1].map(d=><Label key={d} text={d<0?'上 叠':current+1+' / '+pages+' ›'}
   userData={{hit:d<0?'earlier':'later'}} position={[h.thumbX*d,h.thumbY,h.thumbZ]} width={h.thumbWidth}
   rotation-x={-.61} active={d>0}
   onClick={e=>{e.stopPropagation();changePage(d);}}/>)}
  {reserve&&!phone?<group position={[h.reserveTargetX,0,h.reserveTargetZ]}
      onPointerOver={e=>{e.stopPropagation();setReserveHot(true);preview({title:'留作反制',effect:'secret'});}}
      onPointerOut={()=>{setReserveHot(false);preview(null);}}
      onClick={e=>{e.stopPropagation();send(reserve);}}>
    <Shade x={0} z={0} w={card.width*2.34} d={card.height*1.92}/>
    <Orbit radius={card.width} hot={reserveHot}/>
    <SlotMark hot={reserveHot}>
     <group rotation-y={-.28} position-y={card.thickness*2}><Sheet/></group>
     <Label plain userData={{hit:'third'}} text="留作反制" width={metrics.actions.labelSize} font={76} position={[0,h.reserveLift,card.height*.46]}
       rotation-x={-.62} active/>
    </SlotMark>
  </group>:v.phase!=='REACT'&&v.self.reserve.length>0&&<group position={[h.reserveX,.014,h.reserveZ]} rotation-y={-.42}>
   <Sheet/>
   <Label text={'反制牌 '+v.self.reserve.length} plain position={[0,.014,0]} rotation-x={-1} width={card.width}/>
  </group>}
 </>;
}

function SlotMark({hot,children}:{hot:boolean;children:React.ReactNode}){
 const root=useRef<Group>(null);
 useFrame((_,dt)=>{
   if(root.current)root.current.position.y=MathUtils.damp(root.current.position.y,hot?metrics.actions.tokenLift:0,timing.motionDamping,dt);
 });
 return <group ref={root}>{children}</group>;
}

export function Slots(){
 const {v,send,preview,selected,state}=useDesk();
 const {install}=cardUses(v,selected);
 const [over,hover]=useState(-1);
 const first=v.self.relicSlots.findIndex(slot=>!slot);
 const caption=!!install(first)&&first>=0;
 const m=materials();
 const moving=state.beat?.event;
 return <group position={[s.x,s.boardH/2,s.z]} rotation-y={s.tilt}>
    <Shade x={0} z={0} y={-s.boardH*.36} w={s.boardW*1.45} d={s.boardD*1.54}/>
    {caption&&<Label plain active text="装技能" width={metrics.actions.labelSize} font={80} position={[0,metrics.actions.labelHt,s.boardD*.63]}
       rotation-x={-.65} onClick={e=>{e.stopPropagation();const a=install(first);if(a)send(a);}}/>}
    <Block size={[s.boardW,s.boardH,s.boardD]} mat={m.walnut}/>
    {[-1,1].map(n=><group position-z={s.boardD*.473*n} key={n}>
     <Block size={[s.boardW,s.boardH*.35,s.boardD*.04]} mat={m.bronze} position-y={s.boardH*.46}/>
     {[-1,1].map(k=><Disk key={k} r={s.boardH*.183} h={s.boardH*.18} position={[s.boardW*.47*k,s.boardH*.61,0]} mat={m.brass}/>)}
    </group>)}
    {v.self.relicSlots.map((item,i)=>{
     const face=item?v.faces.find(f=>f.id===item.card.definitionId):undefined;
     const target=install(i);
     const active=moving?.type==='SPEND_CHARGE'&&moving.seat===v.self.seat&&moving.slotIndex===i;
     return <group key={i} position={[slotX(i)-s.x,s.boardH*.54,0]} userData={{hit:'slot-'+i}}
        onPointerOver={e=>{e.stopPropagation();hover(i);preview(face?{title:face.name,face}:target?{title:'装技能',effect:'skill'}:{title:'木槽 '+numerals[i]!,hint:'装好技能，满足条件就会自动触发'});}}
        onPointerOut={()=>{hover(-1);preview(null);}}
        onClick={e=>{e.stopPropagation();if(target)send(target);}}>
       <SlotMark hot={!!target&&over===i}>
       <Block size={[s.gap*.901,card.thickness,card.height*s.scale*1.11]} mat={m.leather}/>
       {target&&<Orbit radius={s.gap*.398} hot={over===i} y={card.thickness*1.54} depth={1.21}/>} 
       {face?<group scale={s.scale*(active?1.125:1)} position-y={card.thickness*2}><Sheet face={face}/></group>:
         <Label plain font={103} text={numerals[i]!} active={!!target} width={s.gap*.8} position-y={card.thickness*1.78} rotation-x={-Math.PI/2}/>}
       </SlotMark>
       {Array.from({length:item?.charges??0},(_,j)=>
        <Disk key={j} r={s.gap*.056} h={card.thickness*2} mat={m.brass} position={[(1-j)*s.gap*.193,card.thickness,s.boardD*.389]}/>)}
     </group>;
    })}
 </group>;
}
