import {tabData} from './storage.ts';
// 先在入口判断，省流模式不预取 3D 和物理运行时。游戏服、规则和可见信息完全相同。
const requested=new URLSearchParams(location.search).get('renderer');
let supported:boolean|undefined;
export function allowsScene(){
  if(supported!==undefined)return supported;
  if(requested!=='webgl'&&navigator.gpu)return supported=true;
  try{
    const probe=document.createElement('canvas');probe.width=1;probe.height=1;
    const gl=probe.getContext('webgl2');
    supported=!!gl;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return supported;
  }catch{return supported=false;}
}
export function preferPaper(){
  if(requested)return requested==='paper';
  const choice=tabData.getItem('lantern.layout');
  return location.hash==='#lite'||choice==='paper'||(!choice&&(
    navigator as Navigator&{connection?:{saveData?:boolean}}
  ).connection?.saveData===true);
}
export function setLoadingMode(value:boolean){
 document.documentElement.toggleAttribute('data-economy',value);
}
export function selectPaper(value:boolean){
  setLoadingMode(value);
  const loc=new URL(location.href);
  if(loc.hash==='#lite'){loc.hash='';history.replaceState(null,'',loc);}
  if(loc.searchParams.get('renderer')==='paper'){
    loc.searchParams.delete('renderer');history.replaceState(null,'',loc);
  }
  tabData.setItem('lantern.layout',value?'paper':'scene');
}
