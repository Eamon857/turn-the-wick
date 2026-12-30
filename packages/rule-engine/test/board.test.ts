import {it,describe,expect} from 'vitest';
import {GameStateSchema,PlayerViewStateSchema,type GameState,type PlayerAction} from '@codex-table/protocol';
import {applyAction,IllegalAction,newGame,optionsFor,project,projectEvents,sandboxLaws,type Seat} from '../src/index.ts';
import {distance,openBoard,reachable,resolveControl,collapse} from '../src/extensions/board_v15/board.ts';

function board(laws=sandboxLaws,count=3){
 const s=newGame({seed:'anneau',count,laws});
 openBoard(s);
 return s;
}
function choose(s:GameState,seat:Seat,f:(o:PlayerAction)=>boolean){
 const act=optionsFor(s,seat).find(f);
 expect(act).toBeDefined();
 return applyAction(s,act);
}

describe('WPL-04 · 木骰与争位',()=>{
 it('先投后放，点数不能由浏览器提交，同点按掌灯顺序，落选者获盾',()=>{
   let s=board();s.lampkeeperSeat=2;
   expect(()=>applyAction(s,{type:'PLACE_WORKER',seat:1,workshop:'MINT'})).toThrow(IllegalAction);
   expect(()=>applyAction(s,{type:'ROLL_DIE',seat:1,die:6})).toThrow(IllegalAction);
   for(const n of [3,1,2] as const){
     const t=applyAction(s,{type:'ROLL_DIE',seat:n});
     s=t.state;
     expect(t.events[0]).toMatchObject({type:'ROLL_DIE',seat:n,die:s.boardState!.pieces[n-1]!.die});
     expect(()=>applyAction(s,{type:'ROLL_DIE',seat:n})).toThrow(IllegalAction);
     s.boardState!.pieces[n-1]!.die=n===3?4:6;
     s=applyAction(s,{type:'PLACE_WORKER',seat:n,workshop:'MINT'}).state;
     if(n!==2)expect(optionsFor(s,n)).toEqual([]);
   }
   expect(s.players.map(p=>p.gold)).toEqual([6,8,6]);
   expect(s.players.map(p=>p.shield)).toEqual([1,0,1]);
   expect(optionsFor(s,1).every(a=>a.type==='MOVE')).toBe(true);
 });
 it('齿轮多走一步，净化不会洗成负数',()=>{
   let s=board();
   s.players[2]!.corruption=1;
   for(const n of [1,2,3] as const){
     s=applyAction(s,{type:'ROLL_DIE',seat:n}).state;
     s=applyAction(s,{type:'PLACE_WORKER',seat:n,workshop:n===1?'GEAR':n===2?'MINT':'WARD'}).state;
   }
   expect(s.players[0]!.fuel).toBe(3);
   expect(s.players[2]!.corruption).toBe(0);
   expect(optionsFor(s,1).some(a=>a.type==='MOVE'&&distance(a.to)===0)).toBe(true);
   expect(optionsFor(s,2).some(a=>a.type==='MOVE'&&distance(a.to)===0)).toBe(false);
 });
});

describe('MOV-01 / 17 / 24 · 沙盘与暗行',()=>{
 it('隐蔽移动只下发本席坐标，花一油净一蚀，不计拓印',()=>{
   let s=board(['abyss','control']);
   s.players[0]!.corruption=3;
   const step=choose(s,1,a=>a.type==='MOVE'&&a.hidden&&a.to.q===2&&a.to.r===1);s=step.state;
   expect(s.players[0]).toMatchObject({fuel:1,corruption:2});
   expect(project(s,1).boardState!.pieces[0]!.at).toEqual({q:2,r:1});
   const other=PlayerViewStateSchema.parse(project(s,2));
   expect(other.boardState!.pieces[0]).toMatchObject({at:null,hidden:true,influence:0});
   expect(projectEvents(s,step.events,2).find(e=>e.type==='MOVE')).toMatchObject({seat:1,to:null});
   expect(optionsFor(s,1)).toHaveLength(0);
   expect(()=>applyAction(s,{type:'MOVE',seat:2,to:{q:3,r:0},hidden:false})).toThrow(IllegalAction);
   s.players[1]!.fuel=0;
   expect(optionsFor(s,2).some(a=>a.type==='MOVE'&&a.hidden)).toBe(false);
 });
 it('半径三共三十七格，外圈消失后落子入心，已撤离者不受蚀',()=>{
   const s=board(['abyss']);
   const b=s.boardState!;
   b.pieces[0]!.at={q:0,r:-3};b.pieces[1]!.at={q:3,r:-2};
   s.round=4;s.players[1]!.retirement={status:'RETIRED',round:4};
   expect(b.tiles).toHaveLength(37);
   for(const n of [19,7,1]){
    collapse({state:s,events:[]});
    expect(b.tiles).toHaveLength(n);
    expect(b.tiles.every(t=>distance(t.at)<=b.radius)).toBe(true);
    GameStateSchema.parse(s);
   }
   expect(s.players[0]!.corruption).toBe(1);expect(s.players[1]!.corruption).toBe(0);
   expect(b.pieces.every(p=>distance(p.at)===0)).toBe(true);
   expect(reachable(s,b.pieces[0]!)).toEqual([{q:0,r:0}]);
 });
});

describe('ARC-02 / 07 · 多数与控制区',()=>{
 it('踩入敌方控制格可以停下，不可再穿过它直达中心',()=>{
   const s=board();
   const b=s.boardState!,p=b.pieces[0]!;
   p.worker='GEAR';p.die=6;
   const tile=b.tiles.find(x=>x.at.q===1&&x.at.r===0)!;
   expect(reachable(s,p)).toContainEqual({q:0,r:0});
   tile.owner=3;tile.strength=2;
   expect(reachable(s,p)).toContainEqual(tile.at);
   expect(reachable(s,p)).not.toContainEqual({q:0,r:0});
 });
 it('同处中心无人胜出，原领主破平，暗行者不参与争夺',()=>{
   const s=board(['control','abyss']);
   const b=s.boardState!;
   const origin=b.tiles.find(t=>distance(t.at)===0)!;
   for(const p of b.pieces){p.moved=true;p.at={q:0,r:0};}
   resolveControl(s);expect(origin.owner).toBeNull();
   origin.owner=3;resolveControl(s);expect(b.pieces[2]!.influence).toBe(2);
   b.pieces[2]!.hidden=true;b.pieces[0]!.hidden=true;
   resolveControl(s);expect(origin.owner).toBe(2);expect(b.pieces[1]!.influence).toBe(2);
 });
});
