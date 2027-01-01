import {createServer,request} from 'node:http';
import {createHash,timingSafeEqual} from 'node:crypto';
import {startServer} from './apps/server/dist/server.js';

process.umask(0o077);
const domain=process.env.RENDER_EXTERNAL_HOSTNAME;
const digest=process.env.INVITE_SHA256;
if(!/^[a-z0-9-]+\.onrender\.com$/.test(domain||'') || !/^[a-f0-9]{64}$/.test(digest||'') ||
   (process.env.LANTERN_CREW_KEY?.length||0)<24)throw Error('Missing or invalid private table configuration');
// Render generates a base64 secret. The game's existing groupKey wire format is hex.
if(!/^[a-f0-9]{32,64}$/.test(process.env.LANTERN_CREW_KEY)){
 process.env.LANTERN_CREW_KEY=createHash('sha256').update(process.env.LANTERN_CREW_KEY).digest('hex');
}
const invitationHash=Buffer.from(digest,'hex');
const valid=t=>typeof t==='string' && /^[a-f0-9]{36}$/.test(t) &&
  timingSafeEqual(createHash('sha256').update(t).digest(),invitationHash);
const host='127.0.0.1';
const game=await startServer(0,host);
const port=game.transport.server.address().port;
const policy="default-src 'self'; connect-src 'self' blob: data: wss://PUBLIC_IP; img-src 'self' data: blob:; script-src 'self' 'wasm-unsafe-eval' blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'";
const budget=new Map();
setInterval(()=>budget.clear(),12000).unref();
const permitAction=req=>{
 const id=String(req.headers['cf-connecting-ip']??req.headers['x-forwarded-for']?.split(',').at(-1)?.trim()??'guest');
 const n=(budget.get(id)||0)+1;
 if(n>120||budget.size>1000)return false;
 budget.set(id,n);return true;
};
function allowed(req){
 return domain&&req.headers.host===domain&&(!req.headers.origin||req.headers.origin==='https://'+domain);
}
function invited(req){
 const token=(req.headers.cookie||'').match(/(?:^|;\s*)__Host-lantern=([a-f0-9]{36})(?:;|$)/)?.[1];
 return valid(token)?token:null;
}
const safe={'Cache-Control':'private, no-store','CDN-Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'};
function headers(req,isWS=false){
 const h={host:'127.0.0.1:'+port,origin:'https://'+domain};
 const permit=isWS?['sec-websocket-key','sec-websocket-version','sec-websocket-protocol','sec-websocket-extensions']:['accept','content-type','content-length','accept-encoding','if-none-match','range'];
 for(const key of permit)if(req.headers[key])h[key]=req.headers[key];
 if(isWS){h.upgrade='websocket';h.connection='Upgrade';}
 return h;
}
const staticFile=/^\/(?:assets|art|fonts|codecs|models|sound)\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.-]+\.(?:js|wasm|css|glb|svg|woff2|webp|png|json|txt|mp3)$/;
const server=createServer({requestTimeout:15000,headersTimeout:10000,maxHeaderSize:16384},(req,res)=>{
 const reply=(n,msg='',extra={})=>{res.writeHead(n,{...safe,'Content-Type':'text/plain; charset=utf-8',...extra});res.end(msg);};
 if(req.url==='/health'&&['GET','HEAD'].includes(req.method))return reply(200,'ready');
 if(!allowed(req))return reply(403);
 const path=req.url.split('?')[0];
 if(path.includes('..')||path.includes('%')||req.url.length>1500)return reply(400);
 const entry=path.match(/^\/i\/([0-9a-f]{36})(?:\/([A-Z2-9]{6}))?$/);
 if(req.method==='GET'&&entry&&valid(entry[1])){
   return reply(303,'',{'Location':entry[2]?'/?room='+entry[2]+'&enter=1':'/?party=1',
     'Set-Cookie':'__Host-lantern='+entry[1]+'; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400'});
 }
 const ticket=invited(req);
 if(!ticket)return reply(403,'拨灯见鬼 · 只候受邀来客。请从完整邀请链接入席。');
 if(req.method==='GET'&&path==='/invite-path')return reply(200,'/i/'+ticket);
 const asset=['GET','HEAD'].includes(req.method)&&(path==='/'||path==='/seal.svg'||path==='/health'||staticFile.test(path));
 const action=req.method==='POST'&&(path==='/gather'||/^\/matchmake\/(?:create|joinById|reconnect)\/[A-Za-z0-9_-]+$/.test(path));
 if(action&&!permitAction(req))return reply(429);
 if(!(asset||action)||req.url.length>1200||Number(req.headers['content-length']||0)>16384)return reply(404);
 const proxy=request({hostname:host,port,path:req.url,method:req.method,headers:headers(req),timeout:24000},r=>{
    const out={...safe,'Content-Security-Policy':policy.replaceAll('PUBLIC_IP',domain),'Permissions-Policy':'camera=(), geolocation=(), microphone=(self)'};
    for(const k of ['content-type','content-length','content-encoding','accept-ranges','content-range','etag','vary','permissions-policy'])if(r.headers[k])out[k]=r.headers[k];
    if(asset&&staticFile.test(path)&&path!=='/models/slots.json')out['Cache-Control']=path.startsWith('/assets/')?'private, max-age=86400, immutable':'private, max-age=600';
    res.writeHead(r.statusCode||502,out);r.on('error',()=>res.destroy());r.pipe(res);
 });
 proxy.on('timeout',()=>proxy.destroy());proxy.on('error',()=>res.headersSent?res.destroy():reply(502));
 req.on('error',()=>proxy.destroy());res.on('close',()=>{if(!res.writableFinished)proxy.destroy();});
 req.pipe(proxy);
});
server.on('upgrade',(req,sock,head)=>{
 if(!allowed(req)||!invited(req)||!permitAction(req)||req.method!=='GET'||req.headers.upgrade?.toLowerCase()!=='websocket'||
    !req.headers.origin||req.url.length>1500||!/^\/[a-zA-Z0-9_-]+\/[A-Z2-9]{6}\?/.test(req.url)){
   sock.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');return;
 }
 const proxy=request({hostname:host,port,path:req.url,method:'GET',headers:headers(req,true),timeout:15000});
 sock.on('error',()=>sock.destroy());sock.on('close',()=>proxy.destroy());
 proxy.on('upgrade',(response,peer,initial)=>{
   const key=response.headers['sec-websocket-accept'];
   if(!key||sock.destroyed){peer.destroy();sock.destroy();return;}
   const lines=['HTTP/1.1 101 Switching Protocols','Upgrade: websocket','Connection: Upgrade','Sec-WebSocket-Accept: '+key];
   for(const k of ['sec-websocket-protocol','sec-websocket-extensions'])if(response.headers[k])lines.push(k+': '+response.headers[k]);
   sock.write(lines.join('\r\n')+'\r\n\r\n');
   if(head.length)peer.write(head);if(initial.length)sock.write(initial);
   peer.setTimeout(0);sock.setTimeout(0);
   peer.on('error',()=>sock.destroy());peer.on('close',()=>sock.destroy());sock.on('close',()=>peer.destroy());
   peer.pipe(sock);sock.pipe(peer);
 });
 proxy.on('response',r=>{r.resume();sock.destroy();});
 proxy.on('timeout',()=>proxy.destroy());proxy.on('error',()=>sock.destroy());proxy.end();
});
server.maxConnections=112;

let closed=false;
const stop=()=>{
 if(closed)return;
 closed=true;
 server.close();
 setTimeout(()=>process.exit(0),5000).unref();
 void game.gracefullyShutdown(false).finally(()=>process.exit(0));
};
process.once('SIGTERM',stop);
process.once('SIGINT',stop);
await new Promise((ok,bad)=>server.once('error',bad).listen(Number(process.env.PORT||10000),process.env.BIND_ADDRESS||'0.0.0.0',ok));
console.info('拨灯见鬼 · Private game ready');
