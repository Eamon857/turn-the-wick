import type {DramaEvent,TablePacket} from '@codex-table/protocol/client';

// 只描述当前帧。这里永远拿不到暗箱的未来内容或对手的隐藏数值。
export function caption(e:DramaEvent,packet:TablePacket):string{
 const name=(s:number)=>packet.members.find(m=>m.seat===s)?.name??s+'席';
 const who='seat' in e?name(e.seat)+'　':'';
 switch(e.type){
  case 'OPEN_BOX':return '打开暗箱';
  case 'BAR_THE_DOOR':return '终局揭晓';
  case 'REVEAL_CARD':return '揭开　'+(packet.view?.faces.find(f=>f.id===e.card.definitionId)?.name??'灾祸');
  case 'SET_LAMP':return e.mode==='BLUE'?'点亮蓝灯':'切回暖灯';
  case 'CHANGE_GOLD':return who+(e.delta>=0?'+':'')+e.delta+' 金币';
  case 'APPLY_TAG_COMBO':return who+e.tag+'技能触发';
  case 'TRANSFER_CORRUPTION':return name(e.fromSeat)+' 的暗蚀转给 '+name(e.toSeat);
  case 'TRIGGER_CURSE':return who+'盲抽一张牌，自己看不见';
  case 'RELIC_SHATTERED':return who+'技能用尽，结算+1分';
  case 'SPEND_CHARGE':return who+'用掉1次技能';
  case 'INSTALL_RELIC':return who+'装好技能';
  case 'INTERRUPT':return who+'打出反制牌';
  case 'USE_POWER':return who+'使用角色技能';
  case 'SPREAD_TAINT':return who+'暗蚀增加';
  case 'BRIBE':return who+'支付报价';
  case 'LOOT':return who+'卖掉手牌';
  case 'PACT':return who+{GIVE:'捐钱',TAKE:'偷钱',GUARD:'旁观加盾'}[e.decision];
  case 'ROLL_DIE':return who+'掷出 '+e.die+' 点';
  case 'PLACE_WORKER':return who+'占据'+{MINT:'铸币',GEAR:'齿轮',WARD:'净化'}[e.workshop]+'工位';
  case 'MOVE':return who+(e.to?'移动棋子':'隐藏行踪');
  case 'COLLAPSE':return '外圈塌落，还剩 '+e.radius+' 圈';
  case 'ELIMINATE':return who+'暗蚀最高，遭灯影吞噬';
  case 'CROWN':return who+'拨灯胜出！';
  case 'RETIRE':return who+'拉杆撤离';
  case 'AWARD_PILE':return who+'拿到牌堆';
  case 'GRANT_COMPENSATION':return who+'领取补偿';
 }
}
