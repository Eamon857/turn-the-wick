import {useEffect,useRef} from 'react';
import {useThree,type ThreeEvent} from '@react-three/fiber';
import {MathUtils,Plane,Raycaster,Vector2,Vector3} from 'three';
import {metrics,timing} from '../art.ts';

export type Touch={x:number;z:number;dx:number;dy:number;vx:number;vy:number;held:number;dragged:boolean};
type Handlers={start?():void;move?(touch:Touch):void;drop(touch:Touch):void;cancel?():void};
const {handMotion:m,tableHeightMeters}=metrics;
const surface=new Plane(new Vector3(0,1,0),-tableHeightMeters);
let captured=false;
export const isGripping=()=>captured;

// 在整个窗口捕获同一根手指。离开网格后仍沿当前镜头的拾取射线与桌面交点拖动。
export function useGrip(handlers:Handlers){
 const camera=useThree(s=>s.camera),canvas=useThree(s=>s.gl.domElement);
 const release=useRef<(()=>void)|null>(null);
 const current=useRef(handlers);
 current.current=handlers;
 useEffect(()=>()=>release.current?.(),[]);
 return (e:ThreeEvent<PointerEvent>)=>{
   e.stopPropagation();
   if(captured||e.button!==0||!e.isPrimary)return;
   const px=e.clientX,py=e.clientY,id=e.pointerId,start=performance.now();
   const ray=new Raycaster(),ndc=new Vector2(),p=new Vector3();
   let x=px,y=py,t=start,dragged=false;
   captured=true;
   const read=(event:PointerEvent)=>{
    const time=performance.now(),dt=Math.max(8,time-t);
    const dx=event.clientX-px,dy=event.clientY-py;
    const vx=(event.clientX-x)*1000/dt,vy=(event.clientY-y)*1000/dt;
    x=event.clientX;y=event.clientY;t=time;
    const box=canvas.getBoundingClientRect();
    ndc.set((x-box.left)/box.width*2-1,1-(y-box.top)/box.height*2);
    ray.setFromCamera(ndc,camera);ray.ray.intersectPlane(surface,p);
    dragged=dragged||Math.hypot(dx,dy)>timing.gesture.dragThresholdPx;
    return {x:MathUtils.clamp(p.x,-m.maxX,m.maxX),z:MathUtils.clamp(p.z,m.minZ,m.maxZ),dx,dy,vx,vy,held:t-start,dragged};
   };
   function move(event:PointerEvent){if(event.pointerId===id)current.current.move?.(read(event));}
   function up(event:PointerEvent){
     if(event.pointerId!==id)return;
     free();current.current.drop(read(event));
   }
   function cancel(){free();current.current.cancel?.();}
   function free(){
    captured=false;release.current=null;
    window.removeEventListener('pointermove',move);
    window.removeEventListener('pointerup',up);
    window.removeEventListener('pointercancel',cancel);
    window.removeEventListener('blur',cancel);
   }
   release.current=free;
   window.addEventListener('pointermove',move);
   window.addEventListener('pointerup',up);
   window.addEventListener('pointercancel',cancel);
   window.addEventListener('blur',cancel);
   current.current.start?.();
 };
}
