import {active, at, beat, gold, taint, type Step} from '../model.ts';

// 贡献、冒险与守望。守望是独立保底；窃取对集体的代价取决于有几位同谋。
export function resolvePact(t:Step){
  const s=t.state, votes=s.votes.sort((a,b)=>a.seat-b.seat);
  const donors=votes.filter(v=>v.decision==='GIVE').length;
  const thieves=votes.filter(v=>v.decision==='TAKE').length;
  const upheld=donors>0&&donors>=thieves;
  s.crisisLevel=Math.max(0,s.crisisLevel+(upheld?-1:thieves));
  for(const v of votes){
    const p=at(s,v.seat);
    beat(t,{type:'PACT',seat:v.seat,decision:v.decision});
    if(v.decision==='GUARD'){p.shield++;continue;}
    if(v.decision==='GIVE'){
      gold(t,p,upheld?1:-1);
      taint(t,p,-(upheld?2:1));
    }else{
      gold(t,p,upheld?3:1);
      taint(t,p,upheld?1:2);
    }
  }
  if(!upheld && thieves>=2)for(const p of active(s))if(p.traitor)gold(t,p,1);
}
