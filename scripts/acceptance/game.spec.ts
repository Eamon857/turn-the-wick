import {existsSync} from 'node:fs';
import {test,expect,type Page} from '@playwright/test';
import {
 Witness,shortPause,game,canvas,shot,addBots,openRoom,painted,tap,press,aim,hits,drag,desk,phase,captureRoot,button,
} from './table.ts';

async function useHand(p:Page,round:number,record:boolean){
 const keys=Object.keys(await hits(p)).filter(s=>s.startsWith('hand-'));
 for(const key of keys){
    const coords=await aim(p,key);
    await p.mouse.move(...coords);
    await shortPause(p,170);
    await tap(p,key,210);
    if(!(await hits(p)).redeem)continue;
    await expect(p.locator('.examine .forecast')).toHaveCount(3);
    if(round===1){
      if(record){
        await expect(game(p)).toHaveAttribute('data-playing','false');
        await shortPause(p,310);await shot(p,'05-three-uses');
      }
      await tap(p,'slot-0');
    }else if(round===2)await tap(p,'third');
    else await tap(p,'tray');
    return;
 }
 throw Error('未能选中任何一张可构筑手牌');
}

async function play(p:Page,sand:boolean){
 const phases=new Set<string>();
 const saw={lamp:false,split:false,claim:false,bribe:false,relic:false,open:false,retire:false,
   rolled:0,worker:0,moved:0,fall:false};
 let previous='',attempt=0,leverAttempts=0;
 const observed:string[]=[];
 for(let checks=0;checks<730;checks++){
   const g=await desk(p);
   const round=Number(g.round);
   const key=g.round+'/'+g.phase;
   if(previous!==key){
     phases.add(g.phase!);previous=key;attempt=0;observed.push(key);
   }
   if(g.phase==='FINALE'){
     await expect(p.locator('.ending h2')).toContainText('胜');
     await expect(p.locator('.scores p')).toHaveCount(4);
     await expect(p.locator('.scores .fallen')).toHaveCount(1);
     if(!sand)await shot(p,'09-results');
     break;
   }
   if(g.retired==='RETIRED')saw.retire=true;
   if(Number(g.relics)>0)saw.relic=true;
   if(g.beat==='COLLAPSE'&&sand&&!saw.fall){
     saw.fall=true;
     await shortPause(p,155);
     await shot(p,'14-collapse');
   }
   if(g.active!=='true'||g.playing==='true'){
      await shortPause(p,115);
      continue;
   }
   if(++attempt>10)throw Error('重复请求 '+key+' '+g.choices);
   const spots=await hits(p);
   const first=(prefix:string)=>Object.keys(spots).find(k=>k.startsWith(prefix));
   switch(g.phase){
    case 'SPLIT':{
      if(round===1&&!saw.lamp){
        if(!sand)await shot(p,'03-amber');
        await tap(p,'lamp',250);
        if(!sand){
          await expect.poll(async()=>Number(await canvas(p).getAttribute('data-wave'))).toBeGreaterThan(.24);
          await p.mouse.move(8,86);
          await shot(p,'04-a-ripple');
          expect(Number(await canvas(p).getAttribute('data-wave'))).toBeLessThan(1);
        }
        await expect(game(p)).toHaveAttribute('data-lamp','BLUE');
        saw.lamp=true;
        await p.mouse.move(10,10);
        await drag(p,'lot-1-2','pile-2');
        await aim(p,'lot-2-2');
        expect((await hits(p))['lot-1-2']).toBeUndefined();
        await p.mouse.move(10,10);
        if(!sand){await expect(canvas(p)).toHaveAttribute('data-wave','1.000');await shot(p,'04-blue');}
      }
      await tap(p,'cut');
      saw.split=true;break;
    }
    case 'CLAIM':case 'REMAINDER':
      if(g.phase==='CLAIM')saw.claim=true;
      await tap(p,first('pile-')!);break;
    case 'CONFLICT':{
     const award=first('award-');
     if(award){await tap(p,award);break;}
     if(spots.chip&&Number(g.offer)===0){
      const [x,y]=spots.chip;
      await drag(p,'chip',[x,y-45]);
      await expect(game(p)).toHaveAttribute('data-offer',/^[1-7]$/);
      if(!sand)await shot(p,'07-bribe');
      saw.bribe=true;
     }
     if(spots.lock)await tap(p,'lock');
     else if(spots.bid)await tap(p,'bid');
     break;
    }
    case 'BUILD':{
      if(round>3&&spots.save)await tap(p,'save');
      else await useHand(p,round,!sand);
      break;
    }
    case 'OPEN':
      await tap(p,'chest',440);saw.open=true;
      if(!sand&&round===1)await shot(p,'06-box');
      break;
    case 'REACT':
      if(spots.pass)await tap(p,'pass',160);
      break;
    case 'PACT':
      await tap(p,'pact-GUARD');
      break;
    case 'BOARD':{
      if(g.choices==='ROLL_DIE'){
        await shortPause(p,830);
        if(round===1){
          if(existsSync('apps/client/public/models/die.glb'))await expect(canvas(p)).toHaveAttribute('data-hits',/model-die/);
          await shot(p,'11-sandbox');
        }
        await tap(p,'die',1000);saw.rolled++;
      }else if(g.choices==='PLACE_WORKER'){
        await shortPause(p,360);
        if(round===1){
          await shot(p,'12-dice');await drag(p,'die','work-GEAR');
        }else await tap(p,'work-GEAR');
        saw.worker++;
      }else if(g.choices==='MOVE'){
        if(round===1&&spots.stealth)await tap(p,'stealth');
        const cell=Object.keys(await hits(p)).find(k=>k.startsWith('tile-'));
        if(!cell)break;
        await shortPause(p,335);
        if(round===1)await shot(p,'13-move');
        await tap(p,cell,60);saw.moved++;
      }
      break;
    }
    case 'RETIRE':{
      if(round===4&&sand)expect(g.radius).toBe('2');
      await shortPause(p,430);
      const [x,y]=await aim(p,'lever');
      await p.mouse.move(x,y);await p.mouse.down();await shortPause(p,470);
      await p.mouse.move(x,y+94,{steps:12});await shortPause(p,315);
      if(!sand)await shot(p,'08-retire');
      await p.mouse.up();await shortPause(p,280);
      if(++leverAttempts>3)throw Error('未能拉下撤离杆');
      break;
    }
   }
 }
 console.info('实机路径',observed.join(' → '),'\n',saw,await canvas(p).getAttribute('data-fps'),'fps');
 expect(phases.has('FINALE')).toBe(true);
 expect(saw).toMatchObject({lamp:true,split:true,claim:true,relic:true,open:true,retire:true});
 if(sand){
   expect(saw.rolled).toBeGreaterThanOrEqual(3);expect(saw.worker).toBeGreaterThanOrEqual(3);
   expect(saw.moved).toBeGreaterThanOrEqual(3);expect(saw.fall).toBe(true);
 }
}

