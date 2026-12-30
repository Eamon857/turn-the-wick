import {tint} from './color.ts';
import { palette } from '../art.ts';

// 五色母版派生的印刷油墨与表面明度。材质贴图统一使用 sRGB，法线与粗糙度保持线性。
export const ink={
  ...palette,
  night:tint(palette.wood,.19),
  shadow:tint(palette.wood,.35),
  walnut:tint(palette.wood,3.25,1.1),
  velvet:tint(palette.felt,.44),
  jade:tint(palette.felt,3.15),
  patina:tint(palette.blue,.4,.65),
  brass:tint(palette.amber,.8,.72),
  antique:tint(palette.amber,.47,.7),
  parchment:tint(palette.amber,1.38,.47),
  bone:tint(palette.amber,1.78,.54),
  gleam:tint(palette.amber,2.1,.8),
  iron:tint(palette.wood,1.5,.4),
};
export function jitter(seed:number){
 let x=seed;
 return ()=>{x=(Math.imul(1664525,x)+1013904223)>>>0;return x/4294967296;};
}
export type Pen=CanvasRenderingContext2D;
export function canvas(w:number,h=w):Pen{
 const element=document.createElement('canvas');
 element.width=w;element.height=h;
 return element.getContext('2d',{alpha:true})!;
}
export function ring(c:Pen,x:number,y:number,r:number,stroke:string,width:number){
 c.strokeStyle=stroke;c.lineWidth=width;
 c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.stroke();
}
export function line(c:Pen,x:number,y:number,x2:number,y2:number,stroke:string,width:number){
 c.strokeStyle=stroke;c.lineWidth=width;c.beginPath();c.moveTo(x,y);c.lineTo(x2,y2);c.stroke();
}
export function star(c:Pen,x:number,y:number,r:number,points:number,fill:string,inner=.34){
 c.beginPath();
 for(let i=0;i<2*points;i++){
  const a=i*Math.PI/points;
  const d=i%2?r*inner:r;
  c.lineTo(x+Math.sin(a)*d,y-Math.cos(a)*d);
 }
 c.closePath();c.fillStyle=fill;c.fill();
}
export function moon(c:Pen,x:number,y:number,r:number,fill:string){
 c.beginPath();
 c.arc(x,y,r,-1.17,1.17,true);
 c.bezierCurveTo(x-r*.6,y+r*.62,x-r*.6,y-r*.65,x+r*.39,y-r*.92);c.closePath();c.fillStyle=fill;c.fill();
 star(c,x+r*.62,y,r*.27,4,fill);
}
