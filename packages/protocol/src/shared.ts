import { z } from 'zod';

// 所有 ID 都是可序列化标识符，不允许用空白、表达式或任意对象充当载荷。
export const id = z.string().regex(/^[\p{L}\p{N}][\p{L}\p{N}_.:-]*$/u);
export const count = z.int().nonnegative();
export const amount = z.int().positive();
export const seat = z.literal([1, 2, 3, 4, 5, 6]);
export const slotIndex = z.literal([0, 1, 2]);
export const filter = z.enum(['AMBER', 'BLUE']);
export const tagHook = z.enum(['onLoot', 'onBribe', 'onRetire', 'onCrisis', 'onSplit', 'onCompensate', 'onCrisisReveal', 'onEndGame']);

export function unique<T>(values: readonly T[]): boolean {
  return new Set(values).size === values.length;
}

export const tags = z.array(id).min(1).refine(unique, '标签不能重复');

// 同一牌面可以有多张实体牌。只有已获授权的区域才使用完整引用。
export const card = z.strictObject({ cardId: id, definitionId: id });
export const relic = z.strictObject({ card, charges: z.literal([1, 2, 3]) }).nullable();

export const role = z.enum(['守灯人','赎罪师','刻印师','铸币匠','锁匠','搬运工']);
export const publicPlayer = {
  role, powerUsed: z.boolean(), sealed: count,
  readyCount: count, // 留在袖中的反应牌数
  seat,
  playerId: id,
  gold: count,
  fuel: count,
  crests: z.array(id),
  relicSlots: z.tuple([relic, relic, relic]),
  retirement: z.discriminatedUnion('status', [
    z.strictObject({ status: z.literal('ACTIVE') }),
    z.strictObject({ status: z.literal('RETIRED'), round: z.literal([2, 4, 5, 6, 7]) }),
  ]),
};

export const pileInfo = {
  pileId: id,
  bonusGold: count,
  consolationEffect: z.discriminatedUnion('type', [
    z.strictObject({ type: z.literal('INTEL') }),
    z.strictObject({ type: z.literal('FUEL'), amount }),
    z.strictObject({ type: z.literal('GOLD'), amount }),
  ]),
};
