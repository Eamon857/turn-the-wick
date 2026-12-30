import {expect,test,type Page} from '@playwright/test';
import {aim,button,canvas,game,painted,phase,press,shot,Witness} from './table.ts';

const light=(page:Page)=>page.locator('article.paper-table');

test('弱网玩家可跳过 3D 下载并与立体桌同桌，切换视图时保留牌局',async({page,browser})=>{
 const audit=new Witness();
 const hand=await browser.newPage({viewport:{width:375,height:810},isMobile:true,hasTouch:true});
 await Promise.all([page,hand].map(p=>audit.watch(p)));
 const heavy:string[]=[];
 hand.on('request',r=>{const name=new URL(r.url()).pathname;if(/\/models\/|\/codecs\/|\/(?:stage|physics|treasures|print)-.+js|\/sound\/|\/fonts\/(book|seal|latin)\.woff2|\/art\/vigil\.webp/.test(name))heavy.push(name);});
 try{
   await hand.addInitScript(()=>localStorage.setItem('lantern.music','off'));
   await hand.goto('/?verify=1#lite');await expect(button(hand,'轻量牌桌')).toHaveAttribute('aria-pressed','true');
   await press(hand,'创建房间');
   const room=await hand.getByTestId('room-code').innerText();
   await page.goto('/?verify=1&enter=1&room='+room);
   await expect(page.getByLabel('六位桌号')).toHaveValue(room);
   await expect(hand.locator('.chairs .occupied')).toHaveCount(1);
   await press(page,'凭码入席');
   await press(page,'准备入席');await press(hand,'＋ 添加 AI');
   await press(hand,'开始对局');
   await expect(light(hand)).toBeVisible();await painted(page);
   await press(hand,'点亮蓝灯');
   await expect(game(page)).toHaveAttribute('data-lamp','BLUE');
   await expect(hand.locator('[data-ink=HINT]').first()).toBeVisible();
   await shot(hand,'31-lite');
   const row=hand.locator('.paper-piles>div').nth(1);
   await row.locator('[data-ink]').last().click();
   await press(hand,'移到叁');
   await expect(row.locator('[data-ink]')).toHaveCount(2);
   expect(heavy).toEqual([]);
   await press(hand,'立体桌');await painted(hand);
   await expect(game(hand)).toHaveAttribute('data-lamp','BLUE');
   await aim(hand,'lot-2-2');
   await press(hand,'操作');await press(hand,'切换轻量牌桌');
   await expect(light(hand)).toBeVisible();
   await expect(row.locator('[data-ink]')).toHaveCount(2);
   await press(hand,'确认分堆');
   await phase(page,'CLAIM');
   await expect(hand.locator('[data-ink=HINT]')).toHaveCount(0);
 }finally{await hand.close();audit.verify();}
});

test('手机限制站点存储时仍可从邀请到主页并进入轻量教程',async({page})=>{
  const audit=new Witness();await audit.watch(page);
  await page.addInitScript(()=>{
    for(const scope of ['sessionStorage','localStorage']){
      Object.defineProperty(window,scope,{configurable:true,get(){throw new DOMException('限制存储','SecurityError');}});
    }
  });
  try{
    await page.setViewportSize({width:360,height:740});
    await page.goto('/?party=1#lite');
    await expect(button(page,'进入好友桌')).toBeVisible();
    await shot(page,'33-lite-home');
    await press(page,'新手教程');
    await expect(light(page)).toBeVisible();
    for(const [width,height] of [[568,320],[320,568]] as const){
      await page.setViewportSize({width,height});
      await expect(page.locator('.paper-lesson')).toBeInViewport({ratio:1});
      await expect(button(page,'点亮蓝灯')).toBeInViewport({ratio:1});
      expect(await light(page).evaluate(n=>n.scrollTop)).toBe(0);
    }
    await shot(page,'49-lite-first-light');
    await press(page,'点亮蓝灯');
    await expect(page.locator('[data-ink=HINT]').first()).toBeVisible();
    await press(page,'退出教程');
    await press(page,'进入好友桌');
    await expect(page.locator('.chairs .occupied')).toHaveCount(1);
    await press(page,'离开牌桌');
    await expect(button(page,'进入好友桌')).toBeVisible();
  }finally{audit.verify();}
});

test('无加速设备 · 主动回落到轻量新手桌，点牌、移牌、查看牌文均可用',async({page})=>{
 const audit=new Witness();await audit.watch(page);
 await page.addInitScript(()=>{
   Object.defineProperty(navigator,'gpu',{value:undefined});
   const get=HTMLCanvasElement.prototype.getContext;
   Object.defineProperty(HTMLCanvasElement.prototype,'getContext',{value:function(this:HTMLCanvasElement,kind:string,...args:unknown[]){
     return kind==='2d'?Reflect.apply(get,this,[kind,...args]):null;
   }});
 });
 try{
  await page.goto('/?practice=1');
  await expect(light(page)).toBeVisible();await expect(canvas(page)).toHaveCount(0);
  await press(page,'点亮蓝灯');
  await page.locator('[data-ink=HINT]').first().click();
  await press(page,'移到叁');await press(page,'确认分堆');
  await page.locator('.paper-actions').getByRole('button',{name:/^给.+ · 我收2金$/}).click();
  await press(page,'拿第 1 堆');
  await phase(page,'BUILD');
  await page.locator('.paper-hand button').first().click();
  await expect(page.locator('.paper-inspect')).toContainText('装技能');
  await press(page,'卖掉');await phase(page,'OPEN');
  await press(page,'打开暗箱');
  await press(page,'反制 · 蒙尘星图');
  await press(page,'抢第 1 堆');await press(page,'推 1 金币');await press(page,'确认报价');
  await phase(page,'BUILD');
  await page.locator('.paper-hand button').first().click();await press(page,'装技能 · 槽1');
  // 其他玩家拉杆时，自己的撤离权仍有效。第一帧就检查，避免等动画播完掩盖误锁。
  const duringRetire=await page.waitForFunction(()=>{
    const lever=document.querySelector<HTMLButtonElement>('main[data-phase="RETIRE"][data-beat="RETIRE"] .paper-actions button');
    return lever?{enabled:!lever.disabled,label:lever.textContent}:null;
  });
  expect(await duringRetire.jsonValue()).toEqual({enabled:true,label:'拉杆撤离'});
  await press(page,'拉杆撤离');await phase(page,'FINALE');
  await expect(page.locator('.lesson-recap')).toHaveAttribute('data-step','9');
  await press(page,'返回首页');await expect(button(page,'新手教程')).toBeVisible();
 }finally{audit.verify();}
});
