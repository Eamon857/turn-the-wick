import { z } from 'zod';
import { amount, card, count, id, pileInfo, publicPlayer, seat, unique } from './shared.ts';
import { checkSeats, table } from './table.ts';

import { BoardStateSchema } from './board.ts';
import { crest } from './cards.ts';

const player = z.strictObject({
  ...publicPlayer,
  corruption: count,
  hand: z.array(card),
  reserve: z.array(card),
  contract: crest, traitor: z.boolean(),
  shield: count,
  foreheadCardId: id.nullable(),
}).refine(p => p.foreheadCardId === null || p.hand.some(c => c.cardId === p.foreheadCardId),
  { path: ['foreheadCardId'], message: '额头牌必须引用自己的手牌' });

const pile = z.strictObject({
  ...pileInfo,
  cards: z.array(z.strictObject({ card, faceUp: z.boolean() })).min(1),
});

const choice = z.strictObject({ seat, pileId: id });
const bribe = choice.extend({ gold: amount, locked: z.boolean() });

export const GameStateSchema = z.strictObject({
  ...table,
  seed: id,
  random: z.int().min(0).max(4294967295),
  seq: count,
  done: z.array(seat).refine(unique),
  conflicts: z.array(id),
  stack: z.array(z.strictObject({ seat, card })),
  windowId: id.nullable(),
  votes: z.array(z.strictObject({ seat, decision: z.enum(['GIVE','TAKE','GUARD']) })),
  followTargets: z.array(z.strictObject({ seat, crest })),
  lastContributor: seat.nullable(),
  intel: z.array(z.strictObject({ seat, tags: z.array(id).min(1) })),
  bids: z.array(z.strictObject({ seat, gold: count })),
  players: z.array(player).min(3).max(6),
  treasureDeck: z.array(card),
  treasurePiles: z.array(pile),
  // 这两项只属于权威存档，不可整表广播。
  pendingChoices: z.array(choice),
  bribes: z.array(bribe),
  crisisBox: z.strictObject({ faceDown: z.array(card), revealed: z.array(card) }),
  boardState: BoardStateSchema.optional(),
}).superRefine((state, ctx) => {
  checkSeats(state.players, state, ctx);
  if (state.players.some(p => p.reserve.length !== p.readyCount)) {
    ctx.addIssue({ code: 'custom', path: ['players'], message: '反应牌数量不一致' });
  }
  const piles = state.treasurePiles.map(p => p.pileId);
  if (!unique(piles)) {
    ctx.addIssue({ code: 'custom', path: ['treasurePiles'], message: '宝藏堆 ID 重复' });
  }
  for (const key of ['pendingChoices', 'bribes'] as const) {
    const entries = state[key];
    if (!unique(entries.map(e => e.seat)) ||
        entries.some(e => !piles.includes(e.pileId) || !state.players.some(p => p.seat === e.seat))) {
      ctx.addIssue({ code: 'custom', path: [key], message: '提交者重复或引用了不存在的座位或堆' });
    }
  }

  // 同一张实体牌不能同时在牌库、手里、桌面或危机箱中。
  const cards = [
    ...state.treasureDeck,
    ...state.treasurePiles.flatMap(p => p.cards.map(c => c.card)),
    ...state.crisisBox.faceDown, ...state.crisisBox.revealed,
    ...state.players.flatMap(p => [...p.hand, ...p.reserve]),
    ...state.stack.map(item => item.card),
    ...state.players.flatMap(p => p.relicSlots.flatMap(slot => slot ? [slot.card] : [])),
  ];
  if (!unique(cards.map(c => c.cardId))) {
    ctx.addIssue({ code: 'custom', message: '实体牌 ID 跨区域重复' });
  }
  if ('boardState' in state && state.boardState === undefined) {
    ctx.addIssue({ code: 'custom', path: ['boardState'], message: '未启用沙盘时请省略字段' });
  }
});

export type GameState = z.infer<typeof GameStateSchema>;
