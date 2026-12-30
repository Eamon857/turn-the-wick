import { LawCartridgeSchema, type GameState, type LawCartridge, type LawCartridgeRegistry } from '@codex-table/protocol';
import {requireRule} from './model.ts';

type Law = LawCartridge & {name:string; description:string};
type Hook = Law['hooks'][number];
type Handler=(s:GameState)=>boolean;
const registry = new Map<string,Partial<Record<Hook, Handler>>>();
export const lawRegistry: LawCartridgeRegistry<Handler> = {
  register(law,handlers) {
    const descriptor=LawCartridgeSchema.parse(law);
    requireRule(!registry.has(descriptor.id),'重复的卡带 ID');
    const bindings:Partial<Record<Hook,Handler>>=handlers;
    requireRule(descriptor.hooks.every(h=>typeof bindings[h]==='function'),'未绑定钩子');
    registry.set(descriptor.id,handlers);
  }
};

function law(id:string, name:string, description:string, mechanism:Law['mechanisms'][number], hook:Hook, more:Law['mechanisms']=[]): Law {
  const data=LawCartridgeSchema.parse({id,chapter:mechanism.slice(0,3),version:1,mechanisms:[mechanism,...more],hooks:[hook]});
  lawRegistry.register(data,{[hook]:(s:GameState)=>s.activeLaws.some(a=>a.id===id&&a.version===data.version)} as Record<Hook,Handler>);
  return {...data,name,description};
}
export const catalog=[
  law('outcast','末席','终局只淘汰暗蚀最高的一人，其余人共同获胜。','STR-06','onScore'),
  law('traitor','内鬼','暗中混入1名内鬼。偷钱会推高危机；终局危机达人数+2且内鬼未出局，即独胜。','STR-07','onSetup'),
  law('echo','回声','每次选「留作反制」，额外补1点灯油。','TRN-17','onInterrupt'),
  law('follow','跟风','本轮放弃出牌，改为花1金币跟风复制别人卖牌所得的纹章。','ACT-08','onLoot'),
  law('pact','烛誓','开箱后全桌暗选捐钱、偷钱或旁观，共同博弈全桌危机。','RES-08','onResolve',['RES-23']),
  law('fuse','熔断','第6轮结束时若有人达到30金币，当场提前结算。','VIC-15','onRoundEnd'),
  law('lens','复眼','每次轮到你掌灯分堆，额外获得1点灯油。','UNC-15','onSplit'),
  law('orders','密约','新增公开与个人纹章目标：集齐2枚公开目标+2分，集齐2枚个人目标+4分。','ECO-15','onScore'),
  law('cancel','消标','撞堆改为暗标竞价，相同报价全部作废，剩下出价最高者得牌。','AUC-05','onBribe'),
  law('workshop','铜坊','新增掷骰抢工位：同工位点数最高者领奖励，落选者补1点护盾。','WPL-04','onBoard'),
  law('abyss','塌境','第3、5、7轮沙盘外圈塌落；可花1灯油隐身移动并减1暗蚀。','MOV-17','onMove',['MOV-01','MOV-24']),
  law('control','疆界','沙盘占地计分，中心地块值2分；踏入他人领地必须停步。','ARC-02','onControl',['ARC-07']),
  law('heraldry','四印','每集齐一套鸦、钥、蛇、月四种纹章，结算额外加3分。','SET-05','onScore'),
  law('guild','同业','技能牌自身的标签也计入触发条件，满足其一即可生效。','CAR-09','onResolve'),
];
export const standardLaws:string[]=[];
export const sandboxLaws=['workshop','abyss','control'];

export function selectLaws(ids:readonly string[]):LawCartridge[]{
  requireRule(ids.length<=3 && new Set(ids).size===ids.length,'最多插入三张不同卡带');
  return ids.map(id=>{
    const entry=catalog.find(item=>item.id===id);
    requireRule(entry,'卡带不存在');
    const {version,chapter,mechanisms,hooks}=entry;
    return {id,version,chapter,mechanisms:[...mechanisms],hooks:[...hooks]};
  });
}
export function has(s:GameState,id:string){
  const entry=s.activeLaws.find(l=>l.id===id);
  return !!entry && !!registry.get(id)?.[entry.hooks[0]!]?.(s);
}
