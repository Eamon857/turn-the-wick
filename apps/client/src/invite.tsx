import {useEffect,useMemo,useRef,useState} from 'react';
import qrcode from 'qrcode-generator';
import {session} from './session.ts';

export function makeInvitation(code:string,address:string,host?:string){
 const url=new URL(address);
 url.search='';url.hash='';
 if(['localhost','127.0.0.1','[::1]'].includes(url.hostname)&&host&&
   /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(host)&&
   host.split('.').length===4&&host.split('.').every(n=>/^\d{1,3}$/.test(n)&&Number(n)<256))url.hostname=host;
 url.searchParams.set('room',code);
 return url.toString();
}

function Code({text}:{text:string}){
 const graphic=useMemo(()=>{
    const qr=qrcode(0,'M');qr.addData(text);qr.make();
    const size=qr.getModuleCount();
    let path='';
    for(let y=0;y<size;y++)for(let x=0;x<size;x++)if(qr.isDark(y,x))path+='M'+x+' '+y+'h1v1h-1Z';
    return {path,size:size+8};
 },[text]);
 return <svg role="img" aria-label="扫码入席" viewBox={'-4 -4 '+graphic.size+' '+graphic.size} shapeRendering="crispEdges">
   <path d={graphic.path} fill="currentColor"/>
 </svg>;
}

export function Invite({code}:{code:string}){
 const base=import.meta.env.VITE_INVITE_ORIGIN||location.href;
 const [host,setHost]=useState<string>();
 const [open,show]=useState(false);
 const [select,mark]=useState(false);
 const input=useRef<HTMLInputElement>(null);
 const [gate,setGate]=useState('');
 const privateSite=import.meta.env.VITE_INVITE_ONLY==='1';
 const link=gate?location.origin+gate+(session.sharedTable?'':'/'+code):makeInvitation(code,base,host);
 useEffect(()=>{
   if(!privateSite)return;
   const controller=new AbortController();
   void fetch('/invite-path',{signal:controller.signal,cache:'no-store'}).then(r=>r.text()).then(path=>{
     if(/^\/i\/[A-Za-z0-9_-]{28,64}$/.test(path))setGate(path);
   }).catch(()=>undefined);
   return ()=>controller.abort();
 },[privateSite]);
 useEffect(()=>{
   if(!['localhost','127.0.0.1','[::1]'].includes(location.hostname)||import.meta.env.VITE_INVITE_ORIGIN)return;
   const cancel=new AbortController();
   void fetch('/invite-host',{signal:cancel.signal,cache:'no-store'}).then(r=>r.json())
    .then(data=>{if(data?.host)setHost(data.host);}).catch(()=>undefined);
   return ()=>cancel.abort();
 },[]);
 useEffect(()=>{if(select&&open){input.current?.focus();input.current?.select();mark(false);}},[select,open]);
 const copy=async()=>{
   try{await navigator.clipboard.writeText(link);session.notify('邀请链接已复制');}
   catch{show(true);mark(true);session.notify('长按复制下方链接，或让好友扫码');}
 };
 return <>
  <div className="invitation">
   <span>桌号</span><strong data-testid="room-code">{code}</strong>
   <button disabled={privateSite&&!gate} onClick={()=>void copy()}>复制邀请链接</button>
   <button disabled={privateSite&&!gate} onClick={()=>show(!open)} aria-expanded={open}>{open?'收起':'扫码'}</button>
  </div>
  {open&&<div className="invite-slip">
   <Code text={link}/>
   <div><b>{host||/^https?:\/\/(10\.|192\.168\.|172\.)/.test(link)?'同一网络内扫码':'请好友扫码'}</b>
    <small>也可直接发送此链接</small>
    <input ref={input} className="share" readOnly aria-label="邀请链接" value={link} onFocus={e=>e.target.select()}/>
   </div>
  </div>}
 </>;
}
