import { expect } from 'vitest';
import type { z } from 'zod';
import type { GameState, LawCartridge, PlayerViewState } from '@codex-table/protocol';

export function roundTrip<S extends z.ZodType>(schema: S, input: z.input<S>) {
  const result = schema.parse(input);
  expect(result).toStrictEqual(input);
  expect(schema.parse(JSON.parse(JSON.stringify(result)))).toStrictEqual(result);
}

export const laws = [
  { id: 'split', chapter: 'ECO', version: 1, mechanisms: ['ECO-09', 'ECO-17'], hooks: ['onSplit'] },
  { id: 'lamp', chapter: 'UNC', version: 1, mechanisms: ['UNC-15'], hooks: ['onSetup'] },
  { id: 'box', chapter: 'RES', version: 1, mechanisms: ['RES-27'], hooks: ['onCrisis'] },
] satisfies [LawCartridge, LawCartridge, LawCartridge];

export const card = (cardId: string) => ({ cardId, definitionId: 'seal' });

type Seat = GameState['players'][number]['seat'];
const seats: Seat[] = [1, 2, 3, 4, 5, 6];
const common = {
  gameId: 'dimlight-1', round: 4, phase: 'CLAIM', lampkeeperSeat: 1, lampMode: 'AMBER',
  activeLaws: laws, revision: 0, chronicle: { groupId: 'group-1', revision: 0, patches: [] },
  publicContract: '月', crisisLevel: 0, results: [],
} satisfies Partial<GameState>;

function publicFields(seat: Seat) {
  return {
    role: '守灯人', powerUsed: false, sealed: 0, readyCount: 0,
    seat, playerId: 'player-' + seat, gold: 7, fuel: 1, crests: ['moon'],
    relicSlots: [null, { card: card('relic-' + seat), charges: 1 }, null],
    retirement: { status: 'ACTIVE' },
  } satisfies Partial<GameState['players'][number]>;
}

const pile = {
  pileId: 'north', bonusGold: 2, consolationEffect: { type: 'FUEL', amount: 1 },
} as const;

export function state(size = 3): GameState {
  return {
    ...common,
    seed: 'sample', random: 4821, seq: 0, done: [], conflicts: [], stack: [], windowId: null,
    votes: [], followTargets: [], lastContributor: null, intel: [], bids: [],
    players: seats.slice(0, size).map(seat => ({
      ...publicFields(seat), hand: [card('secret-' + seat)], corruption: 3,
      reserve: [], contract: '月', traitor: false, shield: 0, foreheadCardId: seat === 1 ? 'secret-1' : null,
    })),
    treasureDeck: [card('undrawn')],
    treasurePiles: [{
      ...pile,
      cards: [{ faceUp: true, card: card('public') }, { faceUp: false, card: card('unseen') }],
    }],
    pendingChoices: [{ seat: 2, pileId: 'north' }],
    bribes: [{ seat: 2, pileId: 'north', gold: 1, locked: true }],
    crisisBox: { faceDown: [card('unopened')], revealed: [card('known')] },
  };
}

// 独立构造白名单样例，不在测试夹具里预写 M1 的投影器。
export function view(size = 3): PlayerViewState {
  return {
    ...common,
    options: [], faces: [], contestedPile: null, pendingSeats: [], bribes: [], myChoice: null, intel: [],
    self: { ...publicFields(1), reserve: [], contract: '月', traitor: false, shield: 0, hand: ['REDACTED', card('my-card')], corruption: 3 },
    opponents: seats.slice(1, size).map(seat => ({
      ...publicFields(seat), handCount: 2, corruptionHint: 'HAZE', foreheadFace: null,
    })),
    deckCount: 10,
    treasurePiles: [{
      ...pile, cards: [{ visibility: 'PUBLIC', card: card('public') }, { visibility: 'HIDDEN' }],
    }],
    crisisBox: { faceDownCount: 1, revealed: [card('known')] },
  };
}

export function disk(radius=2,size=3):NonNullable<GameState['boardState']>{
 const tiles:NonNullable<GameState['boardState']>['tiles']=[];
 for(let q=-radius;q<=radius;q++)for(let r=-radius;r<=radius;r++){
   if(Math.abs(q+r)<=radius)tiles.push({at:{q:q||0,r:r||0},owner:null,strength:0,engraved:q===0&&r===0});
 }
 return {version:'1.5',radius,tiles,pieces:seats.slice(0,size).map(seat=>({
   seat,at:{q:0,r:0},influence:0,die:null,worker:null,moved:false,hidden:false
 }))};
}
