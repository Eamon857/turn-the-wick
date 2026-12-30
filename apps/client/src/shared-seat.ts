import {RECONNECT_SECONDS} from '@codex-table/protocol/client';

// 同一个浏览器反复点群里的常驻邀请时，避免多占座位。房间号邀请仍可在另一页单独开桌。
const transferKey='lantern.transfer';
const lockName='lantern.friends';
function readTransfer(){
  try{
    const raw=localStorage.getItem(transferKey);
    if(!raw)return null;
    const {expires,ticket}=JSON.parse(raw);
    const now=Date.now();
    if(expires>now&&expires-now<=RECONNECT_SECONDS*1000&&typeof ticket==='string')return ticket;
    localStorage.removeItem(transferKey);
  }catch{ /* 私密浏览器可能限制存储，仍可在原标签内重连。 */ }
  return null;
}

export class SharedSeat{
  private unlock:(()=>void)|null=null;
  private ticket='';
  constructor(){
    readTransfer();
    window.addEventListener('pagehide',this.stash);
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden)this.stash();else this.discard();
    });
  }
  get recoverable(){return !!navigator.locks&&readTransfer()!==null;}
  async acquire(){
    if(!navigator.locks||this.unlock)return true;
    return new Promise<boolean>(resolve=>{
      void navigator.locks.request(lockName,{ifAvailable:true},lock=>{
        if(!lock){resolve(false);return;}
        return new Promise<void>(done=>{this.unlock=done;resolve(true);});
      }).catch(()=>resolve(true));
    });
  }
  remember(ticket:string){
    this.discard();
    this.ticket=ticket;
    if(document.hidden)this.stash();
  }
  private stash=()=>{
    if(!this.ticket||!this.unlock)return;
    try{
      // 只在离开前台时临时交接一次性重连票，不保存游戏投影、手牌或邀请链接。
      localStorage.setItem(transferKey,JSON.stringify({
        expires:Date.now()+RECONNECT_SECONDS*1000,ticket:this.ticket,
      }));
    }catch{ /* 禁用跨页交接 */ }
  };
  take(){
    if(!this.unlock)return null;
    const raw=readTransfer();
    if(raw)try{localStorage.removeItem(transferKey);}catch{ /* 服务端会轮换票据 */ }
    return raw;
  }
  private discard(){
    if(this.ticket&&this.ticket===readTransfer()){
      try{localStorage.removeItem(transferKey);}catch{ /* 过期后不再使用 */ }
    }
  }
  release(){
    this.discard();
    this.ticket='';
    this.unlock?.();
    this.unlock=null;
  }
}
