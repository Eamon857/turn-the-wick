import { z } from 'zod';
import { count, id, tagHook, unique } from './shared.ts';

export const TAGS = ['血契','机关','走私','暗蚀','秘灯'] as const;
export const CRESTS = ['鸦','钥','蛇','月'] as const;
export const tag = z.enum(TAGS);
export const crest = z.enum(CRESTS);
const engraving = z.string().trim().min(1).max(15);

const effect = z.string().trim().min(1).max(16);

// CAR-08 三条用途严格互斥。CAR-09 只有数据能注册钩子，客户端不能提交脚本。
export const CardDefinitionSchema = z.strictObject({
  id, name: engraving,
  tags: z.array(tag).min(1).refine(unique),
  crest, lootValue: count, taint: count,
  relicAbility: z.strictObject({
    hook: tagHook,
    effectId: z.enum(['GOLD', 'CLEANSE', 'OIL', 'CREST']),
    match: tag,
    charges: z.literal([2, 3]),
    text: effect,
  }),
  crisisOrInterrupt: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('CRISIS'), effectId: z.enum(['CURSE','HOT','TAX','NEIGHBOR','BARGAIN','STORM']), text: effect }),
    z.strictObject({ kind: z.literal('INTERRUPT'), effectId: z.enum(['CANCEL','REDIRECT','SHIELD','COUNTER']), text: effect }),
  ]),
});
export type CardDefinition = z.infer<typeof CardDefinitionSchema>;
export type Tag = z.infer<typeof tag>;
export type Crest = z.infer<typeof crest>;
