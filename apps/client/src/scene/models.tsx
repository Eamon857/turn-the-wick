import {createContext,useContext,useEffect,useMemo,useState,type ReactNode} from 'react';
import {Box3,type Group,LoadingManager,Mesh,MeshStandardMaterial,Vector3,type Texture} from 'three';
import {useThree} from '@react-three/fiber';
import type {WebGPURenderer} from 'three/webgpu';
import {materials} from './materials.ts';
import type {XYZ} from './primitives.tsx';

type Name='lamp'|'chest'|'lid'|'chip'|'lever'|'mask'|'table'|'die';
type Manifest=Partial<Record<Name,string>>;
type Registry=Partial<Record<Name,Group>>;
const library=createContext<Registry>({});
const sizes=new Map<Group,Vector3>();

async function decoders(device:WebGPURenderer){
 const [{DRACOLoader},{KTX2Loader},{GLTFLoader}]=await Promise.all([
  import('three/addons/loaders/DRACOLoader.js'),import('three/addons/loaders/KTX2Loader.js'),
  import('three/addons/loaders/GLTFLoader.js'),
 ]);
 const manager=new LoadingManager();
 manager.setURLModifier(url=>{
  if(!/^(blob:|data:image\/)/.test(url))throw Error('GLB 只能使用内嵌纹理');
  return url;
 });
 const draco=new DRACOLoader().setDecoderPath(import.meta.env.BASE_URL+'codecs/draco/gltf/').setWorkerLimit(2);
 const basis=new KTX2Loader().setTranscoderPath(import.meta.env.BASE_URL+'codecs/basis/').setWorkerLimit(2).detectSupport(device);
 return {loader:new GLTFLoader(manager).setDRACOLoader(draco).setKTX2Loader(basis),draco,basis};
}

// 同一张微表面贴图供程序模型与手工道具共用。热换模型时只释放该资源自己的贴图。
const ownedByTable=new WeakSet<Texture>();
function finish(mesh:Mesh){
 mesh.castShadow=mesh.receiveShadow=true;
 for(const mat of Array.isArray(mesh.material)?mesh.material:[mesh.material]){
   if(!(mat instanceof MeshStandardMaterial)||!mat.name.startsWith('Vigil.'))continue;
   const tone=mat.name.slice(6);
   if(tone==='Glass'){
     mat.depthWrite=false;mesh.castShadow=false;
     continue;
   }
   const m=materials();
   const surface=tone==='Walnut'||tone==='Ebony'?m.walnut:
    tone==='Felt'?m.cloth:['Seal','Porcelain','Glaze','Rouge','Lacquer'].includes(tone)?m.mask:tone==='Ivory'?m.page:
    ['Brass','Chased','Bronze'].includes(tone)?m.brass:null;
   if(!surface||mat.normalMap||mat.roughnessMap)continue;
   mat.normalMap=surface.normalMap;
   mat.normalScale.setScalar(tone==='Porcelain'?.22:surface===m.brass?.38:.63);
   mat.roughnessMap=surface.roughnessMap;
   mat.roughness=Math.min(1,mat.roughness*(surface===m.brass?2:1.46));
   if(mat.normalMap)ownedByTable.add(mat.normalMap);
   if(mat.roughnessMap)ownedByTable.add(mat.roughnessMap);
 }
}

async function loadPart(key:Name,version:string,cache:ReturnType<typeof decoders>){
 const [{loader},reply]=await Promise.all([
  cache,fetch(import.meta.env.BASE_URL+'models/'+key+'.glb?v='+encodeURIComponent(version)),
 ]);
 if(!reply.ok)throw Error(key);
 const asset=await loader.parseAsync(await reply.arrayBuffer(),'');
 const root=asset.scene;
 const box=new Box3().setFromObject(root,true);
 const size=box.getSize(new Vector3());
 if(box.isEmpty()||!size.toArray().every(n=>Number.isFinite(n)&&n>0))throw Error('模型外框无效');
 root.traverse(n=>{
  if('isLight' in n||'isCamera' in n||'isSkinnedMesh' in n)throw Error('仅支持静态网格');
  if(n instanceof Mesh)finish(n);
 });
 root.position.sub(box.getCenter(new Vector3()));
 sizes.set(root,size);
 return root;
}

function release(root:Group){
 const maps=new Set<Texture>();
 root.traverse(n=>{
   if(!(n instanceof Mesh))return;
   n.geometry.dispose();
   for(const mat of Array.isArray(n.material)?n.material:[n.material]){
     for(const v of Object.values(mat))if((v as Texture|null)?.isTexture)maps.add(v as Texture);
     mat.dispose();
   }
 });
 for(const map of maps)if(!ownedByTable.has(map))map.dispose();
 sizes.delete(root);
}

export function Models({children}:{children:ReactNode}){
 const device=useThree(s=>s.gl) as unknown as WebGPURenderer;
 const [registry,set]=useState<Registry>({});
 useEffect(()=>{
  let generation=0;
  let current:Registry={};
  const dispose=(old:Registry)=>Object.values(old).forEach(release);
  const change=async(manifest:Manifest)=>{
   const id=++generation;
   const entries:Registry={};
   const allowed:Name[]=['lamp','chest','lid','chip','table','mask','lever','die'];
   let pool:ReturnType<typeof decoders>|undefined;
   await Promise.all(allowed.map(async key=>{
     const version=manifest[key];
     if(!version)return;
     try{entries[key]=await loadPart(key,version,pool??=decoders(device));}
     catch(error){console.warn('模型读取失败，保留木雕',key,error);}
   }));
   if(pool){
     const shared=await (pool as ReturnType<typeof decoders>).catch(()=>undefined);
     shared?.basis.dispose();shared?.draco.dispose();
   }
   if(id!==generation){dispose(entries);return;}
   const previous=current;current=entries;set(current);
   requestAnimationFrame(()=>dispose(previous));
  };
  import.meta.hot?.on('codex:slots',change);
  void fetch(import.meta.env.BASE_URL+'models/slots.json',{cache:'no-cache'}).then(res=>res.json() as Promise<Manifest>)
   .then(data=>{if(generation===0)void change(data);}).catch(()=>undefined);
  return ()=>{generation++;import.meta.hot?.off('codex:slots',change);dispose(current);};
 },[device]);
 return <library.Provider value={registry}>{children}</library.Provider>;
}

export function useSlot(name:Name,bounds:XYZ){
 const original=useContext(library)[name];
 const clone=useMemo(()=>original?.clone(true),[original]);
 if(!original||!clone)return;
 const size=sizes.get(original)!;
 const ratio=Math.min(bounds[0]/size.x,bounds[1]/size.y,bounds[2]/size.z);
 return {clone,ratio,size};
}

export function Model({name,bounds,anchor=0,children}:{name:Name;bounds:XYZ;anchor?:-1|0|1;children:ReactNode}){
 const slot=useSlot(name,bounds);
 if(!slot)return children;
 const {size,clone,ratio}=slot;
 return <group position-y={-anchor*size.y*ratio/2} scale={ratio} userData={{slot:name}} dispose={null}>
   <primitive object={clone}/>
 </group>;
}
