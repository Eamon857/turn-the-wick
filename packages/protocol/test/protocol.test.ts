import { describe,it,expect,expectTypeOf } from 'vitest';
import {
 BoardStateSchema, CardDefinitionSchema, CHAPTER_LIMITS, LawCartridgeSchema, ChroniclePatchSchema, ChronicleSchema,
 type CardDefinition, type Chapter, type GameState,
} from '@codex-table/protocol';
import {
 PlayerViewStateSchema, PlayerActionSchema, DramaEventSchema, DramaEventSequenceSchema,
 type PlayerViewState, type PlayerAction, type DramaEvent,
} from '@codex-table/protocol/client';
import * as client from '@codex-table/protocol/client';
import { card, laws, roundTrip, view, disk } from './fixtures.ts';

const face:CardDefinition = {
  id:'seal', name:'古印', crest:'月', tags:['暗蚀','机关'], lootValue:2, taint:1,
  relicAbility:{charges:2,hook:'onLoot',match:'走私',effectId:'CLEANSE',text:'走私时净一蚀'},
  crisisOrInterrupt:{kind:'CRISIS',effectId:'CURSE',text:'首富反拿一牌'},
};
describe('视图白名单与反向可见性',()=>{
  it('客户端入口隔离权威类型',()=>{
    expect(client).not.toHaveProperty('GameStateSchema');
    expect(client).not.toHaveProperty('BoardStateSchema');
    type Opponent = PlayerViewState['opponents'][number];
    expectTypeOf<Extract<keyof Opponent, 'hand'|'corruption'|'foreheadCardId'|'reserve'|'contract'|'traitor'>>().toEqualTypeOf<never>();
    expectTypeOf<GameState>().not.toExtend<PlayerViewState>();
    expectTypeOf<PlayerViewState['crisisBox']>().not.toHaveProperty('faceDown');
  });
  it.each([3,4,5,6])('%i 人视图可往返，包括自己的 REDACTED', n => {
    const v = view(n);
    v.opponents[0]!.foreheadFace = {definitionId:'seal'};
    v.faces=[face];
    roundTrip(PlayerViewStateSchema,v);
  });
  const v=view();
  const leak=(field:object)=>({opponents:[{...v.opponents[0],...field},...v.opponents.slice(1)]});
  it.each([
   ['hand',leak({hand:[]})], ['精确污点',leak({corruption:0})], ['数字暗示',leak({corruptionHint:12})],
   ['额头暗牌 ID',leak({foreheadFace:card('never')})],
   ['其他座位行动',{options:[{type:'STAY',seat:3}]}],
   ['利用行动透传牌 ID',{options:[{type:'INTERRUPT',seat:1,cardId:'hidden',windowId:'w'}]}],
   ['未公开的牌面',{faces:[{...face,id:'secret'}]}], ['藏在暗箱',{crisisBox:{...v.crisisBox,faceDown:[]}}],
   ['暗扣牌 ID',{treasurePiles:[{...v.treasurePiles[0],cards:[{visibility:'HIDDEN',cardId:'secret'}]}]}],
   ['提前揭晓',{results:[{seat:1,gold:2,score:4,sets:0,contracts:2,relics:0,territory:0,revealedTaint:1,traitor:false,won:true,eliminated:false}]}],
   ['未知扩展',{debug:{leak:true}}],
  ])('拒绝泄密路径 %s',(_,patch)=>expect(PlayerViewStateSchema.safeParse({...v,...patch}).success).toBe(false));
  it('只有掌灯人拨到蓝光后可见非数值提示',()=>{
   const v=view();
   v.treasurePiles[0]!.cards=[{visibility:'HINT',tags:['暗蚀'],corruptionMark:true}];
   expect(PlayerViewStateSchema.safeParse(v).success).toBe(false);
   v.lampMode='BLUE';
   expect(PlayerViewStateSchema.safeParse(v).success).toBe(false);
   v.phase='SPLIT';
   roundTrip(PlayerViewStateSchema,v);
   v.lampkeeperSeat=2;
   expect(PlayerViewStateSchema.safeParse(v).success).toBe(false);
  });
  it('对手的暗行坐标必须为空',()=>{
    const v=view();
    const pieces=[v.self,...v.opponents].map(p=>({seat:p.seat, at:{q:0,r:0},influence:0,die:null,worker:null,moved:false,hidden:true}));
    const board = BoardStateSchema.parse({...disk(3),pieces});
    v.boardState=board;
    expect(PlayerViewStateSchema.safeParse(v).success).toBe(false);
    v.boardState.pieces.slice(1).forEach(p=>p.at=null);
    roundTrip(PlayerViewStateSchema,v);
  });
});

