import type {DramaEvent} from '@codex-table/protocol/client';
import timing from '../../../../specs/tech-art/juice_timings.json' with {type:'json'};
import metrics from '../../../../specs/tech-art/table_metrics.json' with {type:'json'};

const gesture=timing.gesture;

// 只跟随正在播放的公开一拍。看不到手牌、按键、暗蚀或下一帧结果。
export function pleasedBy(event:DramaEvent,seat:number):boolean{
 return (event.type==='CROWN'||event.type==='APPLY_TAG_COMBO'||(event.type==='CHANGE_GOLD'&&event.delta>=2))&&event.seat===seat;
}

export function smileAt(elapsedMs:number){
 if(elapsedMs<0||elapsedMs>=gesture.smileMs)return 0;
 const t=elapsedMs<gesture.smilePeakMs?elapsedMs/gesture.smilePeakMs:
  (gesture.smileMs-elapsedMs)/(gesture.smileMs-gesture.smilePeakMs);
 return t*t*(3-2*t);
}

export function eyelids(ms:number,smile:number){
 const blink=ms<gesture.blinkMs?Math.sin(ms*Math.PI/gesture.blinkMs)**2:0;
 return Math.max(blink,smile*metrics.avatarIkLimits.smileEyeClosure);
}
