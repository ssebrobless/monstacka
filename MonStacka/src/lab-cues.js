import {missions,names,parts} from './content.js';
import {ABILITIES,active,chargeNeed,guardInterval,holdEnabled,knownAssist,meal,claimMax,readyDose,circ,finale,roomRules} from './engine.js';
import {drawInjectors,loadInjectors,tint} from './injectors.js';
import {drawBeacon,loadBeacon} from './beacon.js';

const benefits=[['DANGER','BONUS ×1.5'],['SLOW FALL','LONGER LOCK'],['TWO EXTRA','PREVIEWS'],['EAT WASTE','UP TO 8'],['SHOW LANDING'],['REPAIR','ONE HOLE'],['BREAK WASTE','UP TO 6']];
const attacks=[['ADRENALINE','RUSH'],['SEDATING','SPIT'],['CALCULATED','PREDICTION'],['INSATIABLE','HUNGER'],['VISION LOSS'],['RESILIENT','CELLS'],['GUARD','PRESSURE']];
const response=[['KEEP STACK','LOW'],['CLEAR A LINE','TO UNBLOCK'],['STOP AT','4 TURNS'],['PROTECT','TOP PIECE'],['PLAN BEFORE','LIGHTS DIM'],['CLEAR OTHER','ROWS FIRST'],['CLEAR A LINE','TO VENT']];
const tags=['RUSH','SPIT','TURNS','HUNGER','DIM','STITCH','FLOOR'];
const clamp=v=>Math.max(0,Math.min(1,v));
const upper=id=>names[id].toUpperCase();

