import {useEffect,useRef,useState} from 'react';
import type {PlayerViewState as View} from '@codex-table/protocol/client';
import {publicSubtotal} from '@codex-table/protocol/client';
import {powerHint} from './controls.ts';
import {Mark} from './icons.tsx';
import {useDesk} from './desk.ts';

type Tip={id:string;label:string;explanation:string;value?:number|string};
// 比较公开的风险档，绝不推算或显示对手的精确数值。
export function atRisk(v:View){
 const value=v.self.corruption;
 const floor=Math.max(...v.opponents.map(p=>({CLEAR:0,HAZE:3,DENSE:7})[p.corruptionHint]));
 return value>=Math.max(2,floor);
}
export function Ledger({paper=false}:{paper?:boolean}){
 const {v}=useDesk();
 const p=v.self;
 const [pinned,pin]=useState(''),[hovered,hover]=useState('');
 const root=useRef<HTMLDivElement>(null);
 const high=atRisk(v);
 const orders=v.activeLaws.some(l=>l.id==='orders');
 const goal=(crest:string,score:number)=>'集齐2个'+crest+'纹章，结算时加'+score+'分。';
 const role={id:'role',label:p.role+(p.traitor?' · 内鬼':''),explanation:powerHint(v)+(p.powerUsed?'，本局已用过。':'，出牌时每局限用一次。')};
 const money:Tip[]=[
  {id:'gold',label:'金币',value:p.gold,explanation:'1金币算1分，撞堆抢牌时也能用它向掌灯人出价。'},
  {id:'risk',label:'暗蚀',value:p.corruption,explanation:'终局时暗蚀最高的人直接出局，金币再多也白搭。'},
  {id:'fuel',label:'灯油',value:p.fuel,explanation:'轮到你掌灯时，花1点灯油就能照穿暗牌上的星点标记。'},
  ...(p.shield>0?[{id:'shield',label:'护盾',value:p.shield,explanation:'1点护盾自动挡下1点新增暗蚀，跳过出牌可加盾。'}]:[]),
 ];
 const scores:Tip[]=[
  {id:'subtotal',label:'基础分',value:publicSubtotal(p),explanation:'金币、同种纹章和用完的技能合计。额外堂规、领地与终局效果另算。'},
  ...(orders?[{id:'public',label:'公开目标',value:v.publicContract,explanation:goal(v.publicContract,2)},
    {id:'private',label:'个人目标',value:p.contract,explanation:goal(p.contract,4)}]:[]),
  {id:'crests',label:'纹章',value:p.crests.length,explanation:(p.crests.length?'已有'+p.crests.join('、')+'，':'卖牌可得纹章，')+'同种集齐2、3、4个分别加3、8、15分。'},
 ];
 const warning={id:'line',label:'暗蚀偏高 · 终局最高者出局',explanation:'先留一张加护盾的反制牌，或装撤离、结算时减暗蚀的技能。'};
 const active=hovered||pinned;
 const tip=[role,...money,...scores,...(high?[warning]:[])].find(t=>t.id===active);
 useEffect(()=>{
   const outside=(e:PointerEvent)=>{if(!root.current?.contains(e.target as Node)){pin('');hover('');}};
   const esc=(e:KeyboardEvent)=>{if(e.key==='Escape'){pin('');hover('');}};
   document.addEventListener('pointerdown',outside);document.addEventListener('keydown',esc);
   return ()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',esc);};
 },[]);
 function item(t:Tip){
   return <button key={t.id} data-stat={t.id} aria-expanded={t.id===active} aria-describedby={t.id===active?'tip-'+t.id:undefined}
     onClick={()=>{hover('');pin(t.id===pinned?'':t.id);}}
     onPointerEnter={e=>{if(e.pointerType==='mouse')hover(t.id);}}
     onPointerLeave={()=>hover('')} onFocus={()=>hover(t.id)} onBlur={()=>{hover('');pin('');}}>
    {t.id==='role'?<b>{t.label}</b>:t.label}{t.value!==undefined&&<strong>{t.value}</strong>}
   </button>;
 }
 return <div ref={root} className={paper?'paper-ledger':'player-seal'} data-risk={high} aria-label="我的状态">
   {tip&&<aside role="tooltip" id={'tip-'+tip.id}><b>{tip.label}</b>{tip.explanation}</aside>}
   {high&&item(warning)}
   <div className="role-line"><Mark size={26}/>{item(role)}<small>{v.lampkeeperSeat===p.seat?'你掌灯':'第'+p.seat+'席'}</small></div>
   <div className="wallet">{money.map(item)}</div>
   <div className="goals">{scores.map(item)}</div>
 </div>;
}
