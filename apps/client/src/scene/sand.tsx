import {memo,useMemo,useRef,useState} from 'react';
import {useFrame} from '@react-three/fiber';
import {Color,MathUtils,MeshStandardMaterial,Shape,type Group} from 'three';
import {RigidBody,ConvexHullCollider,interactionGroups} from '@react-three/rapier';
import type {BoardView,Hex} from '@codex-table/protocol/client';
import {metrics,timing} from '../art.ts';
import {tileId} from '../controls.ts';
import {useDesk} from '../desk.ts';
import {materials,paint} from './materials.ts';
import {Ball,Disk,Lathe,Ring,Shade,type XYZ} from './primitives.tsx';
import {canvas,ink,jitter,line,moon,ring,star} from './pigment.ts';
import {serif} from './print.ts';
import {Dice} from './dice.tsx';

const {board:b}=metrics;
const R=b.hexRadius,H=b.hexHeight,T=b.brassTrim,D=b.radius;
type Tile=BoardView['tiles'][number];
type Pawn=BoardView['pieces'][number];
const spot=(q:number,r:number)=>({x:R*Math.sqrt(3)*(q+r/2),z:1.5*R*r});
const same=(a:Hex|null,c:Hex)=>a?.q===c.q&&a.r===c.r;
const alphabet=['','壹','贰','叁','肆','伍','陆'];
const pigments=[ink.wood,ink.wax,ink.patina,ink.brass,ink.jade,ink.walnut,ink.night];
const woodcuts=new Map<string,MeshStandardMaterial>();
function woodcut(tile:Tile,lit:boolean){
 const {q,r}=tile.at;
 const reach=Math.max(Math.abs(q),Math.abs(r),Math.abs(q+r));
 const color=pigments[tile.owner??0]!;
 const id=reach+'/'+tile.owner+'/'+lit+'/'+tile.engraved;
 const result=woodcuts.get(id);
 if(result)return result;
 const ctx=canvas(256),rand=jitter(reach+3248);
 ctx.fillStyle=lit?ink.brass:tile.owner?color:tile.engraved?ink.jade:ink.walnut;
 ctx.fillRect(0,0,256,256);
 for(let i=0;i<370;i++){
   const x=rand()*128,y=rand()*256;
   line(ctx,x,y,x+rand()*228,y+rand()*3,rand()>.4?ink.night+'53':ink.bone+'33',rand()*2);
 }
 const pigment=lit?ink.night:ink.parchment;
 ctx.save();ctx.translate(128,128);
 for(const radius of [99,111,118]){
   ctx.beginPath();
   for(let j=0;j<6;j++)ctx.lineTo(radius*Math.sin(j*Math.PI/3),radius*Math.cos(j*Math.PI/3));
   ctx.closePath();ctx.lineWidth=radius===111?4:2;ctx.strokeStyle=pigment;ctx.stroke();
 }
 for(let j=0;j<6;j++){
   ctx.rotate(Math.PI/3);star(ctx,0,81,9,4,pigment);
 }
 ctx.restore();
 if(tile.owner){
    ctx.fillStyle=pigment;ctx.font='800 100px '+serif;ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText(alphabet[tile.owner]!,128,130);
 }else if(!reach){moon(ctx,128,128,52,pigment);ring(ctx,128,128,62,pigment,3);}
 else{
    const ridges=reach===1?7:reach===2?5:3;
    star(ctx,128,128,61,ridges,pigment,.53);
    star(ctx,128,128,44,ridges,lit?ink.amber:ink.wood,.49);
    star(ctx,128,128,22,4,pigment);
    ring(ctx,128,128,63,pigment,2);
 }
 const mat=new MeshStandardMaterial({map:paint(ctx),normalMap:materials().walnut.normalMap,roughness:.84,
   emissive:new Color(lit?ink.amber:ink.wood),emissiveIntensity:lit?.35:.04});
 woodcuts.set(id,mat);
 return mat;
}
const cobbles=new Map<number,MeshStandardMaterial>();
function pawnMat(seat:number){
 if(!cobbles.has(seat))cobbles.set(seat,new MeshStandardMaterial({color:pigments[seat]!,normalMap:materials().mask.normalMap,roughness:.54,metalness:.2}));
 return cobbles.get(seat)!;
}

