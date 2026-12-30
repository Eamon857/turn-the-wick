import {type CanvasTexture} from 'three';
import {paint} from './materials.ts';
import {canvas,ink,line,ring,star,type Pen} from './pigment.ts';
import {illustration,lettering} from './card-art.ts';
export {serif} from './card-art.ts';
// 牌背与油灯着色器共用同一张纹理。正面画稿由 illustration 的有限缓存管理。
let back:CanvasTexture|undefined;
export function cardPrint(){
  return back??=paint(illustration());
}
const printCache=new Map<string,CanvasTexture>();

export function maskPrint(tag:string,tainted:boolean){
 const key='mask-'+tag+tainted;
 if(!printCache.has(key)){
  const c=canvas(256,376);
  c.fillStyle='black';c.fillRect(0,0,256,376);
  c.strokeStyle='#fff';c.lineWidth=4;c.strokeRect(9,9,238,358);
  ring(c,128,180,99,'#fff',5);
  lettering(c,tag,128,178,76,'#fff',190);
  if(tainted)for(const x of [82,128,174])star(c,x,306,19,4,'#fff');
  c.lineWidth=4;line(c,20,65,236,65,'#fff',4);
  printCache.set(key,paint(c,true));
 }
 return printCache.get(key)!;
}

export function drawPlaque(c:Pen,text:string,accent=false,font=67,plain=false){
  if(plain){
    const veil=c.createRadialGradient(256,71,0,256,71,256);
    veil.addColorStop(0,ink.night+'f2');veil.addColorStop(.56,ink.night+'d0');veil.addColorStop(1,ink.night+'00');
    c.save();c.translate(0,53);c.scale(1,.26);c.fillStyle=veil;c.fillRect(0,-250,512,525);c.restore();
    c.shadowColor=ink.night;c.shadowBlur=12;
    lettering(c,text,256,69,font,accent?ink.gleam:ink.bone,397,700);
    c.shadowBlur=0;
    for(const x of [38,474])star(c,x,70,11,4,ink.amber);
  }else{
    const brass=c.createLinearGradient(0,0,0,140);
    brass.addColorStop(0,accent?ink.antique:ink.iron);
    brass.addColorStop(.39,accent?ink.walnut:ink.night);
    brass.addColorStop(1,ink.shadow);
    c.fillStyle=brass;c.fillRect(0,0,512,140);
    c.strokeStyle=accent?ink.amber:ink.antique;c.lineWidth=4;
    for(const y of [5,134])line(c,14,y,498,y,accent?ink.amber:ink.antique,3);
    for(const x of [29,483])star(c,x,70,11,4,ink.amber);
    lettering(c,text,256,69,font,accent?ink.gleam:ink.bone,415,700);
  }
}
