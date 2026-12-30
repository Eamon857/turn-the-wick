import {siteData} from './storage.ts';
import {useEffect,useState,useRef,lazy,Suspense} from 'react';
import type {PlayerAction,PlayerViewState,TablePacket} from '@codex-table/protocol/client';
import {publicSubtotal} from '@codex-table/protocol/client';
import {demo,session,type ConnectionState} from './session.ts';
import {Ledger} from './ledger.tsx';
import {actionLabel,faceFor,phaseLabel,guide,forecasts,cutReady,powerHint,tileId,eliminationReason} from './controls.ts';
import {Mark} from './icons.tsx';
import {DeskContext,useInteractions,useDesk,useScreen,type Lens,type Inspection} from './desk.ts';
import type {Quality} from './scene/resolution.ts';
import {preferPaper,allowsScene,selectPaper} from './display-mode.ts';
import {PaperTable} from './paper-table.tsx';
import {caption} from './announcer.ts';
import {illustration} from './scene/card-art.ts';
import {foley} from './audio/foley.ts';
import {Mentor,LessonEnd} from './mentor.tsx';
import './table.css';

function GraphicsLost({onLost}:{onLost:()=>void}){
  useEffect(onLost,[]);
  return <></>;
}
const Stage=lazy(async()=>{
 try{return {default:(await import('./scene/stage.tsx')).Stage};}
 catch{return {default:GraphicsLost};}
});

function End({packet,view}:{packet:TablePacket;view:PlayerViewState}){
 const name=(n:number)=>packet.members.find(m=>m.seat===n)?.name;
 const [marked,setMarked]=useState('今夜灯未灭');
 const [stamp,setStamp]=useState('');
 const [metal,chooseMetal]=useState<'SILVER'|'WAX'>('SILVER');
 const face=view.faces.find(f=>f.id===stamp);
 const taint=face?.taint;
 const lost=view.results.find(r=>r.eliminated)!;
 const tied=view.results.some(r=>r!==lost&&r.revealedTaint===lost.revealedTaint);
 const eliminated=tied?'暗蚀并列最高':'暗蚀最高';
 return <section className="ending">
   <div className="crest-line"><i/><Mark size={48}/><i/></div>
   <div className="roman">{packet.practice?'9 / 9　教程完成':'终局揭晓'}</div>
   <h2>{view.results.filter(r=>r.won).map(r=>name(r.seat)).join('、')}胜</h2>
   <div className="scores">{view.results.map(row=><p key={row.seat} className={row.eliminated?'fallen':''}>
    <b>{name(row.seat)}{row.traitor?' · 内鬼':''}</b>
    {row.eliminated?<small>{eliminated}（{row.revealedTaint}点）{tied&&' · '+row.gold+'金币'}<br/>{eliminationReason(view)}</small>:
    <small>金币 {row.gold}　暗蚀 {row.revealedTaint}
     {!!row.sets&&'　纹章 +'+row.sets}{!!row.contracts&&'　目标 +'+row.contracts}
     {!!row.relics&&'　技能 +'+row.relics}{!!row.territory&&'　领地 +'+row.territory}</small>}
    <em>{row.eliminated?'吞噬':row.score+' 分'}</em>
   </p>)}</div>
   {packet.canInscribe&&<div className="memorial">
     <select aria-label="传承类别" value={stamp} onChange={e=>setStamp(e.target.value)}>
       <option value="">桌沿刻字</option>
       {view.faces.map(face=><option value={face.id} key={face.id}>{face.name}</option>)}
     </select>
     {stamp?<label className="metal-stamp">
        <select aria-label="印记" value={metal} onChange={e=>chooseMetal(e.target.value==='WAX'?'WAX':'SILVER')}>
          <option value="SILVER">银印 · 卖掉多赚1金币</option>
          <option value="WAX">火漆 · 卖掉少加1暗蚀</option>
        </select>
        {metal==='WAX'&&!taint&&<small>这张牌没有暗蚀</small>}
      </label>:<input aria-label="桌沿留言" maxLength={20} value={marked} onChange={e=>setMarked(e.target.value)}/>}
     <button disabled={!!stamp&&metal==='WAX'&&!taint} onClick={()=>session.send({type:'MEMORIAL',patch:stamp?{type:'STAMP',definitionId:stamp,stamp:metal}:{type:'CARVE',inscription:marked}})}>刻入桌史</button>
   </div>}
   {packet.practice?<LessonEnd/>:packet.host===packet.seat?<button className="gold" onClick={()=>session.send({type:'LOBBY'})}>再开一局</button>:<div>等待桌主重开</div>}
   {!packet.practice&&<button className="textual" onClick={()=>session.leave()}>离桌</button>}
 </section>;
}

