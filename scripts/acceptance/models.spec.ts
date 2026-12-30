import {expect,test} from '@playwright/test';
import {Witness,openRoom,addBots,press,painted,canvas,tap,game} from './table.ts';

// 内存内组装的微型四面体，仅在当前浏览器测试的路由内使用。用户的模型目录保持原样。
function sample(){
 const positions=new Float32Array([-1,0,-1,1,0,-1,0,0,1,0,1,0]);
 const triangles=new Uint16Array([2,1,0,0,1,3,2,3,1,2,0,3]);
 const bin=Buffer.concat([Buffer.from(positions.buffer),Buffer.from(triangles.buffer)]);
 const json=JSON.stringify({asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],
  meshes:[{primitives:[{attributes:{POSITION:0},indices:1}]}],
  buffers:[{byteLength:bin.length}],
  bufferViews:[{buffer:0,byteOffset:0,byteLength:positions.byteLength},{buffer:0,byteOffset:positions.byteLength,byteLength:triangles.byteLength}],
  accessors:[{bufferView:0,componentType:5126,count:4,type:'VEC3',min:[-1,0,-1],max:[1,1,1]},
    {bufferView:1,componentType:5123,count:12,type:'SCALAR'}]});
 const info=Buffer.from(json.padEnd(Math.ceil(json.length/4)*4));
 const header=Buffer.alloc(20);
 [0x46546c67,2,28+info.length+bin.length,info.length,0x4e4f534a].forEach((v,i)=>header.writeUInt32LE(v,4*i));
 const binHeader=Buffer.alloc(8);
 binHeader.writeUInt32LE(bin.length);binHeader.writeUInt32LE(0x004e4942,4);
 return Buffer.concat([header,info,binHeader,bin]);
}

test('模型插槽 · 二进制模型按需加载且保留交互',async({page})=>{
 const audit=new Witness();await audit.watch(page);
 const keys=['lamp','chip','lid','chest','table','lever','mask'];
 await page.route('**/models/slots.json',route=>route.fulfill({json:Object.fromEntries(keys.map(k=>[k,'1']))}));
 await page.route('**/models/*.glb?*',route=>route.fulfill({body:sample(),contentType:'model/gltf-binary'}));
 try{
   await openRoom(page,'沉沙棋局');await addBots(page,2);await press(page,'开始对局');await painted(page);
   for(const k of keys)await expect(canvas(page)).toHaveAttribute('data-hits',new RegExp('model-'+k));
   await tap(page,'lamp');
   await expect(game(page)).toHaveAttribute('data-lamp','BLUE');
 }finally{audit.verify();}
});
