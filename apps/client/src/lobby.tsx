import {siteData} from './storage.ts';
import {useState,type FormEvent} from 'react';
import {NameSchema,InvitationSchema,type TablePacket} from '@codex-table/protocol/client';
import {demo,session} from './session.ts';
import {Invite} from './invite.tsx';
import {Mark,Sigil} from './icons.tsx';

import {modes,quickRules,paces,type Mode} from './presets.ts';

function Modes({mode,select,disabled=false}:{mode:Mode;select:(m:Mode)=>void;disabled?:boolean}){
 return <div className="modes" aria-label="选择模式">
  {(Object.keys(modes) as Mode[]).map(k=><button type="button" key={k} disabled={disabled} aria-pressed={mode===k} onClick={()=>select(k)}>
    <Sigil kind={k}/>{modes[k].name}
  </button>)}
 </div>;
}

const monikers=['听雨','长明','归雁','长夜','残灯','赤檀','秋声','墨鸦'];
let startCustom=false;
export function Entry({busy,startAudio}:{busy:boolean;startAudio:()=>void}){
 const [code,setCode]=useState(()=>new URLSearchParams(location.search).get('room')?.toUpperCase()??'');
 const together=new URLSearchParams(location.search).get('party')==='1';
 const [joining,setJoining]=useState(!!code);
 const [name,setName]=useState(()=>siteData.getItem('codex.name')??monikers[Math.floor(Math.random()*monikers.length)]!);
 const [mode,setMode]=useState<Mode>('classic');
 function enter(event:FormEvent,launch?:'practice'|'solo'|'party'|'create'){
  event.preventDefault();
  if(busy)return;
  const res=NameSchema.safeParse(name);
  if(!res.success)return session.notify('请填名字，最多12个汉字、字母或数字');
  if(joining&&!launch&&!InvitationSchema.safeParse(code).success)return session.notify('请填写完整的六位桌号');
  if(event.nativeEvent.isTrusted&&navigator.userActivation?.isActive!==false)startAudio();
  siteData.setItem('codex.name',res.data);
  if(joining&&!launch){startCustom=false;void session.join(res.data,{code});return;}
  const kind=launch??(together?'party':'create');
  startCustom=kind==='create'&&mode==='custom';
  void session.join(res.data,{laws:modes[mode].laws,...(kind==='create'?{}:{launch:kind})});
 }
 if(demo)return <main className="foyer">
  <section className="entry">
   <div className="crest-line"><i/><Mark size={58}/><i/></div>
   <h1 aria-label="拨灯见鬼"><span>拨</span><span>灯</span><span>见</span><span>鬼</span></h1>
   <div className="roman imprint" lang="en">TURN THE WICK</div>
   <div className="motto"><i/>暖灯分金，蓝灯见蚀。<i/></div>
   <p className="subtle">浏览器单人试玩 · 与三名 AI 同桌</p>
   <div className="opening">
    <button className="gold" disabled={busy} onClick={event=>enter(event,'practice')}>新手教程</button>
    <button className="outline" disabled={busy} onClick={event=>enter(event,'solo')}>单人开局</button>
   </div>
   <div className="entry-links">
    <button className="textual" disabled={busy} onClick={()=>{
      startAudio();void session.join(name,{launch:'solo',laws:modes.sand.laws});
    }}>沉沙棋局</button><i/>
    <a href="https://github.com/Eamon857/turn-the-wick" style={{color:'var(--gold)',marginTop:14}}>GitHub</a>
   </div>
   <p className="subtle">{busy?'正在点灯…':'无需登录 · 刷新后重新开始'}</p>
  </section>
 </main>;
 return <main className="foyer">
  <form className="entry" onSubmit={event=>enter(event)}>
   <div className="crest-line"><i/><Mark size={58}/><i/></div>
   <h1 aria-label="拨灯见鬼"><span>拨</span><span>灯</span><span>见</span><span>鬼</span></h1>
   <div className="roman imprint" lang="en">TURN THE WICK</div>
   <div className="motto"><i/>暖灯分金，蓝灯见蚀。<i/></div>
   <label className="inkline"><span>署 名</span><input aria-label="署名" value={name} maxLength={12}
     autoComplete="off" onFocus={e=>e.currentTarget.select()} onChange={e=>setName(e.target.value)}/><small>✧</small></label>
   {joining?<div className="join-fields">
    <label className="inkline"><span>桌 号</span><input className="invite" value={code} maxLength={6} aria-label="六位桌号" autoComplete="off"
     placeholder="六位邀请码" autoCapitalize="characters" onChange={e=>setCode(e.target.value.trim().toUpperCase())}/></label>
    <p className="subtle">输入朋友发来的六位桌号。</p>
   </div>:<>
    <Modes mode={mode} select={setMode}/>
    <p className="subtle">{modes[mode].hint}</p>
   </>}
   <div className="opening">
    <button type="submit" className="gold" disabled={busy} onClick={event=>enter(event)}><span>{busy?'正在入席':joining?'凭码入席':together?'进入好友桌':'创建房间'}</span></button>
    {!joining&&mode!=='custom'&&<button type="button" className="outline" disabled={busy} title="直接和三位 AI 开局" onClick={event=>enter(event,'solo')}>单人开局</button>}
   </div>
   <div className="entry-links">
    {!joining&&!together&&(import.meta.env.VITE_INVITE_ONLY==='1'||siteData.getItem('lantern.introduced')==='yes')&&<><button type="button" className="textual" disabled={busy} onClick={event=>enter(event,'party')}>好友桌</button><i/></>}
    {together&&!joining&&<><button type="button" className="textual" disabled={busy} onClick={event=>enter(event,'create')}>另开一桌</button><i/></>}
    {!joining&&<><button type="button" className="textual lesson-entry" title="90 秒极速上手" onClick={event=>enter(event,'practice')} disabled={busy}>
      <svg aria-hidden="true" width="21" height="21" viewBox="0 0 30 30" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M15 8Q10 4 3 6V23Q10 21 15 25Q20 21 27 23V6Q20 4 15 8V25M6 10L12 11M6 14L12 15M18 11L24 10M18 15L24 14"/>
      </svg>新手教程<small aria-hidden="true">约90秒</small>
    </button><i/></>}
    <button type="button" className="textual" onClick={()=>setJoining(!joining)} disabled={busy}>{joining?'返回主页':'凭码入席'}</button>
   </div>
  </form>
  <div className="chapterfoot"><span>3–6 人</span><i/>最多 7 轮<i/><span>可开语音</span></div>
 </main>;
}