function threat(s,id,age,scheduled){
 let live=false,steps=6,span=1,seconds=Infinity,amount=0;
 switch(id){
  case 0:live=s.boost>s.time;span=20;seconds=s.boostAt-s.time;break;
  case 1:live=s.spit>s.time;span=15;seconds=s.spitAt-s.time;break;
  case 2:live=s.penalty<1;steps=5;amount=s.turns/5;break;
  case 3:steps=meal(s);amount=s.hunger/steps;break;
  case 4:live=s.vision>s.time;span=12;seconds=s.visionAt-s.time;break;
  case 5:live=s.claims.length>0;span=10;if(s.claims.length<claimMax(s))seconds=s.claimAt-s.time;break;
  case 6:live=s.guard.length>0;span=guardInterval(s);seconds=span-s.guardElapsed;break;
 }
 if(s.config.revision===3&&active(s)===id&&(id===2||id===4)&&!live){
  return {id,score:0,imminent:false,urgent:false,live:false,status:'SAFE',steps,amount:0,label:`${id+1} ${tags[id]}`,travel:0};
 }
 if(finale(s)){
  const imminent=s.incoming===id;
  const score=imminent?30:age<1?20:live?10:0;
  const status=imminent?s.untilStrike?`${s.untilStrike} LEFT`:'NOW':age<.85?'FIRE':live?'LIVE':'IDLE';
  return {id,score,imminent,urgent:imminent||age<1,live,status,steps:1,amount:imminent?1-s.untilStrike/6:live?1:0,label:`${id+1} ${tags[id]}`,travel:age/.8};
 }
 if(!scheduled)seconds=Infinity;
 if(Number.isFinite(seconds))amount=1-seconds/span;
 const imminent=seconds<=2||(id===2&&s.turns===4)||(id===3&&steps>1&&s.hunger===steps-1);
 const urgent=age<1.2||imminent;
 const score=age<1.2?20-age:imminent?12+clamp(amount):live?7+clamp(amount):clamp(amount);
 const status=age<.85?'FIRE':imminent?'SOON':live?'LIVE':id===2||id===3?`${Math.round(amount*steps)}/${steps}`:'ARMED';
 return {id,score,imminent,urgent,live,status,steps,amount:clamp(amount),label:`${id+1} ${tags[id]}`,travel:age/.8};
}
function assistPanel(s,shot,dose,denied,swapped,ended){
 const t=s.time,goal=chargeNeed(s),a=active(s),age=shot?t-shot.at:Infinity;
 const held=s.fromHold?s.piece.id:s.hold,locked=!holdEnabled(s),blocked=s.spit>t;
 const firing=age<1.35&&['assist','released'].includes(shot.type);
 const known=held==null||knownAssist(s,held);
 const ready=s.charge>=goal-1&&!blocked&&!locked&&known;
 const assist=locked?null:blocked?1:firing?shot.id:held;
 const heldName=s.hold===null?'EMPTY':`HELD: ${upper(s.hold)}`;
 const panel={goal,assist,heldName,ready,active:a>=0,firing,travel:firing?age/.8:-1,
  intake:!locked&&!blocked&&!firing&&t-dose<.55?(t-dose)/.55:-1,
  amount:firing?clamp(1-(age-.24)/.64):blocked?1:(s.charge-clamp(1-(t-dose-.18)/.32))/goal,
  leftTitle:s.fromHold?'Retrieved':'Held assist',left:held==null?['HOLD TO','STORE']:[ABILITIES[held],...benefits[held]],
  focus:s.fromHold?upper(s.piece.id):held==null?'NO ASSIST':ABILITIES[held],
  charge:`${s.charge} / ${goal} DOSES`,instruction:s.fromHold?(ready?'DROP TO FIRE':'DROP +1'):s.swapped?'LAND FIRST':s.hold===null?'C · STORE':'C · RETRIEVE',
  denied:t<denied,swapPulse:t-swapped<.72};
 if(locked)return {...panel,left:['LOCKED','THIS ROOM'],heldName:'OFFLINE',focus:'HOLD LOCKED',charge:'—',instruction:'NO ASSISTS'};
 if(blocked)return {...panel,left:['CONTAMINATED','CLEAR A LINE'],focus:'BLOCKED',charge:'SPIT',instruction:'CLEAR A LINE'};
 if(!known&&!firing&&a<0){
  panel.left=['ASSIST LOCKED','CAN CHARGE'];
  panel.focus=upper(held);
  if(s.charge>=goal-1){
   panel.left=['CHARGE SAVED','SWAP TO FIRE'];
   if(s.fromHold)panel.instruction='LAND FIRST';
  }
 }
 if(circ(s)&&known&&held!=null){
  // Retrieval arms a charge; only landing the retrieved piece spends it.
  panel.left=s.fromHold?(ready?['LAND TO','FIRE']:['LAND TO','CHARGE']):['SWAP BACK','THEN LAND'];
 }
 if(t<denied)panel.instruction='LAND FIRST';
 if(s.fromHold)panel.focus=`NOW: ${upper(s.piece.id)}`;
 if(age<1.35){
  const {id,type,count}=shot;
  const result=type==='stored'?'STORED':type==='preserved'?'CHARGE KEPT':a===id?'ACTIVATED':`${count} AFFECTED`;
  panel.leftTitle='Assist';panel.left=[ABILITIES[id],result];panel.focus=ABILITIES[id];panel.charge=result;
 }else if(s.swapped&&!s.fromHold){
  panel.leftTitle='Stored';panel.left=['LAND FIRST','THEN SWAP'];
 }else if(a>=0&&!s.fromHold){panel.leftTitle='Active assist';panel.left=[ABILITIES[a],...benefits[a]]}
 else if(t<ended&&!s.fromHold)panel.left=['SEDATE ENDED','NORMAL FALL'];
 else if(s.storedAssist>=0&&!s.fromHold)panel.left=[ABILITIES[s.storedAssist],'WAITING FOR','TARGET'];
 if(t-dose<.9&&!firing&&age>1.35)panel.charge=`+1 · ${s.charge}/${goal}`;
 if(ready&&!s.fromHold&&!s.swapped&&s.hold!=null&&age>1.35)panel.instruction='C · ARM';
 return panel;
}

