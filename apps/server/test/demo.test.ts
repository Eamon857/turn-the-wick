import {expect,it} from 'vitest';
import {choose,randomStream} from '@codex-table/sim-bots';
import {DemoGame} from '../src/demo.ts';

it.each(['practice','classic','sand'] as const)('离线试玩 · %s 从第一张牌到终局', mode=>{
 const host=new DemoGame(mode,'小满',8401);
 const rng=randomStream(15);
 const phases=new Set<string>();
 for(let i=0;i<550;i++){
   const packet=host.packet();
   const v=packet.view!;
   expect(v.self.seat).toBe(1);
   expect(packet.canInscribe).toBe(false);
   expect(v).not.toHaveProperty('seed');
   phases.add(v.phase);
   if(v.phase==='FINALE'){
     expect(v.results).toHaveLength(mode==='practice'?3:4);
     expect(host.delay()).toBeNull();
     expect(phases.has('BOARD')).toBe(mode==='sand');
     if(mode==='practice')expect(v.round).toBe(2);
     return;
   }
   if(!v.options.length){
     expect(host.delay()).not.toBeNull();
     expect(host.tick()).toBe(true);
     continue;
   }
   const action=mode==='practice'?v.options.find(a=>a.type==='BRIBE'&&a.offer.status==='LOCK')??v.options[0]!:
     choose(v,'Cautious',rng);
   if(mode==='practice'&&action.type==='CUT_PILES'){
     const [first,second]=action.partitions;
     while(first!.length>1)second!.push(first!.pop()!);
   }
   host.command({type:'ACTION',turn:packet.turn,action});
 }
 throw Error('未能进入结算');
});
it('离线试玩 · 拒绝其他座位、失效操作和未拨灯跳步',()=>{
 const host=new DemoGame('practice','小满',2);
 const {turn,view}=host.packet();
 const action=view!.options[0]!;
 expect(()=>host.command({type:'ACTION',turn,action:{...action,seat:2}})).toThrow();
 expect(()=>host.command({type:'ACTION',turn:'stale',action})).toThrow();
 expect(()=>host.command({type:'ACTION',turn,action:{type:'PASS_BUILD',seat:1}})).toThrow();
 expect(host.packet().view!.revision).toBe(0);
});
