import { z } from 'zod';
import { PlayerActionSchema } from './actions.ts';
import { ChronicleSchema, ChroniclePatchSchema } from './chronicle.ts';
import { DramaEventSequenceSchema } from './drama.ts';
import { LawCartridgeSchema } from './laws.ts';
import { count, id, seat, unique } from './shared.ts';
import { PlayerViewStateSchema } from './view.ts';

export const ROOM_NAME='codex';
export const RECONNECT_SECONDS=60;
export const REACTION_MS=3000;
export const PaceSchema=z.enum(['relaxed','standard','brisk']);
export type Pace=z.infer<typeof PaceSchema>;
export const PACE_LIMITS={
 relaxed:{turnMs:0,reactionMs:5000},
 standard:{turnMs:30000,reactionMs:REACTION_MS},
 brisk:{turnMs:15000,reactionMs:REACTION_MS},
} as const satisfies Record<Pace,{turnMs:number;reactionMs:number}>;
export const InvitationSchema=z.string().regex(/^[A-Z2-9]{6}$/);
export const NameSchema=z.string().trim().min(1).max(12).regex(/^[\p{L}\p{N}_· -]+$/u);
const selected=z.array(id).max(3).refine(unique);
export const JoinSchema=z.object({
  name:NameSchema, practice:z.literal(true).optional(), solo:z.literal(true).optional(), groupKey:z.string().regex(/^[a-f0-9]{32,64}$/).optional(), laws:selected.optional(),
}).refine(o=>!(o.practice&&o.solo),'练习桌与单人局不能同时启用');
export const CommandSchema=z.discriminatedUnion('type',[
  z.strictObject({type:z.literal('RENAME'),name:NameSchema}),
  z.strictObject({type:z.literal('READY'),ready:z.boolean()}),
  z.strictObject({type:z.literal('ADD_BOT')}),
  z.strictObject({type:z.literal('REMOVE_BOT'),seat}),
  z.strictObject({type:z.literal('LAWS'),ids:selected}),
  z.strictObject({type:z.literal('PACE'),pace:PaceSchema}),
  z.strictObject({type:z.literal('START')}),
  z.strictObject({type:z.literal('ACTION'),turn:id,action:PlayerActionSchema}),
  z.strictObject({type:z.literal('LOBBY')}),
  z.strictObject({type:z.literal('MEMORIAL'),patch:ChroniclePatchSchema}),
  z.strictObject({type:z.literal('RESET_HISTORY')}),
  z.strictObject({type:z.literal('SYNC')}),
  z.strictObject({type:z.literal('VOICE')}),
]);

export const SocialSchema=z.discriminatedUnion('type',[
  z.strictObject({type:z.literal('LOOK'),x:z.number().min(-1).max(1),y:z.number().min(-1).max(1)}),
  z.strictObject({type:z.literal('KNOCK')}),
  z.strictObject({type:z.literal('SHAKE')}),
  z.strictObject({type:z.literal('POINT'),to:seat}),
  z.strictObject({type:z.literal('MIC'),enabled:z.boolean()}),
]);
export const SignalSchema=z.strictObject({
  to:seat,
  data:z.discriminatedUnion('type',[
    z.strictObject({type:z.literal('offer'),sdp:z.string().max(16384)}),
    z.strictObject({type:z.literal('answer'),sdp:z.string().max(16384)}),
    z.strictObject({type:z.literal('ice'),candidate:z.string().max(2048),sdpMid:z.string().max(48).nullable(),sdpMLineIndex:count.nullable()}),
  ]),
});

const member=z.strictObject({seat,name:NameSchema,ready:z.boolean(),online:z.boolean(),bot:z.boolean(),mic:z.boolean()});
export const TablePacketSchema=z.strictObject({
  code:InvitationSchema, pace:PaceSchema.optional(), practice:z.literal(true).optional(), seat, host:seat, members:z.array(member).min(1).max(6),
  laws:selected, catalog:z.array(LawCartridgeSchema.safeExtend({name:id,description:z.string().max(64)})),
  chronicle:ChronicleSchema, canInscribe:z.boolean(),
  turn:id, remainingMs:count,
  view:PlayerViewStateSchema.nullable(), beats:DramaEventSequenceSchema,
}).superRefine((p,ctx)=>{
  const occupants=p.members.map(m=>m.seat);
  if(!unique(occupants)||!occupants.includes(p.seat)||!occupants.includes(p.host)||
    p.members.some(m=>m.seat===p.seat&&m.bot)){
    ctx.addIssue({code:'custom',path:['members'],message:'接收座位或桌主不存在'});
  }
  if(!unique(p.catalog.map(item=>item.id))||p.laws.some(id=>!p.catalog.some(law=>law.id===id))){
    ctx.addIssue({code:'custom',path:['laws'],message:'桌规与目录不匹配'});
  }
  if(p.practice&&(!p.view||p.seat!==p.host||p.members.length!==3||p.members.filter(m=>m.bot).length!==2||
      p.remainingMs!==0||p.canInscribe||p.chronicle.patches.length>0)){
    ctx.addIssue({code:'custom',message:'练习桌限定为一人两纸偶，不倒计时且不参与传承'});
  }
  const view=p.view;
  if(!view){
    if(p.beats.length||p.canInscribe)ctx.addIssue({code:'custom',message:'候席时不可演出或刻印'});
    return;
  }
  if((view.tutorial&&!p.practice)||view.self.seat!==p.seat||view.opponents.length+1!==occupants.length||
    view.opponents.some(m=>!occupants.includes(m.seat))||
    (view.phase!=='FINALE'&&p.canInscribe)||p.laws.length!==view.activeLaws.length||
    view.activeLaws.some(l=>!p.laws.includes(l.id))){
    ctx.addIssue({code:'custom',path:['view'],message:'裁剪视图与当前房间不匹配'});
  }
  for(const [index,e] of p.beats.entries()){
    if(('seat' in e&&!occupants.includes(e.seat))||
      (e.type==='TRANSFER_CORRUPTION'&&(!occupants.includes(e.fromSeat)||!occupants.includes(e.toSeat)))||
      (e.type==='REVEAL_CARD'&&!view.crisisBox.revealed.some(c=>c.cardId===e.card.cardId&&c.definitionId===e.card.definitionId))||
      (e.type==='MOVE'&&e.to!==null&&!view.boardState?.pieces.some(t=>t.seat===e.seat&&t.at!==null))||
      ((e.type==='ELIMINATE'||e.type==='CROWN')&&!view.results.some(r=>r.seat===e.seat&&(e.type==='CROWN'?r.won:r.eliminated)))){
      ctx.addIssue({code:'custom',path:['beats',index],message:'演出事件超出接收座位的公开权限'});
    }
  }
});
export type TablePacket=z.infer<typeof TablePacketSchema>;
export type Member=z.infer<typeof member>;
export type Command=z.infer<typeof CommandSchema>;
export type Social=z.infer<typeof SocialSchema>;
export type Signal=z.infer<typeof SignalSchema>;
const relay=z.strictObject({
  urls:z.string().max(512).regex(/^turns?:[^\s@/]+$/i),
  username:z.string().min(1).max(160),credential:z.string().min(1).max(512),
});
export const VoiceTicketSchema=z.discriminatedUnion('type',[
  z.strictObject({type:z.literal('mesh'),relay:relay.optional()}),
  z.strictObject({type:z.literal('livekit'),url:z.string().max(1024).regex(/^wss?:\/\/[^\s]+$/i),
    token:z.string().min(1).max(8192),relay:relay.optional()}),
]);
export type VoiceTicket = z.infer<typeof VoiceTicketSchema>;
