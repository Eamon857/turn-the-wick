import { z } from 'zod';
import { hex, workshop } from './board.ts';
import { amount, count, filter, id, seat, slotIndex, unique } from './shared.ts';

// CUT_PILES 以切分前的桌面位置指代牌。客户端无需知道暗扣牌的 ID。
const position = z.strictObject({ pileId: id, index: count });
const partitions = z.array(z.array(position).min(1)).min(1).max(6)
  .refine(groups => unique(groups.flat().map(p => p.pileId + '/' + p.index)), '牌的位置不能重复');

const offer = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('OFFER'), gold: amount }),
  z.strictObject({ status: z.literal('LOCK') }),
  z.strictObject({ status: z.literal('WITHDRAW') }),
]);

const use = z.discriminatedUnion('mode', [
  z.strictObject({ mode: z.literal('LOOT') }),
  z.strictObject({ mode: z.literal('RELIC'), slotIndex }),
  // 选择第三用途。实际打断需在反应窗口另行声明。
  z.strictObject({ mode: z.literal('CRISIS_OR_INTERRUPT'), destination: z.enum(['BOX', 'HAND']) }),
]);

// seat 是声明的操作者。服务端仍须核对会话身份、阶段、所有权和支付能力。
export const PlayerActionSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('CUT_PILES'), seat, partitions }),
  z.strictObject({ type: z.literal('SET_LAMP_FILTER'), seat, mode: filter }),
  z.strictObject({ type: z.literal('SELECT_PILE'), seat, pileId: id }),
  z.strictObject({ type: z.literal('BRIBE'), seat, pileId: id, offer }),
  z.strictObject({ type: z.literal('AWARD_PILE'), seat, pileId: id, recipientSeat: seat }),
  z.strictObject({ type: z.literal('SEALED_BID'), seat, pileId: id, gold: count }),
  z.strictObject({ type: z.literal('USE_CARD'), seat, cardId: id, use }),
  z.strictObject({ type: z.literal('INTERRUPT'), seat, windowId: id, cardId: id }),
  z.strictObject({ type: z.literal('PASS_INTERRUPT'), seat, windowId: id }),
  z.strictObject({ type: z.literal('PULL_LEVER'), seat }),
  z.strictObject({ type: z.literal('STAY'), seat }),
  z.strictObject({ type: z.literal('TAKE_PILE'), seat, pileId: id }),
  z.strictObject({ type: z.literal('FOLLOW'), seat, target: seat }),
  z.strictObject({ type: z.literal('POWER'), seat }),
  z.strictObject({ type: z.literal('OPEN_BOX'), seat }),
  z.strictObject({ type: z.literal('PASS_BUILD'), seat }),
  z.strictObject({ type: z.literal('PACT'), seat, decision: z.enum(['GIVE','TAKE','GUARD']) }),
  z.strictObject({ type: z.literal('ROLL_DIE'), seat }),
  z.strictObject({ type: z.literal('PLACE_WORKER'), seat, workshop }),
  z.strictObject({ type: z.literal('MOVE'), seat, to: hex, hidden: z.boolean() }),
]);

export type PlayerAction = z.infer<typeof PlayerActionSchema>;
