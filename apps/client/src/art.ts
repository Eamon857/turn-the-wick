import measurements from '../../../specs/tech-art/table_metrics.json';
import timings from '../../../specs/tech-art/juice_timings.json';
import shaderText from '../../../specs/tech-art/shader_specs.md?raw';

export const metrics=measurements;
export const timing=timings;
const swatches=shaderText.match(/#[a-f0-9]{6}/gi)??[];
if(swatches.length!==5)throw Error('暗室色板必须包含五个颜色');
export const palette={wood:swatches[0]!,felt:swatches[1]!,amber:swatches[2]!,blue:swatches[3]!,wax:swatches[4]!};
export function applyPalette(){
  const c=metrics.camera;
  document.documentElement.style.setProperty('--lesson-rail','min('+(100*c.lessonRailRatio)+'vw,'+c.lessonRailMax+'px)');
  document.documentElement.style.setProperty('--forecast-rail','min('+(100*c.forecastRailRatio)+'vw,'+c.forecastRailMax+'px)');
  for(const [key,value] of Object.entries(palette))document.documentElement.style.setProperty('--'+key,value);
}
export const radians=(deg:number)=>deg*Math.PI/180;
