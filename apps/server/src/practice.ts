import {isDeepStrictEqual} from 'node:util';
import {GameStateSchema,type GameState,type PlayerAction,type PlayerViewState} from '@codex-table/protocol';
import {newGame,project} from '@codex-table/rule-engine';

// 固定教学牌序，只交换原牌库中的实体，不改收益、暗蚀或输赢判定。
export function lesson(gameId:string){
 const s=newGame({seed:'tutorial-10',count:3,gameId,laws:[],tutorial:true,
    chronicle:{groupId:'practice',revision:0,patches:[]}});
 const [me,,rival]=s.players;
 const stock=[...s.treasureDeck,...s.players.flatMap(p=>p.hand),...s.crisisBox.faceDown,
    ...s.treasurePiles.flatMap(p=>p.cards.map(i=>i.card))];
 const deal=(slot:GameState['treasureDeck'][number],id:string)=>{
   const other=stock.find(c=>c.definitionId===id)!;
   [slot.definitionId,other.definitionId]=[other.definitionId,slot.definitionId];
 };
 deal(me!.hand[0]!,'d04'); // 骨笛
 deal(me!.hand[1]!,'d48'); // 薄暮怀表
 deal(rival!.hand[0]!,'d03');
 deal(rival!.hand[1]!,'d37');
 deal(s.crisisBox.faceDown[0]!,'d02');
 deal(s.treasurePiles[3]!.cards[1]!.card,'d05');
 const prepared=s.treasureDeck.shift()!;
 deal(prepared,'d42'); // 蒙尘星图
 // 首轮补偿摸 1 张，补齐 3 个新堆与 0～1 张残堆缺牌。
 // 两个可能的开箱位置都用补助牌，保证第二轮看得清减暗蚀的效果。
 deal(s.treasureDeck.at(-8)!,'d14');
 deal(s.treasureDeck.at(-9)!,'d23');
 me!.reserve.push(prepared);
 me!.readyCount=me!.reserve.length;
 return GameStateSchema.parse(s);
}

export function student(s:GameState):PlayerViewState{
 const view=project(s,1);
 const paid=view.bribes.some(b=>b.seat===1&&b.gold>0);
 const card=view.self.hand[0];
 const options=view.options.filter(a=>{
  switch(a.type){
    case 'SET_LAMP_FILTER':return view.lampMode==='AMBER';
    case 'CUT_PILES':return view.lampMode==='BLUE';
    case 'SELECT_PILE':return a.pileId===view.treasurePiles[0]!.pileId;
    case 'BRIBE':return paid?a.offer.status==='LOCK':a.offer.status==='OFFER';
    case 'USE_CARD':return card!=='REDACTED' && a.cardId===card?.cardId &&
      a.use.mode===(view.round===1?'LOOT':'RELIC');
    case 'OPEN_BOX':case 'AWARD_PILE':case 'TAKE_PILE':case 'INTERRUPT':case 'PULL_LEVER':return true;
    default:return false;
  }
 });
 return {...view,options};
}

export function guidedAction(s:GameState,action:PlayerAction){
 if(!s.tutorial||action.seat!==1)return false;
 return student(s).options.some(o=>{
   if(o.type==='CUT_PILES'&&action.type==='CUT_PILES'){
     return o.partitions.some((pile,i)=>pile.some(source=>
       s.treasurePiles.find(p=>p.pileId===source.pileId)?.cards[source.index]?.faceUp===false &&
       !action.partitions[i]?.some(p=>p.index===source.index&&p.pileId===source.pileId)));
   }
   return isDeepStrictEqual(o,action);
 });
}

export function tutor(v:PlayerViewState):PlayerAction{
 const o=v.options,seat=v.self.seat;
 if(v.phase==='BUILD'&&seat===3)return o.find(a=>a.type==='USE_CARD'&&a.use.mode==='LOOT')!;
 if(o.some(a=>a.type==='BRIBE')){
   const price=v.round===1?seat-1:1;
   const bid=o.find(a=>a.type==='BRIBE'&&a.offer.status==='OFFER'&&a.offer.gold===price);
   if(bid&&!v.bribes.some(b=>b.seat===seat))return bid;
   return o.find(a=>a.type==='BRIBE'&&a.offer.status==='LOCK')!;
 }
 return o.find(a=>(a.type==='AWARD_PILE'&&a.recipientSeat===1)||a.type==='PASS_BUILD'||a.type==='PULL_LEVER')??o[0]!;
}