function Clock({state}:{state:ConnectionState}){
 const [now,setNow]=useState(performance.now());
 const unlimited=state.packet?.pace==='relaxed'&&state.packet?.view?.phase!=='REACT';
 useEffect(()=>{
   if(unlimited)return;
   setNow(performance.now());
   const t=setInterval(()=>setNow(performance.now()),150);return ()=>clearInterval(t);
 },[unlimited,state.expiresAt]);
 if(unlimited)return <time>不限时</time>;
 const seconds=Math.max(0,Math.ceil((state.expiresAt-now)/1000));
 return <time data-urgent={seconds<=4}>{state.playing?'演出中':seconds+' 秒'}</time>;
}
function KeyTray({close,switchView,paper}:{close:()=>void;switchView:()=>void;paper:boolean}){
 const {v,send,packet,partitions}=useDesk();
 const [confirm,setConfirm]=useState(false);
 const name=(n:number)=>packet.members.find(m=>m.seat===n)?.name;
 return <aside className="key-tray manual" aria-label="操作与席位">
   <div className="eyebrow">第 {v.round} 轮　{phaseLabel[v.phase]}<button aria-label="收起操作" onClick={close}>×</button></div>
   <div className="leave-choice">
    {allowsScene()&&<button onClick={switchView}>{paper?'回到立体桌':'切换轻量牌桌'}</button>}
    {!packet.practice&&<>
    {confirm?<><span>{packet.members.some(m=>!m.bot&&m.seat!==packet.seat)?'离开后 AI 会接手你的席位':'离开后本局不再保留'}</span>
      <button onClick={()=>setConfirm(false)}>继续玩</button><button onClick={()=>session.leave()}>确认离开</button></>:
      <button onClick={()=>setConfirm(true)}>离开本局</button>}
    </>}
   </div>
   <p>{guide(v)}</p>
   <div className="acts">{v.options.map((o,i)=><button key={i} disabled={!session.offers(packet.turn,o)||(o.type==='CUT_PILES'&&!cutReady(v,partitions))} onClick={()=>send(o)}>
    {o.type==='USE_CARD'?faceFor(v,o.cardId)?.name+' · ':''}{actionLabel(o,v,packet.members)}
   </button>)}</div>
   {!v.options.length&&<p>其余各席仍在行动</p>}
   {v.treasurePiles.length>0&&['SPLIT','CONFLICT','CLAIM','REMAINDER'].includes(v.phase)&&<>
    <h3>宝藏</h3>
    {(partitions.length?partitions:v.treasurePiles.map(p=>p.cards.map((_,index)=>({pileId:p.pileId,index})))).map((group,i)=>
     <p key={i}>第 {i+1} 堆　{group.map(({pileId,index})=>{
       const pile=v.treasurePiles.find(p=>p.pileId===pileId)!;
       const c=pile.cards[index]!;
       const info=c.visibility==='PUBLIC'?v.faces.find(f=>f.id===c.card.definitionId)?.name:
          c.visibility==='HINT'?c.tags.join(' · ')+(c.corruptionMark?' 有暗蚀':' 无暗蚀'):'暗牌';
       return info+(pile.bonusGold>0&&index===0?' +'+pile.bonusGold+' 金':'');
     }).join(' ／ ')}</p>)}
   </>}
   <h3>我的席位　{packet.seat} · {v.self.role}{v.self.traitor?' · 内鬼':''} · 基础分 {publicSubtotal(v.self)}</h3>
   <p>角色技能　{powerHint(v)}（{v.self.powerUsed?'已使用':'每局一次'}）</p>
   <p>金币 {v.self.gold}　暗蚀 {v.self.corruption}　灯油 {v.self.fuel}　护盾 {v.self.shield}<br/>
    用完的技能 {v.self.sealed}　反制牌 {v.self.reserve.length}　纹章 {v.self.crests.join('')||'无'}</p>
   {packet.laws.includes('orders')&&<p>公开目标 {v.publicContract}　个人目标 {v.self.contract}</p>}
   {packet.laws.some(l=>l==='pact'||l==='traitor')&&<p>全桌危机 {v.crisisLevel}</p>}
   {v.intel.length>0&&<p>独享情报　{v.intel.map(tags=>tags.join(' · ')).join(' ／ ')}</p>}
   {v.self.relicSlots.map((slot,i)=>slot&&<p key={i}>槽 {i+1}　{v.faces.find(f=>f.id===slot.card.definitionId)?.name}　剩 {slot.charges} 次</p>)}
   {v.boardState&&<p>影响力　{v.boardState.pieces.map(p=>name(p.seat)+' '+p.influence).join(' · ')}</p>}
   <h3>同桌 · 点面具指认</h3>
   <p>基础分含金币、同种纹章和用完的技能。堂规、领地和终局效果另算。</p>
   {v.opponents.map(p=><p key={p.seat}>
     <strong>{p.seat} 席　{name(p.seat)}　{p.role} · 基础分 {publicSubtotal(p)}</strong>{p.retirement.status==='RETIRED'?' · 已撤':''}<br/>
     {p.gold} 金币 · 手牌 {p.handCount} 张 · 反制牌 {p.readyCount} 张 · {{CLEAR:'暗蚀低',HAZE:'暗蚀中等',DENSE:'暗蚀高'}[p.corruptionHint]}
     {p.crests.length?' · '+p.crests.join(''):''}
     {p.relicSlots.map(slot=>slot?'　'+v.faces.find(f=>f.id===slot.card.definitionId)?.name+' × '+slot.charges:'').join('')}
    </p>)}
   <h3>本桌法则</h3>
   {packet.laws.length?packet.catalog.filter(l=>packet.laws.includes(l.id)).map(l=><p key={l.id}>{l.name}　{l.description}</p>):<p>暗灯分金 · 原味纯净桌，未额外叠加扩展法则。</p>}
 </aside>;
}