export function Lobby({packet}:{packet:TablePacket}){
 const {host,seat,members,code,laws,chronicle}=packet;
 const owner=host===seat;
 const [custom,setCustom]=useState(()=>{const initial=startCustom;startCustom=false;return initial;});
 const [focus,explain]=useState('');
 const pace=packet.pace;
 const [erase,setErase]=useState(false);
 const mode=custom&&owner?'custom':(['classic','sand'] as const).find(k=>modes[k].laws.join()===laws.join())??'custom';
 const me=members.find(m=>m.seat===seat)!;
 const [editing,editName]=useState(false);
 const [name,newName]=useState(me.name);
 function rename(e:FormEvent){
   e.preventDefault();
   const next=NameSchema.safeParse(name);
   if(!next.success||members.some(m=>m.seat!==seat&&m.name===next.data)){session.notify('名字已用或不合规，请换一个');return;}
   session.send({type:'RENAME',name:next.data});siteData.setItem('codex.name',next.data);editName(false);
 }
 const setLaws=(ids:string[])=>session.send({type:'LAWS',ids});
 const ready=members.every(m=>m.online&&m.ready)&&members.length>=3;
 return <main className="foyer waiting">
  <section className="guestbook">
   <div className="eyebrow"><Mark size={34}/> 拨灯见鬼 <i/> 组 桌</div>
   <Invite code={code}/>
   {session.sharedTable&&<div className="shared-caption">
     <span>{owner?'把同一条链接发给朋友':'和好友同桌，记得点准备'}</span>
     <a href="/?practice=1" rel="noopener noreferrer" target="_blank" aria-label="另开新手教程">新手教程 ↗</a>
   </div>}
   <Modes mode={mode} disabled={!owner} select={k=>{setCustom(k==='custom');setLaws(modes[k].laws);}}/>
   {mode==='custom'?<div className="cartridges">
    <div className="splitline">自由组合 <em>{laws.length} / 3</em></div>
    <div className="presets">{quickRules.map(rule=><button key={rule.name}
      disabled={!owner} aria-pressed={rule.laws.join()===laws.join()}
      aria-label={rule.name+'（'+rule.hint+'）'} onClick={()=>{explain('');setLaws(rule.laws);}}>
      {rule.name}<small>{rule.hint}</small>
    </button>)}</div>
    <div className="law-list" onPointerLeave={()=>explain('')}>{packet.catalog.map(law=>{
      const on=laws.includes(law.id);
      return <button key={law.id} title={law.description} onFocus={()=>explain(law.id)} onPointerEnter={()=>explain(law.id)} disabled={!owner||(!on&&laws.length>=3)}
       aria-pressed={on} onClick={()=>{explain(law.id);setLaws(on?laws.filter(id=>id!==law.id):[...laws,law.id]);}}>{law.name}</button>;
    })}</div>
    <div className="law-note">{focus?packet.catalog.find(l=>l.id===focus)?.description:laws.map(id=>packet.catalog.find(l=>l.id===id)?.description).join(' ')||'点一条规则查看效果，也可以不选。'}</div>
   </div>:<div className="law-note">{modes[mode].hint}　{laws.map(id=>packet.catalog.find(l=>l.id===id)?.name).join(' · ')}</div>}
   {pace&&<div className="tempo" role="group" aria-label="对局节奏">
    <span>对局节奏<small>反制 {pace==='relaxed'?5:3} 秒</small></span>
    {paces.map(p=><button key={p.id} disabled={!owner} aria-pressed={pace===p.id}
      onClick={()=>{if(pace!==p.id)session.send({type:'PACE',pace:p.id});}}>
     {p.name}<small>{p.hint}{p.id==='relaxed'?' · 推荐':''}</small>
    </button>)}
   </div>}
   <div className="splitline">已入席
     {editing?<form className="change-name" onSubmit={rename}>
        <input autoFocus aria-label="修改署名" maxLength={12} value={name} onChange={e=>newName(e.target.value)} onFocus={e=>e.target.select()}/>
        <button type="submit">确定</button><button type="button" onClick={()=>editName(false)}>取消</button>
      </form>:<button className="edit-sign" onClick={()=>{newName(me.name);editName(true);}}>改名</button>}
     <em>{members.length} / 6</em></div>
   <ol className="chairs">
   {Array.from({length:6},(_,i)=>{
     const m=members.find(m=>m.seat===i+1);
     return <li key={i} className={m?'occupied':''}><span>{'壹贰叁肆伍陆'[i]}</span>
      {m?<><b>{m.name}{seat===m.seat?' · 你':''}</b><small>{m.bot?'AI':m.seat===host?'桌主':!m.online?'暂离':m.ready?'已准备':'未准备'}</small>
      {m.bot&&owner&&<button aria-label={'移除'+m.name} onClick={()=>session.send({type:'REMOVE_BOT',seat:m.seat})}>×</button>}</>:<b>候客</b>}</li>;
   })}</ol>
   <div className="startrow">{owner?<>
    <button className="outline" disabled={members.length>=6} onClick={()=>session.send({type:'ADD_BOT'})}>＋ 添加 AI</button>
    <button className="gold" disabled={!ready} onClick={()=>session.send({type:'START'})}>开始对局</button>
   </>:<button className="gold" onClick={()=>session.send({type:'READY',ready:!me.ready})}>{me.ready?'取消准备':'准备入席'}</button>}</div>
   <div className="endrow">
    <button className="textual" onClick={()=>session.leave()}>离开牌桌</button>
    {owner&&!ready&&<small>{members.length<3?'至少3人，可添加 AI':'等待所有人准备'}</small>}
    {chronicle.patches.length>0&&owner&&<button className="textual" onClick={()=>{
      if(erase)session.send({type:'RESET_HISTORY'});setErase(!erase);
    }}>{erase?'确认抹去？':'重置桌史 · '+chronicle.patches.length}</button>}
   </div>
   {chronicle.patches.length>0&&<div className="law-note">桌沿刻痕　{chronicle.patches.slice(-3).map(p=>p.type==='CARVE'?p.inscription:p.definitionId+' '+(p.stamp==='SILVER'?'银印':'火漆')).join('　')}</div>}
  </section>
 </main>;
}
