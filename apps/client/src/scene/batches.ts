import {BufferGeometry,Group,Matrix4,Mesh,type Material} from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

export type Part={material:Material;geometry:BufferGeometry;castShadow:boolean;receiveShadow:boolean};
type StaticBatch={parts:Part[];release:()=>void};
const batches=new Map<string,{geometry:BufferGeometry;users:number}>();

// 固定零件按材质和阴影行为合并。只烘入本组内的相对矩阵，父级的手势、视线与镜像仍实时生效。
export function batchParts(source:Group):StaticBatch|null{
 type Piece={mesh:Mesh<BufferGeometry,Material>;matrix:Matrix4;identity:string};
 const groups=new Map<string,Piece[]>();
 let valid=true;
 function visit(parent:Group,basis:Matrix4){
   for(const child of parent.children){
     if(!valid)return;
     if(!child.visible||child.userData.hit||child.userData.slot){valid=false;return;}
     if(child.matrixAutoUpdate)child.updateMatrix();
     const matrix=new Matrix4().multiplyMatrices(basis,child.matrix);
     if(child instanceof Group){visit(child,matrix);continue;}
     if(!(child instanceof Mesh)||child.children.length||'isSkinnedMesh' in child||'isInstancedMesh' in child||
        Array.isArray(child.material)||child.material.transparent||!child.geometry.index||
        Object.keys(child.geometry.morphAttributes).length){valid=false;return;}
     const geometry:BufferGeometry=child.geometry;
     if(geometry.drawRange.start!==0||geometry.drawRange.count!==Infinity||geometry.hasAttribute('tangent')){
       valid=false;return;
     }
     const attrs=Object.entries(geometry.attributes).sort(([a],[b])=>a.localeCompare(b));
     const format=attrs.map(([k,v])=>k+v.itemSize+v.array.constructor.name+v.normalized).join(',');
     // 修改过顶点、UV 或索引的几何体不再等价于原始构造参数。
     const primitive=/^(Box|Cylinder|Lathe|Sphere|Torus|Plane)Geometry$/.test(geometry.type);
     const pristine=geometry.index?.version===0&&attrs.every(([,v])=>'version' in v&&v.version===0);
     const identity=primitive&&pristine&&'parameters' in geometry?
       geometry.type+JSON.stringify(geometry.parameters)+format:geometry.uuid;
     const key=[child.material.uuid,child.castShadow,child.receiveShadow,format].join(':');
     const group=groups.get(key)??[];
     group.push({mesh:child,matrix,identity});groups.set(key,group);
   }
 }
 visit(source,new Matrix4());
 if(!valid||!groups.size)return null;
 const parts:Part[]=[],keys:string[]=[];
 for(const list of groups.values()){
   // 相同的手掌、衣领或同一段墙只创建一份顶点缓冲，释放最后一个实例时归还给显卡。
   const key=list.map(({identity,matrix})=>identity+'@'+matrix.elements.join(',')).join('|');
   let entry=batches.get(key);
   if(!entry){
     const pieces=list.map(({mesh,matrix})=>{
       const geometry=new BufferGeometry().copy(mesh.geometry).applyMatrix4(matrix);
       // 镜像从对象矩阵转移到顶点后，三角形需反转绕序以保留正面。
       if(matrix.determinant()<0){
         const index=geometry.index!.array;
         for(let i=0;i<index.length;i+=3){
           const a=index[i]!;index[i]=index[i+1]!;index[i+1]=a;
         }
       }
       return geometry;
     });
     const geometry=pieces.length===1?pieces[0]!:mergeGeometries(pieces);
     if(pieces.length>1)pieces.forEach(g=>g.dispose());
     entry={geometry,users:0};batches.set(key,entry);
   }
   entry.users++;keys.push(key);
   const {material,castShadow,receiveShadow}=list[0]!.mesh;
   parts.push({geometry:entry.geometry,material,castShadow,receiveShadow});
 }
 return {parts,release(){
   for(const key of keys.splice(0)){
     const entry=batches.get(key)!;
     if(--entry.users===0){entry.geometry.dispose();batches.delete(key);}
   }
 }};
}