export function createCues(){
 const fired=new Float64Array(7),slots=Array(4).fill(null);
 let shot,beacon,dose,relieved,denied,swapped,previous,ended,announced,ui,liveMask;
 const waves=[];
 function reset(){
  fired.fill(-100);dose=relieved=denied=swapped=ended=-100;previous=-1;shot=beacon=null;announced=liveMask=waves.length=0;slots.fill(null);
 }
 reset();
 function event(e,s){
  const t=s.time;
  if(e.type==='denied'||e.type==='warning'&&e.text==='Place before swapping')denied=t+1.1;
  if(e.type==='hold'){swapped=t;denied=ended=-1;shot=null}
  if(e.type==='lock')denied=-1;
  if(e.type==='charge')dose=t;
  if(e.type==='attack'||e.type==='assist'||e.type==='released')beacon={id:e.id,type:e.type,at:t};
  if(['assist','stored','preserved','released'].includes(e.type))shot={id:e.id,at:t,type:e.type,count:e.count};
  if(e.type==='attack'){
   fired[e.id]=t;
   if(e.id===1)shot=null;
   if(e.id===6)relieved=-1;
  }
  if(e.type==='relief'&&e.id===6)relieved=t;
 }
 function readout(s,controls){
  const t=s.time,spec=roomRules(s.config)??missions[s.config.room],a=active(s);
  if(previous===1&&a<0&&s.spit<=t)ended=t+1.4;
  previous=a;
  let focus=null,alarm=null,nextMask=0;
  for(let i=0;i<4;i++){
   // A guided demonstration only teaches one threat, even in a shared room.
   const id=s.lessonEnemy==null?spec.enemies[i]:i===0?s.lessonEnemy:null;
   slots[i]=id==null?null:threat(s,id,t-fired[id],true);
  }
  // Manual tests can inject an off-roster enemy. Never displace any room port.
  for(let id=0;id<7;id++)if(fired[id]>=0&&!spec.enemies.includes(id)){
   const extra=threat(s,id,t-fired[id],false);
   if(extra.live||t-fired[id]<1.5){
    const i=slots.findIndex(slot=>!slot);
    if(i>=0)slots[i]=extra;
    else if(!focus||extra.score>focus.score)focus=extra;
   }
  }
  for(const slot of slots){
   if(!slot)continue;
   if(!focus||slot.score>focus.score)focus=slot;
   if(slot.imminent&&(slot.id!==6||finale(s))){
    const bit=1<<slot.id;nextMask|=bit;
    if(!(announced&bit))alarm=slot.id;
   }
  }
  announced=nextMask;
  const owner=focus?.id??-1;
  const warning=owner===6&&focus.imminent?'FLOOR RISING':focus?.urgent?`${tags[owner]} ${focus.status}`:'';
  const right=owner<0?['NO THREAT']:[`${owner+1} ${upper(owner)}`,...attacks[owner]];
  let action=owner<0?['STANDBY']:response[owner];
  if(owner===6){
   if(t-relieved<1.4&&!s.guard.length)action=['VENTED','FLOOR FREE'];
   else if(!s.guard.length)action=focus.imminent?['LEAVE SPACE','CLEAR LOW']:['KEEP SPACE','ABOVE STACK'];
  }else if(owner===2&&s.penalty<1)action=['MARKED',`${Math.round(s.penalty*100)}% VALUE`];
  else if(owner===0&&s.guard.length)action=['RUSH ROW','CLEAR A LINE'];
  else if(owner===1&&!focus.live)action=['USE ASSIST','BEFORE SPIT'];
  else if(owner===4&&focus.live)action=['FOLLOW THE','OUTLINES'];
  if(focus?.status==='SAFE')action=owner===2?['TURNS FREE','NO NEW MARK']:['VISION','PROTECTED'];
  let mask=0;
  waves.length=0;
  for(const slot of slots)if(slot?.live)mask|=1<<slot.id;
  for(let id=0;id<7;id++){
   const age=t-fired[id];
   if(age<1||(mask&(1<<id)))waves.push({color:tint[id],phase:age%1,reverse:true});
  }
  if(a>=0||shot&&t-shot.at<1&&['assist','released'].includes(shot.type)){
   const id=a>=0?a:shot.id;
   const age=t-(a>=0?s.activeEnd-8:shot.at);
   if(a>=0)mask|=1<<(7+id);
   waves.push({color:tint[id],phase:age%1,reverse:false});
  }
  // Spit, Sedate and pressure already have their own release samples.
  const waveEnded=!!(liveMask&~mask&~((1<<1)|(1<<6)|(1<<8)));
  liveMask=mask;
  ui={...assistPanel(s,shot,dose,denied,swapped,ended),floor:Number(spec.id[0]),slots,owner,right,response:action,alarm,warning,urgent:!!focus?.urgent,
   activeColor:tint[a],timer:a<0?'':`${ABILITIES[a]} ${Math.ceil(s.activeEnd-t)}s`,waves,ended:waveEnded};
  if(circ(s)){
   ui.dose=readyDose(s);
   if(s.prepared>=0&&s.spit<=t){
    ui.leftTitle='Reserve';ui.assist=s.prepared;ui.ready=true;
    ui.focus=ABILITIES[s.prepared];ui.instruction='DROP TO FIRE';
    ui.left=[ui.focus,'ON LANDING'];ui.firing=false;ui.travel=-1;ui.amount=1;
   }else if(ui.assist===6&&ui.left[1]==='BREAK WASTE')ui.left=['GUARD BREAK','BLOCK ONE HIT'];
   if(ui.firing&&ui.assist===6){
    ui.left=['GUARD BREAK',s.shield?'PROTECTED':'GUARDED'];
    ui.charge=s.shield?'SHIELD ON':'GUARDED';
   }
   if(s.shield&&focus?.imminent&&![0,4].includes(owner))ui.response=['GUARD READY','KEEP STACKING'];
   if(finale(s)&&!focus?.score){
    ui.response=['BUILD A LINE',`${s.untilStrike} TO STRIKE`];
    ui.right=['CREATION',s.score>=spec.hp*.7?'COLLAPSE':s.score>=spec.hp*.3?'REJECTION':'RESISTANCE'];
    ui.owner=-1;ui.priority=null;
   }
  }
  if(controls&&controls.hold!=='KeyC'){
   const hold=controls.hold.replace(/^(Key|Digit|Arrow)/,'').toUpperCase();
   ui.instruction=ui.instruction.replace(/^C ·/,hold+' ·');
  }
  if(ui.assist!=null&&ui.assist!==s.hold){
   ui.heldName=`${ui.firing?'FIRED':s.prepared>=0?'BANK':'NOW'}: ${upper(ui.assist)}`;
  }
  ui.ink=tint[ui.assist]??'#a6f6df';
  ui.threatInk=tint[owner]??'#b2cbc9';
  ui.priority=focus;
  ui.holdEnabled=holdEnabled(s)&&s.spit<=s.time;
  if(s.status==='lost'){
   ui.intake=ui.travel=-1;ui.firing=ui.swapPulse=ui.denied=false;
   ui.amount=ui.holdEnabled?clamp(s.charge/ui.goal):s.spit>s.time?1:0;
   ui.charge=ui.holdEnabled?`${s.charge} / ${ui.goal} DOSES`:ui.charge;
   ui.instruction='STOPPED';ui.warning='';
   waves.length=0;
  }
  if(spec.mute){
   ui.leftTitle='Held assist';ui.left=['HINTS OFF'];
   ui.focus=ui.instruction='';
  }
  return ui;
 }
 function draw(c,s,f,reduce,dither){
  drawInjectors(c,s,f,ui,reduce,dither);
  if(s.status!=='playing')return;
  const {x,y,w,h,unit:u}=f,base=y+h,t=s.time,a=active(s);
  const wave=reduce?.5:.5+.5*Math.sin(t*4),pressure=slots.find(slot=>slot?.id===6);
  c.save();c.beginPath();c.rect(x,y,w,h);c.clip();
  const edge=base-s.guard.length*u;
  if(s.guard.length){
   c.fillStyle=tint[6]+'30';c.fillRect(x,edge,w,base-edge);c.strokeStyle=tint[6];c.lineWidth=3;c.strokeRect(x,edge,w,base-edge);
  }
  if(pressure?.imminent){
   c.strokeStyle=tint[6];c.lineWidth=3;
   for(let j=0;j<s.cols;j++){
    const xx=x+(j+.5)*u,yy=edge-5-7*wave;c.beginPath();c.moveTo(xx-7,yy);c.lineTo(xx,yy-7);c.lineTo(xx+7,yy);c.stroke();
   }
  }
  if(t-relieved<.7){c.globalAlpha=1-(t-relieved)/.7;c.fillStyle=tint[6];c.fillRect(x,edge-5,w,5);c.globalAlpha=1}
  if(!circ(s)&&(s.fromHold||a===1||ui.swapPulse)){
   const p=s.piece,col=tint[a===1?1:p.id];
   c.strokeStyle=col;c.lineWidth=2;
   for(const [i,j] of parts[p.id][p.rot].cells){
    const px=x+(i+p.x)*u,py=y+(j+p.y)*u;
    if(a===1){const tail=c.createLinearGradient(0,py-u,0,py);tail.addColorStop(0,col+'00');tail.addColorStop(1,col+'47');c.fillStyle=tail;c.fillRect(px,py-u,u,u)}
    c.strokeRect(px+1,py+1,u-2,u-2);
   }
  }
  c.restore();
  if(beacon)drawBeacon(c,s,f,beacon,reduce);
 }
 return {load:()=>Promise.all([loadInjectors(),loadBeacon()]),reset,event,readout,draw};
}
