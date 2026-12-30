import type {CardDefinition,Member,PlayerAction,PlayerViewState} from '@codex-table/protocol/client';
import {crestSetValue} from '@codex-table/protocol/client';
type View=PlayerViewState;

// 只解释服务器揭晓的结果。比较并列者的公开信息，不在客户端重新判输赢。
export function eliminationReason(v:View){
 const lost=v.results.find(row=>row.eliminated);
 if(!lost)return '';
 const tied=v.results.filter(r=>r.seat!==lost.seat&&r.revealedTaint===lost.revealedTaint);
 if(!tied.length)return '虽有 '+lost.gold+' 金币，仍遭吞噬';
 const players=[v.self,...v.opponents];
 const departure=(seat:number)=>{
   const p=players.find(m=>m.seat===seat)!.retirement;
   return p.status==='ACTIVE'?null:p.round;
 };
 const round=departure(lost.seat);
 const same=tied.filter(r=>departure(r.seat)===round);
 if(!same.length)return round===null?'对方已撤离，自己还在桌上':'并列者中撤离最晚';
 if(same.some(r=>r.gold===lost.gold))return '金币也相同，按掌灯顺序出局';
 return (round===null?'都没撤离':'同轮撤离')+'，金币更多者出局';
}
export type Act=PlayerAction;
export type Phase=View['phase'];
export type Partition=Extract<Act,{type:'CUT_PILES'}>['partitions'];
export type Intent<T extends Act['type']>=Extract<Act,{type:T}>;
export const tileId=({q,r}:Intent<'MOVE'>['to'])=>'tile-'+q+'_'+r;
export const phaseLabel:Record<Phase,string>={
 SPLIT:'掌灯分堆',CLAIM:'秘密抢堆',CONFLICT:'撞堆竞价',REMAINDER:'拿走剩堆',BUILD:'出牌阶段',OPEN:'打开暗箱',
 REACT:'反制时间',PACT:'捐钱或偷钱',BOARD:'沉沙棋局',RETIRE:'撤离或继续',FINALE:'终局揭晓',
};
export const powerText:Record<View['self']['role'],string>={
 '守灯人':'获得2点灯油和1点护盾','赎罪师':'减少3点暗蚀','刻印师':'获得1个自己目标的纹章',
 '铸币匠':'获得3金币','锁匠':'解除手牌诅咒并获得2点护盾','搬运工':'从牌库再摸2张牌',
};
export function powerHint(v:View){
 const p=v.self;
 return p.role==='刻印师'?'获得1个'+p.contract+'纹章':powerText[p.role];
}
export function faceFor(v:View,id:string){
 const c=[...v.self.hand,...v.self.reserve].find(c=>c!=='REDACTED'&&c.cardId===id);
 return c&&c!=='REDACTED'?v.faces.find(d=>d.id===c.definitionId):undefined;
}
export function saleText(face:CardDefinition){
 return '+'+face.lootValue+'金币'+(face.taint?'，+'+face.taint+'暗蚀':'，无暗蚀');
}
function skillText(face:CardDefinition,v:View){
 const skill=face.relicAbility;
 // 牌面受刻字行宽限制，详看补全判定范围。只用服务器已公开的标签。
 const tags=v.activeLaws.some(l=>l.id==='guild')?[...new Set([skill.match,...face.tags])]:[skill.match];
 const key='['+tags.join('/')+']';
 const text=skill.text.replace('['+skill.match+']',key);
 if(skill.hook==='onBribe')return text.replace('竞拍'+key,'有人花钱抢到'+key+'明牌');
 if(skill.hook==='onCompensate')return text.replace('没抢到'+key,'你没抢到'+key+'明牌');
 return text;
}
export function forecasts(face:CardDefinition,v:View){
 const skill=face.relicAbility,third=face.crisisOrInterrupt,crisis=third.kind==='CRISIS';
 const shield=Math.min(v.self.shield,face.taint);
 const gain=face.taint-shield;
 const guarded=shield?'，消耗'+shield+'护盾':'';
 const sale='+'+face.lootValue+'金币，'+(gain?'+'+gain+'暗蚀':'无新增暗蚀');
 const install=skillText(face,v);
 const ready=skill.hook==='onEndGame'||skill.hook==='onRetire';
 const echo=v.activeLaws.some(l=>l.id==='echo');
 const room=v.self.relicSlots.includes(null);
 const n=v.self.crests.filter(c=>c===face.crest).length;
 const bonus=crestSetValue(n+1)-crestSetValue(n);
 const subtotal=face.lootValue+bonus;
 return [
  {id:'sale',name:'卖掉',brief:'基础+'+subtotal+'分'+(shield?' · 耗'+shield+'盾':''),value:'立刻 '+sale,compact:gain?sale:'+'+face.lootValue+'金币，暗蚀不变',
   note:'获得1个'+face.crest+'纹章'+(bonus?'（成套+'+bonus+'分）':'')+'，基础共+'+subtotal+'分'+guarded},
  {id:'skill',name:'装技能',brief:room?'+1金币'+(ready?'':' · '+skill.charges+'次'):'槽已满',value:install,compact:install,
   note:room?'立刻 +1金币'+(ready?' · 只触发一次':' · 最多触发'+skill.charges+'次'):'木槽已满，暂时不能装'},
  {id:'secret',name:crisis?'塞暗箱':'留作反制',brief:crisis?'+3金币':echo?'+2金币+1灯油':'+2金币',value:(crisis?'开箱时，':'')+third.text,compact:third.text,
   note:crisis?'立刻 +3金币（压轴塞牌再+1金）':'立刻 +2金币'+(echo?'、+1灯油':'')+'，开箱时可打出'},
 ] as const;
}

