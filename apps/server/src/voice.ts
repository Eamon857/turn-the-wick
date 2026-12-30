import { createHmac } from 'node:crypto';
import { AccessToken, TrackSource } from 'livekit-server-sdk';
import type { VoiceTicket } from '@codex-table/protocol';

function turnGrant(room:string,seat:number){
  const urls=process.env.TURN_URL;
  const secret=process.env.TURN_SECRET;
  if(!urls||!/^turns?:[^\s@/]+$/i.test(urls)||!secret)return {};
  // 短期 TURN REST 凭据，服务端共享密钥不出进程。
  const username=Math.floor(Date.now()/1000+3600)+':'+room+':'+seat;
  const credential=createHmac('sha1',secret).update(username).digest('base64');
  return {relay:{urls,username,credential}};
}

export async function voiceTicket(room:string,seat:number):Promise<VoiceTicket>{
  const {LIVEKIT_URL:url,LIVEKIT_API_KEY:key,LIVEKIT_API_SECRET:secret}=process.env;
  const fallback=turnGrant(room,seat);
  if(!url||!/^wss?:\/\/[^\s]+$/i.test(url)||!key||!secret)return {type:'mesh',...fallback};
  const token=new AccessToken(key,secret,{identity:String(seat),ttl:'20m'});
  token.addGrant({room,roomJoin:true,canPublish:true,canPublishSources:[TrackSource.MICROPHONE],canSubscribe:true,canPublishData:false});
  return {type:'livekit',url,token:await token.toJwt(),...fallback};
}
