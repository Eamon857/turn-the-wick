import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {startServer} from '../../apps/server/src/server.ts';
import {expect,test} from '@playwright/test';
import {Witness,canvas,game,painted,press,tap,shot} from './table.ts';

// 在独立回环服务器上验证本地资源和 WebSocket 的内容策略。
const policy=readFileSync('scripts/acceptance/csp.txt','utf8').trim();
let server:Awaited<ReturnType<typeof startServer>>;
let address:string;
let csp:string;
test.beforeAll(async()=>{
  if(!policy)throw Error('未读到站点安全策略');
  // 让浏览器直接从 HTTP 服务器接收标头，保留回环地址的同源连接行为。
  server=await startServer(0,'127.0.0.1',{dataDir:resolve('node_modules','.qa-chronicle')});
  const http=server.transport.server!;
  const endpoint=http.address();
  if(!endpoint||typeof endpoint==='string')throw Error('未能打开测试端口');
  address='http://127.0.0.1:'+endpoint.port;
  csp=policy.replace('wss://PUBLIC_IP',address.replace('http:','ws:'));
  http.prependListener('request',(_,res)=>res.setHeader('Content-Security-Policy',csp));
});
test.afterAll(async()=>{await server?.gracefullyShutdown(false);});

for(const backend of ['auto','webgl']){
 test('严格内容安全策略下的本地牌桌和声音 · '+backend,async({page})=>{
   const audit=new Witness();await audit.watch(page);
   expect(policy).toBeTruthy();
   expect(policy).not.toContain("'unsafe-eval'");
   const external:string[]=[];
   page.on('request',request=>{
     const {origin,protocol}=new URL(request.url());
     if(!['data:','blob:'].includes(protocol)&&origin!==address)external.push(origin);
   });
   await page.addInitScript(()=>{
     document.addEventListener('securitypolicyviolation',event=>{
       console.error('内容策略拒绝了 '+event.violatedDirective+' · '+event.blockedURI);
     });
   });
   try{
     const opening=await page.goto(address+'/?verify=1&renderer='+backend);
     expect(opening?.headers()['content-security-policy']).toEqual(csp);
     await press(page,'单人开局');
     await painted(page);
     if(backend==='webgl')await expect(canvas(page)).toHaveAttribute('data-renderer','WebGL2');
     await expect(canvas(page)).toHaveAttribute('data-hits',/model-mask/);
     await tap(page,'lamp');
     await expect(game(page)).toHaveAttribute('data-lamp','BLUE');
     await expect(canvas(page)).toHaveAttribute('data-wave','1.000');
     await tap(page,'cut');
     await expect(game(page)).not.toHaveAttribute('data-phase','SPLIT');
     if(backend==='auto')await shot(page,'34-csp-room');
     expect(external).toEqual([]);
   }finally{audit.verify();}
 });
}
