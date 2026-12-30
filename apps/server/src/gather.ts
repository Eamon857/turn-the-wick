import {matchMaker} from '@colyseus/core';
import {ROOM_NAME,NameSchema} from '@codex-table/protocol';
import type {Application} from 'express';
import express from 'express';
import {randomBytes} from 'node:crypto';

// 一个常驻邀请指向一张临时桌。串行处理预留，避免同时点链接的朋友被分流。
// 已开局或满席必须明确拒绝。桌散后才允许首位来客重新开桌。
export function gather(app:Application){
  let code='';
  let tail=Promise.resolve();
  const crew=process.env.LANTERN_CREW_KEY??randomBytes(24).toString('hex');
  app.post('/gather',express.json({limit:'1kb'}),(req,res)=>{
    res.set('Cache-Control','no-store');
    const name=NameSchema.safeParse(req.body?.name);
    if(!name.success){res.sendStatus(400);return;}
    const reserve=async()=>{
      if(res.destroyed)return;
      const table=code?matchMaker.getLocalRoomById(code):undefined;
      if(table?.locked){res.status(409).json({busy:true});return;}
      const ticket=table?await matchMaker.joinById(code,{name:name.data}):
        await matchMaker.create(ROOM_NAME,{name:name.data,groupKey:crew});
      code=ticket.roomId;
      res.json(ticket);
    };
    tail=tail.then(reserve).catch(()=>{if(!res.headersSent)res.status(409).json({busy:true});});
  });
}