// 练习分堆只用当前客户端能看见的牌背，不能读取暗牌定义。
export function cutReady(v:View,partitions:Partition){
 if(!v.tutorial)return true;
 const cut=v.options.find(o=>o.type==='CUT_PILES');
 return !!cut?.partitions.some((pile,i)=>pile.some(source=>
  v.treasurePiles.find(p=>p.pileId===source.pileId)?.cards[source.index]?.visibility==='HINT'&&
  !partitions[i]?.some(p=>p.index===source.index&&p.pileId===source.pileId)));
}

type Names=readonly Pick<Member,'seat'|'name'>[];
function bidder(seat:number,members:Names){
 const short=(name:string)=>Array.from(name).slice(0,3).join('');
 const entry=members.find(m=>m.seat===seat);
 if(!entry)return '第'+seat+'席';
 const name=short(entry.name);
 return members.some(m=>m.seat!==seat&&short(m.name)===name)?seat+'席'+name:name;
}
export function actionLabel(a:Act,v:View,members:Names=[]):string{
 switch(a.type){
  case 'SET_LAMP_FILTER':return a.mode==='BLUE'?'点亮蓝灯':'切回暖灯';
  case 'CUT_PILES':return '确认分堆';
  case 'SELECT_PILE':case 'TAKE_PILE':return (a.type==='SELECT_PILE'?'抢第 ':'拿第 ')+(v.treasurePiles.findIndex(p=>p.pileId===a.pileId)+1)+' 堆';
  case 'BRIBE':return a.offer.status==='OFFER'?'推 '+a.offer.gold+' 金币':a.offer.status==='LOCK'?'确认报价':'收回筹码';
  case 'AWARD_PILE':{
    const seat=a.recipientSeat;
    const price=v.bribes.find(b=>b.seat===seat)?.gold??0;
    return '给'+bidder(seat,members)+' · 我收'+price+'金';
  }
  case 'SEALED_BID':return '出价 '+a.gold+' 金币';
  case 'USE_CARD':return a.use.mode==='LOOT'?'卖掉':a.use.mode==='RELIC'?'装技能 · 槽'+(a.use.slotIndex+1):a.use.destination==='BOX'?'塞暗箱':'留作反制';
  case 'INTERRUPT':return '反制 · '+(faceFor(v,a.cardId)?.name??'');
  case 'PASS_INTERRUPT':return '跳过反制';
  case 'PULL_LEVER':return '拉杆撤离';
  case 'STAY':return '继续留桌';
  case 'FOLLOW':return '花1金跟风 · 第'+a.target+'席';
  case 'POWER':return '技能 · '+v.self.role;
  case 'OPEN_BOX':return '打开暗箱';
  case 'PASS_BUILD':return '跳过（留牌）';
  case 'PACT':return a.decision==='GIVE'?'捐钱':a.decision==='TAKE'?'偷钱':'旁观加盾';
  case 'ROLL_DIE':return '投骰';
  case 'PLACE_WORKER':return {MINT:'赚金币',GEAR:'补灯油',WARD:'减暗蚀'}[a.workshop];
  case 'MOVE':return (a.hidden?'隐身移动':'移动')+' '+a.to.q+' / '+a.to.r;
 }
}
// 小屏的底边只够一行，优先保留此时能做的动作和出价。
function compactAction(v:View){
 if(v.self.retirement.status==='RETIRED')return '已撤离，等待结算';
 if(!v.options.length){
  if(v.phase==='CLAIM'&&v.myChoice)return '已选好，等其他人选堆';
  if(v.phase==='SPLIT')return '等第'+v.lampkeeperSeat+'席分堆';
  if(v.phase==='CONFLICT')return v.pendingSeats.includes(v.lampkeeperSeat)?'等掌灯人决定，抢到才付钱':'等其他人出价';
  return '等其他人行动，点牌看效果';
 }
 switch(v.phase){
  case 'SPLIT':return v.lampMode==='BLUE'?'星点代表暗蚀，拖牌后确认分堆':v.self.fuel?'点灯看暗牌，拖牌后确认分堆':'拖牌换堆，再确认分堆';
  case 'CLAIM':return '点一堆抢牌，等大家一起揭晓';
  case 'CONFLICT':{
   if(v.options[0]?.type==='AWARD_PILE')return '选一份报价，收钱给牌';
   if(v.options[0]?.type==='SEALED_BID')return '秘密出价，同价作废';
   const bid=v.bribes.find(b=>b.seat===v.self.seat);
   return bid?'出价'+bid.gold+'金币，点确认报价':v.self.gold?'上推筹码出价，抢到才付钱':'报0金币，点确认报价';
  }
  case 'REMAINDER':return '选走一堆，剩堆下轮多2金币';
  case 'BUILD':return v.options.some(o=>o.type==='USE_CARD')?'点手牌看用法，每轮出一张':'跳过出牌，加1点护盾';
  case 'OPEN':return '点暗箱开盖';
  case 'REACT':return '打出反制牌或跳过反制';
  case 'PACT':return '捐钱减暗蚀，偷钱加暗蚀';
  case 'BOARD':return v.options[0]?.type==='MOVE'?'点亮起的格子移动棋子':v.options[0]?.type==='ROLL_DIE'?'点骰盅投骰，点大优先':'选个工位，点大优先';
  case 'RETIRE':return '下拉红柄撤离，留下会加暗蚀';
  case 'FINALE':return '暗蚀最高者出局';
 }
}

