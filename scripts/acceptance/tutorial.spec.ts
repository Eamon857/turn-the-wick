import {test,expect,type Page} from '@playwright/test';
import {Witness,press,button,canvas,game,shot,drag,tap,aim,painted,shortPause,phase} from './table.ts';

async function point(page:Page,key:string,n:number){
 const coach=page.getByLabel('新手教程');
 await expect(coach).toHaveAttribute('data-point',key,{timeout:13000});
 await expect(coach).toHaveAttribute('data-step',String(n));
 await expect(game(page)).toHaveAttribute('data-playing','false');
 await shortPause(page,375);
 const [x,y]=await aim(page,key);
 const panel=await coach.boundingBox();
 expect(panel).toBeTruthy();
 const bounds=page.viewportSize()!;
 if(bounds.height<=580&&bounds.width>bounds.height){
   expect(x,'侧边导师框不可遮住手势箭头 '+key).toBeGreaterThan(panel!.x+panel!.width+24);
   expect(panel!.y+panel!.height).toBeLessThan((await page.locator('.player-seal').boundingBox())!.y);
 }else expect(y,'提示不可遮住目标 '+key).toBeGreaterThan(panel!.y+panel!.height-1);
 expect(x).toBeGreaterThan(5);
 expect(x).toBeLessThan(page.viewportSize()!.width-5);
}
test('两轮九步 · 从拨灯到拉杆、重连、重练和转入正式房间',async({page})=>{
 const audit=new Witness();await audit.watch(page);
 try{
   await page.goto('/?verify=1');await press(page,'新手教程');
   await painted(page);await expect(page).toHaveURL(/practice=1/);
   await expect(button(page,'语音设置')).toHaveCount(0);
   const begin=Date.now();
   await point(page,'lamp',1);
   await expect(page.locator('.mentor')).toContainText('暗蚀（污点）最高的人直接出局');
   await expect(page.locator('.mentor')).toContainText('比总分');
   await shot(page,'21-coach');await tap(page,'lamp');
   await point(page,'lot-1-2',2);await shot(page,'22-learn-split');
   await drag(page,'lot-1-2','pile-2');
   await point(page,'cut',2);await tap(page,'cut');
   await point(page,'award-3',3);await tap(page,'award-3');
   await point(page,'pile-0',3);await tap(page,'pile-0');
   await point(page,'hand-0',4);await tap(page,'hand-0');
   await point(page,'tray',4);await tap(page,'tray');
   await point(page,'chest',5);await tap(page,'chest');
   await point(page,'hand-0',5);
   await page.reload();await painted(page);
   await point(page,'hand-0',5);await shortPause(page,5200);await phase(page,'REACT');
   await shot(page,'24-reaction');await tap(page,'hand-0');
   await point(page,'pile-0',6);await tap(page,'pile-0');
   await point(page,'chip',6);
   const [x,y]=await aim(page,'chip');await drag(page,'chip',[x,y-42]);
   await point(page,'lock',6);await shot(page,'23-lock-bribe');
   await tap(page,'lock');
   await point(page,'hand-0',7);await tap(page,'hand-0');
   await point(page,'slot-0',7);await tap(page,'slot-1');
   await point(page,'lever',8);
   await expect(game(page)).toHaveAttribute('data-relics','1');
   const [sx,sy]=await aim(page,'lever');await drag(page,'lever',[sx,sy+92],445);
   await phase(page,'FINALE');await expect(page.locator('.lesson-recap')).toBeVisible();
   await expect(page.locator('.memorial')).toHaveCount(0);
   await expect(game(page)).toHaveAttribute('data-round','2');
   await expect(page.locator('.lesson-recap')).toHaveAttribute('data-step','9');
   await expect(page.locator('.scores .fallen')).toContainText('寒鸦');
   await expect(page.locator('.scores .fallen')).toContainText('暗蚀最高');
   console.info('两轮九步自动操作含中途刷新、反制等待，耗时',Date.now()-begin,'ms');
   await shot(page,'25-tutorial-end');
   const screen=page.viewportSize()!;
   await page.setViewportSize({width:320,height:568});
   await expect(button(page,'再练一次')).toBeInViewport({ratio:1});
   await shot(page,'41-small-end');
   await page.setViewportSize(screen);
   await press(page,'再练一次');await painted(page);await point(page,'lamp',1);
   await press(page,'退出教程');await expect(button(page,'新手教程')).toBeVisible();
   await press(page,'创建房间');await expect(button(page,'＋ 添加 AI')).toBeVisible();
   await expect(page).toHaveURL(/room=/);
 }finally{audit.verify();}
});

