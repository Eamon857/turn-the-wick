import {
  CRESTS, GameStateSchema, PlayerActionSchema, type Chronicle, type GameState, type PlayerAction,
} from '@codex-table/protocol';
import {active,at,beat,clockwise,fork,gold,requireRule,switchPhase,taint,type Player,type Seat,type Step} from './model.ts';
import {nextInt,shuffled} from './random.ts';
import {draw,parameters} from './cards/card_schema.ts';
import {useCard} from './cards/use.ts';
import {has,sandboxLaws,selectLaws,standardLaws} from './laws.ts';
import {cut,layOut} from './mechanisms/eco09_icyc.ts';
import {finishClaim,negotiate,revealChoices} from './mechanisms/eco16_bribery.ts';
import {resolvePact} from './mechanisms/res08_pact.ts';
import {applyErosion,retire} from './mechanisms/vic22_retirement.ts';
import {finale} from './mechanisms/vic08_corruption.ts';
import {openBox,respond} from './turn/interrupt_stack.ts';
import {boardAction,makeBoard,openBoard} from './extensions/board_v15/board.ts';
import {optionsFor} from './turn/options.ts';

export interface GameConfig {
  seed:string|number;
  /** 仅供服务端的封闭练习桌使用，房主不能从联机指令开启。 */
  tutorial?:true;
  count:number;
  ids?:string[];
  gameId?:string;
  chronicle?:Chronicle;
  laws?:readonly string[];
}
const roles=['守灯人','赎罪师','刻印师','铸币匠','锁匠','搬运工'] as const;
const seats= [1,2,3,4,5,6] as const;

export function newGame(config:GameConfig):GameState{
  requireRule(Number.isInteger(config.count)&&config.count>=3&&config.count<=6,'须有三至六人同桌');
  requireRule(!config.ids||config.ids.length===config.count,'座位表不完整');
  const s:GameState={
    ...(config.tutorial?{tutorial:true as const}:{}),
    seed:String(config.seed),random:0,gameId:config.gameId??'dimlight',revision:0,seq:0,
    round:1,phase:'SPLIT',lampkeeperSeat:1,lampMode:'AMBER',
    players:[],treasureDeck:[],treasurePiles:[],crisisBox:{faceDown:[],revealed:[]},
    pendingChoices:[],bribes:[],conflicts:[],stack:[],windowId:null,done:[],
    intel:[],votes:[],bids:[],lastContributor:null,followTargets:[],
    publicContract:'鸦',crisisLevel:0,results:[],
    activeLaws:selectLaws(config.laws??standardLaws),
    chronicle:config.chronicle??{groupId:'local',revision:0,patches:[]},
  };
  const characters=shuffled(s,roles);
  s.publicContract=CRESTS[nextInt(s,4)]!;
  const traitor=has(s,'traitor')?nextInt(s,config.count):-1;
  s.players=seats.slice(0,config.count).map((seat,i)=>({
    seat,playerId:config.ids?.[i]??'player-'+seat,gold:0,fuel:0,corruption:0,
    hand:[],foreheadCardId:null,reserve:[],readyCount:0,relicSlots:[null,null,null],
    crests:[],retirement:{status:'ACTIVE'},sealed:0,role:characters[i]!,powerUsed:false,
    traitor:i===traitor,contract:CRESTS[nextInt(s,4)]!,shield:0,
  }));
  const params=parameters(s);
  for(const p of s.players){
    p.gold=params.startingGold + (p.seat>4?params.lateSeatBonus:0);p.fuel=params.startingFuel;
    for(let i=0;i<params.starterCards;i++)p.hand.push(draw(s));
  }
  if(sandboxLaws.some(id=>has(s,id)))s.boardState=makeBoard(s);
  layOut({state:s,events:[]});
  return GameStateSchema.parse(s);
}

function beginRound(t:Step){
  const s=t.state;
  if(!active(s).length){finale(t);return;}
  s.lampkeeperSeat=clockwise(s,s.lampkeeperSeat)[0]!.seat;
  applyErosion(t);
  layOut(t);
}

