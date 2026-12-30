import {useEffect,useState,useSyncExternalStore} from 'react';
import {session} from '../session.ts';
import {voice} from './voice.ts';

export function Call(){
 const [open,show]=useState(false);
 const state=useSyncExternalStore(voice.subscribe,voice.snapshot);
 const count=useSyncExternalStore(voice.subscribe,voice.count);
 const muted=useSyncExternalStore(voice.subscribe,voice.muted);
 useEffect(()=>{
   const sync=session.subscribe(voice.sync);
   const dismiss=(e:PointerEvent)=>{if(!(e.target as HTMLElement).closest('.call,.notice'))show(false);};
   window.addEventListener('pointerdown',dismiss);
   const keys=(e:KeyboardEvent)=>{if(e.key==='Escape')show(false);};
   window.addEventListener('keydown',keys);
   window.addEventListener('pagehide',voice.stop);
   return ()=>{
     window.removeEventListener('pointerdown',dismiss);
     window.removeEventListener('keydown',keys);
     window.removeEventListener('pagehide',voice.stop);
     sync();voice.stop();
   };
 },[]);
 const connected=state==='livekit'||state==='mesh';
 const status=state==='starting'?'正在接入语音':state==='off'?'麦克风已关':
   (state==='livekit'?'LiveKit':'WebRTC')+(count?' · 已接通 '+count+' 人':' · 等待同席');
 return <span className="call" data-speech={state} data-remote={count}>
   <button aria-label="语音设置" aria-expanded={open} onClick={()=>show(!open)}>{connected?muted?'静麦':'通话':state==='starting'?'接入中':'语音'}</button>
   {open&&<span className="voice-menu">
     <small aria-live="polite">席间传声　{status}</small>
     {state==='off'?<button onClick={()=>void voice.start()}>打开麦克风</button>:<>
       {connected&&<button onClick={voice.mute}>{muted?'恢复发言':'暂时静麦'}</button>}
       <button onClick={voice.stop}>{connected?'退出语音':'取消接入'}</button>
     </>}
     <button onClick={voice.test}>试听方位</button>
   </span>}
 </span>;
}
