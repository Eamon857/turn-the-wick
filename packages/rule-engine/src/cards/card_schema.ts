import { CardDefinitionSchema, type CardDefinition, type GameState } from '@codex-table/protocol';
import cards from '../../data/cards_v1.json' with {type:'json'};
import tuning from '../../data/player_counts.json' with {type:'json'};
import { requireRule, type Card } from '../model.ts';
import { opaqueId, shuffled } from '../random.ts';

export const library = cards.map(card=>CardDefinitionSchema.parse(card));
const definitions = new Map(library.map(card=>[card.id,card]));
requireRule(definitions.size===48 && library.length===48,'牌库需要 48 张不同的牌');
export function parameters(s: GameState) {
  const params=tuning[String(s.players.length) as keyof typeof tuning];
  requireRule(params,'没有对应的人数表');
  return params;
}

export function face(s: GameState, card: Card): CardDefinition {
  const base = definitions.get(card.definitionId);
  requireRule(base,'未知牌面');
  const stamp=s.chronicle.patches.find(p=>p.type==='STAMP'&&p.definitionId===base.id);
  // 风险补价按原牌标记计算，桌史的减蚀和加金始终有利。所有预览和结算共用此处。
  const premium=base.taint===2?parameters(s).riskPremium:0;
  if(!premium && !stamp)return base;
  return {...base,
    lootValue:base.lootValue+premium+Number(stamp?.type==='STAMP'&&stamp.stamp==='SILVER'),
    taint:Math.max(0,base.taint-Number(stamp?.type==='STAMP'&&stamp.stamp!=='SILVER')),
  };
}

// 第 49 张起重洗新的一副。每张实体各自持有不透明引用。
// 进入私有区域时重新发 ID，公开记录不能用来追踪后来成为暗手的实体。
export function draw(s:GameState,crisis=false):Card{
  if(!s.treasureDeck.some(c=>!crisis||face(s,c).crisisOrInterrupt.kind==='CRISIS')){
    s.treasureDeck.push(...shuffled(s,library).map(d=>({definitionId:d.id,cardId:opaqueId(s)})));
  }
  if(!crisis)return s.treasureDeck.pop()!;
  const index=s.treasureDeck.findLastIndex(c=>face(s,c).crisisOrInterrupt.kind==='CRISIS');
  return s.treasureDeck.splice(index,1)[0]!;
}