// 字体回退和横竖切换都会改变行宽。标签和数值应完整换行，读起来才不会误认牌名或收益。
function effectWords(value:string){
 return value.split(/(\[[^\]]+\]|[+-]?\d+(?:金币|暗蚀|护盾|灯油))/g)
  .map((word,n)=>n%2?<i key={n}>{word}</i>:word);
}
function Detail({detail}:{detail:Inspection}){
 const print=useRef<HTMLCanvasElement>(null);
 const brief=useScreen('(orientation:landscape) and (max-height:460px), (orientation:portrait) and (max-height:740px)');
 const {v,selected}=useDesk();
 const playingCard=v.phase==='BUILD'&&v.options.some(o=>o.type==='USE_CARD'&&o.cardId===selected);
 const chosen=playingCard?faceFor(v,selected):undefined;
 const face=chosen??detail?.face;
 const focus=detail?.effect;
 useEffect(()=>{
   if(!face||!print.current)return;
   const source=illustration(face).canvas;
   print.current.width=source.width;
   print.current.height=source.height;
   print.current.getContext('2d')?.drawImage(source,0,0);
 },[face]);
 if(!face&&!detail)return null;
 return face?<div className="examine" aria-label={'详看'+face.name} data-choices={!!chosen}>
   <canvas ref={print}/>
   <div className="print-note">
    <b>{face.name}　{face.crest}纹章<small>{face.tags.join(' · ')}</small></b>
    {forecasts(face,v).map(row=><div className="forecast" key={row.id} data-focus={focus===row.id}>
      <em>{row.name}</em><span><bdi>{effectWords(brief?row.compact:row.value)}</bdi><small className="forecast-detail">{row.note}</small><small className="forecast-brief">{row.brief}</small></span>
    </div>)}
   </div>
  </div>:detail?<div className="whisper"><b>{detail.title}</b>{detail.hint&&<span>{detail.hint}</span>}</div>:null;
}

