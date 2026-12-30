import {
 CanvasTexture,DataTexture,MeshStandardMaterial,SRGBColorSpace,RepeatWrapping,RGBAFormat,RGFormat,
 EquirectangularReflectionMapping, MeshBasicMaterial, DoubleSide, AdditiveBlending,
 LinearFilter, LinearMipmapLinearFilter, type Texture,
} from 'three';
import {metrics} from '../art.ts';
import {canvas,ink,jitter,ring,star,line,moon,type Pen} from './pigment.ts';

export function paint(ctx:Pen,linear=false){
 const tex=new CanvasTexture(ctx.canvas);
 if(!linear)tex.colorSpace=SRGBColorSpace;
 tex.anisotropy=metrics.quality.anisotropy;
 return tex;
}

const textureSize=metrics.quality.textureSize;
function grid(x:number,y:number){
 let n=Math.imul(x,492876847)^Math.imul(y,19349663);
 n=Math.imul(n^n>>>15,2246822519);
 return ((n^n>>>13)>>>0)/4294967296;
}
function noise(x:number,y:number){
 const i=Math.floor(x),j=Math.floor(y);let a=x-i,b=y-j;
 a*=a*(3-2*a);b*=b*(3-2*b);
 return (grid(i,j)*(1-a)+grid(i+1,j)*a)*(1-b)+(grid(i,j+1)*(1-a)+grid(i+1,j+1)*a)*b;
}
function pigment(hex:string){const n=parseInt(hex.slice(1),16);return [n>>16,n>>8&255,n&255] as const;}

function astrolabe(c:Pen){
 c.save();
 c.translate(c.canvas.width/2,c.canvas.height/2);c.scale(c.canvas.width/1024,c.canvas.height/1024);
 const brass=ink.amber;
 for(const r of [224,228,314,319,413,420,468,475,489,498])ring(c,0,0,r,brass+(r>415?'98':'68'),r===475?3:1.35);
 for(let i=0;i<180;i++){
  c.save();c.rotate(i*Math.PI/90);
  line(c,0,471,0,i%15===0?441:i%5===0?455:463,brass+'a1',1.5);
  if(i%15===0){
    c.fillStyle=brass+'cc';c.font='600 25px "Cormorant Garamond",Georgia,serif';c.textAlign='center';
    c.fillText(['VI','VII','VIII','IX','X','XI','XII','I','II','III','IV','V'][i/15]!,0,-431);
    star(c,0,398,12,4,brass+'a5');
    ring(c,0,398,18,brass+'77',1);
    line(c,0,325,0,373,brass+'73',1);
  }
  if(i%5===0){
    line(c,0,232,0,255,brass+'5e',1);
    line(c,-21,314,0,360,brass+'3c',1);line(c,0,360,21,314,brass+'3c',1);
  }
  if(i%3===0)star(c,0,486,4.1,4,brass+'a5');
  c.restore();
 }
 for(let i=0;i<12;i++){
   c.save();c.rotate(i*Math.PI/6);
   c.strokeStyle=brass+'42';c.lineWidth=1.3;
   c.beginPath();c.moveTo(0,210);c.lineTo(264,-97);c.lineTo(-77,-212);c.lineTo(0,210);c.stroke();
   c.beginPath();c.ellipse(0,286,22,41,.45,0,Math.PI*2);c.stroke();c.restore();
 }
 const r=jitter(7811);
 for(let i=0;i<220;i++){
  const theta=r()*Math.PI*2,d=90+r()*335;
  star(c,d*Math.sin(theta),d*Math.cos(theta),r()*3+1.5,4,brass+'90');
 }
 ring(c,0,0,111,brass+'6d',2);moon(c,0,0,79,brass+'75');c.restore();
}

