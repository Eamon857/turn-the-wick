import {expect,test,type Page} from '@playwright/test';
import {addBots,aim,button,desk,game,hits,openRoom,painted,phase,press,shot,shortPause,Witness} from './table.ts';

async function touch(p:Page,hit:string){
 await p.touchscreen.tap(...await aim(p,hit));
}

async function distance(p:Page){
 const cells=Object.entries(await hits(p)).filter(([id])=>id.startsWith('tile-')).map(([,xy])=>xy);
 expect(cells.length).toBeGreaterThan(4);
 const distances:number[]=[];
 const {width,height}=p.viewportSize()!;
 for(const [i,[x,y]] of cells.entries()){
   expect(x).toBeGreaterThan(12);expect(x).toBeLessThan(width-12);
   expect(y).toBeGreaterThan(35);expect(y).toBeLessThan(height-38);
   for(const [xx,yy] of cells.slice(i+1))distances.push(Math.hypot(x-xx,y-yy));
 }
 const min=Math.min(...distances);
 console.info(width+'×'+height,'有效目标最小中心距',min.toFixed(1),'px');
 expect(min).toBeGreaterThan(29);
}

test('六人触屏沙盘 · 连续演出保留选牌，放大后可改选，落子必须确认',async({browser})=>{
 const p=await browser.newPage({viewport:{width:320,height:568},hasTouch:true,isMobile:true,deviceScaleFactor:2});
 const audit=new Witness();await audit.watch(p);
 try{
   await openRoom(p,'沉沙棋局','&renderer=webgl');
   await addBots(p,5);await press(p,'开始对局');await painted(p);
   await touch(p,'lamp');await expect(game(p)).toHaveAttribute('data-lamp','BLUE');
   await button(p,'确认分堆').tap();
   for(let i=0;i<95;i++){
     const t=await desk(p);
     if(t.phase==='BUILD')break;
     if(t.playing==='false'&&t.active==='true'&&t.phase!=='SPLIT'){
       if(t.phase==='CONFLICT')await p.locator('.fast-actions button').filter({hasText:/给/}).first().tap();
       else if(t.phase==='REMAINDER')await touch(p,'pile-0');
     }
     await shortPause(p,170);
   }
   await phase(p,'BUILD');await touch(p,'hand-0');
   await expect(p.locator('.examine .forecast')).toHaveCount(3);
   const preview=p.locator('.fast-actions[data-selected=true]');
   await expect(preview.locator('button')).toHaveCount(3);
   const stability=await p.evaluate(async()=>{
     const start=performance.now();let played=0,hidden=0;
     const card=document.querySelector('.examine'),actions=document.querySelector('.fast-actions');
     while(performance.now()-start<4000){
       await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
       if(document.querySelector('.game')?.getAttribute('data-playing')==='true')played++;
       if(!card?.isConnected||!actions?.isConnected||!actions.getClientRects().length||!card.getClientRects().length)hidden++;
     }
     return {played,hidden};
   });
   console.info('选牌后的演出和界面消失帧数',stability);
   expect(stability.hidden).toBe(0);
   const panel=(await p.locator('.examine').boundingBox())!;
   const places=await hits(p);
   for(const id of [2,3,4,5,6]){
     expect(panel.y+panel.height).toBeLessThan(places['mask-'+id]![1]-12);
   }
   await shot(p,'35-small-card');
   for(const [width,height] of [[568,320],[667,375],[740,360],[844,390]] as const){
     await p.setViewportSize({width,height});await shortPause(p,620);
     const card=p.locator('.examine[data-choices=true]');
     await expect(card).toBeInViewport({ratio:1});
     const bounds=(await card.boundingBox())!;
     const seal=(await p.locator('.player-seal').boundingBox())!;
     const spots=await p.locator('.world canvas').evaluate(el=>JSON.parse((el as HTMLCanvasElement).dataset.hits!) as Record<string,number[]>);
     const tray=spots.tray!;
     for(const seat of [2,3,4,5,6]){
       const [left,,right]=spots['bounds-mask-'+seat]!;
       expect(left).toBeGreaterThan(bounds.x+bounds.width);
       expect(right).toBeLessThan(width);
     }
     expect(bounds.y+bounds.height).toBeLessThan(seal.y);
     expect(bounds.x+bounds.width).toBeLessThan(tray[0]!-16);
     await expect(card.locator('.forecast bdi')).toHaveCount(3);
     expect(await card.locator('.forecast bdi i').evaluateAll(nodes=>nodes.length>0&&nodes.every(node=>node.getClientRects().length===1))).toBe(true);
     for(const value of await card.locator('.forecast bdi').all())await expect(value).toBeInViewport({ratio:1});
     if(width===568)await shot(p,'46-small-wide-card');
   }
   await p.setViewportSize({width:320,height:568});
   await expect(preview).toBeInViewport();
   await preview.getByRole('button',{name:'装技能'}).tap();
   await phase(p,'OPEN');await touch(p,'chest');
   for(let i=0;i<80;i++){
      const t=await desk(p);if(t.phase==='BOARD')break;
      if(t.phase==='REACT'&&t.active==='true'&&t.playing==='false'&&await button(p,'跳过反制').isVisible())await button(p,'跳过反制').tap();
      await shortPause(p,160);
   }
   await phase(p,'BOARD');await shortPause(p,940);await touch(p,'die');
   await expect(game(p)).toHaveAttribute('data-choices','PLACE_WORKER');
   await shortPause(p,530);await touch(p,'work-GEAR');
   await expect(game(p)).toHaveAttribute('data-moving','true');
   await shortPause(p,1190);
   const commit=button(p,'确认落子');await expect(commit).toBeDisabled();
   const cells=Object.keys(await hits(p)).filter(k=>k.startsWith('tile-'));
   await distance(p);await touch(p,cells[0]!);await expect(commit).toBeEnabled();
   const turn=await game(p).getAttribute('data-turn');
   await touch(p,cells[2]!);await shortPause(p,290);await shot(p,'36-sand-touch');
   for(const [width,height] of [[375,667],[390,844],[844,390],[568,320],[320,568]] as const){
      await p.setViewportSize({width,height});await shortPause(p,1050);
      await distance(p);
      await expect(commit).toBeInViewport({ratio:1});
      if(width===844)await shot(p,'37-sand-wide');
   }
   await expect(game(p)).toHaveAttribute('data-turn',turn!);
   await press(p,'操作');await press(p,'切换轻量牌桌');
   const alternate=p.locator('.paper-field button:enabled');
   for(const [width,height] of [[320,568],[568,320],[320,568]] as const){
     await p.setViewportSize({width,height});
     await expect(commit).toBeInViewport({ratio:1});
     await expect(p.locator('.paper-field')).toBeInViewport({ratio:1});
     await expect(p.locator('.paper-move>button')).toBeInViewport({ratio:1});
     await shot(p,width===320?'44-lite-move':'45-lite-wide');
   }
   await expect(p.locator('.paper-field [aria-pressed=true]')).toHaveCount(1);
   await alternate.first().tap();
   await expect(alternate.first()).toHaveAttribute('aria-pressed','true');
   await expect(game(p)).toHaveAttribute('data-turn',turn!);
   await press(p,'立体桌');await painted(p);await shortPause(p,680);
   await expect(commit).toBeEnabled();
   await button(p,'隐身移动').tap();await touch(p,cells[1]!);
   await expect(button(p,'取消隐身')).toHaveAttribute('aria-pressed','true');
   await expect(game(p)).toHaveAttribute('data-choices','MOVE');
   await commit.tap();await expect(game(p)).not.toHaveAttribute('data-choices','MOVE');
   await expect(game(p)).toHaveAttribute('data-round','2');
   await phase(p,'CLAIM');
 }finally{await p.close();audit.verify();}
});
