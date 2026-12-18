import {active,DANGER,filledRows,finale,roomRules} from './engine.js';

const clamp=x=>Math.min(1,Math.max(0,x));
// Presentation follows simulation time, never the wall clock. No extra replay state.
export function organism(){
 const view={mix:1};
 let hurt,vent,cut,lastDrop,threat,chain,lines,wasHigh,peak;
 function reset(){
  hurt=vent=cut=lastDrop=threat=-Infinity;chain=lines=peak=0;wasHigh=false;
  view.peak=0;
  Object.assign(view,{state:'dormant',pressure:0,damage:0,relief:0,clear:0,chain:0,lines:0,phase:1,beat:0,danger:0});
 }
 reset();
 function event(e,s){
  const t=s.time;
  switch(e.type){
   case 'warning':if(e.id>=0)threat=t;break;
   case 'attack':hurt=t;break;
   case 'relief':case 'guarded':vent=t;break;
   case 'clear':
    chain=lastDrop===s.drops-1?chain+1:1;lastDrop=s.drops;lines=e.count;cut=t;
    if((s.danger||wasHigh)&&filledRows(s)<DANGER)vent=t;
    break;
   case 'win':case 'lose':case 'assist':case 'lock':break;
   default:return view;
  }
  return sample(s);
 }
 function sample(s){
  const m=roomRules(s.config),t=s.time,height=filledRows(s),damage=m?clamp(s.score/m.hp):0;
  const danger=clamp((height-DANGER+4)/Math.max(4,s.rows-DANGER+2));
  if(wasHigh&&height<DANGER)vent=t;
  wasHigh=height>=DANGER;
  const clear=clamp(1-(t-cut)/.64),relief=Math.max(clamp(1-(t-vent)/2.6),clear*Math.min(1,.18*lines+.08*chain));
  const warning=s.warned||s.incoming>=0||t-threat<1.2;
  const attack=clamp(1-(t-hurt)/1.7);
  const stress=Number(s.surge||false)*.18+s.guard.length*.11+s.claims.length*.045+(s.spit>t||s.boost>t||s.vision>t?.12:0);
  const pressure=clamp(.09+damage*.23+danger*.64+stress+(warning?.24:0)+attack*.32-relief*.48-(active(s)===1?.08:0));
  const state=s.status==='won'?'dying':s.status==='lost'||danger>=.8||pressure>.83?'critical':warning||attack>.5?'defensive':damage>=.65?'wounded':pressure>.37?'agitated':s.drops||s.time>3?'observing':'dormant';
  const phase=finale(s)?damage>=.7?3:damage>=.3?2:1:1;
  peak=Math.max(peak,height);
  Object.assign(view,{state,pressure,damage,relief,clear,chain:lastDrop===s.drops?chain:0,lines,phase,danger,peak});
  return view;
 }
 return {sample,event,reset,view};
}