const lenses:Record<Lens,string>={play:'全桌',hand:'手牌',across:'对席',inspect:'近看'};
const cycle:Lens[]=['play','inspect','hand','across'];
function TableTools({toggle}:{toggle:()=>void}){
 const {lens,look,packet}=useDesk();
 function knock(){
   session.social({type:'KNOCK'});foley.play('knock');
 }
 return <nav className="gestures" aria-label="桌边操作">
   <button aria-label="切换镜头" onClick={()=>look(cycle[(cycle.indexOf(lens)+1)%cycle.length]!)}>{lenses[lens]}</button>
   {packet.practice?<button onClick={()=>look('play')}>回到全桌</button>:<>
    <button onClick={knock}>拍桌</button>
    <button onClick={()=>session.social({type:'SHAKE'})}>摇头</button>
   </>}
   <button onClick={toggle}>操作</button>
 </nav>;
}

function QuickRibbon(){
 const {v,send,state,selected,partitions,move,choose,preview,packet,touchBoard,hide,stealth}=useDesk();
 const from=selected.startsWith('lot:')?selected.split(':').slice(1).map(Number):null;
 if(!packet.practice&&!state.playing&&from&&partitions.length){
    const cancel=()=>{choose('');preview(null);};
    return <div className="fast-actions">
     {partitions.map((_,i)=>i!==from[0]&&<button key={i} onClick={()=>{move(from[0]!,from[1]!,i);cancel();}}>移到{'壹贰叁肆伍陆'[i]}</button>)}
     <button onClick={cancel}>放回</button>
    </div>;
 }
 if(packet.practice)return null;
 if(touchBoard){
    const target=v.options.find(o=>o.type==='MOVE'&&stealth===o.hidden&&tileId(o.to)===selected);
    const canHide=v.options.some(o=>o.type==='MOVE'&&o.hidden);
    return <div className="move-controls" role="group" aria-label="沙盘落子">
      {canHide&&<button aria-pressed={stealth} onClick={()=>hide(!stealth)}>{stealth?'取消隐身':'隐身移动'}</button>}
      <button disabled={!target||!session.offers(packet.turn,target)} onClick={()=>target&&send(target)}>确认落子</button>
    </div>;
 }
 // 对应空槽效果相同。手机只列一个安装入口，仍可点桌上任一空槽。
 const uses=v.options.filter(o=>o.type==='USE_CARD'&&o.cardId===selected);
 if(state.playing&&!uses.length)return null;
 const compact:PlayerAction[]=uses.length?uses.filter((o,i)=>o.type==='USE_CARD'&&
   uses.findIndex(p=>p.type==='USE_CARD'&&p.use.mode===o.use.mode)===i):v.options.filter(o=>{
   if(['USE_CARD','MOVE','FOLLOW','PULL_LEVER','SEALED_BID','INTERRUPT','SELECT_PILE','TAKE_PILE'].includes(o.type))return false;
   if(o.type==='BRIBE'&&o.offer.status==='OFFER')return false;
   return true;
 });
 if(!compact.length)return null;
 return <div className="fast-actions" data-selected={!!uses.length}>{compact.map((o,i)=>
   <button key={i} disabled={!session.offers(packet.turn,o)} onClick={()=>send(o)}>{o.type==='USE_CARD'&&o.use.mode==='RELIC'?'装技能':actionLabel(o,v,packet.members)}</button>)}</div>;
}

function TableFoot({toggle}:{toggle:()=>void}){
 const {v,state,packet,selected,touchBoard,stealth}=useDesk();
 const e=state.playing?state.beat:null;
 const hand=faceFor(v,selected);
 const destination=touchBoard&&v.options.find(o=>o.type==='MOVE'&&tileId(o.to)===selected&&o.hidden===stealth);
 const compact=useScreen('(max-height:540px) and (orientation:landscape), (max-height:660px) and (orientation:portrait)');
 const boardHelp=stealth?compact?'花1灯油隐身，减1暗蚀':'隐身花1灯油，减1暗蚀，这轮不争地盘':destination?'点别格可改选，确认后争夺地盘':'点亮起的格子，再点「确认落子」';
 const help=touchBoard?boardHelp:v.phase==='SPLIT'&&selected.startsWith('lot:')?'点另一堆移牌，点原堆放回':v.phase==='BUILD'&&selected&&v.options.some(o=>o.type==='USE_CARD'&&o.cardId===selected)?
   (compact?'点金盘、木槽或':'点金盘卖掉、点木槽装技能，或')+(hand?.crisisOrInterrupt.kind==='CRISIS'?'把牌塞进暗箱':'留作反制'):guide(v,compact);
 return <>
   <Ledger/>
   <div className="table-cue" aria-atomic="true" aria-live="polite">
     <span key={e?.event.seq??v.phase} className={e?'beat-cue':''}>{e?caption(e.event,packet):packet.practice?'教程不限时 · 进度不计入正式对局':help}</span>
   </div>
   <QuickRibbon/>
   <TableTools toggle={toggle}/>
 </>;
}

