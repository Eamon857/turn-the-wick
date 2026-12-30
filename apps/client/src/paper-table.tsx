import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import type {CardDefinition,PlayerAction} from '@codex-table/protocol/client';
import {Ledger} from './ledger.tsx';
import {actionLabel,faceFor,guide,forecasts,cutReady,tileId} from './controls.ts';
import {session} from './session.ts';
import {useDesk,type Desk} from './desk.ts';
import {caption} from './announcer.ts';
import {lessonHint,steps} from './mentor.tsx';
import {illustration} from './scene/card-art.ts';
import './paper-table.css';

const numeral='壹贰叁肆伍陆';
function Miniature({face}:{face:CardDefinition|undefined}){
 const canvas=useRef<HTMLCanvasElement>(null);
 useEffect(()=>{
   if(!canvas.current)return;
   const source=illustration(face).canvas;
   canvas.current.width=source.width;canvas.current.height=source.height;
   canvas.current.getContext('2d')?.drawImage(source,0,0);
 },[face]);
 return <canvas aria-hidden ref={canvas}/>;
}

function PaperPiles({desk,inspect}:{desk:Desk;inspect:(face?:CardDefinition)=>void}){
 const {v,partitions,move,send,selected,choose,state}=desk;
 if(!['SPLIT','CLAIM','CONFLICT','REMAINDER'].includes(v.phase))return null;
 const piles=partitions.length?partitions:v.treasurePiles.map(p=>p.cards.map((_,index)=>({pileId:p.pileId,index})));
 const source=selected.startsWith('lot:')?selected.split(':').slice(1).map(Number):null;
 return <div className="paper-piles">
  {piles.map((pile,i)=>{
    const p=v.treasurePiles[i]!;
    const take=v.options.find(o=>(o.type==='SELECT_PILE'||o.type==='TAKE_PILE')&&o.pileId===p.pileId);
    const actual=pile.map(({pileId,index})=>{
      const original=v.treasurePiles.find(k=>k.pileId===pileId)!;
      return {c:original.cards[index]!,gold:index===0?original.bonusGold:0};
    });
    const bonus=actual.reduce((s,c)=>s+c.gold,0);
    const hit=()=>{
      if(source){move(source[0]!,source[1]!,i);choose('');inspect();}
      else if(take)send(take);
    };
    return <div key={p.pileId} data-current={v.contestedPile===p.pileId||v.myChoice===p.pileId}>
      <b>{numeral[i]}<small>{bonus>0?' +'+bonus+'金':''}</small></b>
      <div>{actual.map(({c},j)=>{
        const id='lot:'+i+':'+j;
        const face=c.visibility==='PUBLIC'?v.faces.find(f=>f.id===c.card.definitionId):undefined;
        const title=c.visibility==='HINT'?c.tags.join('')+(c.corruptionMark?' · 有暗蚀':' · 无暗蚀'):face?.name??'暗牌';
        return <button key={j} aria-pressed={selected===id} disabled={state.playing} data-ink={c.visibility}
          onClick={()=>{inspect(face);if(partitions.length)choose(selected===id?'':id);}}>
          {title}
        </button>;
      })}</div>
      {(source||take)&&<button className="paper-pick" disabled={take?!session.offers(desk.packet.turn,take):state.playing} onClick={hit}>
        {source?source[0]===i?'放回':'移到'+numeral[i]:take?actionLabel(take,v):''}
      </button>}
    </div>;
  })}
 </div>;
}

