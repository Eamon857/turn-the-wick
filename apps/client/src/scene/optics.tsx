import {useEffect,useMemo,useRef} from 'react';
import {useFrame,useThree} from '@react-three/fiber';
import {Color,MathUtils,Object3D,PCFShadowMap,Vector3,type SpotLight,type PointLight,type HemisphereLight,type PerspectiveCamera} from 'three';
import {RenderPipeline,WebGPURenderer} from 'three/webgpu';
import {float,pass,screenCoordinate,screenUV,time,vec2,vec4} from 'three/tsl';
import {metrics,radians,timing} from '../art.ts';
import {useDesk} from '../desk.ts';
import {session} from '../session.ts';
import {filterStrength,lampMount,lampOrigin,wavePosition} from './light.ts';
import {ink} from './pigment.ts';
import {materials} from './materials.ts';

const {camera:C,lighting:L,quality:Q,lamp,tableHeightMeters:height}=metrics;
const warm=new Color(ink.bone),blue=new Color(ink.blue),honey=new Color(ink.amber);
export const verify=new URLSearchParams(location.search).get('verify')==='1';
export async function createDevice({canvas}:{canvas:unknown}){
  const target=canvas as HTMLCanvasElement;
  const requested=new URLSearchParams(location.search).get('renderer');
  let native=false;
  if(requested!=='webgl'&&navigator.gpu){
   try{native=Boolean(await navigator.gpu.requestAdapter({powerPreference:'high-performance'}));}catch{native=false;}
  }
  const gpu=new WebGPURenderer({canvas:target,antialias:true,forceWebGL:!native,alpha:false,powerPreference:'high-performance'});
  await gpu.init();
  target.dataset.renderer='isWebGPUBackend' in gpu.backend?'WebGPU':'WebGL2';
  gpu.toneMappingExposure=L.exposure;
  gpu.shadowMap.enabled=true;gpu.shadowMap.type=PCFShadowMap;
  return gpu;
}

// 暗角在线性光空间合成，胶片噪声按感知亮度调制。两个后端共享同一套 TSL 图。
export function Film({onSample}:{onSample:(fps:number)=>void}){
 const {gl,scene,camera}=useThree();
 const {markers}=useDesk();
 const report=useRef({start:0,frames:0,last:0});
 const film=useMemo(()=>{
   const renderer=gl as unknown as WebGPURenderer;
   const frame=pass(scene,camera);
   const sceneColor=frame.getTextureNode();
   const radius=screenUV.sub(.5).length();
   const fade=float(1).sub(radius.smoothstep(.22,.79).mul(L.vignette));
   const hash=screenCoordinate.xy.dot(vec2(.06711056,.00583715)).add(time.mul(6.17)).fract().mul(52.982).fract().sub(.5);
   const filmGrain=hash.mul(Q.grainStrength).mul(sceneColor.rgb.add(.01).sqrt());
   const composite=vec4(sceneColor.rgb.mul(fade).add(filmGrain).max(0),1);
   return {pipeline:new RenderPipeline(renderer,composite),frame};
 },[gl,scene,camera]);
 useEffect(()=>()=>{film.pipeline.dispose();film.frame.dispose();},[film]);
 const p=useMemo(()=>new Vector3(),[]);
 useFrame(({clock,size})=>{
    film.pipeline.render();
    const t=clock.elapsedTime;
    const stats=report.current;
    const canvas=gl.domElement;
    if(!stats.last)canvas.dataset.painted='1';
    if(t>Q.warmupSeconds){
      if(!stats.start||document.hidden||t-stats.last>.5){stats.start=t;stats.frames=0;}
      stats.frames++;
      if(t-stats.start>Q.autoMeasureSeconds){
        const fps=stats.frames/(t-stats.start);
        canvas.dataset.fps=String(Math.round(fps));stats.frames=0;stats.start=t;
        onSample(fps);
      }
    }
    stats.last=t;
    // 新手桌的金线锚定真实网格。验收模式读取相同坐标，交互仍经 Raycast 和网络全链。
    if(verify||markers.current){
      const hits:Record<string,number[]>={};
      scene.traverseVisible(item=>{
        if(item.userData.slot)hits['model-'+item.userData.slot]=[1];
        if(!item.userData.hit)return;
        item.getWorldPosition(p).project(camera);
        const key=item.userData.hit as string;
        hits[key]=[Math.round((1+p.x)*size.width/2),Math.round((1-p.y)*size.height/2)];
        if(verify&&(key.startsWith('mask-')||/^hand-\d+$/.test(key))){
          // 外接盒八角的屏幕投影随头部 IK 同步。只在实机验收时计算。
          const mask=key.startsWith('mask-'),card=metrics.cardDimensionsMeters;
          const [w,h,d]=mask?metrics.room.maskBounds:[card.width,card.thickness,card.height];
          let left=size.width,right=0,top=size.height,bottom=0;
          for(let n=0;n<8;n++){
            p.set((n&1 ? .5 : -.5)*w!,(n&2 ? .5 : -.5)*h!,(mask?metrics.room.maskCenter:0)+(n&4 ? .5 : -.5)*d!)
              .applyMatrix4(item.matrixWorld).project(camera);
            const x=(1+p.x)*size.width/2,y=(1-p.y)*size.height/2;
            left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
          }
          hits['bounds-'+key]=[left,top,right,bottom];
        }
      });
      if(verify)canvas.dataset.hits=JSON.stringify(hits);
      markers.current?.(hits);
    }
 },1);
 return null;
}

