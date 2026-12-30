// 部分手机内置浏览器只禁用 Web Storage，仍允许同源 Cookie 和 WebSocket。
// 只在本页内存里保留写入失败的值，避免把浏览器存储限制误判为联机失败。
type Scope='sessionStorage'|'localStorage';
export function pageStore(scope:Scope){
 const pending=new Map<string,string|null>();
 return {
   getItem(key:string){
     if(pending.has(key))return pending.get(key)??null;
     try{return window[scope].getItem(key);}
     catch{return null;}
   },
   setItem(key:string,value:string){
     try{window[scope].setItem(key,value);pending.delete(key);}
     catch{pending.set(key,value);}
   },
   removeItem(key:string){
     try{window[scope].removeItem(key);pending.delete(key);}
     catch{pending.set(key,null);}
   }
 };
}
export const siteData=pageStore('localStorage');
export const tabData=pageStore('sessionStorage');
