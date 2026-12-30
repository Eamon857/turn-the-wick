import {createContext,useContext,useEffect,useMemo,useRef,useState} from 'react';
import type {PlayerViewState,CardDefinition,TablePacket} from '@codex-table/protocol/client';
import {session,type ConnectionState} from './session.ts';
import {cutReady,type Act,type Partition} from './controls.ts';
import {metrics,radians} from './art.ts';
import {foley} from './audio/foley.ts';

export type View=PlayerViewState;
export type GroupCard=View['treasurePiles'][number]['cards'][number];
export type Inspection={face?:CardDefinition;title:string;hint?:string;effect?:'sale'|'skill'|'secret'}|null;
export type Lens='play'|'across'|'hand'|'inspect';
export type Targets=Record<string,number[]>;
export interface Desk{
 markers:{current:((spots:Targets)=>void)|null};
 v:View;
 packet:TablePacket;
 state:ConnectionState;
 lens:Lens;
 look:(lens:Lens)=>void;
 selected:string;
 choose:(id:string)=>void;
 preview:(inspection:Inspection)=>void;
 partitions:Partition;
 move:(from:number,index:number,to:number)=>void;
 send:(act:Act)=>void;
 bid:number;
 bet:(n:number)=>void;
 touchBoard:boolean;
 stealth:boolean;
 hide:(secret:boolean)=>void;
}
export const DeskContext=createContext<Desk|null>(null);
export const useDesk=()=>useContext(DeskContext)!;
export function seatAngle(seat:number,self:number,n:number){
 // 第一人称镜头留出前景操作区，所有对座仍沿同一圆周，按席位顺时针排列。
 if(n<=2)return 0; // 等候室只有两位时互为正对席。
 const index=(seat-self+n)%n-1;
 const arc=radians(metrics.room.opponentArcDeg)*Math.min(1,.77+(n-3)*.23);
 return arc*(.5-index/(n-2));
}

export function useScreen(query:string){
 const condition=useMemo(()=>matchMedia(query),[query]);
 const [matches,resize]=useState(condition.matches);
 useEffect(()=>{
   const sync=()=>resize(condition.matches);
   sync();
   condition.addEventListener('change',sync);
   return ()=>condition.removeEventListener('change',sync);
 },[condition]);
 return matches;
}

export function useInteractions(state:ConnectionState){
 const packet=state.packet!,v=packet.view!;
 const markers=useRef<((spots:Targets)=>void)|null>(null);
 const [lens,look]=useState<Lens>('play');
 const [selected,choose]=useState('');
 const [inspection,preview]=useState<Inspection>(null);
 const [bid,bet]=useState(0);
 const [stealth,hide]=useState(false);
 const narrow=useScreen('(pointer:coarse), (max-width:'+metrics.camera.phoneWidth+'px), (max-height:540px)');
 const touchBoard=narrow&&v.phase==='BOARD'&&v.options.some(o=>o.type==='MOVE');
 const [draft,setDraft]=useState<{turn:string;groups:Partition}|null>(null);
 useEffect(()=>{choose('');preview(null);setDraft(null);bet(0);hide(false);look('play');},[v.phase,v.round,v.contestedPile]);
 const controls=useMemo<Desk>(()=>{
   // 回合投影与切分草稿同帧切换，不能把旧堆的引用带进暗选阶段。
   const cut=v.options.find(a=>a.type==='CUT_PILES');
   const partitions=cut?(draft?.turn===packet.turn?draft.groups:cut.partitions):[];
   return {
    v,packet,state,markers,selected,choose,preview,lens,look,bid,bet,touchBoard,stealth,hide,partitions,
    move(from,index,to){
      if(state.playing||to===from||!partitions[to]||!partitions[from]?.[index])return;
      const groups=partitions.map(g=>[...g]);
      const card=groups[from]!.splice(index,1)[0]!;
      if(!groups[from]!.length)groups[from]!.push(groups[to]!.pop()!);
      groups[to]!.push(card);
      foley.play('slam');setDraft({turn:packet.turn,groups});
    },
    send(action){
      if(session.snapshot().packet?.turn!==packet.turn||!session.offers(packet.turn,action))return;
      if(action.type==='CUT_PILES'){
        if(!cutReady(v,partitions)){session.notify('先把一张暗牌移到另一堆');return;}
        action={...action,partitions};
      }
      if(action.type==='USE_CARD'||action.type==='CUT_PILES'||action.type==='INTERRUPT')foley.play('slam');
      if(action.type==='SELECT_PILE'||action.type==='TAKE_PILE')foley.play('paper');
      preview(null);
      session.act(packet.turn,action);
    }
   };
 },[v,packet,state,selected,lens,draft,bid,stealth,touchBoard]);
 return {controls,inspection};
}