function PawnPiece({piece,offset,n}:{piece:Pawn;offset:number;n:number}){
 const group=useRef<Group>(null),m=materials(),P=b.postRadius;
 const x=n>1?Math.cos(2*Math.PI*offset/n)*R*.53:0;
 const z=n>1?Math.sin(2*Math.PI*offset/n)*R*.53:0;
 const {v}=useDesk();
 const mine=piece.seat===v.self.seat;
 useFrame(({clock},dt)=>{
   if(!group.current)return;
   group.current.position.y=MathUtils.damp(group.current.position.y,H*.61,timing.motionDamping,dt);
   group.current.rotation.y=clock.elapsedTime*.84;
 });
 return <group ref={group} position={[x,H*2.15,z]} scale={P*(n>2?.708:1)}>
   <Lathe path={[[0,0],[1.365,0],[1.39,.28],[1.18,.49],[.79,.59],[.47,1.41],[.76,1.56],[.82,1.71],[.40,1.86]]} mat={pawnMat(piece.seat)}/>
   <Ring r={1.21} t={.124} mat={m.brass} position-y={.34}/>
   <Ball radius={.725} position-y={2.18} mat={piece.hidden?m.obsidian:m.mask}/>
   <Ring r={.72} t={.113} mat={m.highlight} position-y={2.25}/>
   {mine&&<>
     <Ring r={1.67} t={.106} mat={m.flame} position-y={.19}/>
     <Disk top={0} r={.561} h={.86} position-y={3.132} mat={m.scarlet} segments={4}/>
   </>}
 </group>;
}

function BlockFace({tile,active}:{tile:Tile;active:boolean}){
 const m=materials();
 return <>
    <Disk r={R*.989} top={R*b.tileInset} h={H} mat={active?m.brass:m.walnut} segments={6}/>
    <mesh position-y={H*.504} rotation-x={-Math.PI/2} material={woodcut(tile,active)} receiveShadow>
      <circleGeometry args={[R*b.tileInset,6,Math.PI/2]}/>
    </mesh>
 </>;
}

function HexTile({tile,pieces}:{tile:Tile;pieces:Pawn[]}){
 const {v,send,stealth,preview,selected,choose,touchBoard}=useDesk();
 const [hot,hover]=useState(false);
 const {x,z}=spot(tile.at.q,tile.at.r);
 const ref=useRef<Group>(null);
 // 通过服务端已授权的意图点亮目标。客户端不计算邻接、占领、控制区或实际移动距离。
 const act=v.options.find(a=>a.type==='MOVE'&&same(a.to,tile.at)&&a.hidden===stealth);
 const picked=touchBoard&&act&&selected===tileId(tile.at);
 const own=pieces.some(p=>p.seat===v.self.seat);
 const occupants=pieces.map(p=>p.seat+' 席').join(' · ');
 useFrame((_,dt)=>{
    if(ref.current)ref.current.position.y=MathUtils.damp(ref.current.position.y,picked?H*.87:hot&&act?H*.55:0,timing.motionDamping,dt);
 });
 return <group ref={ref} position={[x,0,z]} userData={{hit:act?tileId(tile.at):''}}
    onClick={e=>{e.stopPropagation();if(!act)return;if(touchBoard)choose(tileId(tile.at));else send(act);}}
    onPointerOver={e=>{e.stopPropagation();hover(true);
      preview({title:(own?'你的位置':act?stealth?'隐身移动':'移到这里':tile.owner?'第'+tile.owner+'席的地盘':'空地')+'　'+tile.at.q+' / '+tile.at.r,
       hint:occupants||'标记 '+tile.strength});}}
    onPointerOut={()=>{hover(false);preview(null);}}>
    <BlockFace tile={tile} active={!!act}/>
    {picked&&<Ring r={R*.725} t={R*.073} mat={materials().flame} position-y={H*.68}/>}
    {pieces.map((piece,i)=><PawnPiece key={piece.seat} piece={piece} offset={i} n={pieces.length}/>)}
 </group>;
}
const hull=new Float32Array(Array.from({length:12},(_,i)=>[
 Math.sin(i*Math.PI/3)*R*b.tileInset,i<6?H*.5:-H*.5,Math.cos(i*Math.PI/3)*R*b.tileInset,
]).flat());
const Fall=memo(function Fall({tile}:{tile:Tile}){
 const {q,r}=tile.at,pos=spot(q,r),k=b.fallSpeed;
 const drop:XYZ=[pos.x*k,k*(.68+.37*Math.sin(q)),pos.z*k];
 const spin:XYZ=[q*k*4.7,r*k*2.512,k*(q-r)*3.62];
 return <RigidBody colliders={false} position={[pos.x,b.lift,pos.z]} linearVelocity={drop} angularVelocity={spin}>
    <ConvexHullCollider args={[hull]} mass={.027} collisionGroups={interactionGroups(6,6)}/>
    <BlockFace tile={tile} active={false}/>
 </RigidBody>;
});
function Shutter({side,progress}:{side:-1|1;progress:{current:number}}){
 const pivot=useRef<Group>(null),m=materials();
 const shape=useMemo(()=>{
  const arc=new Shape();arc.moveTo(0,D);
  arc.absarc(0,0,D,Math.PI/2,Math.PI*1.5,false);arc.closePath();
  return arc;
 },[]);
 useFrame(()=>{
    if(!pivot.current)return;
    const t=progress.current;
    pivot.current.rotation.z=t*b.gateAngle;
    pivot.current.position.y=T-t*b.wellDepth;
    pivot.current.visible=t<.98;
 });
 return <group rotation-y={side===1?Math.PI:0}>
  <group ref={pivot} position={[-D,T,0]}>
   <mesh position={[D,0,0]} rotation-x={-Math.PI/2} material={m.walnut}>
    <shapeGeometry args={[shape,32]}/>
   </mesh>
  </group>
 </group>;
}

