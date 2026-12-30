import {writeFileSync} from 'node:fs';
import {library,catalog,sandboxLaws} from '@codex-table/rule-engine';
import {sample,rate,type Sample} from './simulate.ts';
import {styles} from './strategy.ts';

const pct=(x:number)=>(100*x).toFixed(2)+'%';
const seats=[3,4,5,6];
function matrix(){
  const ids=catalog.map(c=>c.id);
  const combinations:string[][]=[[]];
  for(const id of ids)combinations.push(...combinations.filter(combo=>combo.length<3).map(combo=>[...combo,id]));
  return combinations;
}
function table(title:string,columns:string[],rows:(string|number)[][]){
  return ['## '+title,'','| '+columns.join(' | ')+' |','| '+columns.map(()=>'---').join(' | ')+' |',
    ...rows.map(row=>'| '+row.join(' | ')+' |'),''].join('\n')+'\n';
}
const firstBias=(s:Sample)=>Math.abs(rate(s.seats[0]!)-1/s.n);
const peak=(s:Sample)=>Math.max(...Object.values(s.cards).map(rate));
function report(samples:Sample[],label:string){
  const violations:string[]=[];
  for(const s of samples){
    if(s.eliminations!==s.games)violations.push(s.n+' 人局终局不完整');
    if(firstBias(s)>=.05)violations.push(s.n+' 人局先手偏差');
    if(peak(s)>.65)violations.push(s.n+' 人局有过强卡牌');
    if(Object.values(s.cards).some(c=>c.games===0))violations.push('未覆盖完整牌库');
    if(s.rounds<5.2||s.rounds>6.8)violations.push(s.n+' 人局平均轮数');
  }
  // 样本预警，不把有限次对抗解释为数学上不存在支配策略。
  const dominant=styles.filter(style=>samples.every(s=>styles.every(other=>other===style||rate(s.profiles[style])>rate(s.profiles[other]))));
  if(dominant.length)violations.push('所有桌型均由同一策略领跑 '+dominant.join('/'));
  let result=table(label,['人数','完成局数','平均轮数','撤离均轮','污点淘汰率','最长行动数','首席偏差','最高单牌胜率'],samples.map(s=>[s.n,s.games,s.rounds.toFixed(3),s.avgExit.toFixed(2),pct(s.eliminations/s.games),s.maxSteps,(firstBias(s)*100).toFixed(2)+' 个百分点',pct(peak(s))]));
  result+=table(label+' · 各座位胜率',['人数','首席','二席','三席','四席','五席','六席'],samples.map(s=>[s.n,...s.seats.map(v=>pct(rate(v))),...Array<string>(6-s.n).fill('—')]));
  result+=table(label+' · 策略胜率',['人数','贪宝','谨慎','操盘','随机'],samples.map(s=>[s.n,...styles.map(p=>pct(rate(s.profiles[p]))+' / '+s.profiles[p].games)]));
  result+=table(label+' · 三用分布',['人数','卖掉','装技能','塞暗箱或留作反制'],samples.map(s=>[s.n,s.counts.LOOT,s.counts.RELIC,s.counts.CRISIS_OR_INTERRUPT]));
  const cards=library.map(d=>{
    const games=samples.reduce((n,s)=>n+s.cards[d.id]!.games,0);
    const wins=samples.reduce((n,s)=>n+s.cards[d.id]!.wins,0);
    return {name:d.name,games,wins,rate:wins/games};
  }).sort((a,b)=>b.rate-a.rate);
  result+=table(label+' · 条件胜率两端各五张',['牌名','使用者局数','获胜次数','条件胜率'],[...cards.slice(0,5),...cards.slice(-5)].map(d=>[d.name,d.games,d.wins,pct(d.rate)]));
  result+='本轮检查结果为'+(violations.length?'未达标，'+violations.join('、'):'通过。未发生异常退出或超过行动上限的对局。')+'\n\n';
  return {violations,result};
}

const batches=(offset:number)=>seats.map(n=>{
  const s=sample(n,2500,offset);
  console.log('Completed',n,'players',s.games,'games. First-seat gap',pct(firstBias(s)),'peak card',pct(peak(s)),'rounds',s.rounds.toFixed(3));
  return s;
});
const primary=batches(0),review=batches(50000);
const base=report(primary,'标准局 · 验收样本');
const holdout=report(review,'标准局 · 异种子复核');
const threes=[primary[0]!,review[0]!];
const regular=table('三人桌 · 按对手拆分',['阵容','贪宝','谨慎','操盘'],
  ['全部对局','没有随机玩家','有随机玩家'].map((name,i)=>[name,...(['Greedy','Cautious','Manipulator'] as const).map(k=>{
    let games=0,wins=0;
    for(const {profiles,threeWay} of threes){
      const all=profiles[k],real=threeWay[k];
      games+=i===0?all.games:i===1?real.games:all.games-real.games;
      wins+=i===0?all.wins:i===1?real.wins:all.wins-real.wins;
    }
    return pct(wins/games)+'（'+wins+'/'+games+'）';
  })]));
