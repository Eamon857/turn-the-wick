import {test,expect,type Page} from '@playwright/test';
import {Witness,button,press,painted,shot} from './table.ts';

type Report={contexts:number;playing:number;starts:{length:number;loop:boolean;offset:number;duration:number}[]};
async function listen(page:Page){
  const audit=new Witness();
  await audit.watch(page);
  const songs:string[]=[];
  page.on('request',req=>{const path=new URL(req.url()).pathname;if(path.startsWith('/sound/'))songs.push(path);});
  await page.addInitScript(()=>{
    const report:Report={contexts:0,playing:0,starts:[]};
    Object.assign(window,{musicReport:report});
    const Context=window.AudioContext;
    window.AudioContext=class extends Context{
      constructor(){super();report.contexts++;}
      override createBufferSource(){
        const source=super.createBufferSource();
        const start=source.start.bind(source);
        source.start=(when,offset=0,duration)=>{
          const length=source.buffer?.duration??0;
          if(length>6){
            report.playing++;
            report.starts.push({length,loop:source.loop,offset,duration:duration??0});
            source.addEventListener('ended',()=>{report.playing--;},{once:true});
          }
          start(when,offset,duration);
        };
        return source;
      }
    };
  });
  const report=()=>page.evaluate(()=>(window as typeof window & {musicReport:Report}).musicReport);
  const playing=async(title:string)=>{
    const state=page.locator('.score');
    await expect(state).toHaveAttribute('data-track',title);
    await expect(state).toHaveAttribute('data-loading','false');
    await expect.poll(async()=>(await report()).playing).toBe(title==='off'?0:1);
  };
  return {audit,report,songs,playing};
}

test('配乐 · 首页不预取，原声双轨独立调节，停止后刷新只保留音量',async({page})=>{
  const {audit,report,songs,playing}=await listen(page);
  try{
    await page.goto('/?listen=1');
    await expect(button(page,'随局配乐')).toBeVisible();
    await shot(page,'28-music');
    expect(songs).toEqual([]);
    expect(await report()).toEqual({contexts:0,playing:0,starts:[]});
    await press(page,'试听半盏月');
    await playing('halfmoon');
    await expect(button(page,'打开音效')).toBeVisible();
    await press(page,'各怀鬼胎从0:28开始');
    await playing('intrigue');
    expect(songs).toEqual(['/sound/halfmoon.mp3','/sound/intrigue.mp3']);
    const {starts}=await report();
    expect(starts).toHaveLength(2);
    expect(starts[0]!.length).toBeCloseTo(105,0);
    expect(starts[1]!.length).toBeCloseTo(54,0);
    expect(starts.map(s=>[s.loop,s.offset])).toEqual([[false,0],[false,28]]);
    await page.getByLabel('配乐音量').fill('23');
    await expect(page.locator('.music-bill')).toContainText('23%');
    await press(page,'半盏月从1:06开始');
    await playing('halfmoon');
    expect(songs).toHaveLength(2);
    await press(page,'打开音效');
    await press(page,'配乐');
    await press(page,'配乐音效全关');
    await playing('off');
    await expect(button(page,'打开音效')).toBeVisible();
    await page.reload();
    await expect(button(page,'随局配乐')).toBeVisible();
    await expect(page.getByLabel('配乐音量')).toHaveValue('23');
    expect((await report()).contexts).toBe(0);
    expect(songs).toHaveLength(2);
  }finally{audit.verify();}
});

test('配乐 · 建房和凭码入席首次点击开乐，单关配乐保留音效',async({page,browser})=>{
  const host=await listen(page);
  const guestPage=await browser.newPage();
  const guest=await listen(guestPage);
  try{
    await page.goto('/#lite');
    await press(page,'创建房间');
    await host.playing('halfmoon');
    const code=await page.getByTestId('room-code').innerText();
    await guestPage.goto('/?room='+code+'#lite');
    await guestPage.getByLabel('署名').fill('雨落');
    expect(guest.songs).toEqual([]);
    await press(guestPage,'凭码入席');
    await guest.playing('halfmoon');
    expect(guest.songs).toEqual(['/sound/halfmoon.mp3']);
    await press(guestPage,'配乐');await press(guestPage,'关闭随局配乐');
    await guest.playing('off');
    await expect(button(guestPage,'关闭音效')).toBeVisible();
    await press(guestPage,'离开牌桌');
    await guestPage.reload();
    await press(guestPage,'新手教程');
    await expect(guestPage.locator('.paper-table')).toBeVisible();
    await expect(guestPage.locator('.score')).toHaveAttribute('data-auto','false');
    await expect(button(guestPage,'关闭音效')).toBeVisible();
    expect(guest.songs).toEqual(['/sound/halfmoon.mp3']);
  }finally{await guestPage.close();host.audit.verify();guest.audit.verify();}
});

test('配乐 · 脚本点击不能默认解锁，真实点击进教程后直接选首轮乐句',async({page})=>{
  const {audit,report,songs,playing}=await listen(page);
  try{
    await page.goto('/#lite');
    await button(page,'创建房间').evaluate(el=>(el as HTMLButtonElement).click());
    await expect(button(page,'离开牌桌')).toBeVisible();
    expect((await report()).contexts).toBe(0);
    await press(page,'离开牌桌');await press(page,'新手教程');
    await playing('intrigue');
    expect(songs).toEqual(['/sound/intrigue.mp3']);
    expect((await report()).starts[0]!.offset).toBeCloseTo(.58);
    await press(page,'退出教程');
    await playing('off');
  }finally{audit.verify();}
});

test('配乐 · 随局换曲，页面隐藏即停止，回来后不偷播',async({page})=>{
  const {audit,report,playing}=await listen(page);
  try{
    await page.goto('/?listen=1&verify=1');
    await press(page,'随局配乐');
    await playing('halfmoon');
    await press(page,'收起配乐');
    await press(page,'单人开局');
    await painted(page);
    await playing('intrigue');
    const last=(await report()).starts.at(-1)!;
    expect(last.offset).toBeCloseTo(.58);
    expect(last.duration).toBeCloseTo(12.52);
    await page.evaluate(()=>{
      Object.defineProperty(document,'hidden',{configurable:true,value:true});
      document.dispatchEvent(new Event('visibilitychange'));
      Reflect.deleteProperty(document,'hidden');
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await playing('off');
    await expect(page.locator('.score')).toHaveAttribute('data-auto','false');
    await press(page,'配乐');await press(page,'试听各怀鬼胎');
    await playing('intrigue');
    await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
    await playing('off');
    expect((await report()).starts).toHaveLength(3);
  }finally{audit.verify();}
});

test('配乐 · 手机慢网取消试听后不得发声',async({page})=>{
  const {audit,report,songs,playing}=await listen(page);
  let release=()=>{};
  const held=new Promise<void>(resolve=>{release=resolve;});
  try{
    await page.setViewportSize({width:360,height:740});
    await page.route('**/sound/*',async route=>{
      await held;await route.continue();
    });
    await page.goto('/?listen=1');
    await shot(page,'29-mobile-music');
    await press(page,'试听半盏月');
    await expect.poll(()=>songs.length).toBe(1);
    await expect(page.locator('.score')).toHaveAttribute('data-loading','true');
    await press(page,'停止试听半盏月');
    release();await playing('off');await page.waitForTimeout(550);
    expect((await report()).starts).toEqual([]);
    await expect(page.locator('.music-bill')).not.toContainText('未能播放');
  }finally{release();audit.verify();}
});
