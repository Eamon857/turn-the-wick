import { z } from 'zod';
import { card, count, id, pileInfo, publicPlayer, tags, unique } from './shared.ts';
import { PlayerActionSchema } from './actions.ts';
import { CardDefinitionSchema, crest } from './cards.ts';
import { boardView } from './board.ts';
import { checkSeats, table } from './table.ts';

const self = z.strictObject({
  ...publicPlayer,
  corruption: count, reserve: z.array(card), contract: crest, traitor: z.boolean(), shield: count,
  // UNC-15 额头牌只保留槽位。没有可用来反查牌面的实体 ID。
  hand: z.array(z.union([card, z.literal('REDACTED')])),
});

const opponent = z.strictObject({
  ...publicPlayer,
  handCount: count,
  corruptionHint: z.enum(['CLEAR', 'HAZE', 'DENSE']),
  // 仅用于诅咒已公开的牌面，不能带对手手牌的实体 ID。
  foreheadFace: z.strictObject({ definitionId: id }).nullable(),
}).refine(p => !p.foreheadFace || p.handCount > 0, '空手牌不能展示额头牌');

const pileCard = z.discriminatedUnion('visibility', [
  z.strictObject({ visibility: z.literal('PUBLIC'), card }),
  z.strictObject({ visibility: z.literal('HIDDEN') }),
  z.strictObject({ visibility: z.literal('HINT'), tags, corruptionMark: z.boolean() }),
]);

const pile = z.strictObject({ ...pileInfo, cards: z.array(pileCard).min(1) });

// 客户端独立白名单。禁止透传 deck、暗箱、他人选择、任意扩展数据等权威字段。
export const PlayerViewStateSchema = z.strictObject({
  ...table,
  self,
  options: z.array(PlayerActionSchema),
  faces: z.array(CardDefinitionSchema),
  boardState: boardView.optional(),
  contestedPile: id.nullable(),
  pendingSeats: z.array(publicPlayer.seat).refine(unique),
  myChoice: id.nullable(),
  bribes: z.array(z.strictObject({seat: publicPlayer.seat, gold: count, locked: z.boolean()})),
  intel: z.array(tags),
  opponents: z.array(opponent).min(2).max(5),
  deckCount: count,
  treasurePiles: z.array(pile),
  crisisBox: z.strictObject({ faceDownCount: count, revealed: z.array(card) }),
}).superRefine((view, ctx) => {
  checkSeats([view.self, ...view.opponents], view, ctx);
  if (!unique(view.treasurePiles.map(p => p.pileId))) {
    ctx.addIssue({ code: 'custom', path: ['treasurePiles'], message: '宝藏堆 ID 重复' });
  }
  const own = new Set([...view.self.hand, ...view.self.reserve].map(c => c === 'REDACTED' ? null : c.cardId));
  if (view.options.some(a => a.seat !== view.self.seat || ('cardId' in a && !own.has(a.cardId)))) {
    ctx.addIssue({ code: 'custom', path: ['options'], message: '行动引用了他人或未公开的手牌' });
  }
  const visible = new Set([
    ...view.self.hand.flatMap(c => c === 'REDACTED' ? [] : [c.definitionId]),
    ...view.self.reserve.map(c => c.definitionId),
    ...view.crisisBox.revealed.map(c => c.definitionId),
    ...view.treasurePiles.flatMap(p => p.cards.flatMap(c => c.visibility === 'PUBLIC' ? [c.card.definitionId] : [])),
    ...view.opponents.flatMap(p => p.foreheadFace ? [p.foreheadFace.definitionId] : []),
    ...[view.self, ...view.opponents].flatMap(p => p.relicSlots.flatMap(s => s ? [s.card.definitionId] : [])),
  ]);
  if (!unique(view.faces.map(d=>d.id)) || view.faces.some(face => !visible.has(face.id))) {
    ctx.addIssue({ code: 'custom', path: ['faces'], message: '没有权限查阅的牌面' });
  }
  const seats=[view.self,...view.opponents].map(p=>p.seat);
  if(view.self.readyCount!==view.self.reserve.length||view.self.hand.filter(c=>c==='REDACTED').length>1||
    !unique(view.bribes.map(b=>b.seat))||view.bribes.some(b=>!seats.includes(b.seat))||
    view.pendingSeats.some(n=>!seats.includes(n))){
    ctx.addIssue({code:'custom',message:'候选座位、反应牌或报价不合法'});
  }
  if (view.boardState?.pieces.some(piece => (piece.seat !== view.self.seat && piece.hidden)!==(piece.at === null))) {
    ctx.addIssue({ code: 'custom', path: ['boardState'], message: '暗行者的位置必须隐藏' });
  }
  const canSeeHints = view.phase==='SPLIT' && view.self.seat === view.lampkeeperSeat && view.lampMode === 'BLUE';
  if (!canSeeHints && view.treasurePiles.some(p => p.cards.some(c => c.visibility === 'HINT'))) {
    ctx.addIssue({ code: 'custom', path: ['treasurePiles'], message: '只有幽蓝灯下的掌灯人可见暗纹' });
  }
});

export type PlayerViewState = z.infer<typeof PlayerViewStateSchema>;
