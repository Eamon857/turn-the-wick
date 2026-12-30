import {networkInterfaces} from 'node:os';

export function isPrivateIPv4(address:string){
 return /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(address);
}

// 只有从本机入口访问时才给出局域网候选。公网反代沿用玩家打开的原域名。
export function inviteHost(host:string,address:string,interfaces=networkInterfaces()){
 if(!['localhost','127.0.0.1','[::1]','::1'].includes(host)||
    !['127.0.0.1','::1','::ffff:127.0.0.1'].includes(address))return null;
 const devices=Object.entries(interfaces).filter(([key])=>!/^(lo\d|utun|tun|bridge|docker|veth|vmnet)/i.test(key));
 devices.sort(([a],[b])=>Number(!/^(en|wl|eth|Wi-Fi)/i.test(a))-Number(!/^(en|wl|eth|Wi-Fi)/i.test(b)));
 return devices.flatMap(([,info])=>info??[]).find(n=>!n.internal&&n.family==='IPv4'&&isPrivateIPv4(n.address))?.address??null;
}
