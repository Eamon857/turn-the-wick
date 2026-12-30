import {beat,gold,switchPhase,type Step} from '../model.ts';
import {trigger} from '../cards/tag_bus.ts';
import {parameters} from '../cards/card_schema.ts';
import {has} from '../laws.ts';
import {scores} from '../scoring/set_valuation.ts';

export function finale(t:Step){
  const s=t.state;
  switchPhase(s,'FINALE');
  s.lampMode='BLUE';
  beat(t,{type:'BAR_THE_DOOR'});
  beat(t,{type:'SET_LAMP',mode:'BLUE'});
  trigger(t,'onEndGame');
  const breach=s.crisisLevel>=parameters(s).pressure;
  if(breach){
    for(const p of s.players)if(!p.traitor&&p.retirement.status==='ACTIVE')gold(t,p,-3);
  }
  // 最高污点同分时：更晚撤离、黄金更多者先被吞噬。最后按末轮掌灯人起的顺位判。
  const order=(n:number)=>(n-s.lampkeeperSeat+s.players.length)%s.players.length;
  const byRisk=[...s.players].sort((a,b)=>b.corruption-a.corruption||
    (b.retirement.status==='ACTIVE'?8:b.retirement.round)-(a.retirement.status==='ACTIVE'?8:a.retirement.round)
    ||b.gold-a.gold||order(a.seat)-order(b.seat));
  const eliminated=byRisk[0]!.seat;
  beat(t,{type:'ELIMINATE',seat:eliminated});
  const ranks=s.players.map(p=>({
    seat:p.seat,gold:p.gold,...scores(s,p),revealedTaint:p.corruption,eliminated:p.seat===eliminated,
    traitor:p.traitor,won:false,
  })).sort((a,b)=>Number(a.eliminated)-Number(b.eliminated)||b.score-a.score||
     a.revealedTaint-b.revealedTaint||order(a.seat)-order(b.seat));
  const infiltrator=ranks.find(r=>r.traitor&&!r.eliminated);
  const winner=breach&&infiltrator?infiltrator:ranks[0]!;
  for(const r of ranks){
    r.won=has(s,'outcast')?!r.eliminated:r===winner;
    if(r.won)beat(t,{type:'CROWN',seat:r.seat});
  }
  s.results=ranks;
}
