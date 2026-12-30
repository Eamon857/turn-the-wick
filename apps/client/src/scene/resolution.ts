import spec from '../../../../specs/tech-art/table_metrics.json' with {type:'json'};
const Q=spec.quality;
export type Quality='auto'|'high'|'standard';
export type ScreenInfo={compact:boolean;area:number;pixelRatio:number};

export function resolution({compact,area,pixelRatio}:ScreenInfo,quality:Quality,step:number){
 const budget=compact?(quality==='auto'?Q.compactAutoBudget:Q.compactBudget):Q.desktopBudget;
 const maximum=Math.max(1,Math.min(pixelRatio,compact?Q.compactMaxDpr:Q.highDpr,Math.sqrt(budget/Math.max(1,area))));
 const base=compact?Q.compactStandardDpr:Q.standardDpr;
 const minimum=Math.min(maximum,compact?Q.compactFloor:1);
 const maxStep=Math.max(1,Math.ceil((maximum-minimum)/Q.adaptiveStep));
 const dpr=quality==='standard'?Math.min(base,maximum):quality==='high'?maximum:
    Math.max(minimum,maximum-step*Q.adaptiveStep);
 return {dpr,maxStep,high:quality==='high'||quality==='auto'&&step===0};
}

// 移动端短时繁忙只临时降低分辨率。回升后留出观察期，避免在两档之间抖动。
export class ResolutionGovernor{
  private stable=0;
  private cooldown=0;
  step=0;
  sample(fps:number,maxStep:number){
    this.step=Math.min(maxStep,this.step);
    if(fps<Q.autoMinFps){
      this.stable=0;
      this.step=Math.min(maxStep,this.step+1);
      this.cooldown=Q.cooldownWindows;
    }else if(this.cooldown>0){
      this.cooldown--;
    }else if(fps>=Q.autoRecoverFps&&this.step>0){
      if(++this.stable>=Q.recoverWindows){
        this.step--;this.stable=0;
      }
    }else this.stable=0;
    return this.step;
  }
}
