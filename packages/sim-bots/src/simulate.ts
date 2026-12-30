import { applyAction,newGame,pendingSeats,project,library,standardLaws,type Seat } from '@codex-table/rule-engine';
import {choose,randomStream,styles,type Strategy} from './strategy.ts';

function shuffle<T>(input:readonly T[],random:()=>number){
  const list=[...input];
  for(let i=list.length-1;i>0;i--){
    const j=Math.floor(random()*(i+1));[list[i],list[j]]=[list[j]!,list[i]!];
  }
  return list;
}

export function play(n:number,seed:number,laws=standardLaws){
  const rng=randomStream(seed^0xa8c43);
  const team=shuffle([...shuffle(styles,rng),...shuffle(styles,rng)].slice(0,n),rng);
  const minds=team.map((_,i)=>randomStream(seed*47+i*221));
  const used=team.map(()=>new Set<string>());
  const uses={LOOT:0,RELIC:0,CRISIS_OR_INTERRUPT:0};
  let s=newGame({count:n,seed,laws}),steps=0;
  while(s.phase!=='FINALE'){
    if(++steps>750)throw Error('行动超限 '+seed+' '+s.phase);
    const pending=pendingSeats(s);
    const seat=pending[Math.floor(rng()*pending.length)];
    if(!seat)throw Error('无合法推进座位 '+seed+' '+s.phase);
    const v=project(s,seat);
    const action=choose(v,team[seat-1]!,minds[seat-1]!);
    if(action.type==='USE_CARD'){
      const card=v.self.hand.find(c=>c!=='REDACTED'&&c.cardId===action.cardId);
      if(card && card!=='REDACTED')used[seat-1]!.add(card.definitionId);
      uses[action.use.mode]++;
    }
    s=applyAction(s,action).state;
  }
  if(!s.results.some(r=>r.won)||s.results.filter(r=>r.eliminated).length!==1)throw Error('终局无效 '+seed);
  return {s,steps,team,used,uses};
}

function stat(){return {games:0,wins:0,points:0};}
type Stat = ReturnType<typeof stat>;
export const rate=(v:Stat)=>v.wins/Math.max(v.games,1);
function add(v:Stat,won:boolean,points:number){v.games++;v.wins+=Number(won);v.points+=points;}

export function sample(n:number,games:number,offset=0,laws?:(i:number)=>string[]){
  const seats=Array.from({length:n},stat);
  const profiles=Object.fromEntries(styles.map(p=>[p,stat()])) as Record<Strategy,Stat>;
  // 从同一批对局提取三种实战策略同桌的样本，不增删种子或行动。
  const threeWay={Greedy:stat(),Cautious:stat(),Manipulator:stat()};
  const cards=Object.fromEntries(library.map(d=>[d.id,stat()]));
  let exits=0,retire=0,rounds=0,maxSteps=0,eliminations=0;
  const counts={LOOT:0,RELIC:0,CRISIS_OR_INTERRUPT:0};
  for(let i=0;i<games;i++){
    const seed=20261229+n*1000000+offset+i;
    const {s,team,steps,used,uses}=play(n,seed,laws?.(i));
    const regular=n===3&&!team.includes('Random');
    rounds+=s.round;maxSteps=Math.max(maxSteps,steps);
    if(s.results.some(r=>r.eliminated))eliminations++;
    for(const key of Object.keys(counts) as (keyof typeof counts)[])counts[key]+=uses[key];
    for(const p of s.players){
      const k=(p.seat as Seat)-1;
      const result=s.results.find(r=>r.seat===p.seat)!;
      const style=team[k]!;
      const profile=profiles[style];
      if(regular&&style!=='Random')add(threeWay[style],result.won,result.score);
      add(seats[k]!,result.won,result.score);add(profile,result.won,result.score);
      for(const id of used[k]!)add(cards[id]!,result.won,result.score);
      if(p.retirement.status==='RETIRED'){retire+=p.retirement.round;exits++;}
    }
  }
  return {n,games,seats,profiles,threeWay,cards,rounds:rounds/games,avgExit:retire/Math.max(exits,1),exits,eliminations,maxSteps,counts};
}
export type Sample=ReturnType<typeof sample>;