describe('牌、卡带与传承',()=>{
 it('每种第三用途均可往返',()=>{
  roundTrip(CardDefinitionSchema,face);
  roundTrip(CardDefinitionSchema,{...face,crisisOrInterrupt:{kind:'INTERRUPT',effectId:'CANCEL',text:'熄灯'}}); 
 });
 it.each([
  {tags:[]},{tags:['机关','机关']},{tags:['外来']},{lootValue:-1},{lootValue:undefined},
  {crisisOrInterrupt:undefined},{relicAbility:null},{relicAbility:{...face.relicAbility,charges:1}},
  {relicAbility:{...face.relicAbility,charges:4}},{fourthUse:true},{name:'古'.repeat(16)},
  {crisisOrInterrupt:{...face.crisisOrInterrupt,kind:'INTERRUPT'}},
 ])('非法三用定义 %#',patch=>expect(CardDefinitionSchema.safeParse({...face,...patch}).success).toBe(false));
 it('第三版 13 章、212 个编号都可注册，逐一验证上下界',()=>{
  expect(Object.keys(CHAPTER_LIMITS)).toHaveLength(13);
  expect(Object.values(CHAPTER_LIMITS).reduce<number>((n,m)=>n+m,0)).toBe(212);
  for(const chapter of Object.keys(CHAPTER_LIMITS) as Chapter[]){
   const base={...laws[0],chapter};
   for(let i=1;i<=CHAPTER_LIMITS[chapter];i++){
    roundTrip(LawCartridgeSchema,{...base,mechanisms:[`${chapter}-${String(i).padStart(2,'0')}`]});
   }
   for(const n of [0,CHAPTER_LIMITS[chapter]+1]){
    expect(LawCartridgeSchema.safeParse({...base,mechanisms:[chapter+'-'+String(n).padStart(2,'0')]}).success).toBe(false);
   }
  }
 });
 it.each([{hooks:[]},{mechanisms:['MOV-01']},{mechanisms:['ECO-09','ECO-09']},{chapter:'MOD'},{hooks:['notBound']},{register:()=>1}])('拒绝无法注册的卡带 %#',patch=>expect(LawCartridgeSchema.safeParse({...laws[0],...patch}).success).toBe(false));
 it('可传承修改不会携带代码',()=>{
  const patches=[{type:'CARVE' as const,inscription:'鸦还巢'},{type:'STAMP' as const,definitionId:'key',stamp:'WAX' as const}];
  for (const patch of patches) roundTrip(ChroniclePatchSchema,patch);
  roundTrip(ChronicleSchema,{groupId:'crew',revision:4,patches});
  expect(ChroniclePatchSchema.safeParse({type:'CARVE',inscription:'<script>'}).success).toBe(false);
  expect(ChronicleSchema.safeParse({groupId:'crew',revision:-1,patches}).success).toBe(false);
 });
});

