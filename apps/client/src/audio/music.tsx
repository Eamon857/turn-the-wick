import {useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {session} from '../session.ts';
import {timing} from '../art.ts';
import {score} from './score.ts';
import {foley} from './foley.ts';
import {voice} from './voice.ts';
import {Mark} from '../icons.tsx';

const tracks=timing.score.tracks;
const clock=(s:number)=>Math.floor(s/60)+':'+String(s%60).padStart(2,'0');

export function Music({silence}:{silence:()=>void}){
  const [open,show]=useState(()=>new URLSearchParams(location.search).get('listen')==='1');
  const state=useSyncExternalStore(score.subscribe,score.snapshot);
  const host=useRef<HTMLSpanElement>(null);
  useEffect(()=>{
    let entered=false;
    const pause=()=>{foley.pause();score.pause();};
    const sync=()=>{
      const {packet,status}=session.snapshot();
      if(status==='dropped'){pause();return;}
      if(status==='idle'){
        if(entered){entered=false;foley.room(false);score.stop();}
        return;
      }
      entered=true;
      if(!packet||status!=='online')return;
      foley.room(true,packet.view?.lampMode==='BLUE');
      if(!document.hidden)score.follow(packet.view);
    };
    const speech=()=>{
      const active=voice.count()>0||voice.snapshot()!=='off'&&!voice.muted();
      score.conversation(active);foley.conversation(active);
    };
    const close=(e:PointerEvent)=>{if(!host.current?.contains(e.target as Node))show(false);};
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')show(false);};
    const hide=()=>{if(document.hidden)pause();};
    const muted=(event:StorageEvent)=>{if(event.key==='lantern.music'&&event.newValue==='off')score.stop();};
    const stop=session.subscribe(sync),leave=voice.subscribe(speech);
    document.addEventListener('visibilitychange',hide);
    window.addEventListener('pagehide',pause);
    window.addEventListener('storage',muted);
    window.addEventListener('pointerdown',close);
    window.addEventListener('keydown',escape);
    return ()=>{
      stop();leave();foley.room(false);score.stop();
      document.removeEventListener('visibilitychange',hide);
      window.removeEventListener('pagehide',pause);
      window.removeEventListener('storage',muted);
      window.removeEventListener('pointerdown',close);
      window.removeEventListener('keydown',escape);
    };
  },[]);
  const enabled=state.auto||!!state.title;
  return <span ref={host} className="score" data-sound-switch="" data-auto={state.auto}
    data-track={state.title??'off'} data-loading={state.loading}>
    <button className="music-button" aria-expanded={open} aria-pressed={enabled} aria-label="配乐" onClick={()=>show(!open)}>
      {enabled&&<span aria-hidden="true">♪ </span>}配乐
    </button>
    {open&&<span className="music-bill" role="group" aria-label="灯下曲目">
      <span className="bill-title"><Mark size={27}/>灯下曲目<button aria-label="收起配乐" onClick={()=>show(false)}>×</button></span>
      <small aria-live="polite">{state.failure||(
        state.loading?'正在取谱…':state.title?(state.auto?'随局 · ':'试听 · ')+tracks[state.title].title:
        state.auto?'随局播放中 · 静候下一拍':'点曲名可试听，开关和音量会记住')}</small>
      {(['halfmoon','intrigue'] as const).map((key,i)=>{
        const track=tracks[key],playing=state.title===key&&!state.auto;
        return <span className="tune" key={key}>
          <button aria-label={(playing?'停止试听':'试听')+track.title} className="tune-name" onClick={()=>playing?score.stop():score.preview(key)}>
            <span aria-hidden="true">{playing?'■':i?'贰':'壹'}</span>{track.title}
            <small>{clock(track.seconds)}</small>
          </button>
          <button className="tune-pick" aria-label={track.title+'从'+clock(track.featureAt)+'开始'} onClick={()=>score.preview(key,track.featureAt)}>
            {i?'拨弦':'合奏'} {clock(track.featureAt)}
          </button>
        </span>;
      })}
      <label>音量<input aria-label="配乐音量" type="range" min="0" max="100" value={state.level} onChange={e=>score.volume(Number(e.target.value))}/><span>{state.level}%</span></label>
      <span className="score-switches">
        <button aria-pressed={state.auto} onClick={()=>score.manual(!state.auto,session.snapshot().packet?.view??null)}>{state.auto?'关闭随局配乐':'随局配乐'}</button>
        <button onClick={()=>{score.manual(false);silence();}}>配乐音效全关</button>
      </span>
      <small>随局只在入席、分宝和结算时奏乐</small>
    </span>}
  </span>;
}
