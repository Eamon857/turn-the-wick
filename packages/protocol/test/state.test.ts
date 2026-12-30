import { describe, expect, it } from 'vitest';
import { BoardStateSchema, GameStateSchema, type BoardState } from '@codex-table/protocol';
import { card, laws, roundTrip, state, disk } from './fixtures.ts';

describe('GameState · 权威快照', () => {
  it.each([3, 4, 5, 6])('%i 人的持久手牌、暗箱、报价与撤离可以往返', size => {
    const s = state(size);
    s.players[2]!.retirement = { status: 'RETIRED', round: 4 };
    roundTrip(GameStateSchema, s);
  });

  it('V1.5 扩展槽可往返，V1.0 可完全省略', () => {
    const boardState: BoardState = disk();
    roundTrip(BoardStateSchema, boardState);
    roundTrip(GameStateSchema, { ...state(), boardState });
    expect(GameStateSchema.parse(state())).not.toHaveProperty('boardState');
  });

  it.each([0,1,2,3])('半径 %i 有且仅有完整六边形格子',r=>roundTrip(BoardStateSchema,disk(r)));

  it.each([
    ['格子重复',(b:BoardState)=>{b.tiles[0]!.at=b.tiles[1]!.at;}],
    ['缺少一格',(b:BoardState)=>{b.tiles.pop();}],
    ['地块出界',(b:BoardState)=>{b.tiles[0]!.at={q:3,r:0};}],
    ['棋子出界',(b:BoardState)=>{b.pieces[0]!.at={q:-3,r:1};}],
    ['重复座位',(b:BoardState)=>{b.pieces[0]!.seat=2;}],
    ['无骰卡位',(b:BoardState)=>{b.pieces[0]!.worker='GEAR';}],
    ['幽灵领主',(b:BoardState)=>{b.tiles[1]!.owner=5;b.tiles[1]!.strength=1;}],
    ['无主领土凭空计票',(b:BoardState)=>{b.tiles[0]!.strength=1;}],
  ] as const)('拒绝沙盘%s',(_,mutate)=>{
    const b=disk();
    mutate(b);
    expect(BoardStateSchema.safeParse(b).success).toBe(false);
  });

  it.each([new Map(), new Date(), Infinity, 1n, undefined, () => 1])('拒绝非 JSON 棋盘数据 %#', value => {
    const boardState = { version: '1.5', radius: value, tiles: [], pieces: [] };
    expect(BoardStateSchema.safeParse(boardState).success).toBe(false);
    expect(GameStateSchema.safeParse({ ...state(), boardState }).success).toBe(false);
  });

  const s = state();
  const [first, ...others] = s.players;
  const badPlayer = (patch: object) => ({ players: [{ ...first, ...patch }, ...others] });
  const relic = { card: card('r'), charges: 2 };

  it.each([
    ['人数不足', { players: state(2).players }],
    ['超出六人', { players: [...state(6).players, first] }],
    ['座位号越界', badPlayer({ seat: 7 })],
    ['座位重复', badPlayer({ seat: 2 })],
    ['玩家重复', badPlayer({ playerId: 'player-2' })],
    ['掌灯人不在场', { lampkeeperSeat: 5 }],
    ['非法轮次', { round: 8 }],
    ['非法阶段', { phase: 'DEBUG' }],
    ['黄金为负', badPlayer({ gold: -1 })],
    ['污点为小数', badPlayer({ corruption: 0.5 })],
    ['无持久手牌区', badPlayer({ hand: undefined })],
    ['额头牌不属于本人', badPlayer({ foreheadCardId: 'secret-2' })],
    ['撤离轮次过早', badPlayer({ retirement: { status: 'RETIRED', round: 3 } })],
    ['未来撤离', badPlayer({ retirement: { status: 'RETIRED', round: 5 } })],
    ['少于三个木槽', badPlayer({ relicSlots: [null, null] })],
    ['木槽过多', badPlayer({ relicSlots: [null, relic, null, null] })],
    ['槽内零耐久', badPlayer({ relicSlots: [null, { ...relic, charges: 0 }, null] })],
    ['非法空堆', { treasurePiles: [{ ...s.treasurePiles[0], cards: [] }] }],
    ['重复堆 ID', { treasurePiles: [...s.treasurePiles, { ...s.treasurePiles[0],
      cards: [{ faceUp: true, card: card('another') }] }] }],
    ['同一张牌同时在手中和牌库', { treasureDeck: [card('secret-2')] }],
    ['同座位两次选择', { pendingChoices: [...s.pendingChoices, ...s.pendingChoices] }],
    ['无人座位选择', { pendingChoices: [{ seat: 5, pileId: 'north' }] }],
    ['报价引用不存在的牌堆', { bribes: [{ ...s.bribes[0], pileId: 'none' }] }],
    ['同一法则重复', { activeLaws: [laws[1], laws[1]] }],
    ['卡带多于三张', { activeLaws: [...laws, { ...laws[0], id: 'four' }] }],
    ['同一张卡带重复', { activeLaws: [laws[0], laws[0], laws[2]] }],
    ['错误的沙盘版本', { boardState: { version: '1.4', payload: {} } }],
    ['显式 undefined 无法无损往返', { boardState: undefined }],
    ['未知字段', { debug: true }],
  ])('拒绝%s', (_, patch) => {
    expect(GameStateSchema.safeParse({ ...s, ...patch }).success).toBe(false);
  });
});
