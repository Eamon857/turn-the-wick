import {test,expect,type Page} from '@playwright/test';
import {Witness,aim,button,press,painted,tap,phase} from './table.ts';
import {observeMedia} from './audio.ts';
import timing from '../../specs/tech-art/juice_timings.json' with {type:'json'};

type Mix={
 contexts:number;voices:number;loops:number;active:number;
 songs:number;playing:number;
 wet:number;duration:number;channels:number;
 ramps:{value:number;time:number;tau:number}[];
};
const cfg=timing.audio;

// 只观测 Web Audio 实际启动的声源、卷积连接和增益包络。Witness 将最终输出接到零增益。
async function monitor(page:Page){
 const audit=new Witness();await audit.watch(page);
 await page.addInitScript(()=>{
   const report:Mix={contexts:0,voices:0,loops:0,active:0,songs:0,playing:0,wet:0,duration:0,channels:0,ramps:[]};
   Object.assign(window,{audioReport:report});
   const target=AudioParam.prototype.setTargetAtTime;
   AudioParam.prototype.setTargetAtTime=function(value,time,tau){
     report.ramps.push({value,time,tau});
     return target.call(this,value,time,tau);
   };
   const Context=window.AudioContext;
   window.AudioContext=class extends Context{
    constructor(){super();report.contexts++;}
    override createConvolver(){
      const reverb=super.createConvolver();
      const connect=reverb.connect;
      reverb.connect=function(...args:unknown[]){
        if(args[0] instanceof GainNode){
          report.wet=args[0].gain.value;
          report.duration=reverb.buffer?.duration??0;
          report.channels=reverb.buffer?.numberOfChannels??0;
        }
        return Reflect.apply(connect,reverb,args);
      } as typeof connect;
      return reverb;
    }
    override createBufferSource(){
      const source=super.createBufferSource();
      const start=source.start.bind(source);
      source.start=(...args)=>{
        start(...args);report.voices++;
        if(source.loop){
          report.loops++;report.active++;
          source.addEventListener('ended',()=>{report.active--;},{once:true});
        }else if((source.buffer?.duration??0)>6){
          report.songs++;report.playing++;
          source.addEventListener('ended',()=>{report.playing--;},{once:true});
        }
      };
      return source;
    }
   };
 });
 const report=()=>page.evaluate(()=>(window as typeof window & {audioReport:Mix}).audioReport);
 const loops=(n:number)=>expect.poll(async()=>(await report()).active).toBe(n);
 const songs=(n:number)=>expect.poll(async()=>(await report()).playing).toBe(n);
 return {audit,report,loops,songs};
}

test('手机刷新回座 · 首次真实触摸恢复当前乐句与环境声，手动全关后不再唤醒',async({browser})=>{
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const {audit,report,loops,songs}=await monitor(page);
 const touch=(name:string)=>button(page,name).tap();
 try{
   await page.goto('/?verify=1&renderer=webgl');
   await touch('单人开局');await phase(page,'SPLIT');await loops(1);await songs(1);
   await page.reload();await phase(page,'SPLIT');await painted(page);
   await button(page,'桌规').evaluate(b=>(b as HTMLButtonElement).click());
   await button(page,'收起桌规').evaluate(b=>(b as HTMLButtonElement).click());
   expect((await report()).contexts).toBe(0);
   await page.touchscreen.tap(...await aim(page,'lamp'));await loops(1);await songs(1);
   await expect(page.locator('main.game')).toHaveAttribute('data-lamp','BLUE');
   await expect(page.locator('.score')).toHaveAttribute('data-track','intrigue');
   await touch('桌规');await touch('收起桌规');
   expect(await report()).toMatchObject({contexts:1,loops:1,songs:1});
   await touch('配乐');await touch('配乐音效全关');await loops(0);await songs(0);
   await page.reload();await phase(page,'SPLIT');
   await touch('桌规');await touch('收起桌规');
   expect((await report()).contexts).toBe(0);
   await expect(button(page,'打开音效')).toBeVisible();
   await expect(page.locator('.score')).toHaveAttribute('data-auto','false');
 }finally{await page.close();audit.verify();}
});

