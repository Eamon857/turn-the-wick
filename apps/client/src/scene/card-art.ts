import type {CardDefinition} from '@codex-table/protocol/client';
import {saleText} from '../controls.ts';
import {metrics} from '../art.ts';
import {canvas,ink,jitter,line,moon,ring,star,type Pen} from './pigment.ts';
import {engraving,crestIcon,seal} from './engravings.ts';

export const serif='"Noto Serif SC Variable","Songti SC",serif';
export function lettering(c:Pen,t:string,x:number,y:number,size:number,color:string,max=460,weight=700){
  c.textAlign='center';c.textBaseline='middle';c.fillStyle=color;
  const family=document.documentElement.hasAttribute('data-economy')?'"Songti SC","KaiTi",serif':serif;
  c.font=weight+' '+size+'px '+family;c.fillText(t,x,y,max);
}
function border(c:Pen,reverse:boolean){
  const color=reverse?ink.amber:ink.wood;
  const w=c.canvas.width,h=c.canvas.height;
  c.strokeStyle=color;
  for(const width of [14,22,36]){
    c.lineWidth=width===22?3:1.8;
    c.strokeRect(width,width,w-width*2,h-width*2);
  }
  for(const [x,y] of [[0,0],[w,0],[w,h],[0,h]] as const){
   c.save();c.translate(x,y);c.scale(x?-1:1,y?-1:1);
   line(c,37,93,93,37,color,3);
   line(c,37,107,107,37,color,1.4);
   star(c,52,52,16,4,color);
   if(reverse){
    c.lineWidth=2.5;
    c.beginPath();c.moveTo(39,142);c.quadraticCurveTo(131,141,141,39);c.quadraticCurveTo(52,60,39,142);c.stroke();
    moon(c,100,88,22,color);
    line(c,40,212,68,142,color,2);line(c,71,135,155,58,color,2);
   }
   c.restore();
  }
}
function wear(c:Pen,n:number){
 const w=c.canvas.width,h=c.canvas.height;
 const image=c.getImageData(0,0,w,h),data=image.data;
 const rand=jitter(n+351);
 // 每张牌约 39 万像素，按行扫描，用平方连乘保持原有的 35 次幂斑点分布。
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const i=(y*w+x)*4;
   const d=Math.min(x,w-1-x,y,h-1-y);
   const fiber=(rand()-.54)*24,spot=rand();
   const s2=spot*spot,s4=s2*s2,s8=s4*s4,s16=s8*s8;
   const value=fiber-s16*s16*s2*spot*45-Math.max(0,1-d/29)*64;
   data[i]=data[i]!+value;data[i+1]=data[i+1]!+value;data[i+2]=data[i+2]!+value;
 }
 c.putImageData(image,0,0);
 for(let i=0;i<200;i++){
  const x=rand()*w,y=rand()*h;
  line(c,x,y,x+Math.sin(i)*33*rand(),y+rand()*13,ink.parchment+'5e',rand()*1.1);
 }
}

function drawFace(d?:CardDefinition){
  const w=metrics.quality.cardPixels, h=Math.round(w*metrics.cardDimensionsMeters.height/metrics.cardDimensionsMeters.width);
  const c=canvas(w,h);
  const n=d?Number(d.id.slice(1))-1:97;
  c.fillStyle=d?ink.parchment:ink.felt;c.fillRect(0,0,w,h);
  border(c,!d);
  c.save();c.scale(w/512,h/752);
  if(d){
    c.save();c.translate(129,117);c.scale(2.54,2.54);engraving(c,n);c.restore();
    lettering(c,d.name,256,81,56,ink.wood,320,700);
    crestIcon(c,d.crest,80,155,59,ink.wax);
    lettering(c,d.crest,80,211,31,ink.wax,140,600);
    lettering(c,String(d.lootValue),437,152,64,ink.wood,140,700);
    lettering(c,'金币',432,210,28,ink.wood,120,600);
    for(let i=0;i<d.taint;i++)star(c,437,266+35*i,15,4,ink.wax);
    const trigger=d.relicAbility.hook;
    const single=trigger==='onEndGame'||trigger==='onRetire';
    const skill=single?(trigger==='onRetire'?'撤离时':'结算时')+'触发一次':'最多触发 '+d.relicAbility.charges+' 次';
    for(let i=0;i<(single?1:d.relicAbility.charges);i++)ring(c,82,298+32*i,8,ink.walnut,6);
    lettering(c,d.tags.join(' · '),256,397,32,ink.wax,360,600);
    // 给效果留出两行，防止长句被压扁，并统一字重为 700/600。
    const row=(name:string,words:string,top:number,bottom:number)=>{
      line(c,49,top,463,top,ink.wood,1.8);
      const y=(top+bottom)/2;
      lettering(c,name,106,y,31,ink.wax,102,700);
      line(c,165,top+10,165,bottom-10,ink.walnut,1.6);
      if(words.length<=9||name==='卖掉'){
        lettering(c,words,312,y,31,ink.wood,288,600);
        return;
      }
      const split=words.indexOf(' ')>0?words.indexOf(' '):
       words.includes('，')?words.indexOf('，')+1:words.includes('左右')?6:
       words.includes('最多者')||words.includes('最少者')?5:
       words.includes('转给')?words.indexOf('转给'):Math.ceil(words.length/2);
      lettering(c,words.slice(0,split).replace('，',''),312,y-17,30,ink.wood,286,600);
      lettering(c,words.slice(split).trim(),312,y+17,30,ink.wood,286,600);
    };
    row('卖掉',saleText(d),425,487);
    row('装技能',d.relicAbility.text,487,570);
    row(d.crisisOrInterrupt.kind==='CRISIS'?'塞暗箱':'反制',d.crisisOrInterrupt.text,570,653);
    line(c,49,653,463,653,ink.wood,1.8);
    lettering(c,skill+'    ·    Nº '+String(n+1).padStart(2,'0'),256,684,24,ink.walnut,290,600);
  }else{
    for(let i=0;i<6;i++){
     c.strokeStyle=ink.brass;c.lineWidth=2;
     c.beginPath();c.ellipse(256,376,120,251,i*Math.PI/9-Math.PI/4,0,Math.PI*2);c.stroke();
    }
    c.fillStyle=ink.felt;c.beginPath();c.arc(256,376,168,0,Math.PI*2);c.fill();
    seal(c,256,178);
    for(const y of [100,173,579,652])star(c,256,y,y===173||y===579?17:29,4,ink.amber);
  }
  c.restore();wear(c,n);
  return c;
}
// 两种桌面共享画稿。轻量模式无需材质、显卡或 Three 运行时。
const illustrations=new Map<string,Pen>();
export function printKey(d?:CardDefinition){
  return (document.documentElement.hasAttribute('data-economy')?'lite/':'')+(d?d.id+'/'+d.lootValue+'/'+d.taint:'back');
}
export function illustration(d?:CardDefinition){
  const key=printKey(d);
  if(!illustrations.has(key)){
    if(illustrations.size>=metrics.quality.paperCacheSize)illustrations.delete(illustrations.keys().next().value!);
    illustrations.set(key,drawFace(d));
  }
  return illustrations.get(key)!;
}
