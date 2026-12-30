import {expect,type Page} from '@playwright/test';

// 全部测试页的最终输出强制接到零增益节点，保留 Web Audio 处理和网络传输。
export async function silenceTests(page:Page) {
  await page.addInitScript(()=>{
    const connect=AudioNode.prototype.connect;
    const sinks=new WeakMap<BaseAudioContext,GainNode>();
    AudioNode.prototype.connect=function(this:AudioNode,...args:unknown[]){
      if(args[0]===this.context.destination){
        let quiet=sinks.get(this.context);
        if(!quiet){
          quiet=this.context.createGain();
          quiet.gain.value=0;
          Reflect.apply(connect,quiet,[this.context.destination]);
          sinks.set(this.context,quiet);
        }
        args[0]=quiet;
      }
      return Reflect.apply(connect,this,args);
    } as typeof connect;
    Object.assign(window,{silentQA:true});
  });
}

// WebKit 没有 Chromium 的假麦克风启动参数。只替换采音源，SDP、ICE、传输、解码均走真实浏览器。
export async function observeMedia(page:Page,synthetic:boolean,interruptFirst=false){
  await page.evaluate(({synthetic,interruptFirst})=>{
    if(!('silentQA' in window))throw Error('声音隔离未启用');
    const peers=new Set<RTCPeerConnection>();
    const Peer=window.RTCPeerConnection;
    const signals={local:0,remote:0,name:0,dropped:0};
    let captures=0;
    Object.assign(window,{voiceAttempts:()=>({connections:peers.size,captures})});
    window.RTCPeerConnection=class extends Peer{
      constructor(config?:RTCConfiguration){
        // 仅在本机 LiveKit 故障用例中限制第一次拨号。该回环服务无 TURN。
        const blocked=interruptFirst&&!peers.size;
        super(blocked?{...config,iceTransportPolicy:'relay'}:config);
        if(blocked){
          const setConfig=this.setConfiguration.bind(this);
          this.setConfiguration=config=>setConfig({...config,iceTransportPolicy:'relay'});
        }
        peers.add(this);
        this.addEventListener('icecandidate',e=>{if(e.candidate){signals.local++;if(e.candidate.candidate.includes('.local'))signals.name++;}});
        const add=this.addIceCandidate.bind(this);
        this.addIceCandidate=async input=>{
          signals.remote++;
          try{await add(input);}catch(e){signals.dropped++;throw e;}
        };
      }
    };
    Object.assign(window,{inspectAudio:async()=>Promise.all([...peers].map(async pc=>{
       const stats=await pc.getStats();
       const kinds:Array<(string|number)[]>=[];
       stats.forEach(s=>kinds.push([s.type,s.kind??s.mediaType??'-',s.packetsReceived??s.packetsSent??0]));
       return [signals,pc.connectionState,pc.iceConnectionState,pc.iceGatheringState,pc.signalingState,kinds];
    })),checkStreams:async()=>{
      const stats=await Promise.all([...peers].filter(pc=>pc.connectionState!=='closed').map(pc=>pc.getStats()));
      let packets=0;
      stats.forEach(stat=>stat.forEach(row=>{
        if(row.type==='inbound-rtp'&&(row.kind??row.mediaType)==='audio')packets+=Number(row.packetsReceived??0);
      }));
      return packets;
    }});
    if(!synthetic)return;
    Object.defineProperty(MediaDevices.prototype,'getUserMedia',{value:async()=>{
      captures++;
      const ctx=new AudioContext();
      await ctx.resume();
      const out=ctx.createMediaStreamDestination();
      const gain=ctx.createGain(),signal=ctx.createOscillator();
      signal.frequency.value=375;
      gain.gain.value=.035;
      signal.connect(gain);gain.connect(out);signal.start();
      const track=out.stream.getAudioTracks()[0]!;
      const stop=track.stop.bind(track);
      let stopped=false;
      track.stop=()=>{if(stopped)return;stopped=true;signal.stop();stop();void ctx.close();};
      return out.stream;
    }});
  },{synthetic,interruptFirst});
}

export async function inspectMedia(page:Page){
  if(page.isClosed())return;
  const details=await page.evaluate(()=>(window as typeof window & {inspectAudio:()=>Promise<unknown[]>}).inspectAudio());
  // 只记录候选数量、连接状态及计数，不输出 RTP 内容、Token、SDP 或本机 IP。
  console.info('音轨诊断',JSON.stringify(details).slice(0,1500));
}

export async function expectMedia(page:Page){
  await expect.poll(()=>page.evaluate(()=>(window as typeof window & {checkStreams:()=>Promise<number>}).checkStreams()),{
    timeout:12000,message:'远端音频需通过 WebRTC 解码，不能只看在线图标'
  }).toBeGreaterThan(4);
}
