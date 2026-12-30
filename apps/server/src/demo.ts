// Single-player host used only by the static demo worker. No sockets, identifiers or shared storage.
import {applyAction,catalog,newGame,pendingSeats,project,projectEvents,sandboxLaws} from '@codex-table/rule-engine';
import {choose,randomStream,styles} from '@codex-table/sim-bots';
import {CommandSchema,PACE_LIMITS,TablePacketSchema,type GameState,type DramaEvent,type PlayerAction,type TablePacket} from '@codex-table/protocol';
import {lesson,guidedAction,student,tutor} from './practice.ts';

export type DemoMode='practice'|'classic'|'sand';
export class DemoGame{
  private state:GameState;
  private readonly rng;
  private events:DramaEvent[]=[];
  private deadline=0;
  private turn='';
  private readonly name:string;

  constructor(mode:DemoMode,name:string,seed:number){
    const gameId='demo-'+seed;
    this.name=name;
    this.rng=randomStream(seed);
    this.state=mode==='practice'?lesson(gameId):
      newGame({gameId,count:4,seed:String(seed),laws:mode==='sand'?[...sandboxLaws]:[]});
    this.schedule();
  }
  private schedule(){
    const s=this.state;
    // Concurrent choices must stay valid while a bot submits its own choice.
    const voting=s.phase==='CONFLICT'&&pendingSeats(s).includes(s.lampkeeperSeat);
    const turn=[s.gameId,s.round,s.phase,s.windowId??'0',s.conflicts[0]??'0',voting?'award':'choose'].join('-');
    if(this.turn===turn)return;
    this.turn=turn;
    this.deadline=s.phase==='REACT'&&!s.tutorial?Date.now()+PACE_LIMITS.relaxed.reactionMs:0;
  }
  packet():TablePacket{
    const s=this.state;
    const names=['铜雀','寒鸦','守夜客','赤狐'].filter(n=>n!==this.name);
    return TablePacketSchema.parse({
      code:'SOLOAI',seat:1,host:1,pace:'relaxed',catalog,canInscribe:false,
      ...(s.tutorial?{practice:true}:{}),chronicle:s.chronicle,laws:s.activeLaws.map(l=>l.id),
      members:s.players.map(({seat})=>({seat,bot:seat!==1,name:seat===1?this.name:names[seat-2],
        online:true,mic:false,ready:true})),
      turn:this.turn,remainingMs:Math.max(0,this.deadline-Date.now()),
      view:s.tutorial?student(s):project(s,1),beats:projectEvents(s,this.events,1),
    });
  }
  private advance(action:PlayerAction){
    const step=applyAction(this.state,action);
    this.state=step.state;
    this.events=step.events;
    this.schedule();
  }
  command(raw:unknown){
    const cmd=CommandSchema.parse(raw);
    if(cmd.type!=='ACTION'||cmd.action.seat!==1||cmd.turn!==this.turn)throw Error('本次操作已失效');
    if(this.state.tutorial&&!guidedAction(this.state,cmd.action))
      throw Error('请按教程提示操作');
    this.advance(cmd.action);
  }
  private pending(){
    return this.state.phase==='FINALE'?[]:pendingSeats(this.state);
  }
  delay(){
    const actors=this.pending();
    if(actors.some(n=>n!==1))return this.state.players[0]!.retirement.status==='ACTIVE'?390:75;
    if(actors.includes(1)&&this.deadline)return Math.max(0,this.deadline-Date.now());
    return null;
  }
  tick(){
    const s=this.state;
    const actor=this.pending().find(n=>n!==1||(this.deadline>0&&this.deadline<=Date.now()));
    if(!actor)return false;
    const v=project(s,actor);
    this.advance(actor===1?v.options.find(a=>a.type==='PASS_INTERRUPT')!:
      s.tutorial?tutor(v):choose(v,styles[(actor-1)%3]!,this.rng));
    return true;
  }
}
