import type {Pace} from '@codex-table/protocol/client';
export const modes={
 classic:{name:'暗灯分金',laws:[],hint:'新手首选 · 分堆抢宝赚金币，暗蚀最高直接出局。'},
 sand:{name:'沉沙棋局',laws:['workshop','abyss','control'],hint:'进阶沙盘 · 掷骰抢工位，在沙盘塌落前占住中心。'},
 custom:{name:'十三堂规',laws:[],hint:'自由加料 · 房主自选规则，最多组合三条。'},
};
export const quickRules=[
 {name:'老手满配',hint:'密约·跟风·烛誓',laws:['orders','follow','pact']},
 {name:'内鬼暗战',hint:'内鬼·消标·复眼',laws:['traitor','cancel','lens']},
];
export const paces:{id:Pace;name:string;hint:string}[]=[
 {id:'relaxed',name:'好友嘴炮',hint:'不限时'},
 {id:'standard',name:'从容对局',hint:'30 秒'},
 {id:'brisk',name:'紧凑快桌',hint:'15 秒'},
];
export type Mode=keyof typeof modes;
