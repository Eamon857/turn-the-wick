import {useFrame} from '@react-three/fiber';
import {useRef} from 'react';
import type {Group} from 'three';
import {MathUtils} from 'three';
import {useDesk} from '../desk.ts';
import {timing,metrics} from '../art.ts';
import {Sheet} from './paper.tsx';

const {chest:c,presentation:p}=metrics;
export function Reveal(){
 const {v,state}=useDesk();
 const card=v.crisisBox.revealed.at(-1);
 const face=v.faces.find(f=>f.id===card?.definitionId);
 const ref=useRef<Group>(null),since=useRef(0),last=useRef('');
 const active=v.phase==='REACT'||(state.playing&&v.phase==='OPEN'&&state.beat?.event.type!=='OPEN_BOX');
 useFrame(()=>{
   if(!ref.current||!card)return;
   if(last.current!==card.cardId){last.current=card.cardId;since.current=performance.now();}
   const k=MathUtils.clamp((performance.now()-since.current)/timing.revealMs,0,1);
   const t=1-(1-k)**3;
   const g=ref.current;
   g.position.set(MathUtils.lerp(c.x,p.revealX,t),MathUtils.lerp(c.height,p.revealY,t)+Math.sin(Math.PI*t)*timing.cardSlam.arcHeightMeters,
     MathUtils.lerp(c.z,p.revealZ,t));
   g.rotation.set(MathUtils.lerp(Math.PI,p.revealPitch,t),-.35*(1-t),0);
   g.scale.setScalar(MathUtils.lerp(1,p.revealScale,t));
 });
 if(!active||!card||!face)return null;
 return <group ref={ref}><Sheet face={face}/></group>;
}
