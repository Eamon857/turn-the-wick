import {describe,it,expect} from 'vitest';
import {JoinSchema,CommandSchema,SocialSchema,SignalSchema,TablePacketSchema,type TablePacket} from '@codex-table/protocol/client';
import {view,card,disk,roundTrip,laws} from './fixtures.ts';

function packet():TablePacket{
 const v=view();
 return {code:'DMFNWX',seat:1,host:1,members:[v.self,...v.opponents].map(player=>({
   seat:player.seat,name:'客'+player.seat,bot:player.seat!==1,online:true,mic:false,ready:true,
 })),catalog:laws.map(l=>({...l,name:'律'+l.id,description:'桌规'})),laws:laws.map(l=>l.id),
   chronicle:v.chronicle,canInscribe:false,turn:'1-claim',remainingMs:0,view:v,beats:[]};
}

describe('房间协议的第二道边界',()=>{
 it('单人局和练习桌是两条独立入口',()=>{
   roundTrip(JoinSchema,{name:'墨影',solo:true,laws:['orders','follow','pact']});
   roundTrip(JoinSchema,{name:'归雁',practice:true});
   expect(JoinSchema.safeParse({name:'空',practice:true,solo:true}).success).toBe(false);
   expect(JoinSchema.safeParse({name:'<>/'}).success).toBe(false);
   expect(JoinSchema.safeParse({name:'一',laws:['outcast','outcast']}).success).toBe(false);
 });
 it('命令和语音信令按白名单往返',()=>{
   roundTrip(SignalSchema,{to:1,data:{type:'ice',candidate:'候选',sdpMid:'main',sdpMLineIndex:0}});
   roundTrip(SocialSchema,{type:'LOOK',x:-1,y:1});
   for(const pace of ['relaxed','standard','brisk'] as const)roundTrip(CommandSchema,{type:'PACE',pace});
   expect(CommandSchema.safeParse({type:'PACE',pace:'fast'}).success).toBe(false);
   expect(CommandSchema.safeParse({type:'PACE',pace:'relaxed',extraMs:6000}).success).toBe(false);
   roundTrip(CommandSchema,{type:'LAWS',ids:['orders','control']});
   roundTrip(CommandSchema,{type:'ACTION',action:{type:'STAY',seat:2},turn:'go'});
   expect(SocialSchema.safeParse({type:'POINT',to:7}).success).toBe(false);
   expect(SignalSchema.safeParse({from:3,to:1,data:{type:'offer',sdp:'x'}}).success).toBe(false);
   expect(CommandSchema.safeParse({type:'ADD_BOT',role:'铸币匠'}).success).toBe(false);
 });
 it('普通、练习与沙盘桌的合法包可无损传输',()=>{
   const p=packet();
   roundTrip(TablePacketSchema,p);
   roundTrip(TablePacketSchema,{...p,practice:true});
   p.view!.boardState=disk();
   p.view!.boardState.pieces[1]!.hidden=true;
   p.view!.boardState.pieces[1]!.at=null;
   p.beats=[{type:'MOVE',seq:1,seat:2,to:null},{type:'REVEAL_CARD',seq:2,card:card('known')}];
   roundTrip(TablePacketSchema,p);
   p.beats[0]={type:'MOVE',seq:1,seat:2,to:{q:0,r:0}};
   expect(TablePacketSchema.safeParse(p).success).toBe(false);
 });
 it.each([
   ['视图错发',{seat:3}],['不存在的房主',{host:4}],['未注册法则',{laws:['fog']}],
   ['练习桌倒计时',{practice:true,remainingMs:1}],
   ['冒领本局刻印',{canInscribe:true}],
   ['未知座位得金',{beats:[{seq:1,type:'CHANGE_GOLD',seat:4,delta:1}]}],
   ['伪造开暗箱',{beats:[{seq:1,type:'REVEAL_CARD',card:card('unopened')}]}],
   ['伪造公开牌面',{beats:[{seq:1,type:'REVEAL_CARD',card:{cardId:'known',definitionId:'private'}}]}],
   ['提前公布胜者',{beats:[{seq:1,type:'CROWN',seat:1}]}],
 ])('拒绝%s',(_,patch)=>expect(TablePacketSchema.safeParse({...packet(),...patch}).success).toBe(false));
});