export default function Table({state}:{state:ConnectionState}){
 const packet=state.packet!,v=packet.view!;
 const {controls,inspection}=useInteractions(state);
 const [tray,showTray]=useState(false);
 const [quality,setQuality]=useState<Quality>(()=>{const q=siteData.getItem('lantern.quality');return q==='high'||q==='standard'?q:'auto';});
 const [paper,setPaper]=useState(()=>preferPaper()||!allowsScene());
 function changeLayout(value:boolean){
   showTray(false);setPaper(value);selectPaper(value);controls.preview(null);
 }
 const fallback=()=>{changeLayout(true);session.notify('图形加载中断，已切到轻量牌桌');};
 useEffect(()=>{
   const close=(e:KeyboardEvent)=>{
    if(e.key==='Escape'){showTray(false);controls.choose('');controls.preview(null);controls.look('play');}
   };
   window.addEventListener('keydown',close);
   return ()=>window.removeEventListener('keydown',close);
 },[controls]);
 useEffect(()=>{
   const hear=(e:{from:number;data:{type:string}})=>{
    if(e.data.type==='KNOCK'&&e.from!==packet.seat)foley.play('knock');
   };
   session.socialEvents.add(hear);
   return ()=>{session.socialEvents.delete(hear);};
 },[packet.seat]);
 const mode=quality==='auto'?'自适应':quality==='high'?'高画质':'标准';
 return <DeskContext.Provider value={controls}><main className="game" data-paper={paper} data-practice={!!packet.practice} data-phase={v.phase} data-turn={packet.turn}
     data-moving={!paper&&controls.touchBoard} data-playing={state.playing} data-radius={v.boardState?.radius} data-offer={v.bribes.find(b=>b.seat===v.self.seat)?.gold??0}
     data-hand={v.self.hand.length} data-relics={v.self.relicSlots.filter(Boolean).length} data-retired={v.self.retirement.status}
     data-round={v.round} data-lamp={v.lampMode} data-active={v.options.length>0}
     data-choices={Array.from(new Set(v.options.map(a=>a.type))).join(' ')} data-beat={state.playing?state.beat?.event.type:''}>
   {!paper&&<Suspense fallback={<div className="dimming"><button onClick={()=>changeLayout(true)}>等候点灯 · 先用轻量桌</button></div>}>
     <Stage quality={quality} onLost={fallback}/>
   </Suspense>}
   <header className="gamebar">
    <span>{packet.practice?'练习桌':demo?'单人试玩':'桌号 '+packet.code}</span><i/><span>第 {v.round} 轮</span><i/><b>{phaseLabel[v.phase]}</b>
    {!packet.practice&&<Clock state={state}/>} 
    {paper?<button onClick={()=>allowsScene()?changeLayout(false):showTray(true)}>{allowsScene()?'立体桌':'轻量桌'}</button>:<button aria-label="切换画质" onClick={()=>{const next=quality==='auto'?'high':quality==='high'?'standard':'auto';setQuality(next);siteData.setItem('lantern.quality',next);}}>{mode}</button>}
   </header>
   {v.phase==='FINALE'?<End view={v} packet={packet}/>:<>
    {paper?<PaperTable details={()=>showTray(true)}/>:<TableFoot toggle={()=>showTray(!tray)}/>}
    {!paper&&packet.practice&&!tray&&<Mentor/>}
    {!paper&&!tray&&!controls.touchBoard&&<Detail detail={state.playing?null:inspection}/>} 
    {tray&&<KeyTray close={()=>showTray(false)} paper={paper} switchView={()=>changeLayout(!paper)}/>}
   </>}
 </main></DeskContext.Provider>;
}
