import {it,describe,expect} from 'vitest';
import {GameStateSchema,DramaEventSequenceSchema,PlayerViewStateSchema,type DramaEvent,type PlayerAction} from '@codex-table/protocol';
import {
  newGame,project,projectEvents,optionsFor,applyAction,replay,stateHash,standardLaws,sandboxLaws,IllegalAction,pendingSeats,selectLaws,catalog,
} from '../src/index.ts';

const veteran=['orders','follow','pact'];
const spy=['traitor','cancel','lens'];
for (const laws of [standardLaws,sandboxLaws,veteran,spy,['cancel','echo','traitor']]){
  describe('完整重放 '+laws.join(' / '),()=>{
    it.each([3,4,5,6])('%i 人逐次检查快照、视图和原子事件',count=>{
      const cfg={count,laws,seed:'range-'+count};
      let s=newGame(cfg);
      const inputs:PlayerAction[]=[],beats:DramaEvent[]=[];
      const phases=new Set<string>();
      while(s.phase!=='FINALE'){
        expect(inputs.length).toBeLessThan(600);
        phases.add(s.phase);
        const seat=pendingSeats(s)[0]!;
        const v=PlayerViewStateSchema.parse(project(s,seat));
        // 老手预设第一轮先卖一张牌，让下一席真正执行跟风。
        const opening=laws.includes('follow')&&s.phase==='BUILD'&&s.round===1
          ? v.options.find(o=>o.type==='FOLLOW'||seat===1&&o.type==='USE_CARD'&&o.use.mode==='LOOT')
          : undefined;
        const a=opening??v.options.find(o=>o.type==='STAY'||o.type==='USE_CARD'&&o.use.mode==='CRISIS_OR_INTERRUPT'||o.type==='BRIBE'&&o.offer.status==='LOCK')??v.options[0]!;
        const before=JSON.stringify(s);
        const t=applyAction(s,a);
        expect(JSON.stringify(s)).toBe(before);
        inputs.push(a);beats.push(...t.events);
        s=GameStateSchema.parse(t.state);
      }
      expect(s.results.filter(r=>r.won)).toHaveLength(1);
      expect(s.results.filter(r=>r.eliminated)).toHaveLength(1);
      expect(s.results.find(r=>r.eliminated)!.revealedTaint).toBe(Math.max(...s.players.map(p=>p.corruption)));
      expect(phases.has('CONFLICT')).toBe(true);
      expect(phases.has('REACT')).toBe(true);
      expect(phases.has('PACT')).toBe(laws.includes('pact')||laws.includes('traitor'));
      expect(inputs.some(a=>a.type==='FOLLOW')).toBe(laws.includes('follow'));
      expect(inputs.some(a=>a.type==='SEALED_BID')).toBe(laws.includes('cancel'));
      expect(s.results.filter(r=>r.traitor)).toHaveLength(Number(laws.includes('traitor')));
      if(laws===sandboxLaws){
        expect(phases.has('BOARD')).toBe(true);
        expect(beats.filter(e=>e.type==='COLLAPSE').length).toBeGreaterThanOrEqual(2);
      }
      DramaEventSequenceSchema.parse(beats);
      const again=replay(cfg,JSON.parse(JSON.stringify(inputs)));
      expect(stateHash(again.state)).toBe(stateHash(s));
      expect(again.events).toStrictEqual(beats);
    });
  });
}

describe('阶段与权限',()=>{
 it('只允许当前掌灯人切完所有牌，每张一次',()=>{
  const s=newGame({count:4,seed:9});
  const cut=optionsFor(s,1).find(o=>o.type==='CUT_PILES')!;
  const before=stateHash(s);
  expect(()=>applyAction(s,{...cut,seat:2})).toThrow(IllegalAction);
  expect(()=>applyAction(s,{...cut,partitions:cut.partitions.slice(1)})).toThrow(IllegalAction);
  cut.partitions[0]![0]!.index=888;
  expect(()=>applyAction(s,cut)).toThrow(IllegalAction);
  expect(()=>applyAction(s,{type:'PULL_LEVER',seat:1})).toThrow(IllegalAction);
  expect(()=>applyAction(s,{type:'SELECT_PILE',seat:1,pileId:'unknown'})).toThrow(IllegalAction);
  expect(stateHash(s)).toBe(before);
 });
 it('隐藏手牌、持久污点、暗箱、额头反拿与蓝光按座位裁剪',()=>{
  const s=newGame({count:3,seed:123});
  const [me,other]=s.players;
  other!.corruption=593719;
  me!.foreheadCardId=me!.hand[0]!.cardId;
  const t=applyAction(s,{type:'SET_LAMP_FILTER',seat:1,mode:'BLUE'});
  const a=PlayerViewStateSchema.parse(project(t.state,1));
  const b=PlayerViewStateSchema.parse(project(t.state,2));
  const data=JSON.stringify(a);
  for(const c of [...other!.hand,...s.crisisBox.faceDown,...s.treasureDeck])expect(data).not.toContain(c.cardId);
  expect(data).not.toContain('593719');
  expect(data).not.toContain(me!.foreheadCardId);
  expect(a.self.hand[0]).toBe('REDACTED');
  expect(b.opponents[0]!.foreheadFace?.definitionId).toBe(me!.hand[0]!.definitionId);
  expect(a.self.fuel).toBe(me!.fuel-1);
  expect(a.treasurePiles[0]!.cards[1]!.visibility).toBe('HINT');
  expect(b.treasurePiles[0]!.cards[1]!.visibility).toBe('HIDDEN');
  expect(projectEvents(s,[{type:'REVEAL_CARD',seq:1,card:other!.hand[0]!}],1)).toEqual([]);
 });
 it('已暗选者不能反悔，其他人看不到选择',()=>{
  let s=newGame({count:4,seed:'p'});
  s=applyAction(s,optionsFor(s,1)[0]).state;
  const a=optionsFor(s,2)[0]!;
  s=applyAction(s,a).state;
  expect(project(s,3).myChoice).toBeNull();
  expect(project(s,2).myChoice).toBeTruthy();
  expect(()=>applyAction(s,a)).toThrow(IllegalAction);
 });
 it('六人开局不复用牌，增加种子变化',()=>{
  expect(stateHash(newGame({seed:11,count:6}))).not.toBe(stateHash(newGame({seed:12,count:6})));
  expect(()=>newGame({seed:1,count:7})).toThrow();
  expect(()=>newGame({seed:1,count:2})).toThrow();
  expect(()=>selectLaws(['cancel','cancel'])).toThrow();
  expect(()=>selectLaws([...sandboxLaws,'traitor'])).toThrow();
  expect(()=>selectLaws(['bad'])).toThrow();
  expect(new Set(catalog.map(l=>l.chapter)).size).toBe(13);
  expect(new Set(catalog.map(l=>l.id)).size).toBe(14);
  expect(newGame({count:3,seed:1}).activeLaws.map(l=>l.id)).toEqual(standardLaws);
  for(const n of [0,1,2,3]){
    const s=GameStateSchema.parse(newGame({count:3,seed:1,laws:veteran.slice(0,n)}));
    expect(s.activeLaws).toHaveLength(n);
  }
 });
});