test('竖屏教程 · 轻触移牌与随时退出',async({browser})=>{
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
 const audit=new Witness();await audit.watch(page);
 try{
   await page.goto('/?verify=1&renderer=webgl');await shot(page,'26-mobile-entry');await press(page,'新手教程');await painted(page);
   await expect(canvas(page)).toHaveAttribute('data-renderer','WebGL2');
   const hit=async (key:string,n:number)=>{
      await point(page,key,n);await page.touchscreen.tap(...await aim(page,key));
   };
   await page.setViewportSize({width:320,height:568});
   await shortPause(page,940);await point(page,'lamp',1);await shot(page,'42-coach-compact');
   await page.setViewportSize({width:390,height:844});await shortPause(page,800);
   await hit('lamp',1);
   await hit('lot-1-2',2);await point(page,'pile-2',2);await shot(page,'27-phone-training');
   await hit('pile-2',2);await hit('cut',2);await hit('award-3',3);
   await hit('pile-0',3);await hit('hand-0',4);await hit('tray',4);
   await point(page,'chest',5);await press(page,'退出教程');
   await expect(button(page,'新手教程')).toBeVisible();
 }finally{audit.verify();await page.close();}
});
test('小横屏教程 · 导师侧栏不挡灯与手势，触屏完成两轮',async({browser})=>{
 const page=await browser.newPage({viewport:{width:568,height:320},isMobile:true,hasTouch:true,deviceScaleFactor:2});
 const audit=new Witness();await audit.watch(page);
 const hit=async(key:string,n:number)=>{
   await point(page,key,n);
   await page.touchscreen.tap(...await aim(page,key));
 };
 try{
   await page.goto('/?verify=1&renderer=webgl');await press(page,'新手教程');
   await painted(page);
   for(const [width,height] of [[568,320],[844,390],[736,414],[568,320]] as const){
      await page.setViewportSize({width,height});await shortPause(page,650);
      await point(page,'lamp',1);
      const coach=(await page.locator('.mentor').boundingBox())!;
      const bounds=await canvas(page).evaluate(el=>{
        const hits=JSON.parse(el.dataset.hits!) as Record<string,number[]>;
        return Object.entries(hits).filter(([id])=>id.startsWith('bounds-mask-')).map(([,r])=>r);
      });
      expect(bounds.length).toBe(2);
      for(const [x,,end] of bounds){
        expect(x).toBeGreaterThan(coach.x+coach.width);expect(end).toBeLessThan(width);
      }
   }
   await shot(page,'47-wide-lamp');await hit('lamp',1);
   await hit('lot-1-2',2);await hit('pile-2',2);await hit('cut',2);
   await hit('award-3',3);await hit('pile-0',3);await hit('hand-0',4);
   await point(page,'tray',4);await shot(page,'48-wide-tray');
   await hit('tray',4);await hit('chest',5);await hit('hand-0',5);
   await hit('pile-0',6);await hit('chip',6);await hit('lock',6);
   await hit('hand-0',7);await hit('slot-0',7);
   await point(page,'lever',8);
   const [x,y]=await aim(page,'lever');
   await drag(page,'lever',[x,y+91],465);
   await phase(page,'FINALE');await expect(page.locator('.lesson-recap')).toHaveAttribute('data-step','9');
 }finally{await page.close();audit.verify();}
});