export function CameraRig(){
 const {lens,v,state,touchBoard}=useDesk();
 const camera=useThree(s=>s.camera) as PerspectiveCamera;
 const shock=useRef(0);
 const first=useRef(true);
 const board=v.phase==='BOARD';
 const crowded=v.opponents.length>=4;
 useEffect(()=>{
   const f=(m:{data:{type:string}})=>{if(m.data.type==='KNOCK')shock.current=performance.now();};
   session.socialEvents.add(f);return ()=>{session.socialEvents.delete(f);};
 },[]);
 useEffect(()=>{
   const e=state.beat?.event.type;
   if(e==='COLLAPSE'||e==='RELIC_SHATTERED'||e==='INSTALL_RELIC'||e==='CROWN')shock.current=state.beat!.time;
 },[state.beat]);
 useFrame(({pointer,size,clock},dt)=>{
   // 矮横屏将导师或三种用途留在侧边。整段出牌期固定留白，换牌时目标不会躲开手指。
   // 偏轴投影让射线、手势和箭头共用同一台相机。
   const landscape=size.width>size.height;
   const lesson=landscape&&state.packet?.practice&&v.phase!=='FINALE'&&size.height<=C.lessonRailHeight;
   const forecast=landscape&&v.phase==='BUILD'&&size.height<=C.forecastRailHeight;
   const rail=lesson?Math.min(size.width*C.lessonRailRatio,C.lessonRailMax):
     forecast?Math.min(size.width*C.forecastRailRatio,C.forecastRailMax):0;
   if(rail){
     const view=camera.view;
     if(!view?.enabled||view.offsetX!==-rail/2||view.width!==size.width||view.height!==size.height){
       camera.setViewOffset(size.width,size.height,-rail/2,0,size.width,size.height);
     }
   }else if(camera.view?.enabled)camera.clearViewOffset();
   const aspect=(size.width-rail)/size.height;
   const narrow=MathUtils.clamp((1.39-aspect)/.91,0,1);
   const small=aspect<C.portraitMinAspect?C.portraitMinAspect/aspect:1;
   let y=C.playHeight,z=C.playDistance,angle=C.playPitchDeg;
   if(lens==='across'){y=C.eyeHeightAboveTable;z=C.seatDistanceFromCenter;angle=C.lookAcrossTablePitchDeg;}
   else if(lens==='hand'){y=C.handHeight;z=C.handDistance;angle=C.lookDownHandPitchDeg;}
   else if(lens==='inspect'){y=C.inspectHeight;z=C.inspectDistance;angle=C.inspectPitchDeg;}
   else if(board){y=C.boardHeight;z=C.boardDistance;angle=C.boardPitchDeg;}
   const wide=crowded&&!board&&lens==='play'&&aspect<1;
   const zoom=wide?C.portraitCrowdedDistance:lens==='inspect'?C.portraitInspectZoom:lens==='hand'?C.portraitHandZoom:lens==='across'?C.portraitAcrossZoom:board?C.portraitBoardZoom:1;
   y=MathUtils.lerp(y,C.portraitHeight*small*zoom,narrow);
   z=MathUtils.lerp(z,C.portraitDistance*small*zoom+(lens==='hand'?C.portraitHandDistance:0),narrow);
   const mobilePitch=lens==='across'?C.portraitPitchAcross:lens==='hand'?C.portraitPitchHand:lens==='inspect'?C.portraitPitchInspect:board?C.portraitPitchBoard:C.portraitPitchDeg;
   angle=MathUtils.lerp(angle,mobilePitch,narrow);
   if(aspect<1&&size.height<=C.portraitCompactHeight&&(lens==='inspect'||lens==='across')){
     angle-=C.portraitFootPitchDeg;
   }
   const pick=touchBoard&&lens==='play';
   const home=!pick&&(lens==='play'||lens==='across');
   const fov=pick?C.moveFov:MathUtils.lerp(C.defaultFov,wide?C.portraitCrowdedFov:C.portraitFov,narrow);
   if(pick){
      // 只在触屏落子时靠近棋盘，实物和可点区域沿用同一个透视投影。
      const depth=Math.max(C.moveWidth/aspect,C.moveHeight)/(2*Math.tan(radians(fov)/2));
      angle=C.movePitchDeg;
      y=metrics.board.lift+Math.sin(radians(-angle))*depth;
      z=Math.cos(radians(angle))*depth;
      if(aspect<1)angle-=C.movePortraitBiasDeg;
   }
   const t=(performance.now()-shock.current)/1000;
   const kick=shock.current?timing.cardSlam.cameraShakeImpulse*Math.max(0,1-t*3)**2:0;
   const ease=first.current?1:1-Math.exp(-dt*C.focusDamping);
   first.current=false;
   const x=pick?0:(Math.sin(clock.elapsedTime*.44)*.13+(home?pointer.x:0))*C.parallax;
   camera.position.x=MathUtils.lerp(camera.position.x,x,ease)+kick*Math.sin(t*90);
   camera.position.y=MathUtils.lerp(camera.position.y,height+y,ease)+kick*Math.sin(t*124);
   camera.position.z=MathUtils.lerp(camera.position.z,z,ease);
   camera.rotation.order='YXZ';
   camera.rotation.y=MathUtils.lerp(camera.rotation.y,x/z*.87,ease);
   camera.rotation.x=MathUtils.lerp(camera.rotation.x,radians(angle)+(pick?0:pointer.y*C.parallax*.19),ease);
   if(camera.fov!==fov){camera.fov=fov;camera.updateProjectionMatrix();}
 });
 return null;
}

