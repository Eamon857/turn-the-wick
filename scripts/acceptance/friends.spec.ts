import {expect,test,type Page} from '@playwright/test';
import {Witness,button,press,shot,painted,game,tap} from './table.ts';

const gather='/?party=1&verify=1';
const code=(p:Page)=>p.getByTestId('room-code');
const chairs=(p:Page)=>p.locator('.chairs .occupied');
async function arrive(p:Page){
  await p.goto(gather);
  await expect(p.getByRole('heading',{name:'拨灯见鬼'})).toBeVisible();
  await press(p,'进入好友桌');
}
async function leave(p:Page){
  await press(p,'离开牌桌');await expect(button(p,'进入好友桌')).toBeVisible();
}

test('首次打开好友邀请先到主页，可读规则和改名，不订座。过期重连不会替人开新房',async({page})=>{
 const audit=new Witness();await audit.watch(page);
 let seats=0,sockets=0;
 page.on('request',r=>{if(/\/(gather|matchmake)\b/.test(new URL(r.url()).pathname))seats++;});
 page.on('websocket',()=>sockets++);
 try{
   await page.setViewportSize({width:390,height:844});
   await page.goto(gather);
   await expect(button(page,'进入好友桌')).toBeVisible();
   await expect(button(page,'新手教程')).toBeVisible();
   await page.getByLabel('署名').fill('微雨');
   await shot(page,'32-invite-home');
   await press(page,'桌规');await press(page,'收起桌规');
   await press(page,'凭码入席');await expect(page.getByLabel('六位桌号')).toBeVisible();
   await press(page,'返回主页');
   await page.evaluate(()=>sessionStorage.setItem('codex.rejoin',JSON.stringify({together:true})));
   await page.reload();await expect(page.getByRole('status')).toContainText('原席位已失效');
   await expect(code(page)).toHaveCount(0);expect(seats).toBe(0);expect(sockets).toBe(0);
   await page.getByLabel('署名').fill('微雨');
   await press(page,'沉沙棋局');await press(page,'进入好友桌');
   await expect(chairs(page)).toHaveCount(1);
   await expect(chairs(page)).toContainText('微雨');
   await expect(button(page,'沉沙棋局')).toHaveAttribute('aria-pressed','true');
   expect(seats).toBe(1);expect(sockets).toBe(1);
   await leave(page);
 }finally{audit.verify();}
});

test('好友链接 · 同时入席六个浏览器，第七人不能被静默分流，桌主离开后可继续',async({browser})=>{
  const guests=await Promise.all(Array.from({length:6},(_,i)=>browser.newPage(
    i?{viewport:{width:1120,height:745}}:{viewport:{width:375,height:812},isMobile:true,hasTouch:true}
  )));
  const audit=new Witness();
  await Promise.all(guests.map(p=>audit.watch(p)));
  try{
    await Promise.all(guests.map(p=>arrive(p)));
    await Promise.all(guests.map(p=>expect(chairs(p)).toHaveCount(6)));
    const ids=await Promise.all(guests.map(p=>code(p).innerText()));
    expect(new Set(ids).size).toBe(1);
    const host=guests[(await Promise.all(guests.map(p=>button(p,'开始对局').isVisible()))).indexOf(true)]!;
    expect(!!host).toBeTruthy();
    await shot(guests[0]!,'30-friends');
    const visitors=guests.filter(p=>p!==host);
    const guest=visitors[0]!;
    await press(guest,'改名');
    await guest.getByLabel('修改署名').fill('江雪');
    await press(guest,'确定');
    await expect(chairs(host).filter({hasText:'江雪'})).toHaveCount(1);
    await Promise.all(visitors.map(p=>press(p,'准备入席')));
    await expect(button(host,'开始对局')).toBeEnabled();
    const full=await host.request.post('/gather',{data:{name:'江上'}});
    expect(full.status()).toBe(409);expect(await full.json()).toEqual({busy:true});
    await leave(host);
    await expect(chairs(guest)).toHaveCount(5);
    await press(host,'进入好友桌');
    await expect(chairs(host)).toHaveCount(6);
    await expect(code(host)).toHaveText(ids[0]!);
    await expect(button(host,'准备入席')).toBeVisible();
    for(const p of guests)await leave(p);
  }finally{await Promise.all(guests.map(p=>p.close()));audit.verify();}
});

test('好友链接 · 防重复占座，切后台关闭后从同一链接回到原席',async({page,context,browser})=>{
  const other=await browser.newPage();
  const audit=new Witness();
  await Promise.all([page,other].map(p=>audit.watch(p)));
  await context.addInitScript(()=>{
    const Native=window.WebSocket;
    window.WebSocket=class extends Native{
      constructor(url:string|URL,protocols?:string|string[]){
        super(url,protocols);
        Object.assign(window,{dropSocket:()=>this.close()});
      }
    };
  });
  try{
    await arrive(page);await expect(button(page,'开始对局')).toBeVisible();
    const room=await code(page).innerText();
    await arrive(other);await expect(chairs(page)).toHaveCount(2);
    await press(other,'准备入席');
    const duplicate=await context.newPage();await audit.watch(duplicate);
    await arrive(duplicate);
    await expect(duplicate.getByRole('status')).toContainText('其他标签页');
    await expect(chairs(page)).toHaveCount(2);
    await duplicate.close();
    await press(page,'＋ 添加 AI');await press(page,'开始对局');
    await Promise.all([painted(page),painted(other)]);
    await tap(page,'lamp',700);
    await expect(game(other)).toHaveAttribute('data-lamp','BLUE');
    await page.evaluate(()=>{
      const w=window as typeof window&{dropSocket:()=>void};
      const before=sessionStorage.getItem('codex.rejoin');
      Object.assign(window,{ticketUpdated:()=>sessionStorage.getItem('codex.rejoin')!==before});
      w.dropSocket();
    });
    await expect.poll(()=>page.evaluate(()=>(window as typeof window&{ticketUpdated:()=>boolean}).ticketUpdated())).toBe(true);
    await expect(page.getByText('暂时断线，正在恢复席位…')).toHaveCount(0);
    await expect(page.getByText('连接波动，正在尝试回到牌桌')).toHaveCount(0,{timeout:900});
    await page.reload();
    await painted(page);
    await expect(game(page)).toHaveAttribute('data-lamp','BLUE');
    await expect(page.locator('.gamebar')).toContainText(room);
    await page.goto('about:blank');
    await page.close();
    const replacement=await context.newPage();await audit.watch(replacement);
    await replacement.goto(gather);
    await painted(replacement);
    await expect(replacement.locator('.gamebar')).toContainText(room);
    await expect(replacement.locator('.player-seal .role-line')).toContainText('你掌灯');
    await press(replacement,'操作');
    await expect(replacement.getByRole('heading',{name:/我的席位.*1 · /})).toBeVisible();
    await press(replacement,'收起操作');
    await expect(game(replacement)).toHaveAttribute('data-lamp','BLUE');
    expect(await replacement.evaluate(()=>localStorage.getItem('lantern.transfer')===null)).toBe(true);
    for(const p of [replacement,other]){
      await press(p,'操作');await press(p,'离开本局');await press(p,'确认离开');
      await expect(button(p,'单人开局')).toBeVisible();
    }
  }finally{await other.close();audit.verify();}
});
