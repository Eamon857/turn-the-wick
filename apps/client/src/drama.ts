import type { DramaEvent, TablePacket, PlayerViewState } from '@codex-table/protocol/client';
import {timing} from './art.ts';
import {score} from './audio/score.ts';
import {foley,type Cue} from './audio/foley.ts';

export type Beat={event:DramaEvent;time:number;combo:number};
const sounds:Record<DramaEvent['type'],Cue>={
  REVEAL_CARD:'paper', APPLY_TAG_COMBO:'bell',TRANSFER_CORRUPTION:'lamp',TRIGGER_CURSE:'seal',
  CHANGE_GOLD:'chip',SPEND_CHARGE:'chip',RELIC_SHATTERED:'sand',INSTALL_RELIC:'slam',OPEN_BOX:'lever',
  BAR_THE_DOOR:'lever',INTERRUPT:'slam',USE_POWER:'bell',SPREAD_TAINT:'lamp',BRIBE:'chip',
  LOOT:'chip',PACT:'seal',ROLL_DIE:'knock',PLACE_WORKER:'slam',MOVE:'seal',COLLAPSE:'sand',ELIMINATE:'knock',
  CROWN:'bell',RETIRE:'lever',AWARD_PILE:'paper',GRANT_COMPENSATION:'chip',SET_LAMP:'lamp',
};
export const beatGap=(combo:number)=>Math.max(timing.dramaCascade.minIntervalMs,
  timing.dramaCascade.initialIntervalMs*timing.dramaCascade.decayFactor**combo);

// 演出只重现公开变化，不参与胜负裁决。牌面、金币、终局名单逐步出现，播放完后校准服务器快照。
function visualStep(last:PlayerViewState,next:PlayerViewState,e:DramaEvent):PlayerViewState{
  if(e.type==='SET_LAMP'){
    // 只有本席已经拿到的标记才能跟随蓝灯波前出现，关灯时立即撤下。
    const turning=next.phase==='SPLIT'&&last.phase==='SPLIT'&&next.round===last.round;
    const treasurePiles=turning?next.treasurePiles:e.mode==='BLUE'?last.treasurePiles:
      last.treasurePiles.map(p=>({...p,cards:p.cards.map(c=>c.visibility==='HINT'?{visibility:'HIDDEN' as const}:c)}));
    return {...last,lampMode:e.mode,treasurePiles};
  }
  if(e.type==='CHANGE_GOLD'){
    const update=<T extends {seat:number;gold:number}>(p:T)=>p.seat===e.seat?{...p,gold:p.gold+e.delta}:p;
    return {...last,self:update(last.self),opponents:last.opponents.map(update)};
  }
  if(e.type==='REVEAL_CARD')return {...last,faces:next.faces,
    crisisBox:{faceDownCount:Math.max(0,last.crisisBox.faceDownCount-1),revealed:[...last.crisisBox.revealed,e.card]}};
  return last;
}

export class DramaSequencer{
  private queue:{packet:TablePacket;received:number}[]=[];
  private last:TablePacket|null=null;
  private active=false;
  private generation=0;
  speed=1;
  private update:(p:TablePacket,beat:Beat|null,playing:boolean)=>void;
  constructor(update:(p:TablePacket,beat:Beat|null,playing:boolean)=>void){this.update=update;}
  enqueue(packet:TablePacket){
    if(!packet.view||packet.view.gameId!==this.last?.view?.gameId){
      this.clear();this.last=packet;this.update(packet,null,false);return;
    }
    this.queue.push({packet,received:performance.now()});
    if(!this.active)void this.drain(this.generation);
  }
  clear(){this.generation++;this.active=false;this.last=null;this.queue=[];}
  private async drain(id:number){
    this.active=true;
    const sleep=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms));
    while(this.queue.length&&id===this.generation){
      const {packet,received}=this.queue.shift()!;
      let scene=this.last!.view!;
      let cascade=0;
      for(const event of packet.beats){
        const fast=packet.view?.phase==='REACT'||this.queue.some(p=>p.packet.view?.phase==='REACT');
        const speed=Math.max(1,this.speed)*(fast?5:this.queue.length>1?3:1);
        if(event.type==='OPEN_BOX'||event.type==='BAR_THE_DOOR'){
          score.suspense();foley.duck();
          await sleep(timing.suspenseSilenceLeadMs);
          if(id!==this.generation)return;
        }
        const combo=event.type==='APPLY_TAG_COMBO'?cascade++:0;
        foley.play(sounds[event.type],Math.min(timing.dramaCascade.maxSemitoneBoost,
          combo*timing.dramaCascade.pitchSemitoneStep));
        scene=visualStep(scene,packet.view!,event);
        this.update({...this.last!,view:scene},{event,time:performance.now(),combo},true);
        const duration=event.type==='APPLY_TAG_COMBO'?beatGap(combo):
          event.type==='REVEAL_CARD'?timing.revealMs:
          event.type==='COLLAPSE'?timing.sand.collapseMs:
          event.type==='ROLL_DIE'&&event.seat===scene.self.seat?timing.sand.tossMs:
          event.type==='PLACE_WORKER'&&event.seat===scene.self.seat?timing.sand.diceMoveMs:timing.beatMs;
        await sleep(Math.max(20,duration/speed));
        if(id!==this.generation)return;
      }
      this.last=packet;
      this.update({...packet,remainingMs:Math.max(0,packet.remainingMs-(performance.now()-received))},null,this.queue.length>0);
    }
    if(id===this.generation)this.active=false;
  }
}
