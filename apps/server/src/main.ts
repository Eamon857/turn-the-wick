import {startServer} from './server.ts';

const port=Number(process.env.PORT??2567);
const server=await startServer(port,process.env.HOST??'0.0.0.0');
console.info('拨灯见鬼 · TURN THE WICK • http://localhost:'+port);
for(const sig of ['SIGINT','SIGTERM'] as const)process.once(sig,()=>{
  void server.gracefullyShutdown(false).then(()=>process.exit(0));
});
