import {expect,it,vi} from 'vitest';
import {BoxGeometry,Group,Mesh,MeshBasicMaterial,PlaneGeometry,Vector3} from 'three';
import {batchParts} from '../src/scene/batches.ts';

function mirrorPair(){
 const origin=new Group();
 const material=new MeshBasicMaterial();
 for(const direction of [1,-1]){
   const pivot=new Group();
   pivot.position.z=.5;pivot.scale.x=direction;origin.add(pivot);
   const panel=new Mesh(new PlaneGeometry(1,2),material);
   panel.position.x=.75;panel.castShadow=true;pivot.add(panel);
 }
 origin.position.x=70;
 return origin;
}
it('静态合批保留镜像正面、法线、UV 和局部坐标，外层仍可移动',()=>{
 const source=mirrorPair();
 const batch=batchParts(source)!;
 expect(batch.parts).toHaveLength(1);
 const {geometry,castShadow}=batch.parts[0]!;
 expect(castShadow).toBe(true);
 const position=geometry.getAttribute('position');
 const uv=geometry.getAttribute('uv');
 expect(position.count).toBe(8);
 expect(uv.count).toBe(8);
 expect(geometry.index!.count).toBe(12);
 for(let i=0;i<4;i++){
   expect(position.getX(i)).toBe(-position.getX(i+4));
   expect(Math.abs(position.getX(i))).toBeLessThan(2);
   expect(position.getZ(i+4)).toBe(.5);
   expect(uv.getX(i)).toBe(uv.getX(i+4));
   expect(uv.getY(i)).toBe(uv.getY(i+4));
 }
 const get=(i:number)=>new Vector3().fromBufferAttribute(position,geometry.index!.getX(i));
 for(let n=0;n<geometry.index!.count;n+=3){
   const a=get(n),b=get(n+1),c=get(n+2);
   const facing=b.sub(a).cross(c.sub(a)).normalize();
   const normal=new Vector3().fromBufferAttribute(geometry.getAttribute('normal'),geometry.index!.getX(n));
   expect(facing.dot(normal)).toBeCloseTo(1);
 }
 batch.release();
});
it('相同零件共用一个几何缓冲，最后一份释放，不销毁材质',()=>{
 const first=batchParts(mirrorPair())!;
 const second=batchParts(mirrorPair())!;
 const geometry=first.parts[0]!.geometry;
 expect(second.parts[0]!.geometry).toBe(geometry);
 expect(second.parts[0]!.material).not.toBe(first.parts[0]!.material);
 const freed=vi.fn(),touched=vi.fn();
 geometry.addEventListener('dispose',freed);
 first.parts[0]!.material.addEventListener('dispose',touched);
 first.release();first.release();
 expect(freed).not.toHaveBeenCalled();
 second.release();second.release();
 expect(freed).toHaveBeenCalledTimes(1);
 expect(touched).not.toHaveBeenCalled();
 const next=batchParts(mirrorPair())!;
 expect(next.parts[0]!.geometry).not.toBe(geometry);
 next.release();
});
it('不同阴影通道分开合批，透明及动态对象退回原网格',()=>{
 const root=new Group();
 const m=new MeshBasicMaterial();
 for(const receiveShadow of [true,false]){
   const mesh=new Mesh(new BoxGeometry(),m);
   mesh.receiveShadow=receiveShadow;root.add(mesh);
 }
 const batch=batchParts(root)!;
 expect(batch.parts.map(p=>p.receiveShadow)).toEqual([true,false]);
 batch.release();
 m.transparent=true;
 expect(batchParts(root)).toBeNull();
 m.transparent=false;
 root.children[1]!.visible=false;
 expect(batchParts(root)).toBeNull();
});

it('原型号相同的变形件保留修改过的坐标，交互标记和局部绘制不得合批',()=>{
 const plain=mirrorPair(),shaped=mirrorPair();
 const piece=shaped.children[0]!.children[0] as Mesh;
 piece.geometry.translate(0,.3,.15);
 const a=batchParts(plain)!,b=batchParts(shaped)!;
 expect(a.parts[0]!.geometry).not.toBe(b.parts[0]!.geometry);
 expect(b.parts[0]!.geometry.getAttribute('position').getZ(0)).toBeCloseTo(.65);
 a.release();b.release();
 piece.userData.hit='lamp';
 expect(batchParts(shaped)).toBeNull();
 delete piece.userData.hit;
 piece.geometry.setDrawRange(3,3);
 expect(batchParts(shaped)).toBeNull();
});
