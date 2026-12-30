import { z } from 'zod';
import { id, tagHook, unique } from './shared.ts';

// 第三版目录顺序。上界包括该章最后一个编号，不代表已实现的机制数量。
export const CHAPTER_LIMITS = {
  STR: 12, TRN: 17, ACT: 24, RES: 27, VIC: 22, UNC: 15, ECO: 20,
  AUC: 18, WPL: 8, MOV: 25, ARC: 9, SET: 6, CAR: 9,
} as const;

export type Chapter = keyof typeof CHAPTER_LIMITS;
const chapter = z.enum(Object.keys(CHAPTER_LIMITS) as Chapter[]);
const hook = z.enum([
  ...tagHook.options, 'onSetup', 'onRoundStart', 'onClaim', 'onInterrupt',
  'onResolve', 'onRoundEnd', 'onScore', 'onBoard', 'onMove', 'onControl',
]);

const mechanism = z.templateLiteral([chapter, '-', z.string().regex(/^[0-9]{2}$/)]);

export const LawCartridgeSchema = z.strictObject({
  id,
  version: z.int().positive(),
  chapter,
  mechanisms: z.array(mechanism).min(1).refine(unique, '机制编号不能重复'),
  hooks: z.array(hook).min(1).refine(unique, '注册点不能重复'),
}).superRefine((law, ctx) => {
  law.mechanisms.forEach((code, i) => {
    const index = Number(code.slice(4));
    if (!code.startsWith(law.chapter + '-') || index < 1 || index > CHAPTER_LIMITS[law.chapter]) {
      ctx.addIssue({ code: 'custom', path: ['mechanisms', i], message: '编号与第三版章节不匹配' });
    }
  });
});

// 只传注册清单。处理函数由规则内核按 id 和 version 在本地绑定，绝不写入快照。
export interface LawCartridge<C extends Chapter = Chapter> extends z.infer<typeof LawCartridgeSchema> {
  chapter: C;
  mechanisms: `${C}-${string}`[];
}

export interface LawCartridgeRegistry<Handler> {
  register<const Law extends LawCartridge>(
    law: Law,
    handlers: Readonly<Record<Law['hooks'][number], Handler>>,
  ): void;
}

export const activeLaws = z.array(LawCartridgeSchema).max(3)
  .refine(laws => unique(laws.map(law => law.id)), '三个卡带槽不能插入重复卡带');
