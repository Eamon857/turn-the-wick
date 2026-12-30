import type { BoardState, GameState, Hex, PlayerAction, Workshop } from '@codex-table/protocol';
import {active,at,beat,gold,requireRule,switchPhase,taint,type Seat,type Step} from '../../model.ts';
import {has} from '../../laws.ts';
import {nextInt} from '../../random.ts';
type Piece=BoardState['pieces'][number];
type Tile=BoardState['tiles'][number];
const directions:Hex[]=[{q:1,r:0},{q:0,r:1},{q:-1,r:1},{q:-1,r:0},{q:0,r:-1},{q:1,r:-1}];
const same=(a:Hex,b:Hex)=>a.q===b.q&&a.r===b.r;
export const distance=(a:Hex)=>Math.max(Math.abs(a.q),Math.abs(a.r),Math.abs(a.q+a.r));

export function makeBoard(s:GameState):BoardState{
  const tiles:Tile[]=[];
  for(let q=-3;q<=3;q++)for(let r=-3;r<=3;r++){
    if(distance({q,r})>3)continue;
    tiles.push({at:{q,r},owner:null,strength:0,engraved:q===0&&r===0});
  }
  return {version:'1.5',radius:3,tiles,pieces:s.players.map((p,i)=>{
    const dir=directions[Math.floor(i*6/s.players.length)]!;
    return {seat:p.seat,at:{q:dir.q*2,r:dir.r*2},hidden:false,die:null,worker:null,influence:0,moved:false};
  })};
}

export function openBoard(s:GameState){
  switchPhase(s,'BOARD');
  const b=s.boardState!;
  for(const p of b.pieces){
    p.die=null; p.worker=null;
    p.moved=at(s,p.seat).retirement.status==='RETIRED';
  }
}

const jobs: Workshop[]=['MINT','GEAR','WARD'];
function workerRounds(s:GameState){
  return has(s,'workshop') && s.boardState!.pieces.some(p=>!p.moved&&!p.worker);
}
function best(s:GameState,job:Workshop){
  const priority=(seat:Seat)=>(seat-s.lampkeeperSeat+s.players.length)%s.players.length;
  return s.boardState!.pieces.filter(p=>p.worker===job)
    .sort((a,b)=>b.die!-a.die!||priority(a.seat)-priority(b.seat))[0];
}
function payWorkers(t:Step){
  for(const job of jobs){
    const leader=best(t.state,job);
    if(!leader)continue;
    const player=at(t.state,leader.seat);
    if(job==='MINT')gold(t,player,2);
    if(job==='WARD')taint(t,player,-2);
    if(job==='GEAR')player.fuel++;
    for(const p of t.state.boardState!.pieces)if(p.worker===job&&p!==leader)at(t.state,p.seat).shield++;
  }
}

export function reachable(s:GameState,piece:Piece){
  const b=s.boardState!;
  const max=best(s,'GEAR')?.seat===piece.seat?2:1;
  const cells:Hex[]=[piece.at];
  let frontier=[piece.at];
  // 进入敌方控制区后必须停止前进。可原地固守，即使沙盘只剩中心也有合法行动。
  for(let step=0;step<max;step++){
    const next:Hex[]=[];
    for(const p of frontier)for(const dir of directions){
      const to={q:p.q+dir.q,r:p.r+dir.r};
      const tile=b.tiles.find(t=>same(t.at,to));
      if(!tile || cells.some(c=>same(c,to)))continue;
      cells.push(to);
      if(!has(s,'control')||tile.owner===null||tile.owner===piece.seat)next.push(to);
    }
    frontier=next;
  }
  return cells;
}
export function boardOptions(s:GameState,seat:Seat):PlayerAction[]{
  const p=s.boardState!.pieces.find(p=>p.seat===seat)!;
  if(p.moved)return [];
  if(workerRounds(s)){
    if(p.worker)return [];
    if(p.die===null)return [{type:'ROLL_DIE',seat}];
    return jobs.map(workshop=>({type:'PLACE_WORKER',seat,workshop}));
  }
  const hidden=has(s,'abyss')&&at(s,seat).fuel>0;
  return reachable(s,p).flatMap(to=>(hidden?[false,true]:[false]).map((hide):PlayerAction=>({type:'MOVE',seat,to,hidden:hide})));
}

export function resolveControl(s:GameState){
  const b=s.boardState!;
  // 每格比较驻守与周围六格的可见兵力。近邻各一票，驻足两票，旧领主额外一票。
  for(const tile of b.tiles){
    const onSite=b.pieces.filter(p=>p.moved&&!p.hidden&&same(p.at,tile.at)&&at(s,p.seat).retirement.status==='ACTIVE');
    if(!onSite.length)continue;
    const gains = b.pieces.filter(p=>!p.hidden&&at(s,p.seat).retirement.status==='ACTIVE')
      .map(p=>{
        const d=distance({q:p.at.q-tile.at.q,r:p.at.r-tile.at.r});
        const count=(d===0?2:d===1?1:0)+(p.seat===tile.owner?1:0);
        return {p,count};
      }).sort((a,b)=>b.count-a.count);
    tile.engraved=true;
    const winner=gains[0]!;
    if(winner.count===gains[1]?.count)continue;
    tile.owner=winner.p.seat;
    tile.strength=winner.count;
    if(has(s,'control'))winner.p.influence+=distance(tile.at)===0?2:1;
  }
}

export function collapse(t:Step){
  const b=t.state.boardState!;
  if(b.radius===0)return;
  b.radius--;
  b.tiles=b.tiles.filter(h=>distance(h.at)<=b.radius);
  beat(t,{type:'COLLAPSE',radius:b.radius});
  for(const p of b.pieces){
    if(distance(p.at)<=b.radius)continue;
    const actor=at(t.state,p.seat);
    if(actor.retirement.status==='ACTIVE')taint(t,actor,1);
    p.at={q:0,r:0};
  }
}

type Move=Extract<PlayerAction,{type:'ROLL_DIE'|'PLACE_WORKER'|'MOVE'}>;
export function boardAction(t:Step,a:Move){
  const s=t.state, b=s.boardState;
  requireRule(b,'沙盘未启用');
  const piece=b.pieces.find(p=>p.seat===a.seat)!;
  if(a.type==='ROLL_DIE'){
    piece.die=([1,2,3,4,5,6] as const)[nextInt(s,6)]!;
    beat(t,{type:'ROLL_DIE',seat:a.seat,die:piece.die});
  }else if(a.type==='PLACE_WORKER'){
    piece.worker=a.workshop;
    beat(t,{type:'PLACE_WORKER',seat:a.seat,workshop:a.workshop});
    if(!workerRounds(s))payWorkers(t);
  }else{
    const actor=at(s,a.seat);
    piece.at=a.to;
    piece.moved=true;
    piece.hidden=a.hidden;
    // 暗行不拓印、不争多数，也不广播落点。以一滴油抵消一蚀。
    if(a.hidden){actor.fuel--;taint(t,actor,-1);}
    else if(!b.tiles.find(h=>same(h.at,a.to))?.engraved)piece.influence++;
    beat(t,{type:'MOVE',seat:a.seat,to:a.hidden?null:a.to});
  }
  if(!active(s).every(p=>b.pieces.some(c=>c.seat===p.seat&&c.moved)))return false;
  resolveControl(s);
  if(has(s,'abyss')&&[3,5,7].includes(s.round))collapse(t);
  return true;
}
