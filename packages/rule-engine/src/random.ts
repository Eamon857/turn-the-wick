import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import type { GameState } from '@codex-table/protocol';

type Stream=Pick<GameState,'seed'|'random'>;
const digest=(s:string)=>sha256(utf8ToBytes(s));
// 独立域将实体 ID 与发牌、骰子隔开。保密种子由服务器提供，快照仅在服务端重放。
export function nextInt(stream:Stream, bound:number){
  const bytes=digest(stream.seed + '/draw/' + stream.random++);
  return Math.floor((new DataView(bytes.buffer,bytes.byteOffset).getUint32(0)/4294967296)*bound);
}
export function opaqueId(stream:Stream){
  return 'c'+bytesToHex(digest(stream.seed + '/card/' + stream.random++).subarray(0,12));
}
export function shuffled<T>(s:Stream, values:readonly T[]){
  const result=[...values];
  for(let i=result.length-1;i>0;i--){
    const j=nextInt(s,i+1);
    [result[i],result[j]]=[result[j]!,result[i]!];
  }
  return result;
}
// 键顺序不参与校验。以相同快照和行动流在不同进程重放时仍能对账。
export function stateHash(state:GameState){
  const sorted=JSON.stringify(state,(_,v:unknown)=>v && typeof v==='object' && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v).sort(([a],[b])=>a<b?-1:a>b?1:0)) : v);
  return bytesToHex(digest(sorted));
}