function endRound(t:Step){
  const s=t.state;
  if(s.tutorial && s.round===2){switchPhase(s,'RETIRE');return;}
  if(s.round===7||(s.round>=6&&s.players.some(p=>p.gold>=(has(s,'fuse')?30:44)))){
    finale(t);return;
  }
  for(const p of active(s)){
    const limit=parameters(s).handLimit;
    while(p.hand.length>limit){
      const i=p.hand.findIndex(c=>c.cardId!==p.foreheadCardId);
      p.hand.splice(i,1);
    }
  }
  s.round++;
  if(s.round>=4)switchPhase(s,'RETIRE');else beginRound(t);
}
function afterPact(t:Step){
  if(t.state.boardState)openBoard(t.state);
  else endRound(t);
}
function afterBox(t:Step){
  if(has(t.state,'pact')||has(t.state,'traitor'))switchPhase(t.state,'PACT');
  else afterPact(t);
}
function finishBuild(t:Step,seat:Seat){
  const s=t.state;
  s.done.push(seat);
  if(active(s).every(p=>s.done.includes(p.seat))){
    // 一张额头牌遮住下一轮的构筑，处理下一次开箱时解咒。
    for(const p of active(s))p.foreheadCardId=null;
    switchPhase(s,'OPEN');
  }
}
function power(t:Step,p:Player){
  p.powerUsed=true;
  beat(t,{type:'USE_POWER',seat:p.seat});
  switch(p.role){
    case '守灯人':p.fuel+=2;p.shield++;break;
    case '赎罪师':taint(t,p,-3);break;
    case '刻印师':p.crests.push(p.contract);break;
    case '铸币匠':gold(t,p,3);break;
    case '锁匠':p.foreheadCardId=null;p.shield+=2;break;
    case '搬运工':p.hand.push(draw(t.state),draw(t.state));break;
  }
}

function matches(a:unknown,b:unknown):boolean{
  if(a===b)return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;
  const fields=Object.entries(a);
  return fields.length===Object.keys(b).length && fields.every(([key,value])=>matches(value,Reflect.get(b,key)));
}

// The wire schema can reorder fields. Compare parsed actions structurally on both hosts.
export function sameAction(a:PlayerAction,b:PlayerAction){return matches(a,b);}

// 外部意图一律经过运行时校验和当前权限验证。自定义切堆另按位置全排列验证。
export function applyAction(previous:GameState,input:unknown):Step{
  const parsed=PlayerActionSchema.safeParse(input);
  requireRule(parsed.success,'行动格式不合法');
  const a=parsed.data;
  const legal=optionsFor(previous,a.seat);
  requireRule(legal.some(o=>o.type===a.type&&(a.type==='CUT_PILES'||sameAction(o,a))),'阶段、座位或操作不合法');
  const t=fork(previous);
  const s=t.state,p=at(s,a.seat);
  switch(a.type){
    case 'SET_LAMP_FILTER':
      if(a.mode==='BLUE')p.fuel--;
      s.lampMode=a.mode;
      beat(t,{type:'SET_LAMP',mode:a.mode});
      break;
    case 'CUT_PILES':
      cut(t,a.partitions);revealChoices(t);break;
    case 'SELECT_PILE':
      s.pendingChoices.push({seat:a.seat,pileId:a.pileId});
      revealChoices(t);break;
    case 'AWARD_PILE':case 'BRIBE':case 'SEALED_BID':negotiate(t,a);break;
    case 'TAKE_PILE':finishClaim(t,a.pileId);break;
    case 'POWER':power(t,p);break;
    case 'FOLLOW':{
      const target=s.followTargets.find(f=>f.seat===a.target)!;
      gold(t,p,-1);p.crests.push(target.crest);
      beat(t,{type:'APPLY_TAG_COMBO',seat:p.seat,tag:target.crest});
      finishBuild(t,p.seat);break;
    }
    case 'USE_CARD':useCard(t,p,a);finishBuild(t,p.seat);break;
    case 'PASS_BUILD':p.shield++;finishBuild(t,p.seat);break;
    case 'OPEN_BOX':if(openBox(t))afterBox(t);break;
    case 'INTERRUPT':case 'PASS_INTERRUPT':if(respond(t,a))afterBox(t);break;
    case 'PACT':
      s.votes.push({seat:p.seat,decision:a.decision});s.done.push(p.seat);
      if(s.votes.length===active(s).length){resolvePact(t);afterPact(t);}
      break;
    case 'ROLL_DIE':case 'PLACE_WORKER':case 'MOVE':
      if(boardAction(t,a))endRound(t);break;
    case 'STAY':case 'PULL_LEVER':
      if(a.type==='PULL_LEVER')retire(t,p);
      s.done.push(p.seat);
      if(active(s).every(q=>s.done.includes(q.seat)))beginRound(t);
      break;
  }
  return t;
}

export function replay(config:GameConfig,actions:readonly PlayerAction[]):Step{
  let state=newGame(config);
  const events:Step['events']=[];
  for(const a of actions){
    const step=applyAction(state,a);
    state=step.state;events.push(...step.events);
  }
  return {state,events};
}
