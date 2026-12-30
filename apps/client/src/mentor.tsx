import {useLayoutEffect,useRef} from 'react';
import {type Desk,useDesk} from './desk.ts';
import {cutReady,faceFor} from './controls.ts';
import {metrics,timing} from './art.ts';
import {demo,session} from './session.ts';

type Hint={
 n:number;
 title:string;
 message:string;
 action:string;
 target?:string;
 to?:string;
};
const group=(n:number)=>n<4?'分堆':n<6?'出牌':n<8?'抢堆':'撤离';
export const steps=9;
export function lessonHint({v,selected,partitions}:Desk):Hint{
 const o=v.options,round=v.round;
 const paid=v.bribes.find(b=>b.seat===1)?.gold??0;
 const first=o.find(a=>a.type==='USE_CARD');
 if(!o.length){
   const bidding=['SPLIT','CONFLICT','CLAIM','REMAINDER'].includes(v.phase);
   const n=round===1?(bidding?3:5):bidding?6:v.phase==='RETIRE'?8:7;
   return {n,title:bidding?'看看对手怎么选':'轮到对手了',
    message:bidding?'两个人选了同一堆，就要向掌灯人出价。':'每轮每人只能用一张牌，其他牌留到下一轮。',
    action:'等对手行动'};
 }
 if(v.phase==='SPLIT'){
   if(v.lampMode!=='BLUE')return {n:1,title:'多赚分，别暗蚀最高',message:'暗蚀（污点）最高的人直接出局，剩下的人比总分。你当掌灯人能偷看暗牌。',
     action:'点桌上油灯，花1点灯油照出暗牌',target:'lamp'};
   if(!cutReady(v,partitions)){
     const [prefix,from,index]=selected.split(':');
     const picked=prefix==='lot'?Number(from):null;
     const hidden=(p:number,i:number)=>{
       const ref=partitions[p]?.[i];
       return !!ref&&v.treasurePiles.find(x=>x.pileId===ref.pileId)?.cards[ref.index]?.visibility==='HINT';
     };
     // 明牌也能移动，移动后重新定位蓝灯下的暗牌。
     const source=partitions[1]?.findLastIndex((_,i)=>hidden(1,i))??-1;
     // 拨灯动画先变色，下一帧才收到可以移动的暗牌。
     if(source<0)return {n:2,title:'看清蓝光星点',message:'蓝光照出的星点代表暗蚀。',action:'等蓝光扫过暗牌'};
     if(picked!==null&&!hidden(picked,Number(index)))return {n:2,title:'先放回这张明牌',
       message:'背面朝上的才是暗牌，蓝灯照出了它的星点。',
       action:'点原来的堆放回明牌',target:'pile-'+picked};
     const dest=picked===2?1:2;
     return {n:2,title:'把暗蚀牌塞给对手',message:'星点代表暗蚀，卖掉会变黑。趁别人看不见，把它移去别堆当陷阱！',
       action:picked===null?'把圈里的暗牌拖到右堆（或先点它）':'点另一堆的牌签把它放进去',
       target:picked===null?'lot-1-'+source:'pile-'+dest,...(picked===null?{to:'pile-2'}:{})};
   }
   return {n:2,title:'分好了，请对手先抢',message:'对手先挑堆，你最后拿剩下的牌。',action:'点「确认分堆」',target:'cut'};
 }
 if(v.phase==='CONFLICT'&&o.some(a=>a.type==='AWARD_PILE'))return {
   n:3,title:'有人撞堆出价了！',message:'两人抢同一堆会向你贿赂，选给谁就能收谁的金币。',action:'点一份报价，收钱给牌',target:'award-3'};
 if(v.phase==='REMAINDER')return {
   n:3,title:'剩下的归你挑',message:'无人选的那一堆，下轮会额外多放2金币。',action:'点一堆收进手牌',target:'pile-0'};
 if(v.phase==='BUILD'&&first){
   const eligible=first.cardId===selected;
   const card=faceFor(v,first.cardId)!;
   if(round===1)return {n:4,title:'一牌三用：卖掉换钱',message:'手牌能卖钱、装技能或塞暗箱。这张卖掉赚'+card.lootValue+'金，加'+card.taint+'暗蚀。',
    action:eligible?'点左边金盘，把它卖掉换金币':'点手里的「'+card.name+'」',target:eligible?'tray':'hand-0'};
   return {n:7,title:'一牌三用：装进技能槽',message:'装技能立刻送1金，这只怀表还能在终局减2点暗蚀！',
    action:eligible?'点右边任意空木槽装上':'点手里的「'+card.name+'」',target:eligible?'slot-0':'hand-0'};
 }
 if(v.phase==='OPEN')return {n:5,title:'打开暗箱验灾祸',message:'每轮箱里都有灾祸，桌友也能偷偷塞牌坑人。',
   action:'点右上方的暗箱铜扣',target:'chest'};
 if(v.phase==='REACT')return {n:5,title:'打出反制牌甩锅！',message:'灾祸会加1暗蚀，用早留好的「蒙尘星图」转给左边对手！',
   action:'点手边的「蒙尘星图」立刻反制',target:'hand-0'};
 if(v.phase==='CLAIM')return {n:6,title:'换你去秘密抢堆',message:'大家同时秘密选堆，选完再一起揭晓。',
   action:'点左边第一堆抢牌',target:'pile-0'};
 if(v.phase==='CONFLICT')return paid?{n:6,title:'已出价'+paid+'金币',message:'只有抢到才付钱，没抢到还送摸牌补偿。',
   action:'点「确认报价」交给掌灯人',target:'lock'}:{n:6,title:'撞堆了！出价贿赂',message:'推筹码向掌灯人出价，放心，抢到才付钱。',
   action:'向上推金盘里的筹码（轻点也行）',target:'chip',to:'up'};
 return {n:8,title:'见好就收，拉杆撤离',message:'撤离可避开后续暗蚀；每走一人，留桌者每轮多吃暗蚀！',
   action:'按住右下红柄，慢慢往下拉到底',target:'lever',to:'down'};
}

