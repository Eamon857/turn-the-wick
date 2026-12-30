import type { GameState } from '@codex-table/protocol';

// 同价全消。所有出价都被抵消时保留该堆，所有竞拍者拿补偿。
export function uniqueHighBid(bids:GameState['bids']){
  const prices=new Map<number,number>();
  for(const b of bids)prices.set(b.gold,(prices.get(b.gold)??0)+1);
  return bids.filter(b=>prices.get(b.gold)===1).sort((a,b)=>b.gold-a.gold)[0];
}
