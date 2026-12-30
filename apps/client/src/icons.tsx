export function Mark({size=44}:{size?:number}){
  return <svg className="mark" viewBox="0 0 80 80" fill="none" width={size} height={size} stroke="currentColor" strokeWidth="1.4" aria-hidden>
    <circle cx="40" cy="40" r="29"/><circle cx="40" cy="40" r="26" strokeWidth=".7"/>
    {Array.from({length:12},(_,i)=><path d="M40 5v10m-2-7 2-5 2 5" transform={'rotate('+i*30+' 40 40)'} key={i}/>)}
    <path d="M40 0 60 40 40 80 20 40Z M4 40h18m36 0h18M27 56h26M29 52h22M34 49h12"/>
    <path fill="currentColor" d="M41 23c3 11 10 11 8 18-1 5-5 7-9 7-8 0-13-8-5-16-1 4 1 5 2 5 4-3 4-7 4-14Z"/>
  </svg>;
}
export function Sigil({kind}:{kind:'classic'|'sand'|'custom'}){
 return <svg width="29" height="29" viewBox="0 0 36 36" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden>
  {kind==='classic'?<path d="M4 20 1 9l12-4 1 4M24 5l10 4-3 12M9 10h18v23H9zm9 4 5 7-5 7-5-7z"/>:
  kind==='sand'?<path d="m18 2 14 8v16l-14 8-14-8V10zM4 10l14 8 14-8M18 18v16M11 6l14 8v15M25 6l-14 8v15M4 18l14 8 14-8"/>:
  <path d="m18 1 16 17-16 17L2 18Z M4 18h28M18 3v30M7 7l22 22M7 29 29 7M18 9l9 9-9 9-9-9z"/>}
 </svg>;
}
