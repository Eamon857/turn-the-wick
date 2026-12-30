import {silenceTests} from './audio.ts';
import {expect,type Page} from '@playwright/test';
import {join} from 'node:path';

type Point=[number,number];
type Spots=Record<string,Point>;
export const shortPause=(p:Page,ms:number)=>p.waitForTimeout(ms);
export const button=(p:Page,name:string)=>p.getByRole('button',{name,exact:true});
export const press=async(p:Page,name:string)=>button(p,name).click();
export const game=(p:Page)=>p.locator('main.game');
export const canvas=(p:Page)=>p.locator('.world canvas');
export const captureRoot=process.env.QA_DRAFT?'node_modules/.visuals':join('output/verify',process.env.CAPTURE_TAG!);

export class Witness{
  errors:string[]=[];
  warnings=new Set<string>();
  async watch(p:Page){
    await silenceTests(p);
    p.on('pageerror',e=>this.errors.push('pageerror '+e.message));
    p.on('console',message=>{
      const note=message.text();
      if(message.type()==='error'||/(?:shader|WGSL|WebGL).*?(?:failed|invalid|error)|uncaptured GPU|validation error|context lost|模型读取失败|GLTFLoader:/i.test(note))
         this.errors.push(message.type()+' '+note.slice(0,400));
      else if(message.type()==='warning')this.warnings.add(note.slice(0,115));
    });
    p.on('response',r=>{if(r.status()>=400)this.errors.push('HTTP '+r.status()+' '+r.url().split('?')[0]);});
    p.on('crash',()=>this.errors.push('浏览器进程崩溃'));
  }
  verify(){
    console.info('浏览器错误数',this.errors.length,'警告种类',this.warnings.size,[...this.warnings].join(' / '));
    expect(this.errors).toEqual([]);
  }
}

export async function shot(page:Page,name:string){
 await page.evaluate(()=>document.fonts.ready);
 const path=join(captureRoot,name+'.png');
 await page.screenshot({path,animations:'disabled'});
}
export async function desk(p:Page){
 return game(p).evaluate(el=>({...el.dataset}));
}
export async function hits(p:Page):Promise<Spots>{
 const raw=await canvas(p).getAttribute('data-hits');
 return JSON.parse(raw??'{}') as Spots;
}
export async function aim(p:Page,key:string):Promise<Point>{
 const found=(await hits(p))[key];
 if(found)return found;
 await expect.poll(async()=>!!(await hits(p))[key],{timeout:4500,message:'寻找桌面物件 '+key}).toBe(true);
 return (await hits(p))[key]!;
}
export async function tap(p:Page,key:string,delay=285){
 const xy=await aim(p,key);
 await p.mouse.click(...xy);
 await shortPause(p,delay);
}
export async function drag(p:Page,key:string,to:string|Point,hold=100){
 const xy=await aim(p,key);
 const dest=typeof to==='string'?await aim(p,to):to;
 await p.mouse.move(...xy);await p.mouse.down();await shortPause(p,hold);
 await p.mouse.move(...dest,{steps:12});await p.mouse.up();await shortPause(p,360);
}
export async function phase(p:Page,stage:string){
 await expect(game(p)).toHaveAttribute('data-phase',stage);
}
export async function painted(p:Page){
 await expect(canvas(p)).toHaveAttribute('data-painted','1',{timeout:30000});
 await expect(canvas(p)).toHaveAttribute('data-hits',/"tray"/,{timeout:25000});
 await shortPause(p,770);
 console.info(await canvas(p).getAttribute('data-renderer'),p.viewportSize());
}
export async function openRoom(p:Page,mode='暗灯分金',backend=''){
 await p.goto('/?verify=1'+backend);
 await p.getByLabel('署名').fill('观澜');
 await press(p,mode);
 if(mode==='暗灯分金')await shot(p,'01-entry');
 await press(p,'创建房间');
 await expect(button(p,'＋ 添加 AI')).toBeVisible();
 return p.getByTestId('room-code').innerText();
}
export async function addBots(p:Page,count:number){
 for(let i=1;i<=count;i++){
   await press(p,'＋ 添加 AI');
   await expect(p.locator('.chairs .occupied')).toHaveCount(i+1);
 }
}
export async function sit(p:Page,code:string,name:string){
 await p.goto('/?verify=1&room='+code);
 await p.getByLabel('署名').fill(name);
 await expect(p.getByLabel('六位桌号')).toHaveValue(code);
 await press(p,'凭码入席');
 await press(p,'准备入席');
}
