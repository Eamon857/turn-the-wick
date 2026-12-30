import {siteData} from './storage.ts';
import { useState,useEffect,useRef,useSyncExternalStore,lazy,Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { applyPalette } from './art.ts';
import { allowsScene,preferPaper,selectPaper,setLoadingMode } from './display-mode.ts';
import { Entry, Lobby } from './lobby.tsx';
import {demo,session} from './session.ts';
import { Mark } from './icons.tsx';
import { Music } from './audio/music.tsx';
import { Call } from './audio/call.tsx';
import { foley } from './audio/foley.ts';
import { score } from './audio/score.ts';
import '@fontsource/cormorant-garamond/latin-600.css';
import './style.css';

const renderDesk=()=>import('./table.tsx');
const Table=lazy(renderDesk);
applyPalette();
setLoadingMode(preferPaper());

function Rules({close}:{close:()=>void}){
 const {packet}=session.snapshot();
 const reaction=!packet||packet.pace==='relaxed'?5:3;
 return <aside className="manual" aria-label="规则速查">
   <div className="eyebrow"><Mark size={32}/> 拨灯见鬼 / 桌规<button onClick={close} aria-label="收起桌规">×</button></div>
   <h2>赚最多分赢，但暗蚀最高直接出局。</h2>
   <p>终局先淘汰暗蚀（污点）最高的一人，其余人比总分。每枚金币算1分；同种纹章集齐2、3、4枚分别加3、8、15分，之后每多1枚再加4分。</p>
   <h3>1　掌灯分堆</h3>
   <p>每轮轮流当掌灯人。点油灯花1点灯油，只有你能看见暗牌背面的星点——有星点代表卖掉会加暗蚀。把牌重新分堆后点「确认分堆」。</p>
   <h3>2　秘密抢堆</h3>
   <p>其余人秘密选一堆。若多人抢同一堆，推筹码向掌灯人出价；掌灯人决定把牌给谁并收下报价，没抢到的人不花钱还能摸牌拿补偿。掌灯人最后挑，无人要的堆下轮多放2金币。</p>
   <h3>3　一牌三用，开箱验祸</h3>
   <p>每轮只用一张手牌：<strong>卖掉</strong>赚金币和纹章，<strong>装技能</strong>放进木槽等触发（立刻送1金，次数用尽再+1分），或按第三行<strong>塞暗箱 / 留作反制</strong>。跳过出牌可加1点护盾，挡下1点新增暗蚀。</p>
   <p>随后掌灯人开箱翻出灾祸，留有反制牌的人可出手应对，后出的先结算。{packet?.practice?'教程不限时。':'反制窗口为'+reaction+'秒，也可直接跳过。'}多余手牌留到下轮，超7张会弃掉最早的普通牌。</p>
   <h3>4　见好就收，还是贪到底？</h3>
   <p>第4轮起可下拉红柄撤离，锁定分数并避开后续暗蚀。每走一人，留桌者每轮都要多承受暗蚀。打满7轮、全员撤离，或第6轮有人达到44金币即刻终局。</p>
   <p>暗蚀并列最高时，按顺序裁定：走得更晚者先出局 → 金币更多者先出局 → 从掌灯人起顺位先出局。</p>
   <details><summary>新手小贴士</summary>
    <p>三人局里，原本加2暗蚀的牌会额外多卖2金币，牌面标价已自动算好。点左下角任何数字或角色名都能随时看解释。</p>
    <p>暗蚀偏高时，记得留一张加护盾或甩锅的反制牌，或装一张在撤离、终局时减暗蚀的技能牌。</p>
    <p>被诅咒的牌会翻面向外，只有桌友看得见内容，要等下一次开箱后才能正常使用。</p>
   </details>
   <details><summary>开箱后怎么选捐钱或偷钱</summary>
    <p>开启烛誓或内鬼时，你可以捐钱、偷钱或旁观。旁观总能得到1点护盾。</p>
    <p>有人捐钱，且人数不少于偷钱的人时，危机减1。捐的人赚1金币、减2暗蚀，偷的人赚3金币、加1暗蚀。</p>
    <p>否则每个小偷让危机加1。捐的人要付1金币、减1暗蚀，偷的人赚1金币、加2暗蚀。</p>
   </details>
   <details><summary>沉沙棋局怎么玩</summary>
    <p>投骰后选一个位置。铸币给2金币，齿轮给1灯油并多走一步，净化减2暗蚀。同位置点数最大的人拿奖励，同点从掌灯人开始排，没抢到的人得1护盾。</p>
    <p>点亮起的格子移动，也能留在原地。手机上先选格，再点「确认落子」。走到对手的地盘就得停。隐身要花1灯油，能减1暗蚀，但本轮不争地盘。</p>
    <p>争夺地块时，站在格内算2票，站在旁边或原来占有各算1票。第3、5、7轮外圈塌落，掉下去回到中心并加1暗蚀。</p>
   </details>
   <details><summary>十三堂规 · 可选规则</summary>
    {packet?.catalog.map(l=><p key={l.id}><strong>{l.name}　</strong>{l.description}</p>)??<p>房主开桌后可以自由组合最多三条规则。</p>}
   </details>
 </aside>;
}
function LayoutChoice(){
 const [light,change]=useState(preferPaper);
 return <button title="轻量桌可跳过 3D 下载" aria-pressed={light} aria-label="轻量牌桌" onClick={()=>{
   selectPaper(!light);change(!light);
   session.notify(light?'本页使用立体桌':demo?'本页使用轻量牌桌':'本页使用轻量牌桌，与朋友正常联机');
 }}>{light?'轻量开':'轻量'}</button>;
}
function App(){
 const s=useSyncExternalStore(session.subscribe,session.snapshot);
 useEffect(()=>{
   if(s.packet&&!s.packet.view){
     void renderDesk().catch(()=>undefined);
     const preload=window.setTimeout(()=>{
       if(!preferPaper()&&allowsScene()){
         void Promise.all([import('./scene/stage.tsx'),import('./scene/physics.tsx')]).catch(()=>undefined);
       }
     },1300);
     return ()=>window.clearTimeout(preload);
   }
   return;
 },[s.packet?.code]); 
 const [rules,setRules]=useState(false);
 const [mute,setMute]=useState(true);
 const restoreEffects=useRef(true);
 useEffect(()=>{
   void session.restore();
   const wake=(e:Event)=>{
     if(!e.isTrusted||document.hidden||navigator.userActivation?.isActive===false)return;
     const {packet,status}=session.snapshot();
     if(status!=='online'||!packet||!(e.target instanceof Element)||e.target.closest('[data-sound-switch]'))return;
     const button=e.target.closest('button');
     // 按钮等待实际点击完成，避免离桌时抢先响一声。触屏拿到播放权限是在抬指时。
     if(e.type==='click'&&!button&&(e as MouseEvent).detail>0)return;
     if(e.type==='pointerdown'||e.type==='pointerup'){
       const p=e as PointerEvent;
       if(button||!p.isPrimary||p.button!==0||(p.pointerType==='mouse')!==(e.type==='pointerdown'))return;
     }
     if(restoreEffects.current&&siteData.getItem('lantern.effects')!=='off')effects(false);
     else foley.unlock();
     restoreEffects.current=false;
     score.resume(packet.view);
     if(button)foley.play('paper');
   };
   const key=(e:KeyboardEvent)=>{
     if(e.key==='Escape')setRules(false);
     if(!e.repeat&&!e.metaKey&&!e.altKey&&!e.ctrlKey&&
        (e.key==='Enter'||e.key===' ')&&e.target instanceof Element&&!e.target.closest('button,input,textarea'))wake(e);
   };
   window.addEventListener('pointerdown',wake,true);window.addEventListener('pointerup',wake,true);
   window.addEventListener('click',wake);window.addEventListener('keydown',key);
   return ()=>{
     window.removeEventListener('pointerdown',wake,true);window.removeEventListener('pointerup',wake,true);
     window.removeEventListener('click',wake);window.removeEventListener('keydown',key);
   };
 },[]);
 useEffect(()=>{
   const sync=(event:StorageEvent)=>{
     if(event.key==='lantern.effects'&&event.newValue==='off'){foley.mute(true);setMute(true);}
   };
   window.addEventListener('storage',sync);
   return ()=>window.removeEventListener('storage',sync);
 },[]);
 function effects(quiet:boolean){
    restoreEffects.current=false;
    foley.mute(quiet);
    if(!quiet)foley.unlock();
    setMute(quiet);
 }
 function toggleEffects(quiet:boolean){
    siteData.setItem('lantern.effects',quiet?'off':'on');
    effects(quiet);
 }
 function startAudio(){
   if(document.hidden)return;
   if(siteData.getItem('lantern.effects')!=='off'){
     effects(false);foley.play('paper');
   }
   score.arm();
 }
 return <>
   <nav className="tools">
    {!s.packet?.view&&<><LayoutChoice/><b/></>}
    {!demo&&s.packet&&!s.packet.practice&&<><Call/><b/></>}
    {s.packet?.practice&&s.packet.view?.phase!=='FINALE'&&<><button onClick={()=>session.leave()}>退出教程</button><b/></>}
    {demo&&s.packet&&!s.packet.practice&&<><button onClick={()=>session.leave()}>退出试玩</button><b/></>}
    <Music silence={()=>toggleEffects(true)}/><b/>
    <button data-sound-switch="" title={mute?'打开动作音效和暗室环境声':'关闭动作音效和暗室环境声'} aria-pressed={!mute} aria-label={mute?'打开音效':'关闭音效'} onClick={()=>toggleEffects(!mute)}>{mute?'音效关':'音效开'}</button><b/>
    <button aria-expanded={rules} onClick={()=>setRules(!rules)}>桌规</button>
   </nav>
   {!s.packet?<Entry busy={s.status!=='idle'} startAudio={startAudio}/>:s.packet.view?
    <Suspense fallback={<div className="dimming"><Mark/> 正在点灯</div>}><Table state={s}/></Suspense>
   :<Lobby packet={s.packet}/>}
   {rules&&<Rules close={()=>setRules(false)}/>}
   {s.status==='dropped'&&<div className="notice">暂时断线，正在恢复席位…</div>}
   {s.notice&&<div role="status" className="notice">{s.notice}</div>}
 </>;
}
if(demo){
  document.title='在线试玩 · 拨灯见鬼 · TURN THE WICK';
}
createRoot(document.getElementById('root')!).render(<App/>);