for(const sand of [false,true]){
 test(sand?'WebGL2 · 掷骰、工位、暗行与外圈坠落':'首选 WebGPU · 四人暗灯分金从建房到终局',async({page})=>{
   const audit=new Witness();await audit.watch(page);
   try{
     await openRoom(page,sand?'沉沙棋局':'暗灯分金',sand?'&renderer=webgl':'');
     await addBots(page,3);
     if(!sand){
       await expect(page.locator('.tempo [aria-pressed=true]')).toContainText('不限时');
       await shot(page,'02-room');
     }
     await press(page,'开始对局');
     await painted(page);
     for(const part of ['chip','lamp','lever','chest','lid','mask']){
       if(existsSync('apps/client/public/models/'+part+'.glb'))
         await expect(canvas(page)).toHaveAttribute('data-hits',new RegExp('model-'+part));
     }
     await phase(page,'SPLIT');
     await expect(page.locator('.gamebar time')).toHaveText('不限时');
     if(sand)await expect(canvas(page)).toHaveAttribute('data-renderer','WebGL2');
     else{
       await expect(canvas(page)).toHaveAttribute('data-renderer',/^(WebGPU|WebGL2)$/);
       await page.mouse.move(9,117);await shortPause(page,260);
       for(const k of ['role','gold','risk','fuel','crests']){
         const stat=page.locator('[data-stat="'+k+'"]');
         await stat.hover();
         await expect(page.getByRole('tooltip')).toBeVisible();
         if(k==='risk')await shot(page,'03-a-risk');
       }
       await press(page,'拍桌');
     }
     await play(page,sand);
     if(!sand){
       if(await button(page,'刻入桌史').isVisible()){
         await page.getByLabel('桌沿留言').fill('烛下无谎言');
         await press(page,'刻入桌史');await expect(button(page,'刻入桌史')).toHaveCount(0);
       }
       await press(page,'再开一局');
       await expect(button(page,'开始对局')).toBeVisible();
       await press(page,'沉沙棋局');await press(page,'开始对局');await painted(page);
       await expect(game(page)).toHaveAttribute('data-radius','3');
     }
     console.info('验收画面',captureRoot);
   }finally{audit.verify();}
 });
}