test('回座后的键盘操作、掉线与切后台 · 只有在线前台用户操作才恢复，保持各自开关',async({page})=>{
 const {audit,report,loops,songs}=await monitor(page);
 await page.addInitScript(()=>{
   const Native=window.WebSocket;
   window.WebSocket=class extends Native{
     constructor(url:string|URL,protocols?:string|string[]){
       super(url,protocols);
       Object.assign(window,{cutConnection:()=>this.close()});
     }
   };
 });
 try{
   await page.goto('/#lite');
   await press(page,'创建房间');await loops(1);await songs(1);
   const room=await page.getByTestId('room-code').innerText();
   await page.reload();await expect(page.getByTestId('room-code')).toHaveText(room);
   expect((await report()).contexts).toBe(0);
   await button(page,'桌规').press('Enter');await loops(1);await songs(1);
   await press(page,'收起桌规');
   await page.evaluate(()=>{
     const before=sessionStorage.getItem('codex.rejoin');
     Object.assign(window,{renewed:()=>sessionStorage.getItem('codex.rejoin')!==before});
     (window as typeof window&{cutConnection:()=>void}).cutConnection();
   });
   await loops(0);await songs(0);
   await expect.poll(()=>page.evaluate(()=>(window as typeof window&{renewed:()=>boolean}).renewed())).toBe(true);
   await expect(page.getByText('暂时断线，正在恢复席位…')).toHaveCount(0);
   expect(await report()).toMatchObject({contexts:1,loops:1,songs:1,active:0,playing:0});
   await press(page,'桌规');await loops(1);await songs(1);
   await press(page,'收起桌规');await press(page,'关闭音效');await loops(0);
   await page.evaluate(()=>{
     Object.defineProperty(document,'hidden',{configurable:true,value:true});
     document.dispatchEvent(new Event('visibilitychange'));
   });
   await songs(0);
   await button(page,'桌规').press('Enter');
   expect(await report()).toMatchObject({loops:2,songs:2,active:0,playing:0});
   await page.evaluate(()=>{
     Reflect.deleteProperty(document,'hidden');
     document.dispatchEvent(new Event('visibilitychange'));
   });
   await button(page,'收起桌规').press('Space');await songs(1);await loops(0);
   await press(page,'＋ 添加 AI');
   expect(await report()).toMatchObject({contexts:1,loops:2,songs:3});
   await expect(button(page,'打开音效')).toBeVisible();
 }finally{audit.verify();}
});

test('有效入席才启声 · 蓝灯移频、木腔混响、单一环境声、全关后刷新及重新开局',async({page})=>{
 const {audit,report,loops}=await monitor(page);
 try{
   await page.goto('/?verify=1');
   await expect(button(page,'打开音效')).toBeVisible();
   await press(page,'凭码入席');await press(page,'凭码入席');
   await press(page,'返回主页');
   await page.getByLabel('署名').fill('青灯');
   expect((await report()).contexts).toBe(0);
   await press(page,'单人开局');
   await painted(page);await loops(1);
   await expect(button(page,'关闭音效')).toBeVisible();
   await expect(page.locator('.score')).toHaveAttribute('data-auto','true');
   await tap(page,'lamp',560);
   const active=await report();
   expect(active.contexts).toBe(1);expect(active.voices).toBeGreaterThan(1);expect(active.loops).toBe(1);
   expect(active.wet).toBeCloseTo(.15);expect(active.duration).toBeCloseTo(.188,3);
   expect(active.channels).toBe(2);
   expect(active.ramps.map(r=>r.value)).toEqual(expect.arrayContaining([cfg.blueAirHz,cfg.blueWickHz]));
   await press(page,'关闭音效');await loops(0);
   const quiet=await report();
   await press(page,'操作');await press(page,'收起操作');
   expect((await report()).voices).toBe(quiet.voices);
   await expect(page.locator('.score')).toHaveAttribute('data-auto','true');
   await press(page,'打开音效');await loops(1);
   expect((await report()).loops).toBe(2);
   await press(page,'配乐');await press(page,'配乐音效全关');await loops(0);
   await page.reload();await painted(page);
   await expect(button(page,'打开音效')).toBeVisible();
   expect((await report()).contexts).toBe(0);
   await page.goto('/#lite');await press(page,'新手教程');
   await expect(page.locator('.paper-table')).toBeVisible();
   await press(page,'点亮蓝灯');
   await expect(page.locator('[data-ink=HINT]').first()).toBeVisible();
   expect((await report()).contexts).toBe(0);
 }finally{audit.verify();}
});

