import type {PlayerViewState} from '@codex-table/protocol/client';
import timing from '../../../../specs/tech-art/juice_timings.json' with {type:'json'};

export type Scene = Pick<PlayerViewState,'gameId'|'phase'|'round'>;
export type Phrase = keyof typeof timing.score.phrases;
export type MusicDecision = Phrase|'quiet'|'overture'|null;

// 只用公开阶段、回合数和本机时钟。音乐不可泄露暗牌、报价或暗蚀。
export class ScorePlan {
  private game='';
  private phase='';
  private round=0;
  private played=new Set<Phrase>();
  private nextAfter=0;
  private dispute=false;
  private arrived=false;

  step(scene:Scene|null,time:number):MusicDecision{
    if(!scene){
      if(this.arrived)return null;
      this.arrived=true;
      const returning=!!this.game;
      this.game='';
      return returning?'quiet':'overture';
    }
    this.arrived=false;
    const freshGame=this.game!==scene.gameId;
    if(freshGame){
      this.game=scene.gameId;
      this.played.clear();
      this.nextAfter=0;
      this.dispute=false;
    }else if(this.phase===scene.phase&&this.round===scene.round)return null;
    this.round=scene.round;
    this.phase=scene.phase;
    const play=(phrase:Phrase):MusicDecision=>{
      if(this.played.has(phrase))return null;
      if(phrase!=='verdict'&&time<this.nextAfter)return null;
      this.played.add(phrase);
      const [start,end]=timing.score.phrases[phrase];
      this.nextAfter=time+end!-start!+timing.score.minRestSeconds;
      return phrase;
    };
    switch(scene.phase){
      case 'SPLIT':
        this.dispute=false;
        if(scene.round===1)return play('invitation');
        if(scene.round>=3&&scene.round<=5)return play('secrets');
        return freshGame?'quiet':null;
      case 'CONFLICT':
        this.dispute=true;
        return 'quiet';
      case 'BUILD':
        return this.dispute?play('counteroffer'):freshGame?'quiet':null;
      case 'OPEN':case 'REACT':case 'PACT':return 'quiet';
      case 'FINALE':return play('verdict');
      default:return freshGame?'quiet':null;
    }
  }
}
