import {defineConfig,type Plugin} from 'vite';
import {readFileSync,readdirSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

// 只分发 Three.js 附带的解码器。WS、规则和素材加载均无需公共 CDN。
const codecNames=[
 'draco/gltf/draco_decoder.js','draco/gltf/draco_wasm_wrapper.js','draco/gltf/draco_decoder.wasm',
 'basis/basis_transcoder.js','basis/basis_transcoder.wasm',
];
// r188 的 Basis 绑定默认用 Function 构造器生成两个调用器。这里用普通闭包传参，
// 让 Worker 同样受站点 CSP 限制。版本不符时中止构建，禁止悄悄回到动态执行。
function codecBytes(file:string,url:URL) {
 const raw=readFileSync(url);
 if(file!=='basis/basis_transcoder.js')return raw;
 const syncBridge=`function(...values){
    if(isAsync || values.length!==argCount-2)throwBindingError(humanName+" signature mismatch");
    const clean=[], wired=[];
    const first=isClassMethodFunc?1:2;
    let result;
    try {
      for(let k=first;k<argCount;k++){
        const value=k===1?this:values[k-2];
        wired.push(argTypes[k].toWireType(needsDestructorStack?clean:null,value));
      }
      result=cppInvokerFunc(cppTargetFunc,...wired);
    } finally {
      if(needsDestructorStack)runDestructors(clean);
      else for(let k=0;k<wired.length;k++)argTypes[first+k].destructorFunction?.(wired[k]);
    }
    if(returns)return argTypes[0].fromWireType(result);
 }`;
 const methodBridge=`function(target,callable,release,pointer){
    const argv=types.map(t=>{
      const value=t.readValueFromPointer(pointer);
      pointer+=t.argPackAdvance;
      return value;
    });
    const ret=kind===1?Reflect.construct(callable,argv):Reflect.apply(callable,target,argv);
    if(!retType.isVoid)return emval_returnValue(retType,release,ret);
 }`;
 const source=raw.toString('utf8');
 const a='newFunc(Function,args)(...closureArgs)',b='newFunc(Function,params)(...args)';
 if(!source.includes(a)||!source.includes(b))throw Error('请复核新版 Basis 的静态调用接口');
 return Buffer.from('/* Embind adapted for strict CSP by Lantern. */\n'+source.replace(a,syncBridge).replace(b,methodBridge));
}
function localCodecs():Plugin{
 const assets=codecNames.map(file=>({
  file,path:'codecs/'+file,url:new URL('./node_modules/three/examples/jsm/libs/'+file,import.meta.url),
 }));
 return {
  name:'table-local-codecs',
  configureServer(server){
    for(const asset of assets)server.middlewares.use('/'+asset.path,(_,res)=>{
       res.setHeader('Content-Type',asset.path.endsWith('wasm')?'application/wasm':'text/javascript');
       res.end(codecBytes(asset.file,asset.url));
    });
  },
  generateBundle(){
    for(const asset of assets)this.emitFile({type:'asset',fileName:asset.path,source:codecBytes(asset.file,asset.url)});
  },
 };
}
// 只改变浏览器包。运行时沿用 Zod 和 MessagePack 内置的逐字段读取路径。
// Rust 的 wasm-bindgen 兼容分支只寻址全局对象。升级依赖后若接口改变则中止构建。
function staticRuntime():Plugin{
 return {
  name:'table-static-browser-runtime',enforce:'pre',
  transform(code,id){
    const path=id.split('?')[0]!;
    const replace=(pattern:RegExp,value:string)=>{
      const next=code.replace(pattern,value);
      if(next===code)throw Error('请复核浏览器静态编译适配 '+path);
      return {code:next,map:null};
    };
    if(path.endsWith('/zod/v4/core/schemas.js'))
      return replace(/const jit = !core\.globalConfig\.jitless;/,'const jit = false;');
    if(path.endsWith('/msgpackr/unpack.js'))
      return replace(/if \(readObject\.count\+\+ > inlineObjectReadThreshold && spendCompiledKeys\(structure\)\) \{[\s\S]*?\n\s*let object = \{\};/,'let object = {};');
    if(path.endsWith('/@dimforge/rapier3d-compat/rapier.mjs'))
      return replace(/new Function\(([\w$]+\([\w$]+,[\w$]+\))\)/,
        '((source)=>{if(source!=="return this")throw Error("未知物理模块请求");return ()=>globalThis})($1)');
    return null;
  },
  generateBundle(_,bundle){
    for(const asset of Object.values(bundle)){
      if(asset.type==='chunk'&&/\b(?:eval|Function)\s*\(/.test(asset.code))
        this.error('浏览器产物仍含动态执行调用 '+asset.fileName);
    }
  },
 };
}

const modelsDir=fileURLToPath(new URL('./public/models',import.meta.url));
function manifest(){
 const slots:Record<string,string>={};
 for(const file of readdirSync(modelsDir)){
  if(!/^(lamp|chest|lid|chip|table|lever|mask|die)\.glb$/.test(file))continue;
  const stat=statSync(join(modelsDir,file),{throwIfNoEntry:false});
  if(stat?.isFile())slots[file.slice(0,-4)]=String(stat.mtimeMs);
 }
 return slots;
}
function modelSlots():Plugin{
 return {
  name:'codex-model-slots',
  configureServer(server){
   server.middlewares.use('/models/slots.json',(_,res)=>{
    res.setHeader('Content-Type','application/json');
    res.setHeader('Cache-Control','no-store');
    res.end(JSON.stringify(manifest()));
   });
   server.watcher.on('all',(_event,file)=>{
    if(file.startsWith(modelsDir)&&file.endsWith('.glb'))server.ws.send({type:'custom',event:'codex:slots',data:manifest()});
   });
  },
  hotUpdate({file}){
   return file.startsWith(modelsDir)&&file.endsWith('.glb')?[]:undefined;
  },
  generateBundle(){
   this.emitFile({type:'asset',fileName:'models/slots.json',source:JSON.stringify(manifest())});
  },
 };
}
const service='http://127.0.0.1:'+(process.env.PORT??2567);
// Standalone Pages build. The dedicated worker is never an input of the networked client.
export default defineConfig(({mode})=>({
  build:{
    target:'es2022',chunkSizeWarningLimit:2400,cssMinify:'esbuild',
    ...(mode==='demo'?{
      assetsInlineLimit:0,
      license:{fileName:'dependencies.md'},
      rolldownOptions:{
        input:{index:fileURLToPath(new URL('./index.html',import.meta.url)),
          solo:fileURLToPath(new URL('../server/src/demo.worker.ts',import.meta.url))},
        output:{entryFileNames:chunk=>chunk.name==='solo'?'solo.js':'assets/[name]-[hash].js'},
      },
    }:{emptyOutDir:process.env.KEEP_PREVIOUS_BUILD!=='1',assetsInlineLimit:2048}),
  },
  plugins:[modelSlots(),localCodecs(),staticRuntime(),mode==='demo'&&{
    name:'single-player-metadata',
    transformIndexHtml(html){
      return html.replace('<title>拨灯见鬼','<title>在线试玩 · 拨灯见鬼')
        .replace(/<meta (name="description"|property="og:description") content="[^"]+"\/>/g,
          '<meta $1 content="独自上桌，与 AI 过招。无需下载或登录，支持新手教程、暗灯分金和沉沙棋局。"/>');
    },
  }],
  resolve:{dedupe:['three','react','react-dom']},
  server:{
    port:5173,strictPort:true,
    proxy:{
      '/matchmake':{target:service,changeOrigin:true},
      '/gather':{target:service},
      '/health':{target:service},
      '/invite-host':{target:service,changeOrigin:false},
      '^/[a-zA-Z0-9_-]+/[A-Z2-9]{6}(?:\\?|$)':{target:service,ws:true,changeOrigin:true},
    },
    fs:{
      allow:['.','../../node_modules','../../packages/protocol','../../specs/tech-art'].map(
        rel=>fileURLToPath(new URL(rel,import.meta.url))),
      deny:['.env','.env.*','*.{pem,crt,pdf}','**/.git/**','**/.data/**','**/node_modules/**/.env*'],
    },
    watch:{ignored:['**/.data/**','**/output/**','**/tmp/**','**/.research/**']},
  },
  optimizeDeps:{include:['three','three/webgpu','three/tsl','react','react-dom/client','@react-three/fiber','@react-three/rapier','@colyseus/sdk']},
}));
