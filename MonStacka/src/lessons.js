import {missions,names,parts} from './content.js';
import {create,step,fireEnemy,HZ,ABILITIES,guardInterval} from './engine.js';
import {populate} from './lab-sim.js';

// Capture the authored order before the lab starts editing its room presets.
export const introductions=names.map((_,id)=>missions.findIndex(m=>m.enemies.includes(id)));
export function unlocks(room){
 return introductions.reduce((mask,first,id)=>first>=0&&first<=room?mask|1<<id:mask,0);
}
export const arrivals=room=>missions[room].enemies.filter(id=>introductions[id]===room);
const demonstrations=[
 ['Adrenaline Rush','Watch the floor. Rush wakes the pressure pump.','The boost can raise the floor. Keep the stack low.','Alert boosts line points by half while the stack is at the danger line.'],
 ['Sedating Spit','Look at your two charge lights. Spit drains them.','Clear a line to wash the spit away.','Sedate slows the next fall and gives you longer to lock.'],
 ['Calculated Prediction','A fifth rotation marks your piece. Try one more turn.','The mark cuts line points. Stop at four turns per piece.','Calculation reveals two extra pieces. Turns are safe for eight seconds.'],
 ['Insatiable Hunger','Watch the highest monster. Hunger eats a whole piece.','The top monster is gone. Plan around the gap.','Digest eats up to eight waste cells, even without a line clear.'],
 ['Vision Loss','Watch the pile as the lights dim.','Use the outlines to land while the colors fade.','Echo Guide lights your landing and blocks dimming for eight seconds.'],
 ['Resilient Cells','Watch the bottom center. A claimed monster can block a clear.','Clear another row to free the marked monster.','Stitch seals a buried hole. Look for the new patch.'],
 ['Guard Pressure','Watch the bottom of the chamber. The floor will lift.','Drop the long piece into the gap to vent the raised floor.','Guard Break vents one raised row and arms a shield for the next hit.']
];
// Which reserve button teaches the dose bank: Muwerde (chapter 2) opens the first, Echo Guide (chapter 3) the second.
export const reserveLessons={2:'reserve1',4:'reserve2'};
export function lesson(id,size,{basics=false}={}){
 const [enemy,watch,react,result]=demonstrations[id];
 const config={mode:'campaign',room:introductions[id],size,seed:617,assists:true,circulation:true,revision:3,unlocked:unlocks(introductions[id])};
 const bank=reserveLessons[id],slot=bank&&bank.slice(-1),guard=id===6;
 let state,phase=0,remaining=0;
 function board(kind){
  state=create(config);state.lessonEnemy=id;populate(state,kind);
  state.piece.y=1;
 }
 // The authored first board of each demonstration.
 function setup(){
  board(id===6||id===1||id===5?'gap':'low');
  if(id===1)state.charge=2;
  if(id===2){state.turns=4;state.piece={id:2,x:3,y:2,rot:0}}
 }
 if(basics)board('low');else setup();
 const S=(kind,side,title,body,action,label,wait=Math.round(HZ*.35),also)=>({kind,side,title,body,action,label,wait,also});
 const stages=[];
 if(basics)stages.push(
  S('basic','enemy','Controls · Move','Slide the piece sideways.','right','Move',undefined,'left'),
  S('basic','enemy','Controls · Rotate','Turn it a quarter turn.','cw','Rotate'),
  S('basic','enemy','Controls · Soft drop','Lower the monster a step. Hold this key during play to bring it down faster.','soft','Lower'),
  S('step','enemy','Controls · Drop','Send the monster straight to its outline. It locks on landing.','drop','Drop'),
  S('setup','enemy','Controls · Landed','That monster stays in the stack. Fill a row to clear it. Next, try a board with a gap ready for you.','next','Try the gap')
 );
 stages.push(
  S('enemy','enemy','Enemy · '+enemy,watch,id===2?'cw':'next','Trigger attack',HZ),
  S('react','enemy','Enemy · '+enemy,react,'drop','Land the piece'),
  S('turn','friend','Your turn',`Now try ${names[id]} on your side. Two lights are already charged.`,'next','Take the free piece'),
  S('step','friend','Friendly · '+ABILITIES[id],`Your assists are on the left. Store ${names[id]} in the Hold jar.`,'hold','Store'),
  S('step','friend','Hold · Stored','Place the replacement to unlock Hold again.','drop','Place replacement'),
  S('step','friend','Hold · Swap back',`Retrieve ${names[id]} from the jar. Its outline will light up.`,'hold','Retrieve')
 );
 if(bank)stages.push(
  S('step','friend',`Reserve ${slot} · Store`,`${names[id]} is fully charged. Bank its dose in Reserve ${slot} instead of spending it.`,bank,'Store dose'),
  S('step','friend',`Reserve ${slot} · Banked`,'The piece lands as an ordinary piece. The dose stays banked.','drop','Land the piece'),
  S('step','friend',`Reserve ${slot} · Withdraw`,`Take the dose back out. It fires when this piece lands.`,bank,'Withdraw dose'),
  S('step','friend',ABILITIES[id]+' · Withdrawn','Land the piece to fire the banked assist.','drop','Fire assist',2*HZ)
 );else stages.push(
  S('step','friend','Hold · One lamp left','Land the retrieved monster to light the last lamp and fire its assist.','drop','Fire assist',guard?HZ:2*HZ)
 );
 if(guard)stages.push(
  S('strike','friend','Guard Break · Armed','The raised row is vented and the shield is armed. Now the enemy strikes again.','next','Trigger attack',HZ),
  S('final','friend','Guard Break · Blocked','The shield took the hit and the floor stayed down. Meet each enemy to unlock its assist.','next','Continue')
 );
 else stages.push(S('final','friend',ABILITIES[id]+' · Fired',result,'next','Continue'));
 function advance(action){
  const st=stages[phase];
  if(action!==st.action&&action!==st.also)return [];
  let events=[];
  switch(st.kind){
   case 'basic':events=step(state,[action,'-'+action]);break;
   case 'setup':setup();break;
   case 'enemy':
    if(id===2)events=step(state,[action]);
    else{
     events=fireEnemy(state,id);
     if(id===0){
      state.guardElapsed=guardInterval(state);
      events.push(...step(state));
     }
    }
    break;
   case 'strike':events=fireEnemy(state,id);break;
   case 'turn':
    board(id===3?'waste':id===5?'broken':id===0?'high':'low');
    // Alert needs a danger-height shoulder, but leave the four-cell bar
    // a landing well even on the shortest board.
    if(id===0)state.cells=state.cells.filter(cell=>Math.abs(cell.x-state.cols/2)>2||cell.y>=state.rows-4);
    // Guard Break needs one raised row for the assist to vent.
    if(guard)fireEnemy(state,id);
    state.piece={id,x:Math.floor((state.cols-parts[id][0].w)/2),y:1,rot:0};
    state.queue[0]=id===4?2:4;state.charge=2;
    events.push({type:'spawn',id});
    break;
   case 'final':break;
   default:events=step(state,[action]);
  }
  phase++;
  remaining=st.wait;
  return events;
 }
 // Stop the simulation between prompts so reading slowly cannot cause a loss.
 function tick(){if(remaining>0){remaining--;return step(state)}return []}
 return {id,advance,tick,get state(){return state},get done(){return phase===stages.length},get phase(){return phase},
  get total(){return stages.length},get last(){return phase===stages.length-1},
  get prompt(){
   const {title,body,action,label,side,also}=stages[phase];
   // Spit changes the left charge rack, not the enemy monitor.
   return {title,body,action,label,side,also,showLeft:id===1&&side==='enemy'};
  }
 };
}