function Platform({board}:{board:BoardView}){
 const {v,state}=useDesk(),m=materials(),root=useRef<Group>(null);
 const opening=useRef(0);
 const on=v.phase==='BOARD';
 const event=state.playing?state.beat?.event:null;
 const radius=event?.type==='COLLAPSE'?event.radius:board.radius;
 const doomed=(tile:Tile)=>Math.max(Math.abs(tile.at.q),Math.abs(tile.at.r),Math.abs(tile.at.q+tile.at.r))>radius;
 useFrame((_,dt)=>{
   if(!root.current)return;
   opening.current=MathUtils.damp(opening.current,on?1:0,Math.PI*1000/timing.sand.shutterMs,dt);
   const height=Math.max(0,(opening.current-.26)/.74);
   root.current.position.y=MathUtils.lerp(-b.wellDepth,b.lift,height);
   root.current.visible=height>.009;
 });
 return <group>
   <Shutter side={1} progress={opening}/><Shutter side={-1} progress={opening}/>
   <Ring r={D} t={T*2} position-y={T*1.31} mat={m.bronze}/>
   <Ring r={b.octagon} t={T} position-y={T} mat={m.brass}/>
   {!on&&<Disk r={R*1.34} h={T*1.95} segments={12} mat={m.brass} position-y={T*1.3}/>}
   {!on&&<Disk r={R*1.214} h={T} segments={12} mat={m.scarlet} position-y={T*2.45}/>}
   <group ref={root} position-y={-b.wellDepth}>
     <Disk r={R*1.28} h={b.lift} position-y={-b.lift*.55} mat={m.bronze}/>
     <Ring r={R} t={T*1.86} mat={m.brass} position-y={-H*.8}/>
     {board.tiles.filter(tile=>!doomed(tile)).map(tile=>
       <HexTile key={tile.at.q+'/'+tile.at.r} tile={tile} pieces={board.pieces.filter(p=>same(p.at,tile.at))}/>)}
   </group>
   <Shade x={0} z={0} w={2*D} y={T*.64}/>
 </group>;
}

export function Sand(){
 const {v,state}=useDesk(),b=v.boardState;
 if(!b)return null;
 const collapse=state.playing&&state.beat?.event.type==='COLLAPSE'?state.beat.event.radius:null;
 return <>
   <Platform board={b}/>
   {v.phase==='BOARD'&&v.activeLaws.some(l=>l.id==='workshop')&&<Dice board={b}/>}
   {collapse!==null&&b.tiles.filter(({at:{q,r}})=>Math.max(Math.abs(q),Math.abs(r),Math.abs(q+r))>collapse)
      .map(tile=><Fall key={tile.at.q+'/'+tile.at.r} tile={tile}/>)}
 </>;
}
