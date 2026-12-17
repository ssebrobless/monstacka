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
 ['Sedating Spit','Look at your two charge lights. Spit drains them.','Hold a line clear in reserve to wash the spit away.','Sedate slows the next fall and gives you longer to lock.'],
 ['Calculated Prediction','A fifth rotation marks your piece. Try one more turn.','The mark cuts line points. Stop at four turns per piece.','Calculation reveals two extra pieces in the gold slots.'],
 ['Insatiable Hunger','Watch the highest monster. Hunger eats a whole piece.','The top monster is gone. Plan around the gap.','Digest eats up to eight waste cells, even without a line clear.'],
 ['Vision Loss','Watch the pile as the lights dim.','Use the outlines to land while the colors fade.','Echo Guide restores a bright landing outline.'],
 ['Resilient Cells','Watch the bottom center. A claimed monster can block a clear.','Clear another row to free the marked monster.','Stitch seals a buried hole. Look for the new patch.'],
 ['Guard Pressure','Watch the bottom of the chamber. The floor will lift.','Drop the long piece into the gap to vent the raised floor.','Guard Break removes up to six waste cells. It is separate from venting the floor.']
];
export function lesson(id,size){
 const [enemy,watch,react,result]=demonstrations[id];
 const config={mode:'campaign',room:introductions[id],size,seed:617,assists:true};
 let state,phase=0,remaining=0;
 function board(kind){
  state=create(config);populate(state,kind);
  state.piece.y=1;
 }
 board(id===6||id===1||id===5?'gap':'low');
 if(id===1)state.charge=2;
 if(id===2){state.turns=4;state.piece={id:2,x:3,y:2,rot:0}}
 const stages=[
  ['Enemy · '+enemy,watch,id===2?'cw':'next','Trigger attack'],
  ['Enemy · '+enemy,react,'drop','Land the piece'],
  ['Your turn',`Now try ${names[id]} on your side. Two lights are already charged.`,'next','Take the free piece'],
  ['Friendly · '+ABILITIES[id],`Store ${names[id]} in Hold. Watch the left monitor.`,'hold','Store'],
  ['Hold · Stored','Place the replacement to unlock Hold again.','drop','Place replacement'],
  ['Hold · Swap back',`Retrieve ${names[id]} from the left screen.`,'hold','Retrieve'],
  ['Hold · One lamp left','Land the retrieved monster to light the last lamp and fire its assist.','drop','Fire assist'],
  [ABILITIES[id]+' · Fired',result+(id===6?' Meet each enemy to unlock its assist.':''),'next','Continue']
 ];
 function advance(action){
  if(action!==stages[phase][2])return [];
  let events=[];
  if(phase===0&&id!==2){
   events=fireEnemy(state,id);
   if(id===0){
    state.guardElapsed=guardInterval(state);
    events.push(...step(state));
   }
  }
  else if(phase===2){
   board(id===3||id===6?'waste':id===5?'broken':id===0?'high':'low');
   // Alert needs a danger-height shoulder, but leave the four-cell bar
   // a landing well even on the shortest board.
   if(id===0)state.cells=state.cells.filter(cell=>Math.abs(cell.x-state.cols/2)>2||cell.y>=state.rows-4);
   state.piece={id,x:Math.floor((state.cols-parts[id][0].w)/2),y:1,rot:0};
   state.queue[0]=id===4?2:4;state.charge=2;
   events.push({type:'spawn',id});
  }else if(action!=='next')events=step(state,[action]);
  phase++;
  remaining=phase===1?HZ:phase===7?2*HZ:Math.round(HZ*.35);
  return events;
 }
 // Stop the simulation between prompts so reading slowly cannot cause a loss.
 function tick(){if(remaining>0){remaining--;return step(state)}return []}
 return {id,advance,tick,get state(){return state},get done(){return phase===stages.length},get phase(){return phase},
  get prompt(){const [title,body,action,label]=stages[phase];return {title,body,action,label}}
 };
}
