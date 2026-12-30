import { CRESTS } from './cards.ts';

// 公开的纹章计分表。客户端只展示确定的基础分，不预测暗蚀排名、堂规或技能连锁。
export function crestSetValue(n:number){
  return [0,0,3,8,15][n]??(15+4*(n-4));
}

export function publicSubtotal(p:{gold:number;crests:readonly string[];sealed:number}){
  return p.gold+p.sealed+CRESTS.reduce((sum,c)=>sum+crestSetValue(p.crests.filter(v=>v===c).length),0);
}
