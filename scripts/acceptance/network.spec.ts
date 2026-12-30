import {observeMedia,expectMedia,inspectMedia} from './audio.ts';
import {test,expect,type Page} from '@playwright/test';
import timing from '../../specs/tech-art/juice_timings.json' with {type:'json'};
import {Witness,press,button,desk,drag,shortPause,shot,sit,openRoom,painted,phase,game,aim,tap,addBots,canvas} from './table.ts';

test('三端同桌 · 触屏入席、刷新续局、同堆贿赂、掌灯人裁决',async({page,browser})=>{
 const audit=new Witness();
 const mobile=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const guest=await browser.newPage({viewport:{width:1048,height:708}});
 await Promise.all([page,mobile,guest].map(p=>audit.watch(p)));
 try{
    const room=await openRoom(page);
    await press(page,'扫码');
    const address=await page.getByLabel('邀请链接').inputValue();
    expect(new URL(address).search).toBe('?room='+room);
    await expect(page.getByRole('img',{name:'扫码入席'})).toBeVisible();
    await shot(page,'15-invite');
    await press(page,'收起');
    await sit(mobile,room,'听雨');
    await sit(guest,room,'冬青');
    await press(page,'开始对局');
    await Promise.all([page,mobile,guest].map(p=>painted(p)));
    await tap(page,'lamp',650);
    await expect(game(mobile)).toHaveAttribute('data-lamp','BLUE');
    await press(mobile,'操作');
    await expect(mobile.locator('.key-tray')).not.toContainText('有暗蚀');
    await expect(mobile.locator('.key-tray')).not.toContainText('无暗蚀');
    await press(mobile,'收起操作');
    const last=await desk(mobile);
    await mobile.reload();
    await painted(mobile);
    expect(await desk(mobile)).toMatchObject({round:last.round,turn:last.turn,lamp:'BLUE',hand:last.hand});
    await expect(mobile.locator('.player-seal')).toContainText('第2席');
    await tap(page,'cut');
    await Promise.all([mobile,guest].map(p=>phase(p,'CLAIM')));
    await shortPause(mobile,350);
    await shot(mobile,'16-phone');
    await mobile.touchscreen.tap(...await aim(mobile,'pile-0'));
    await tap(guest,'pile-0');
    await phase(mobile,'CONFLICT');
    await expect(game(mobile)).toHaveAttribute('data-choices',/BRIBE/);
    const [x,y]=await aim(guest,'chip');
    await drag(guest,'chip',[x,y-44]);
    await expect(game(guest)).toHaveAttribute('data-offer','2');
    await shot(guest,'17-offer');
    await tap(guest,'lock');
    await press(mobile,'确认报价');
    await expect(game(page)).toHaveAttribute('data-choices',/AWARD_PILE/);
    await tap(page,'award-3');
    await phase(page,'REMAINDER');
    await tap(page,'pile-0');
    await phase(mobile,'BUILD');
    await expect(game(guest)).toHaveAttribute('data-hand',/^[4-9]$/);
    await expect(mobile.locator('.player-seal')).toContainText('蚀');
    await mobile.touchscreen.tap(...await aim(mobile,'hand-0'));
    await expect(mobile.locator('.fast-actions')).toContainText('装技能');
    const actions=mobile.locator('.fast-actions');
    await expect(actions.locator('button')).toHaveCount(3);
    await expect(mobile.locator('.forecast')).toHaveCount(3);
    for(const [width,height] of [[320,568],[360,740],[375,667],[390,844],[430,932],[768,1024]] as const){
      await mobile.setViewportSize({width,height});
      await expect.poll(async()=>actions.evaluate(el=>el.scrollWidth<=el.clientWidth&&
        Array.from(el.querySelectorAll('button')).every(b=>b.getBoundingClientRect().left>=0&&b.getBoundingClientRect().right<=innerWidth&&b.scrollWidth<=b.clientWidth&&
        b.getBoundingClientRect().top>0&&b.getBoundingClientRect().bottom<=innerHeight&&b.getBoundingClientRect().height>=34))).toBe(true);
    }
    await mobile.setViewportSize({width:390,height:844});await shortPause(mobile,650);
    await shot(mobile,'18-phone-card');
    await mobile.touchscreen.tap(...await aim(mobile,'slot-1'));
    await expect(game(mobile)).toHaveAttribute('data-relics','1');
 }finally{await mobile.close();await guest.close();audit.verify();}
});