function SmallBoard({desk}:{desk:Desk}){
 const {v,send,stealth,hide,state,selected,choose,touchBoard}=desk;
 const b=v.boardState;
 if(v.phase!=='BOARD'||!b)return null;
 const moves=v.options.filter(o=>o.type==='MOVE');
 const both=moves.some(o=>o.hidden)&&moves.some(o=>!o.hidden);
 const hideMove=both?stealth:moves.some(o=>o.hidden);
 const target=moves.find(m=>m.hidden===hideMove&&tileId(m.to)===selected);
 return <section className="paper-hex">
  <div className="paper-strip">{b.pieces.map(p=><span key={p.seat}>{numeral[p.seat-1]} {p.die??'—'} 点 · 影响力 {p.influence}</span>)}</div>
  <div className="paper-move" data-choose={touchBoard}>
  {both&&<button aria-pressed={stealth} onClick={()=>hide(!stealth)}>{stealth?'隐身 · 改为公开移动':'公开 · 改为隐身移动'}</button>}
  <div className="paper-field">{b.tiles.map(({at:{q,r},owner})=>{
   const move=moves.find(o=>o.to.q===q&&o.to.r===r&&o.hidden===hideMove);
   const visible=b.pieces.filter(p=>p.at?.q===q&&p.at.r===r);
   return <button key={q+','+r} aria-pressed={touchBoard&&!!move?move===target:undefined} data-owned={owner!==null} data-self={visible.some(p=>p.seat===v.self.seat)}
    disabled={!move||state.playing} aria-label={move?actionLabel(move,v):'地块 '+q+' / '+r}
    onClick={()=>{if(!move)return;if(touchBoard)choose(tileId(move.to));else send(move);}} style={{left:50+(q+r/2)*13.7+'%',top:50+r*12.5+'%'}}>
      {visible.map(p=>p.seat).join('·')||'·'}{owner&&<small>{numeral[owner-1]}</small>}
   </button>;
  })}</div>
  <small>{hideMove?'隐身花1灯油，减1暗蚀，不争地盘。':'数字是席位，汉字标记领地。'}{touchBoard?'点金格预选，点其他格可改选。':'点金格移动。'}</small>
  {touchBoard&&<div className="paper-actions">
    <button disabled={!target||!session.offers(desk.packet.turn,target)} onClick={()=>target&&send(target)}>确认落子</button>
  </div>}
  </div>
 </section>;
}

function paperHint(desk:Desk){
 const {v,selected,partitions}=desk;
 if(!v.options.length)return guide(v);
 if(v.phase==='SPLIT'&&!partitions.length)return '点「点亮蓝灯」查看暗牌标记';
 if(v.phase==='SPLIT'&&partitions.length)return selected.startsWith('lot:')?'点目标堆旁的「移到」':'点牌再选要移到哪一堆，然后点「确认分堆」';
 if(v.phase==='BUILD')return '点手牌看效果，再选一种用法';
 if(desk.touchBoard)return desk.stealth?'选好落点后，点「确认落子」隐身移动':'先选格子，再点「确认落子」';
 if(v.phase==='CONFLICT')return v.options.some(o=>o.type==='BRIBE')?'选择金币数，再确认报价':guide(v);
 if(v.phase==='RETIRE')return '拉杆即撤离，留下的人将承受更多暗蚀';
 if(v.phase==='OPEN')return '打开暗箱，看看谁会用反制牌';
 return guide(v);
}