function Marker({spot,to}:{spot:string;to:string|undefined}){
 const {markers}=useDesk();
 const aim=useRef<SVGGElement>(null);
 const path=useRef<SVGPathElement>(null);
 useLayoutEffect(()=>{
  let last='';
  markers.current=hits=>{
    const source=hits[spot]??(spot.startsWith('hand-')?hits.earlier??hits.later:undefined);
    if(!aim.current||!path.current)return;
    if(!source){aim.current.style.display='none';path.current.style.display='none';last='';return;}
    const [x,y]=source as [number,number];
    const dest=to==='up'?[x,y-metrics.tray.pushStepPx*2.5]:
      to==='down'?[x,y+metrics.lever.holdTravelPx*1.6]:to?hits[to]:null;
    const coords=x+' '+y+' '+String(dest);
    if(last===coords)return;
    last=coords;
    aim.current.style.display='';aim.current.setAttribute('transform','translate('+x+' '+y+')');
    path.current.style.display=dest?'':'none';
    if(dest)path.current.setAttribute('d','M '+x+' '+y+' L '+dest[0]+' '+dest[1]);
  };
  return ()=>{markers.current=null;};
 },[markers,spot,to]);
 return <svg className="lesson-spot" aria-hidden="true" style={{animationDuration:timing.guide.pulseMs+'ms'}}>
   <defs><marker id="quill" orient="auto" refX="8" refY="4" markerWidth="10" markerHeight="8">
    <path d="M0 0L10 4L0 8L3 4Z" fill="currentColor"/>
   </marker></defs>
   <path ref={path} markerEnd="url(#quill)" strokeDasharray="5 6" strokeWidth="2" stroke="currentColor" fill="none"/>
   <g ref={aim} stroke="currentColor" fill="none" strokeWidth="1.5">
     <circle r="25"/><circle className="teaching-wave" r="25"/>
     <path d="M-7 -39L0 -32L7 -39M0 -48V-33" strokeWidth="3" fill="none"/>
   </g>
 </svg>;
}

export function Mentor(){
 const desk=useDesk();
 const step=lessonHint(desk);
 const running=desk.state.playing;
 return <>
   {!running&&step.target&&desk.lens==='play'&&<Marker spot={step.target} to={step.to}/>}
   <aside className="mentor" aria-label="新手教程" aria-live="polite" data-step={step.n} data-point={running?'':step.target??''}>
     <div><span>极速上手 · {group(step.n)}</span><i/>{step.n} / {steps}</div>
     <h2>{step.title}</h2>
     <p>{step.message}</p>
     <strong>{step.action}</strong>
   </aside>
 </>;
}
export function LessonEnd(){
 const {v,packet}=useDesk();
 const me=packet.members.find(p=>p.seat===v.self.seat)!;
 return <>
   <p className="lesson-recap" data-step={steps}>学会啦！正式局第4轮起可撤离，最多打7轮。<br/>金币纹章冲高分，暗蚀最高直接出局！</p>
   <button className="gold" onClick={()=>{session.leave();void session.join(me.name,{launch:'solo'});}}>单人开局</button>
   <div className="lesson-links">
    {!demo&&<button className="textual" onClick={()=>{session.leave();void session.join(me.name);}}>约朋友</button>}
    <button className="textual" onClick={()=>session.practiceAgain(me.name)}>再练一次</button>
    <button className="textual" onClick={()=>session.leave()}>返回首页</button>
   </div>
 </>;
}