test('双端 WebRTC · 模拟音轨、静麦与重新加入',async({page,browser,browserName})=>{
 const other=await browser.newPage();
 const audit=new Witness();await audit.watch(page);await audit.watch(other);
 try{
   const code=await openRoom(page);
   await sit(other,code,'霜夜');
   for(const peer of [page,other])await observeMedia(peer,browserName==='webkit');
   for(const p of [other,page]){
     await press(p,'语音设置');
     await press(p,'试听方位');
     await expect(p.locator('.call')).toHaveAttribute('data-speech','off');
     await press(p,'打开麦克风');
     await expect(p.locator('.call')).toHaveAttribute('data-speech',process.env.QA_LIVEKIT_BIN?'livekit':'mesh');
   }
   const link=async(value:string)=>{for(const p of [page,other])await expect(p.locator('.call')).toHaveAttribute('data-remote',value);};
   await link('1');await Promise.all([page,other].map(expectMedia));
   await press(page,'暂时静麦');await press(page,'恢复发言');
   await press(other,'退出语音');await link('0');
   await press(other,'打开麦克风');await link('1');await Promise.all([page,other].map(expectMedia));
   await press(other,'退出语音');await press(page,'退出语音');
   await link('0');
 }catch(error){
   await Promise.allSettled([page,other].map(inspectMedia));
   throw error;
 }finally{await other.close();audit.verify();}
});

if(process.env.QA_LIVEKIT_BIN){
 const attempts=(page:Page)=>page.evaluate(()=>(window as typeof window & {
    voiceAttempts:()=>{connections:number;captures:number}
 }).voiceAttempts());
 test('LiveKit · 首次媒体通路中断后沿用麦克风恢复双向音频',async({page,browser})=>{
  const other=await browser.newPage();
  const audit=new Witness();await audit.watch(page);await audit.watch(other);
  try{
    const code=await openRoom(page,'十三堂规');
    await sit(other,code,'静云');
    for(const peer of [page,other]){
      await observeMedia(peer,true,peer===page);
      await press(peer,'语音设置');await press(peer,'打开麦克风');
      await expect(peer.locator('.call')).toHaveAttribute('data-speech','livekit');
    }
    await Promise.all([page,other].map(expectMedia));
    const recovered=await attempts(page),normal=await attempts(other);
    expect(recovered.captures).toBe(1);
    expect(recovered.connections).toBeGreaterThan(normal.connections);
    for(const peer of [page,other])await press(peer,'退出语音');
  }catch(error){
    await Promise.allSettled([page,other].map(inspectMedia));
    throw error;
  }finally{await other.close();audit.verify();}
 });
 test('LiveKit · 主动取消接入后不再重拨',async({page})=>{
  const audit=new Witness();await audit.watch(page);
  try{
    await openRoom(page,'十三堂规');await observeMedia(page,true,true);
    await press(page,'语音设置');await press(page,'打开麦克风');
    await expect.poll(async()=>(await attempts(page)).connections).toBeGreaterThan(0);
    await press(page,'取消接入');
    const stopped=await attempts(page);
    await shortPause(page,timing.audio.firstVoiceIceMs+350);
    expect(await attempts(page)).toEqual(stopped);
    await expect(page.locator('.call')).toHaveAttribute('data-speech','off');
  }finally{audit.verify();}
 });
}

