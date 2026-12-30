import { z } from 'zod';
import { ChronicleSchema } from './chronicle.ts';
import { activeLaws } from './laws.ts';
import { count, filter, id, seat, unique } from './shared.ts';

// 只复用公开字段。不能从权威对象 omit 若干秘密字段来生成白名单。
export const table = {
  gameId: id,
  tutorial:z.literal(true).optional(),
  round: z.int().min(1).max(7),
  phase: z.enum(['SPLIT','CLAIM','CONFLICT','REMAINDER','BUILD','OPEN','REACT','PACT','BOARD','RETIRE','FINALE']),
  revision: count,
  lampkeeperSeat: seat,
  lampMode: z.enum([...filter.options, 'ALARM']),
  activeLaws,
  chronicle: ChronicleSchema,
  publicContract: id,
  crisisLevel: count,
  // 终局前必须为空。仅此处在开盖后公开最终污点。
  results: z.array(z.strictObject({
    seat, gold: count, sets: count, contracts: count, relics: count, territory: count,
    revealedTaint: count, score: count, eliminated: z.boolean(), won: z.boolean(), traitor: z.boolean(),
  })).max(6),
};

type SeatInfo = { seat: number; playerId: string; retirement: { round?: number; status: string } };

export function checkSeats(
  players: readonly SeatInfo[],
  state: { tutorial?:true|undefined;chronicle:{groupId:string};activeLaws:unknown[];lampkeeperSeat: number; round: number; phase: string; results: { seat: number; eliminated:boolean;won:boolean }[];boardState?:{pieces:{seat:number}[]}|undefined },
  ctx: z.RefinementCtx,
) {
  const earlyExit=players.some(p=>p.retirement.round===2) || (state.phase==='RETIRE'&&state.round<4);
  if (state.tutorial ? (players.length!==3 || state.chronicle.groupId!=='practice' || state.activeLaws.length ||
      state.round>2 || (earlyExit && state.round!==2)) : earlyExit) {
    ctx.addIssue({code:'custom',message:'只有两轮练习桌可在第2轮撤离'});
  }
  const seats = players.map(player => player.seat);
  if (state.phase === 'FINALE'
    ? state.results.length !== players.length || !unique(state.results.map(r => r.seat)) || state.results.some(r => !seats.includes(r.seat))
    : state.results.length !== 0) {
    ctx.addIssue({ code: 'custom', path: ['results'], message: '只在终局公布完整结果' });
  }
  if(state.phase==='FINALE'&&(state.results.filter(r=>r.eliminated).length!==1||
     !state.results.some(r=>r.won)||state.results.some(r=>r.won&&r.eliminated))){
    ctx.addIssue({code:'custom',path:['results'],message:'终局必须淘汰一席，其余席位中至少有一位赢家'});
  }
  if(state.boardState&&(state.boardState.pieces.length!==seats.length||
     state.boardState.pieces.some(p=>!seats.includes(p.seat)))){
    ctx.addIssue({code:'custom',path:['boardState'],message:'棋子必须与座位逐一匹配'});
  }
  if (!unique(seats) || !unique(players.map(player => player.playerId))) {
    ctx.addIssue({ code: 'custom', message: '座位号和玩家 ID 必须分别唯一' });
  }
  if (!seats.includes(state.lampkeeperSeat)) {
    ctx.addIssue({ code: 'custom', path: ['lampkeeperSeat'], message: '掌灯人必须在座' });
  }
  if (players.some(player => (player.retirement.round ?? 0) > state.round)) {
    ctx.addIssue({ code: 'custom', message: '撤离时间不能晚于快照轮次' });
  }
}