const actions:PlayerAction[]=[
 {type:'CUT_PILES',seat:1,partitions:[[{pileId:'p',index:0}]]},
 {type:'SET_LAMP_FILTER',seat:1,mode:'BLUE'},
 {type:'SELECT_PILE',seat:1,pileId:'p'},
 {type:'BRIBE',seat:1,pileId:'p',offer:{status:'OFFER',gold:1}},
 {type:'BRIBE',seat:1,pileId:'p',offer:{status:'LOCK'}},
 {type:'BRIBE',seat:1,pileId:'p',offer:{status:'WITHDRAW'}},
 {type:'AWARD_PILE',seat:1,pileId:'p',recipientSeat:2},
 {type:'SEALED_BID',seat:1,pileId:'p',gold:4},
 {type:'USE_CARD',seat:1,cardId:'x',use:{mode:'LOOT'}},
 {type:'USE_CARD',seat:1,cardId:'x',use:{mode:'RELIC',slotIndex:2}},
 {type:'USE_CARD',seat:1,cardId:'x',use:{mode:'CRISIS_OR_INTERRUPT',destination:'BOX'}},
 {type:'INTERRUPT',seat:1,windowId:'w',cardId:'x'},
 {type:'PASS_INTERRUPT',seat:1,windowId:'w'},
 {type:'PULL_LEVER',seat:1}, {type:'STAY',seat:1}, {type:'TAKE_PILE',seat:1,pileId:'p'},
 {type:'FOLLOW',seat:1,target:3}, {type:'POWER',seat:1},{type:'OPEN_BOX',seat:1},{type:'PASS_BUILD',seat:1},
 {type:'PACT',seat:1,decision:'GUARD'}, {type:'ROLL_DIE',seat:1},
 {type:'PLACE_WORKER',seat:1,workshop:'WARD'}, {type:'MOVE',seat:1,to:{q:1,r:-1},hidden:true},
];
describe('玩家意图与逐拍事件',()=>{
 it.each(actions)('$type 可往返',action=>roundTrip(PlayerActionSchema,action));
 it.each([
  {type:'SELECT_PILE',pileId:''},{type:'SET_LAMP_FILTER',mode:'ALARM'},
  {type:'CUT_PILES',partitions:[[]]}, {type:'CUT_PILES',partitions:[[{pileId:'p',index:0}],[{pileId:'p',index:0}]]},
  {type:'BRIBE',pileId:'p',offer:{status:'OFFER',gold:0}},
  {type:'BRIBE',pileId:'p',offer:{status:'LOCK',gold:9}},
  {type:'USE_CARD',cardId:'x',use:{mode:'LOOT',slotIndex:1}},
  {type:'USE_CARD',cardId:'x',use:{mode:'RELIC',slotIndex:3}},
  {type:'INTERRUPT',cardId:'x'},{type:'PULL_LEVER',seat:7},
  {type:'MOVE',to:{q:3,r:3},hidden:false},{type:'OVERRIDE',seed:42},
 ])('拒绝非法意图 %#',patch=>expect(PlayerActionSchema.safeParse({seat:1,...patch}).success).toBe(false));

 it('RES-27 保留逐拍顺序和可见性序号空隙',()=>{
   const beats:DramaEvent[]=[
    {type:'REVEAL_CARD',seq:1,card:card('open')},
    {type:'APPLY_TAG_COMBO',seq:2,seat:2,tag:'机关'},
    {type:'TRANSFER_CORRUPTION',seq:4,fromSeat:2,toSeat:3},
    {type:'TRIGGER_CURSE',seq:5,seat:3},
   ];
   for(const e of beats)roundTrip(DramaEventSchema,e);
   roundTrip(DramaEventSequenceSchema,beats);
   expect(DramaEventSequenceSchema.safeParse([...beats].reverse()).success).toBe(false);
   expect(DramaEventSequenceSchema.safeParse([...beats,beats.at(-1)]).success).toBe(false);
 });
 it.each([
   {type:'SUMMARY',seq:1,log:'结束'},
   {type:'REVEAL_CARD',seq:1,cards:[card('a'),card('b')]},
   {type:'TRANSFER_CORRUPTION',seq:2,fromSeat:2,toSeat:3,corruption:7},
   {type:'TRIGGER_CURSE',seq:-1,seat:3},
 ])('拒绝合并或泄密事件 %#',e=>expect(DramaEventSchema.safeParse(e).success).toBe(false));
});