function paperCoach(desk:Desk,action:string){
 const {v,selected,partitions}=desk;
 switch(v.phase){
   case 'SPLIT':return !partitions.length?v.lampMode==='BLUE'?action:'点「点亮蓝灯」':cutReady(v,partitions)?'点「确认分堆」':
     selected.startsWith('lot:')?'点另一堆下的「移到」':'选一张有暗蚀的暗牌，移到另一堆';
   case 'BUILD':return !v.options.length||!v.options.some(o=>o.type==='USE_CARD'&&o.cardId===selected)?action:
      v.round===1?'点「卖掉」收钱':'点「装技能」选一个木槽';
   case 'OPEN':return v.options.length?'点「打开暗箱」':action;
   case 'CONFLICT':return v.options.some(a=>a.type==='BRIBE'&&a.offer.status==='OFFER')?'选一个出价':action;
   case 'RETIRE':return '点「拉杆撤离」';
   case 'REACT':return '点「反制 · 蒙尘星图」';
   default:return action;
 }
}
export function PaperTable({details}:{details:()=>void}){
 const desk=useDesk();
 const {v,state,selected,choose,packet,send}=desk;
 const [faceId,look]=useState('');
 const [confirm,arm]=useState(false);
 const hand=v.phase==='REACT'?v.self.reserve:v.self.hand;
 const face=v.faces.find(f=>f.id===faceId);
 const sheet=useRef<HTMLElement>(null);
 const step=packet.practice?lessonHint(desk):null;
 useEffect(()=>{arm(false);look('');},[v.round,v.phase,v.contestedPile]);
 // 骰子、工位、落子共用 BOARD 阶段。只在进入落子和画面改向时定位一次，之后可以自由翻看席位。
 useLayoutEffect(()=>{
   const container=sheet.current;
   if(!container)return;
   const move=desk.touchBoard&&container.querySelector('.paper-move');
   if(!move){container.scrollTo(0,0);return;}
   const reveal=()=>{
     const board=move.parentElement;
     if(board&&board.offsetHeight+12<container.clientHeight)board.scrollIntoView({block:'nearest'});
     else move.scrollIntoView({block:'start'});
   };
   reveal();
   const observer=new ResizeObserver(reveal);
   observer.observe(container);
   return ()=>observer.disconnect();
 },[v.round,v.phase,v.contestedPile,desk.touchBoard]);
 const visible=v.options.filter(o=>o.type!=='TAKE_PILE'&&o.type!=='SELECT_PILE'&&o.type!=='MOVE'&&
   (o.type!=='USE_CARD'||o.cardId===selected));
 const commit=(action:PlayerAction)=>{
   if(!packet.practice&&!confirm&&action.type==='PULL_LEVER'){arm(true);return;}
   arm(false);send(action);
 };
 const bid=v.bribes.find(b=>b.seat===v.self.seat);
 const p=v.self;
 const beat=state.playing?state.beat?.event:null;
 const firstLight=step?.n===1&&visible[0]?.type==='SET_LAMP_FILTER';
 const lesson=step&&<div className="paper-lesson"><b>极速上手 {step.n}/{steps} · {step.title}</b><p>{step.message}</p></div>;
 const actions=<div className="paper-actions">
   {/* 同步选择时，同桌的动画不应在按下和松开之间锁住仍然有效的按钮。 */}
   {visible.map((a,i)=><button key={i} onClick={()=>commit(a)} disabled={!session.offers(packet.turn,a)||(a.type==='CUT_PILES'&&!cutReady(v,desk.partitions))}>
     {a.type==='PULL_LEVER'&&confirm?'确认撤离':actionLabel(a,v,packet.members)}</button>)}
   {confirm&&<button onClick={()=>arm(false)}>取消撤离</button>}
 </div>;
 return <article ref={sheet} className="paper-table" aria-label="轻量牌桌" data-blue={v.lampMode==='BLUE'}>
  <div className="paper-mat">
   {firstLight&&<div className="paper-welcome">{lesson}{actions}</div>}
   <div className="paper-strip" aria-label="同桌席位">
    {packet.members.map(m=><button key={m.seat} onClick={()=>{if(m.seat!==p.seat)session.social({type:'POINT',to:m.seat});}} data-current={v.lampkeeperSeat===m.seat}>
      {numeral[m.seat-1]} · {m.seat===p.seat?'你':m.name}{v.lampkeeperSeat===m.seat?' 掌灯':''}{m.online?'':' 暂离'}
    </button>)}
   </div>
   <div className="paper-account"><Ledger paper/>
    <button onClick={details}>操作</button>
   </div>
   {!firstLight&&lesson}
   {(!firstLight||beat)&&<h2 aria-live="polite">{beat?caption(beat,packet):step?paperCoach(desk,step.action):paperHint(desk)}</h2>}
   <PaperPiles desk={desk} inspect={card=>{look(card?.id??'');if(!desk.partitions.length)choose('');}}/>
   <SmallBoard desk={desk}/>
   {bid&&<p>你的报价 {bid.gold} 金币 {bid.locked?'· 已锁定':''}</p>}
   {v.bribes.length>0&&<div className="paper-strip">{v.bribes.map(b=><span key={b.seat}>{numeral[b.seat-1]} · {b.gold} 金币 {b.locked?'已确认':''}</span>)}</div>}
   {!firstLight&&actions}
   {face&&<div className="paper-inspect"><b>{face.name} · {face.crest}纹章</b>
     {forecasts(face,v).map(line=><span key={line.id}><b>{line.name}</b>　{line.value} <small>（{line.note}）</small></span>)}
   </div>}
   <div className="paper-hand" aria-label={v.phase==='REACT'?'反制牌':'手牌'}>
    {hand.map((c,i)=>{
      const id=c==='REDACTED'?'':c.cardId;
      const f=faceFor(v,id);
      return <button key={id||i} aria-pressed={!!id&&selected===id} disabled={!f||state.playing}
        onClick={()=>{look(f?.id??'');choose(id);}}><Miniature face={f}/><span>{f?.name??'被诅咒的牌'}</span></button>;
    })}
   </div>
   <div className="paper-strip"><span>木槽</span>{p.relicSlots.map((item,i)=><span key={i}>{item?
     v.faces.find(f=>f.id===item.card.definitionId)?.name+' × '+item.charges:'空'}</span>)}</div>
  </div>
 </article>;
}