test('只关配乐时保留环境声 · 开箱前抽空 150 毫秒，离桌释放声源',async({page})=>{
 const {audit,report,loops}=await monitor(page);
 try{
   await page.goto('/#lite');
   await page.evaluate(()=>localStorage.setItem('lantern.music','off'));
   await press(page,'新手教程');await loops(1);
   await expect(page.locator('.score')).toHaveAttribute('data-auto','false');
   await press(page,'点亮蓝灯');
   await page.locator('[data-ink=HINT]').first().click();
   await press(page,'移到叁');await press(page,'确认分堆');
   await page.locator('.paper-actions').getByRole('button',{name:/^给.+ · 我收2金$/}).click();
   await press(page,'拿第 1 堆');await phase(page,'BUILD');
   await page.locator('.paper-hand button').first().click();
   await press(page,'卖掉');await phase(page,'OPEN');
   const n=(await report()).ramps.length;
   await press(page,'打开暗箱');await phase(page,'REACT');
   const ramps=(await report()).ramps.slice(n);
   const pause=ramps.find(r=>r.value===0&&r.tau===cfg.duckAttackSeconds);
   const recover=ramps.find(r=>r.value===1&&r.tau===cfg.duckReleaseSeconds);
   expect(pause).toBeDefined();expect(recover).toBeDefined();
   expect((recover!.time-pause!.time)*1000).toBeCloseTo(150,3);
   await press(page,'退出教程');await loops(0);
 }finally{audit.verify();}
});

test('开麦时配乐与环境声独立让位，静麦恢复，切后台后不会自行重启',async({page})=>{
 const {audit,report,loops}=await monitor(page);
 try{
   await page.goto('/#lite');
   await observeMedia(page,true);
   await press(page,'创建房间');await loops(1);
   await press(page,'语音设置');await press(page,'打开麦克风');
   await expect(button(page,'暂时静麦')).toBeVisible();
   const attack=(await report()).ramps.filter(r=>r.tau===timing.score.speechAttackSeconds).map(r=>r.value);
   expect(attack).toEqual(expect.arrayContaining([timing.score.voiceGain,cfg.roomGain*timing.score.voiceGain]));
   await press(page,'暂时静麦');
   const release=(await report()).ramps.filter(r=>r.tau===timing.score.speechReleaseSeconds).map(r=>r.value);
   expect(release).toEqual(expect.arrayContaining([1,cfg.roomGain]));
   await press(page,'退出语音');
   await page.evaluate(()=>{
     Object.defineProperty(document,'hidden',{configurable:true,value:true});
     document.dispatchEvent(new Event('visibilitychange'));
     Reflect.deleteProperty(document,'hidden');
     document.dispatchEvent(new Event('visibilitychange'));
   });
   await loops(0);
   await expect(page.locator('.score')).toHaveAttribute('data-auto','false');
   await press(page,'＋ 添加 AI');await loops(1);
   await press(page,'离开牌桌');await loops(0);
 }finally{audit.verify();}
});