type Surface='walnut'|'felt'|'metal'|'paper'|'lacquer';
function textureSet(kind:Surface){
 const size=kind==='metal'||kind==='lacquer'||kind==='paper'?textureSize/2:textureSize;
 const ctx=canvas(size);
 const data=ctx.createImageData(size,size),pix=data.data;
 // Three 的两种渲染后端都从绿色通道读取粗糙度。直接写入与法线相同朝向的 RG8，
 // 无需上传额外的蓝色和透明通道，也无需在 WebGPU 上再翻面。
 const normal=new Uint8Array(size*size*4),rough=new Uint8Array(size*size*2);
 const roughG=(x:number,y:number)=>((size-1-y)*size+x)*2+1;
 const height=new Float32Array(size*size);
 // 毛毡的经、纬沿对角线重复，同一条纱线只求值一次。
 const warp=kind==='felt'?Float64Array.from({length:size*2},(_,i)=>Math.sin(i*2.2)):null;
 const weft=kind==='felt'?Float64Array.from({length:size*2},(_,i)=>Math.sin((i-size)*2.7)):null;
 const rand=jitter(73001);
 const low=pigment({walnut:ink.wood,felt:ink.felt,metal:ink.antique,paper:ink.parchment,lacquer:ink.iron}[kind]);
 const high=pigment({walnut:ink.walnut,felt:ink.jade,metal:ink.gleam,paper:ink.bone,lacquer:ink.bone}[kind]);
 const patina=pigment(ink.patina);
 const clamp=(v:number)=>Math.max(0,Math.min(1,v));
 for(let j=0;j<size;j++)for(let i=0;i<size;i++){
   const n=i+j*size,k=n*4,x=i/size,y=j/size;
   const grain=rand()-.5;
   const fine=kind==='felt'||kind==='metal'?noise(x*110,y*110):0;
   const wide=noise(x*5,y*5);
   let tone:number,h:number,roughness:number,ox=0;
   if(kind==='walnut'){
    const knot=Math.sqrt(((x-.63)*1.1)**2+((y-.41)*2.2)**2);
    const whorl=y+Math.sin(13*x+y*2)*.009 + Math.exp(-knot*11)*.073 + noise(x*5,y*8)*.049;
    const streak=noise(x*7,whorl*236);
    const hair=noise(x*16,whorl*680);
    const ring=1-Math.abs(Math.sin(whorl*218+wide*13+streak*.32));
    tone=.21+.22*wide+streak*.28+hair*.18-ring*.19+grain*.1;
    h=streak*.23+hair*.15+grain*.10-ring*.08;
    roughness=.57+ring*.22+grain*.08;
   }else if(kind==='felt'){
    const weave=warp![i+j]!*weft![i-j+size]!;
    tone=.46+wide*.1+grain*.35+fine*.086+weave*.125;
    h=weave*.20+grain*.24;roughness=.93+grain*.1;
   }else if(kind==='metal'){
    const brush=noise(x*7,y*440);
    const rust=wide*.46+fine*.34+noise(x*19,y*19)*.27+grain*.13;
    ox=clamp((rust-.67)*8);
    tone=.56+brush*.18+grain*.09-ox*.32;
    roughness=.28+ox*.5+brush*.25;h=ox*.26+brush*.08+grain*.09;
   }else{
    const crack=Math.exp(-Math.abs(noise(x*9,y*10)-.46)*150);
    const fleck=noise(x*61,y*69);
    tone=(kind==='paper'?.34:.58)+wide*.22+grain*.13+fleck*.1-crack*.25;
    h=grain*.14+fleck*.13-crack*.38;roughness=.64+grain*.12+crack*.15;
   }
   const v=clamp(tone);
   const opacity=1-ox*.55;
   pix[k]=(low[0]+(high[0]-low[0])*v)*opacity+patina[0]*ox*.55;
   pix[k+1]=(low[1]+(high[1]-low[1])*v)*opacity+patina[1]*ox*.55;
   pix[k+2]=(low[2]+(high[2]-low[2])*v)*opacity+patina[2]*ox*.55;
   pix[k+3]=255;
   rough[roughG(i,j)]=Math.round(255*clamp(roughness));
   height[n]=h;
 }
 ctx.putImageData(data,0,0);
 if(kind==='felt')astrolabe(ctx);
 // 刮痕同时影响漫反射、法线和粗糙度，不能只在金属表面画白线。
 for(let i=0;i<(kind==='felt'?1900:960);i++){
   const x=rand()*size,y=rand()*size,theta=rand()*Math.PI*2;
   const len=rand()**4*(kind==='felt'?7:65)+1;
   const dx=Math.cos(theta),dy=Math.sin(theta);
   line(ctx,x,y,x+dx*len,y+dy*len,(i%2?ink.night:ink.bone)+(kind==='felt'?'20':'35'),rand()+.3);
   for(let j=0;j<len;j++){
    const a=Math.round(y+dy*j),b=Math.round(x+dx*j);
    if(a<0||b<0||a>=size||b>=size)continue;
    const index=a*size+b;
    height[index]=height[index]!-.1;rough[roughG(b,a)]=205;
   }
 }
 for(let n=0;n<size*size;n++){
   const x=n%size,y=Math.floor(n/size);
   const dx=(height[n]! - height[x===0?n:n-1]!)*.87;
   const dy=(height[n]! - height[y===0?n:n-size]!)*.87;
   const scale=127/Math.sqrt(dx*dx+dy*dy+1);
   const k=(size*size-size*(y+1)+x)*4;
   normal[k]=128-dx*scale;normal[k+1]=128+dy*scale;normal[k+2]=128+scale;normal[k+3]=255;
 }
 const map=paint(ctx);
 const normalMap=new DataTexture(normal,size,size,RGBAFormat);
 const roughnessMap=new DataTexture(rough,size,size,RGFormat);
 for(const tex of [map,normalMap,roughnessMap]){
   tex.wrapS=tex.wrapT=RepeatWrapping;
   tex.magFilter=LinearFilter;tex.minFilter=LinearMipmapLinearFilter;tex.generateMipmaps=true;
   tex.needsUpdate=true;
 }
 return {map,normalMap,roughnessMap};
}