export function Lighting({high}:{high:boolean}){
 const {v}=useDesk();
 const mount=lampMount(v.opponents.length+1,useThree(s=>s.size.width<s.size.height),v.phase==='BOARD');
 const pulse=useRef(0);
 const top=useRef<SpotLight>(null),flame=useRef<PointLight>(null),fill=useRef<HemisphereLight>(null);
 const target=useMemo(()=>{
   const aim=new Object3D();aim.position.fromArray(L.keyAim);return aim;
 },[]);
 const scene=useThree(s=>s.scene);
 const canvas=useThree(s=>s.gl.domElement);
 useEffect(()=>{
   scene.environment=materials().environment;scene.environmentIntensity=L.environment;
   return ()=>{scene.environment=null;};
 },[scene]);
 useFrame(({clock},dt)=>{
   const t=clock.elapsedTime;
   const rate=1-Math.exp(-dt*3000/timing.filterFadeMs);
   if(v.lampMode!=='BLUE')pulse.current=0;
   else pulse.current=Math.min(1,pulse.current+Math.min(.08,dt)*1000/timing.filter.waveDurationMs);
   wavePosition.value=pulse.current*metrics.table.waveRadius;
   if(verify)canvas.dataset.wave=pulse.current.toFixed(3);
   const blend=filterStrength.value=MathUtils.lerp(filterStrength.value,v.lampMode==='BLUE'?1:0,rate);
   if(flame.current){
     flame.current.position.x=MathUtils.damp(flame.current.position.x,lamp.x+mount.x,timing.motionDamping,dt);
     flame.current.position.z=MathUtils.damp(flame.current.position.z,lamp.z+mount.z,timing.motionDamping,dt);
     lampOrigin.value.set(flame.current.position.x,height,flame.current.position.z);
     flame.current.color.copy(honey).lerp(blue,blend);
     flame.current.intensity=L.lamp*(.98+.033*Math.sin(t*13.3)+.045*Math.sin(t*5.17));
   }
   if(top.current)top.current.color.copy(warm).lerp(blue,blend*.68);
   if(fill.current)fill.current.color.copy(warm).lerp(blue,blend*.6);
 });
 const dim=high?Q.highShadow:L.shadowSize;
 return <>
   <hemisphereLight ref={fill} color={ink.bone} groundColor={ink.walnut} intensity={L.hemi}/>
   <primitive object={target}/>
   <spotLight ref={top} color={ink.parchment} position={[L.key[0]!,L.key[1]!,L.key[2]!]} target={target}
     intensity={L.warmSpot} angle={L.spotAngle} penumbra={L.spotPenumbra} castShadow
     shadow-mapSize={[dim,dim]} shadow-normalBias={L.shadowNormalBias} shadow-bias={L.shadowBias}
     shadow-camera-near={C.near*5} shadow-camera-far={C.far/3}/>
   <directionalLight position={[L.rimPos[0]!,L.rimPos[1]!,L.rimPos[2]!]} color={ink.patina} target={target} intensity={L.rim}/>
   <pointLight ref={flame} position={[lamp.x,lamp.flameHeight,lamp.z]} color={ink.amber} intensity={L.lamp} decay={2} distance={lamp.outerCone}/>
 </>;
}