test('旧版静音偏好不被覆盖，麦克风拒绝授权时保留独立试听与完整桌面',async({page})=>{
 const {audit,report,loops}=await monitor(page);
 try{
   await page.goto('/?verify=1');
   await page.evaluate(()=>localStorage.setItem('lantern.effects','off'));
   await press(page,'创建房间');
   await press(page,'语音设置');
   expect((await report()).contexts).toBe(0);
   await page.evaluate(()=>Object.defineProperty(MediaDevices.prototype,'getUserMedia',{
     value:()=>Promise.reject(new DOMException('denied','NotAllowedError'))
   }));
   await press(page,'打开麦克风');
   await expect(page.getByRole('status')).toContainText('未启用麦克风');
   await expect(page.locator('.call')).toHaveAttribute('data-speech','off');
   await press(page,'试听方位');await loops(0);
   await expect(page.getByRole('status')).toContainText('正在试听');
   await expect(button(page,'打开音效')).toBeVisible();
   await expect(button(page,'＋ 添加 AI')).toBeEnabled();
 }finally{audit.verify();}
});

test('接入语音中可以取消，迟到的授权不再开麦并释放音轨',async({page})=>{
 const audit=new Witness();await audit.watch(page);
 try{
   await page.goto('/?verify=1');
   await press(page,'创建房间');await press(page,'语音设置');
   await page.evaluate(()=>{
     const context=new AudioContext();
     const output=context.createMediaStreamDestination();
     const track=output.stream.getAudioTracks()[0]!;
     let finish:()=>void;
     const ready=new Promise<void>(resolve=>{finish=resolve;});
     Object.defineProperty(MediaDevices.prototype,'getUserMedia',{value:async()=>{
       await ready;
       return output.stream;
     }});
     Object.assign(window,{consent:()=>finish(),captureStatus:()=>track.readyState});
   });
   await press(page,'打开麦克风');
   await expect(page.locator('.voice-menu')).toContainText('正在接入语音');
   await press(page,'取消接入');
   await expect(page.locator('.voice-menu')).toContainText('麦克风已关');
   await page.evaluate(()=>(window as typeof window & {consent:()=>void}).consent());
   await expect.poll(()=>page.evaluate(()=>(window as typeof window & {captureStatus:()=>string}).captureStatus())).toBe('ended');
   await expect(page.locator('.call')).toHaveAttribute('data-speech','off');
   await expect(page.locator('.call')).toHaveAttribute('data-remote','0');
   await expect(button(page,'＋ 添加 AI')).toBeEnabled();
 }finally{audit.verify();}
});

test('手机语音菜单 · 等候室与开局后，拒绝授权、通话、静麦都不越界',async({browser})=>{
 const page=await browser.newPage({viewport:{width:320,height:640},isMobile:true,hasTouch:true});
 const audit=new Witness();await audit.watch(page);
 const menu=page.locator('.voice-menu');
 const fits=async()=>{
   await expect(menu).toBeVisible();
   for(const [width,height] of [[320,568],[360,740],[390,844],[740,360]] as const){
     await page.setViewportSize({width,height});
     await expect.poll(()=>menu.evaluate(el=>{
       const box=el.getBoundingClientRect();
       return box.left>=0&&box.top>=0&&box.right<=innerWidth&&box.bottom<=innerHeight&&el.scrollWidth<=el.clientWidth;
     }),{message:'语音菜单超出 '+width+'×'+height}).toBe(true);
   }
 };
 try{
   await page.goto('/#lite');
   await page.evaluate(()=>Object.defineProperty(MediaDevices.prototype,'getUserMedia',{
     configurable:true,value:()=>Promise.reject(new DOMException('denied','NotAllowedError'))
   }));
   await press(page,'创建房间');await press(page,'语音设置');await fits();
   await press(page,'打开麦克风');
   await expect(page.getByRole('status')).toContainText('未启用麦克风');
   await fits();await press(page,'语音设置');
   await press(page,'＋ 添加 AI');await press(page,'＋ 添加 AI');await press(page,'开始对局');
   await phase(page,'SPLIT');
   await observeMedia(page,true);
   await press(page,'语音设置');await press(page,'打开麦克风');
   await expect(button(page,'暂时静麦')).toBeVisible();await fits();
   await press(page,'暂时静麦');await expect(button(page,'恢复发言')).toBeVisible();await fits();
   await press(page,'退出语音');
 }finally{await page.close();audit.verify();}
});
