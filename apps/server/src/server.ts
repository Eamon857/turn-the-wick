import { gather } from './gather.ts';
import { inviteHost } from './local.ts';
import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { ROOM_NAME } from '@codex-table/protocol';
import express from 'express';
import { fileURLToPath } from 'node:url';
import { roomClass, type ServerSettings } from './room.ts';

export async function startServer(port:number,host:string,opts:Partial<ServerSettings>={}){
 const settings={
   dataDir:process.env.CODEX_DATA_DIR??fileURLToPath(new URL('../../../.data/chronicles',import.meta.url)),
   botDelayMs:560,...opts,
 };
 const server=new Server({
   transport:new WebSocketTransport({maxPayload:65536,perMessageDeflate:false}),
   greet:false,gracefullyShutdown:false,
   express:app=>{
     app.disable('x-powered-by');
     gather(app);
     app.get('/invite-host',(req,res)=>{
       res.set('Cache-Control','no-store').json({host:inviteHost(req.hostname,req.socket.remoteAddress??'')});
     });
     app.get('/health',(_,res)=>res.json({ready:true}));
     app.use(express.static(fileURLToPath(new URL('../../client/dist',import.meta.url)),{
       setHeaders:res=>{
         res.setHeader('X-Content-Type-Options','nosniff');
         res.setHeader('Referrer-Policy','same-origin');
       }
     }));
   },
 });
 server.define(ROOM_NAME,roomClass(settings));
 await server.listen(port,host);
 return server;
}
