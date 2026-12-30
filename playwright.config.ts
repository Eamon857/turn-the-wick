import {defineConfig} from '@playwright/test';
import {randomBytes} from 'node:crypto';
import {existsSync} from 'node:fs';
import {resolve} from 'node:path';

const port=process.env.VERIFY_PORT??'26719';
const webkit=process.env.QA_WEBKIT==='1';
const baseURL='http://127.0.0.1:'+port;
const chrome=process.env.CHROME_CHANNEL??(
  existsSync('/Applications/Google Chrome.app')||existsSync('/usr/bin/google-chrome')?'chrome':null);
process.env.CAPTURE_TAG??=new Date().toISOString().replace(/[^\d]/g,'').slice(0,17);
// 可选的独立 LiveKit 进程只监听回环地址。测试密钥每次临时生成。
const live=Boolean(process.env.QA_LIVEKIT_BIN);
const key=live?randomBytes(12).toString('hex'):'';
const secret=live?randomBytes(32).toString('hex'):'';
const loopback='127.0.0.1';
const livePort=Number(port)+(webkit?100:60);
const localMedia={
  command:'"$QA_LIVEKIT_BIN"',
  port:livePort,reuseExistingServer:false,timeout:25000,
  env:{LIVEKIT_CONFIG:JSON.stringify({
    port:livePort,bind_addresses:[loopback],keys:{[key]:secret},logging:{level:'error'},
    rtc:{node_ip:loopback,use_external_ip:false,enable_loopback_candidate:true,interfaces:{includes:[process.platform==='darwin'?'lo0':'lo']},
      tcp_port:livePort+1,udp_port:livePort+2,stun_servers:[loopback+':'+(livePort+2)]}
  })},
};
export default defineConfig({
 testDir:'./scripts/acceptance',
 fullyParallel:false,workers:1,retries:0,timeout:180000,
 use:{
   baseURL,...webkit?{browserName:'webkit'}:chrome?{channel:chrome}:{}, 
   viewport:{width:1440,height:875},
   launchOptions:webkit?{}:{args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']},
   actionTimeout:10000,navigationTimeout:25000,
   screenshot:'only-on-failure',trace:'retain-on-failure',
 },
 expect:{timeout:15000},
 reporter:'list',
 webServer:[...live?[localMedia]:[],{
    command:'node --conditions=codex-build apps/server/dist/main.js',
    url:baseURL+'/health',reuseExistingServer:false,timeout:30000,
    env:{PORT:port,HOST:'127.0.0.1',CODEX_DATA_DIR:resolve('node_modules','.qa-chronicle'),
      LIVEKIT_URL:live?'ws://'+loopback+':'+livePort:'',LIVEKIT_API_KEY:key,LIVEKIT_API_SECRET:secret,
      TURN_URL:process.env.QA_TURN_URL??'',TURN_SECRET:process.env.QA_TURN_SECRET??''},
 }],
});
