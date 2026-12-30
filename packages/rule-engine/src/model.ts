import type { DramaEvent, GameState, PlayerAction, PlayerViewState } from '@codex-table/protocol';

export type Player = GameState['players'][number];
export type Seat = Player['seat'];
export type Card = Player['hand'][number];
export type Pile = GameState['treasurePiles'][number];
export type Phase = GameState['phase'];
export type Source = Extract<PlayerAction, {type:'CUT_PILES'}>['partitions'];
export type Visible = PlayerViewState;
export type Step = { state: GameState; events: DramaEvent[] };
type WithoutSequence<T> = T extends DramaEvent ? Omit<T, 'seq'> : never;
export function beat(t: Step, event: WithoutSequence<DramaEvent>) {
  t.events.push({ ...event, seq: ++t.state.seq });
}

export class IllegalAction extends Error {}
export function requireRule(ok: unknown, reason: string): asserts ok {
  if (!ok) throw new IllegalAction(reason);
}
export function at(s: GameState, seat: Seat) {
  const p = s.players.find(p => p.seat === seat);
  requireRule(p, '该座位不在本局');
  return p;
}
export function active(s: GameState) {
  return s.players.filter(p => p.retirement.status === 'ACTIVE');
}
export function clockwise(s: GameState, seat: Seat) {
  const list = active(s);
  return [...list.filter(p=>p.seat > seat), ...list.filter(p=>p.seat <= seat)];
}
export function gold(t: Step, p: Player, delta: number) {
  const value = Math.max(-p.gold, delta);
  if (!value) return;
  p.gold += value;
  beat(t, {type:'CHANGE_GOLD',seat:p.seat,delta:value});
}
export function taint(t: Step,p: Player,n: number) {
  if(n>0 && p.shield) {
    const absorbed=Math.min(n,p.shield);
    p.shield-=absorbed;
    n-=absorbed;
  }
  p.corruption=Math.max(0,p.corruption+n);
  if(n>0)beat(t,{type:'SPREAD_TAINT',seat:p.seat});
}
export function switchPhase(s: GameState, phase: Phase){
  s.phase=phase;
  s.done=[];
}

// 每次转移只复制会被写入的容器。实体牌、牌面、卡带清单和桌史补丁都是值对象。
export function fork(s: GameState): Step {
  const players = s.players.map((p): Player=>({
    ...p, hand:[...p.hand],reserve:[...p.reserve],crests:[...p.crests],
    relicSlots:[...p.relicSlots],
  }));
  const state:GameState = {
    ...s,players,treasureDeck:[...s.treasureDeck],
    treasurePiles:s.treasurePiles.map(p=>({...p,cards:[...p.cards]})),
    crisisBox:{faceDown:[...s.crisisBox.faceDown],revealed:[...s.crisisBox.revealed]},
    done:[...s.done],pendingChoices:[...s.pendingChoices],bribes:[...s.bribes],
    conflicts:[...s.conflicts],bids:[...s.bids],stack:[...s.stack],
    votes:[...s.votes],followTargets:[...s.followTargets],intel:[...s.intel],
    revision:s.revision+1,
  };
  if(s.boardState){
    state.boardState={...s.boardState,tiles:s.boardState.tiles.map(h=>({...h})),pieces:s.boardState.pieces.map(p=>({...p}))};
  }
  return {state,events:[]};
}
