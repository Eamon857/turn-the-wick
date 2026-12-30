// 在线性空间缩放明度与饱和度。轻量桌和 3D 纹理共用，网页不需要加载渲染器。
function linear(v:number){
  return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
}
function encode(v:number){
  const s=v<=.0031308?v*12.92:1.055*v**(1/2.4)-.055;
  return Math.round(255*Math.min(1,Math.max(0,s))).toString(16).padStart(2,'0');
}
export function tint(hex:string,brightness:number,saturation=1){
  const rgb=[1,3,5].map(i=>linear(parseInt(hex.slice(i,i+2),16)/255));
  const hi=Math.max(...rgb),lo=Math.min(...rgb),l=(hi+lo)/2;
  const target=Math.min(.96,Math.max(0,l*brightness));
  const range=Math.min(l,1-l);
  const scale=hi===lo?0:Math.min(saturation/range,2/(hi-lo))*Math.min(target,1-target);
  return '#'+rgb.map(v=>encode(target+(v-l)*scale)).join('');
}
