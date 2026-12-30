import { z } from 'zod';
import { count, seat, unique } from './shared.ts';

export const hex = z.strictObject({ q: z.int().min(-3).max(3), r: z.int().min(-3).max(3) })
  .refine(p => Math.abs(p.q + p.r) <= 3, '沙盘坐标越界');
export const workshop = z.enum(['MINT','GEAR','WARD']);
export const die = z.literal([1,2,3,4,5,6]);
const piece = z.strictObject({
  seat, at: hex, hidden: z.boolean(), influence: count, die: die.nullable(),
  worker: workshop.nullable(), moved: z.boolean(),
});
const field = {
  version: z.literal('1.5'), radius: z.int().min(0).max(3),
  tiles: z.array(z.strictObject({ at: hex, owner: seat.nullable(), strength: count, engraved: z.boolean() })),
};

const publicBoard = z.strictObject({
  ...field,
  pieces: z.array(piece.extend({ at: hex.nullable() })).min(3).max(6),
});

// 坍缩只会整圈发生。格数与半径、边界和唯一性共同保证没有空洞。
function inspect(b:z.infer<typeof publicBoard>,ctx:z.RefinementCtx) {
  const key=(p:Hex)=>p.q+','+p.r;
  const cells=new Set(b.tiles.map(tile=>key(tile.at)));
  const chairs=b.pieces.map(p=>p.seat);
  if(!unique(chairs)){
    ctx.addIssue({code:'custom',path:['pieces'],message:'每席只有一枚棋子'});
  }
  if(b.tiles.length!==1+3*b.radius*(b.radius+1)||cells.size!==b.tiles.length){
    ctx.addIssue({code:'custom',path:['tiles'],message:'沙盘格数错误或坐标重复'});
  }
  for(const [i,t] of b.tiles.entries()){
    const {q,r}=t.at;
    if(Math.max(Math.abs(q),Math.abs(r),Math.abs(q+r))>b.radius||
       (t.owner!==null&&!chairs.includes(t.owner))||
       (t.owner===null)!==(t.strength===0)){
      ctx.addIssue({code:'custom',path:['tiles',i],message:'沙盘地块越界或归属无效'});
    }
  }
  for(const [i,p] of b.pieces.entries()){
    if((p.at===null?!p.hidden:!cells.has(key(p.at)))||(p.worker!==null&&p.die===null)){
      ctx.addIssue({code:'custom',path:['pieces',i],message:'棋子位置或工位骰子不合法'});
    }
  }
}
export const BoardStateSchema = z.strictObject({ ...field, pieces: z.array(piece).min(3).max(6) }).superRefine(inspect);
export const boardView = publicBoard.superRefine(inspect);
export type BoardState = z.infer<typeof BoardStateSchema>;
export type BoardView = z.infer<typeof boardView>;
export type Hex = z.infer<typeof hex>;
export type Workshop = z.infer<typeof workshop>;
