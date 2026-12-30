import { z } from 'zod';
import { hex, die, workshop } from './board.ts';
import { card, count, id, seat, slotIndex } from './shared.ts';

// RES-27 一拍只表达一个可见事实。禁止携带快照、汇总文本、暗牌或私有增量。
// seq 是演出顺序，不是时间戳。时长和音高由客户端的 Tech Art 基准控制。
export const DramaEventSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('REVEAL_CARD'), seq: count, card }),
  z.strictObject({ type: z.literal('APPLY_TAG_COMBO'), seq: count, seat, tag: id }),
  z.strictObject({ type: z.literal('TRANSFER_CORRUPTION'), seq: count, fromSeat: seat, toSeat: seat }),
  z.strictObject({ type: z.literal('TRIGGER_CURSE'), seq: count, seat }),
  z.strictObject({ type: z.literal('CHANGE_GOLD'), seq: count, seat, delta: z.int().refine(n => n !== 0) }),
  z.strictObject({ type: z.literal('SPEND_CHARGE'), seq: count, seat, slotIndex }),
  z.strictObject({ type: z.literal('RELIC_SHATTERED'), seq: count, seat, slotIndex }),
  z.strictObject({ type: z.literal('INSTALL_RELIC'), seq: count, seat, slotIndex }),
  z.strictObject({ type: z.literal('OPEN_BOX'), seq: count }),
  z.strictObject({ type: z.literal('BAR_THE_DOOR'), seq: count }),
  z.strictObject({ type: z.literal('INTERRUPT'), seq: count, seat }),
  z.strictObject({ type: z.literal('USE_POWER'), seq: count, seat }),
  z.strictObject({ type: z.literal('SPREAD_TAINT'), seq: count, seat }),
  z.strictObject({ type: z.literal('BRIBE'), seq: count, seat }),
  z.strictObject({ type: z.literal('LOOT'), seq: count, seat }),
  z.strictObject({ type: z.literal('PACT'), seq: count, seat, decision: z.enum(['GIVE', 'TAKE', 'GUARD']) }),
  z.strictObject({ type: z.literal('ROLL_DIE'), seq: count, seat, die }),
  z.strictObject({ type: z.literal('PLACE_WORKER'), seq: count, seat, workshop }),
  z.strictObject({ type: z.literal('MOVE'), seq: count, seat, to: hex.nullable() }),
  z.strictObject({ type: z.literal('COLLAPSE'), seq: count, radius: count }),
  z.strictObject({ type: z.literal('ELIMINATE'), seq: count, seat }),
  z.strictObject({ type: z.literal('CROWN'), seq: count, seat }),
  z.strictObject({ type: z.literal('RETIRE'), seq: count, seat }),
  z.strictObject({ type: z.literal('AWARD_PILE'), seq: count, seat, pileId: id }),
  z.strictObject({ type: z.literal('GRANT_COMPENSATION'), seq: count, seat, pileId: id }),
  z.strictObject({ type: z.literal('SET_LAMP'), seq: count, mode: z.enum(['AMBER', 'BLUE', 'ALARM']) }),
]);

export type DramaEvent = z.infer<typeof DramaEventSchema>;

// 允许不同座位跳过不可见的拍次，禁止重复和倒序。空数组表示本次没有可见演出。
export const DramaEventSequenceSchema = z.array(DramaEventSchema)
  .refine(events => events.every((e, i) => i === 0 || e.seq > events[i - 1]!.seq),
    '演出序号必须严格递增');
