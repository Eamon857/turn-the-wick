import {NameSchema} from '@codex-table/protocol';
import {DemoGame} from './demo.ts';

// This entry runs in a dedicated module worker, outside the rendering context.
const scope=globalThis as typeof globalThis & {
  postMessage:(data:unknown)=>void;
  onmessage:(e:{data:unknown})=>void;
};
let game:DemoGame;
let timer:ReturnType<typeof setTimeout>;
function publish(){
  clearTimeout(timer);
  scope.postMessage({packet:game.packet()});
  schedule();
}
function schedule(){
  const delay=game.delay();
  if(delay!==null)timer=setTimeout(()=>{
    try{
      if(game.tick())publish();
      else schedule();
    }catch{scope.postMessage({failed:true});}
  },delay);
}
scope.onmessage=({data})=>{
  if(!game){
    try{
      const {mode,name}=data as {mode:unknown;name:unknown};
      if(mode!=='classic'&&mode!=='sand'&&mode!=='practice')throw Error();
      game=new DemoGame(mode,NameSchema.parse(name),crypto.getRandomValues(new Uint32Array(1))[0]!);
      publish();
    }catch{scope.postMessage({failed:true});}
    return;
  }
  try{game.command(data);}
  catch{scope.postMessage({notice:'请按当前桌面提示操作'});return;}
  try{publish();}catch{scope.postMessage({failed:true});}
};