export function bloomTexture(){
 const ctx=canvas(128);
 const g=ctx.createRadialGradient(64,64,0,64,64,64);
 g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.24,'rgba(255,255,255,.38)');
 g.addColorStop(.57,'rgba(255,255,255,.08)');g.addColorStop(1,'rgba(255,255,255,0)');
 ctx.fillStyle=g;ctx.fillRect(0,0,128,128);
 return paint(ctx);
}

// 宽软阴影保留实心的接触区域，和火光的中心光斑使用不同衰减曲线。
function occlusion(){
 const c=canvas(192);
 const tone=c.createRadialGradient(96,96,0,96,96,96);
 for(const [x,k] of [[0,1],[.45,.93],[.64,.56],[.84,.13],[1,0]] as const)
    tone.addColorStop(x,'rgba(255,255,255,'+k+')');
 c.fillStyle=tone;c.fillRect(0,0,192,192);return paint(c);
}

function environment(){
 const c=canvas(512,256);
 const g=c.createLinearGradient(0,0,0,256);
 g.addColorStop(0,ink.iron);g.addColorStop(.36,ink.walnut);g.addColorStop(.5,ink.shadow);
 g.addColorStop(1,ink.velvet);
 c.fillStyle=g;c.fillRect(0,0,512,256);
 for(let i=0;i<6;i++){
   const x=35+83*i;
   c.fillStyle=i%2?ink.amber:ink.bone;
   c.fillRect(x,55,10,72);
   c.fillStyle=ink.gleam;c.fillRect(x+14,55,2,93);
 }
 const t=paint(c);t.mapping=EquirectangularReflectionMapping;
 return t;
}
export const standard=(color:string,roughness=.8,metalness=0)=>new MeshStandardMaterial({color,roughness,metalness});
function makeMaterials(){
 const wood=textureSet('walnut'),felt=textureSet('felt'),metal=textureSet('metal'),porcelain=textureSet('lacquer'),paper=textureSet('paper');
 const halo=bloomTexture();
 const walnut=new MeshStandardMaterial({...wood,roughness:.89});
 const feltMat=new MeshStandardMaterial({...felt,roughness:1});
 const brass=new MeshStandardMaterial({...metal,roughness:.94,metalness:.78});
 const coin=new MeshStandardMaterial({...metal,roughness:.8,metalness:.70});
 const mask=new MeshStandardMaterial({...porcelain,roughness:1});
 const page=new MeshStandardMaterial({...paper,roughness:1});
 const obsidian=standard(ink.night,.5,.38);
 const cloth=standard(ink.jade,.85);
 cloth.normalMap=felt.normalMap;cloth.color.multiplyScalar(.64);cloth.roughnessMap=felt.roughnessMap;cloth.side=DoubleSide;
 const mat={
   walnut,felt:feltMat,brass,coin,mask,page,obsidian,cloth,halo,environment:environment(),
   leather:standard(ink.shadow,.86),scarlet:standard(ink.wax,.7),bronze:standard(ink.antique,.5,.6),
   highlight:standard(ink.brass,.35,.53),
   soot:new MeshBasicMaterial({color:ink.night}),
   flame:new MeshBasicMaterial({color:ink.gleam,transparent:true,blending:AdditiveBlending,depthWrite:false}),
   shade:new MeshBasicMaterial({map:occlusion(),transparent:true,opacity:metrics.lighting.shadowAlpha,color:ink.night,depthWrite:false}),
 };
 return mat;
}
let shared:ReturnType<typeof makeMaterials>|undefined;
export const materials=()=>shared??=makeMaterials();

export function disposeMaterialMaps(mat:MeshStandardMaterial){
 const maps=new Set<Texture>(Object.values(mat).filter((x):x is Texture=>!!x?.isTexture));
 maps.forEach(m=>m.dispose());mat.dispose();
}