test('十三堂规 · 上限三张法则、五名AI、竖屏桌面边界',async({page})=>{
 const audit=new Witness();await audit.watch(page);
 await page.setViewportSize({width:390,height:844});
 try{
   await openRoom(page,'十三堂规');
   const laws=page.locator('.law-list button');
   await expect(laws).toHaveCount(14);
   await page.locator('.tempo button').nth(2).click();await expect(page.locator('.tempo [aria-pressed=true]')).toContainText('15 秒');
   await page.locator('.tempo button').nth(1).click();await expect(page.locator('.tempo [aria-pressed=true]')).toContainText('30 秒');
   await page.locator('.tempo button').first().click();await expect(page.locator('.tempo [aria-pressed=true]')).toContainText('不限时');
   for(const name of ['老手满配（密约·跟风·烛誓）','内鬼暗战（内鬼·消标·复眼）']){
    await press(page,name);
    await expect(button(page,name)).toHaveAttribute('aria-pressed','true');
    await expect(page.locator('.law-list [aria-pressed=true]')).toHaveCount(3);
   }
   await press(page,'十三堂规');
   await expect(page.locator('.law-list [aria-pressed=true]')).toHaveCount(0);
   for(let i=0;i<3;i++){
     await laws.nth(i).click();
     await expect(laws.nth(i)).toHaveAttribute('aria-pressed','true');
   }
   await expect(laws.nth(3)).toBeDisabled();
   await addBots(page,5);
   await expect(button(page,'＋ 添加 AI')).toBeDisabled();
   await shot(page,'19-council');
   await press(page,'开始对局');await painted(page);
   await shot(page,'20-six-seats');
   await expect(button(page,'确认分堆')).toBeVisible();
   for(const k of ['lamp','chest','tray','lever','slot-2','pile-0','pile-5','hand-1','mask-2','mask-6','name-2']){
     const [x,y]=await aim(page,k);
     expect(x,k).toBeGreaterThan(4);expect(x,k).toBeLessThan(386);
     expect(y,k).toBeGreaterThan(64);expect(y,k).toBeLessThan(686);
   }
   for(const s of [2,3,4,5,6]){
     const [x]=await aim(page,'mask-'+s);
     expect(x).toBeGreaterThan(24);expect(x).toBeLessThan(366);
   }
   for(const [width,height] of [[320,568],[375,667],[430,932],[568,320],[1360,796],[390,844]] as const){
      await page.setViewportSize({width,height});
      await shortPause(page,1150);
      const regions=await canvas(page).evaluate(el=>{
        const spots=JSON.parse(el.dataset.hits!) as Record<string,number[]>;
        return Object.entries(spots).filter(([id])=>id.startsWith('bounds-mask-')).map(([,r])=>r);
      });
      expect(regions).toHaveLength(5);
      for(const [x,y,right,bottom] of regions){
        expect(x).toBeGreaterThan(0);expect(right).toBeLessThan(width);
        expect(y).toBeGreaterThan(0);expect(bottom).toBeLessThan(height);
      }
      if(width===568){
        const cue=await page.locator('.table-cue').boundingBox();
        await expect(page.locator('.table-cue')).toContainText('确认分堆');
        const bottoms=await canvas(page).evaluate(el=>{
          const spots=JSON.parse(el.dataset.hits!) as Record<string,number[]>;
          return Object.entries(spots).filter(([key])=>key.startsWith('bounds-hand-')).map(([,r])=>r[3]);
        });
        expect(bottoms.length).toBeGreaterThanOrEqual(2);
        for(const y of bottoms)expect(y).toBeLessThan(cue!.y);
        await shot(page,'43-six-wide');
      }
      if(width===320){
        await shot(page,'38-six-compact');
        for(const lens of ['近看','手牌','对席','全桌']){
          await press(page,'切换镜头');
          await expect(button(page,'切换镜头')).toHaveText(lens);
          await shortPause(page,940);
          const cueTop=(await page.locator('.table-cue').boundingBox())!.y;
          const lowest=await canvas(page).evaluate(el=>{
            const spots=JSON.parse(el.dataset.hits!) as Record<string,number[]>;
            return Math.max(...Object.entries(spots).filter(([key])=>key.startsWith('bounds-hand-')).map(([,r])=>r[3]!));
          });
          expect(lowest,lens+'镜头应保留手牌下缘').toBeLessThan(cueTop);
        }
      }
      if(width===1360){
        await shot(page,'39-six-amber');
        await tap(page,'lamp',1750);
        await expect(game(page)).toHaveAttribute('data-lamp','BLUE');
        await page.mouse.move(4,112);await shot(page,'40-six-blue');
      }
   }
   await press(page,'切换画质');await press(page,'切换画质');
   await expect(page.locator('.world')).toHaveAttribute('data-quality','standard');
   await press(page,'切换镜头');await shortPause(page,660);
   await press(page,'桌规');await expect(page.getByLabel('规则速查')).toBeVisible();
   await press(page,'收起桌规');
 }finally{audit.verify();}
});
test('单人开局与直达链接 · 自动补齐AI、取消退桌和转入沙盘',async({page})=>{
 const audit=new Witness();await audit.watch(page);
 try{
   await page.goto('/?verify=1');
   await expect(page).toHaveTitle('拨灯见鬼 · TURN THE WICK');
   await expect(page.getByRole('heading',{name:'拨灯见鬼'})).toBeVisible();
   await press(page,'单人开局');await painted(page);
   await expect(page).toHaveURL(/room=[A-Z2-9]{6}/);
   await expect(game(page)).toHaveAttribute('data-practice','false');
   await phase(page,'SPLIT');
   await press(page,'操作');
   for(const name of ['铜雀','寒鸦','守夜客'])await expect(page.locator('.key-tray')).toContainText(name);
   await press(page,'离开本局');await press(page,'继续玩');await press(page,'收起操作');
   await tap(page,'lamp');await expect(game(page)).toHaveAttribute('data-lamp','BLUE');
   await press(page,'操作');await press(page,'离开本局');await press(page,'确认离开');
   await expect(button(page,'单人开局')).toBeVisible();
   await page.goto('/?verify=1&solo=sand');await painted(page);
   await expect(game(page)).toHaveAttribute('data-radius','3');
   await expect(page).not.toHaveURL(/solo=/);
   const room=page.url();
   await page.reload();await painted(page);
   expect(page.url()).toBe(room);
   await expect(game(page)).toHaveAttribute('data-radius','3');
 }finally{audit.verify();}
});