const sets=matrix();
let variants=0;
const expansionSamples:Sample[]=[];
for(const n of seats){
  const expansion=sample(n,2500,100000,()=>sandboxLaws);
  expansionSamples.push(expansion);
  console.log('Sand:',n,expansion.games,'first-seat',pct(firstBias(expansion)),'peak',pct(peak(expansion)),'rounds',expansion.rounds.toFixed(3));
  // 含“末席”共胜变体，不能以标准独胜的胜率门槛混合计算。
  variants+=sample(n,2500,150000,i=>sets[i%sets.length]!).games;
}
const sandbox=report(expansionSamples,'沉沙棋局 · 验收样本');
const sand=expansionSamples.reduce((n,s)=>n+s.games,0);
const errors=[...base.violations,...holdout.violations,...sandbox.violations.map(v=>'沙盘 '+v)];
const doc=`# 拨灯见鬼 · TURN THE WICK · 数值回归记录

使用 \`pnpm sim:balance\` 重新生成。验收样本各人数 2,500 局，共 10,000 局。相同程序另跑 10,000 局不重叠种子的标准局复核、${sand} 局沙盘和 ${variants} 局卡带组合。沙盘采用与标准桌相同的验收门槛。只有混合模式单独核对完整终局和运行稳定性，避免把共同获胜和独胜混算。各人数都遍历了 ${sets.length} 种零至三张卡带的组合。

- 标准局的种子是 20261229 加玩家数乘 1,000,000，再加 0 至 2499。复核、沙盘、混合各偏移 50,000、100,000、150,000。策略、座位和同时决策的提交顺序独立打乱。机器人只读取本席视图，使用权威规则的同一行动入口。每局超过 750 次行动、无合法行动或终局无效会使命令失败。
- 首席偏差按第一座胜率与 1 / 人数之差的绝对值计算，须小于 5 个百分点。各人数平均轮数须在 5.2 至 6.8 之间。撤离均轮只统计主动拉杆者。策略栏斜线后是参赛席次。
- 单卡胜率按“使用此牌做任一用途的玩家最终取胜”统计。同一玩家同一局多次使用同名牌只计一次。门槛对每种人数的 48 张牌分别检查，均须不高于 65%。榜单汇总四种人数，受选牌者策略影响，不能推断单卡因果。
- 四种策略若有一种在四个人数下全部严格领跑就触发复查。该警报只检测样本内跨人数的稳定领先，不能证明不存在其他占优策略。随机基线不估算新手胜率。机器人不包含语音和熟人协商，也无法证明真人时长或趣味性。

## 迭代依据

本次暗灯分金只开启密约。固定首批三人桌 2,500 个种子，去掉跟风、烛誓后，贪宝胜率降至 15.76%。为避免增加额外动作，只给三人桌原始暗蚀为 2 的牌加 2 金币卖价。所有玩家都能在牌面直接看到含补价的数值。保持机器人原决策时，贪宝在首批和复核中的胜率为 27.21% 和 29.54%。本版同时让贪宝机器人在预计卖牌后达到 6 点暗蚀时，优先留一张可以加盾的反制牌。下表使用改进后的机器人，不能把全部提升归功于卖价。

在改进机器人之前，另取偏移 201,000 的同一批 1,500 局三人标准局做补价对照，这批不计入四万局。补 2 金时，贪宝胜率 28.5%，装技能 3,205 次。补 3 金时贪宝胜率 33.0%，但装技能降至 2,506 次，少了约 22%。选择补 2 金，给装技能留出收益空间。

初版六人桌最后一席胜率为 12.5%，三人桌贪宝策略只有 10.6%。六人桌给第五、六席各一枚开局补金，三人桌每位离席造成的侵蚀由两点降为一点。调低了原先三蚀牌的负担，暗投奖励提高至三金。贪宝策略也会读取对手可见的污点征兆。多项改动共同生效，不能将改观单归因于一种调整。

${regular}合并两批标准局中已有的三人桌，按策略参赛席次统计。四种策略中每桌抽三种，同桌有随机玩家时能明显拉高谨慎策略的胜率。单独看三种实战策略同桌的对局，更容易看清贪宝与另外两种选择的差距。该分组用于解释差异，所有原始验收样本仍完整保留。

${base.result}${holdout.result}${sandbox.result}## 结论

${errors.length?errors.join('、'):'两组标准局和沙盘均达到本次门槛。小桌的贪宝风险明显，真人试玩优先观察三人局抢先拉杆是否压过继续贪宝的收益。'}
`;
writeFileSync(new URL('../../../docs/balance-report-v1.md',import.meta.url),doc);
console.log('Sand table:',sand,'Mixed:',variants,'Combinations per size:',sets.length);
if(errors.length)throw Error(errors.join(' / '));