export function guide(v:View,compact=false):string{
 if(v.phase==='FINALE'){
  if(v.activeLaws.some(l=>l.id==='outcast'))return '暗蚀最高的人出局，其他人一起赢';
  if(v.results.some(r=>r.traitor&&r.won))return '内鬼没有出局，赢下这局';
  return '暗蚀最高的人出局，其他人比总分';
 }
 if(compact)return compactAction(v);
 if(v.self.retirement.status==='RETIRED')return '你已撤离，看看剩下的人能撑多久';
 if(!v.options.length){
  if(v.phase==='CLAIM')return v.myChoice?'你已选好，等其他人一起亮出选择':'等其他人选好，你最后拿牌';
  if(v.phase==='SPLIT')return '等第'+v.lampkeeperSeat+'席分堆，先看看自己想要哪张牌';
  if(v.phase==='OPEN')return '等掌灯人开箱，有反制牌就能出手';
  if(v.phase==='CONFLICT')return v.pendingSeats.includes(v.lampkeeperSeat)?
   '等掌灯人决定给谁，只有拿到牌的人才付钱':'等其他人出价，只有拿到牌的人才付钱';
  return '等第'+v.pendingSeats.join('、')+'席行动，点手牌可以看效果';
 }
 switch(v.phase){
  case 'SPLIT':return v.lampMode==='BLUE'?'有星点的牌卖掉会加暗蚀，拖牌换堆后点「确认分堆」':
   v.self.fuel?'你是掌灯人，点油灯偷看暗牌标记，拖牌换堆后点「确认分堆」':'你是掌灯人，拖牌换堆后点「确认分堆」';
  case 'CLAIM':return '点你想要的那一堆，所有人选好后一起揭晓';
  case 'CONFLICT':{
   if(v.options[0]?.type==='AWARD_PILE')return '点一份报价把牌给对方，你收下这笔钱';
   if(v.options[0]?.type==='SEALED_BID')return '秘密出价，同价作废，剩下出价最高的人拿牌';
   const bid=v.bribes.find(b=>b.seat===v.self.seat);
   if(bid)return '你出价'+bid.gold+'金币，点「确认报价」交给掌灯人决定，抢到才付钱';
   if(!v.self.gold)return '你可以报0金币，点「确认报价」继续抢堆';
   return '有人和你抢同一堆，向上推筹码给掌灯人出价';
  }
  case 'REMAINDER':return '点一堆拿走，没人拿的下轮多2金币';
  case 'BUILD':return v.options.some(o=>o.type==='USE_CARD')?'点一张手牌看三种用法，每轮只能选一种':'没有能出的手牌，点「跳过（留牌）」加1点护盾';
  case 'OPEN':return '点暗箱打开，看看谁会遇到灾祸';
  case 'REACT':return '点反制牌立即出手，或点「跳过反制」';
  case 'PACT':return '捐钱能减暗蚀，偷钱会加暗蚀，也可以旁观加盾';
  case 'BOARD':return v.options[0]?.type==='MOVE'?'点亮起的六边形移动棋子':v.options[0]?.type==='ROLL_DIE'?'点骰盅投骰，点数越大越容易抢到位置':'选想要的位置，点数最大的人拿奖励';
  case 'RETIRE':return '按住红柄下拉就能撤离，每走一人，留桌的人每轮多受暗蚀';
 }
}
