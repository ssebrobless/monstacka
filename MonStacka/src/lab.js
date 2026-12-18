import {missions, names, sizes} from './content.js';
import {create, step, HZ, active, guardInterval, ABILITIES} from './engine.js';
import {createBiology} from './biology.js';
import {createSound} from './sound.js';
import {scoreEnding} from './ending.js';
import {defaults} from './profile.js';
import {input} from './input.js';
import * as gallery from './gallery.js';
import {createCues} from './lab-cues.js';
import {createDock} from './docking.js';
import {createLabAudio} from './lab-audio.js';
import {signal as chamberSignal,ambience} from './chamber.js';
import {loadCirculation} from './circulation.js';
import {chamberEffects} from './chamber-effects.js';
import {feelTools} from './feel.js';
import {populate, forceNext, prime, triggerAssist, triggerEnemy} from './lab-sim.js';

const $=id=>document.getElementById(id);
const canvas=$('screen'), ctx=canvas.getContext('2d'), film=$('film');
const dock=createDock(ctx);
const options={...defaults,labBench:true,contrast:true,fusionEyes:true,ripples:true,reduce:matchMedia('(prefers-reduced-motion: reduce)').matches};
const sound=createSound(options), cues=createCues(),equipmentAudio=createLabAudio();
const mixEnding=scoreEnding(film,options);
const syncAudio=()=>equipmentAudio.sync(playing&&scene==='room',muted,Number($('rate').value));
// This document has its own module graph. Reset edited missions from the untouched
// catalog on every room change. Never load a player profile or write game records.
const catalog=structuredClone(missions), freePass={completed:missions.map((_,i)=>i)};
const tuning={gravity:'gravity',lock:'lock',limit:'time',hp:'hp',preview:'preview'};
const help=[
 'Earn 1.5× line points at 14 rows or higher.', 'Slow the fall and extend the time to lock for 8 seconds.',
 'See two extra previews for 8 seconds.', 'Consume up to 8 waste cells.', 'Highlight the landing for 8 seconds.',
 'Seal one covered hole.', 'Remove up to 6 waste cells.'
];
const threats=['Boost enemy difficulty and pressure.','Cancel charge and block assists. Clear a line to recover.','Cut the marked piece’s line value.','Eat a monster at the top of the stack.','Dim the pile temporarily.','Stitch a monster next to the source. Clear another line to free it.','Raise the floor. Clear a line or wait 6 seconds to release it.'];
const guide={pressure:'Watch the warning on the right. When the floor rises, press Space to clear the gap and release the row.',sedate:'Press Space to land Lysergicada. Watch the charge discharge and the next monster slow down for 8 seconds.',normal:'Pick a test to replay it from the same starting position. Tests replace the current pile.'};
let bio,controller,circuit,effects,s,scene='room',index=0,playing=false,unlocked=false,muted=false;
let age=0,last=0,lag=0,dirty=true,field,doors,focus=0,signalTimer,patch={};
const keys=[],lights=new Map();
const down=k=>lights.get(k)>s.tick;
const floorOf=i=>Number(missions[i].id[0])-1;
const monster=()=>Number($('monster').value);
const fmt=t=>`${String(Math.floor(t/60)).padStart(2,'0')}:${String(Math.floor(t%60)).padStart(2,'0')}.${Math.floor(t*10)%10}`;
function note(message,kind=''){
 const row=document.createElement('li'),stamp=document.createElement('time');
 stamp.textContent=fmt(s.time);row.className=kind;row.append(stamp,message);
 const list=$('log');list.prepend(row);if(list.childElementCount>100)list.lastChild.remove();
}
function signal(text,ms=2200){
 clearTimeout(signalTimer);$('signal').textContent=text;
 if(text&&ms)signalTimer=setTimeout(()=>$('signal').textContent='',ms);
}
function select(group,value){for(const b of $(group).querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.value===value))}
function soundOn(){
 if(unlocked||muted)return;
 unlocked=true;sound.unlock().catch(()=>{unlocked=false;signal('Audio unavailable')});
}
function release(){
 controller.reset();lights.clear();keys.length=0;
 if(!s)return;
 for(const k of ['left','right','soft'])if(s.keys[k])keys.push('-'+k);
}
function run(on){
 if(on)dock.finish();
 if(scene==='room'&&s.status!=='playing')on=false;
 if(!on)release();
 playing=on;last=performance.now();lag=0;dirty=true;
 $('play').textContent=on?'Pause':'Play';$('state').textContent=on?'Live':'Paused';$('state').classList.toggle('live',on);
 sound.pause(!on);
 syncAudio();
 if(!on||scene!=='room')musicReadout(null);
 if(scene==='film'){
  if(on)film.play().catch(()=>{if(scene==='film'&&playing){run(false);signal('Click Play to start the film')}});
  else film.pause();
 }
 if(document.body.classList.contains('clean')&&scene==='room'&&s.status==='playing')signal(on?'':'Paused · P to resume · V for tools',0);
}
function switchScene(to){
 dock.finish();
 release();film.pause();scene=to;age=0;signal('');$('enter').hidden=true;$('endTitle').hidden=true;
 $('hall').textContent=to==='hall'?'Chamber':'Hallway';$('ending').textContent=to==='film'?'Return':'Ending';
 $('step').disabled=to!=='room';$('door').disabled=to!=='room';$('play').disabled=['door','end'].includes(to);
 $('screen').style.cursor=to==='hall'||to==='door'?'pointer':'default';
 equipmentAudio.reset();
 sound.pause(true);sound.scene(to==='hall'?'hall':to==='film'?'film':'room',floorOf(index));
}
function prepare(){
 gallery.prepare(scene,index,options,freePass,sizes[s.config.size]);field=gallery.threshold();dirty=true;
}
function destinations(){
 $('floor').value=floorOf(index);$('room').replaceChildren();
 catalog.forEach((m,i)=>{if(floorOf(i)===floorOf(index))$('room').add(new Option(`${m.id} · ${m.title}`,i))});
 $('room').value=index;
}
function setup(i=index,example='normal'){
 missions[index]=catalog[index];index=i;
 const enabled=$('circuit').checked;
 const finale=enabled&&i===19&&example==='normal';
 const spec=missions[i]={...catalog[i],...(finale?{gravity:.32,lock:.3,preview:2,enemies:[6,5,3]}:{}),...patch};
 options.circuit=enabled?circuit:null;
 circuit.reset();effects.reset();
 $('circuitTools').hidden=!enabled;
 $('policy').disabled=enabled;
 $('limit').disabled=enabled;
 $('hold').disabled=enabled;
 if(enabled){spec.time=0;spec.hold=true;$('policy').value='preserve';select('preset','')}
 else if(!Object.keys(patch).length)select('preset','original');
 help[2]=enabled?'Preview two more pieces and turn freely for 8 seconds.':'See two extra previews for 8 seconds.';
 help[4]=enabled?'Restore vision and highlight the landing for 8 seconds.':'Highlight the landing for 8 seconds.';
 help[6]=enabled?'Release one pressure row and block the next hit.':'Remove up to 6 waste cells.';
 if(example==='pressure')spec.enemies=[6];
 if(example==='sedate'||example==='training'){spec.enemies=[];spec.hold=true;spec.mute=false}
 switchScene('room');destinations();
 const lab={threshold:Number($('threshold').value),policy:enabled?'preserve':$('policy').value,circulation:enabled,finale};
 s=create({mode:'campaign',room:i,size:Number($('size').value),assists:true,seed:17,lab,das:options.das,arr:options.arr,revision:enabled?3:undefined});
 for(const [id,key] of Object.entries(tuning))$(id).value=spec[key];
 $('hold').checked=spec.hold;
 $('charge').replaceChildren();for(let n=0;n<=lab.threshold;n++)$('charge').add(new Option(n===lab.threshold?`${n} · Trigger`:`${n} / ${lab.threshold}`,n));
 $('log').replaceChildren();
 $('guide').textContent=finale?'No deadline. Watch the gauge as you damage the room. Clear a line to vent stress.':guide[example];
 describe();
 if(example==='pressure'){
  populate(s,'gap');s.guardElapsed=guardInterval(s)-2.15;
 }else if(example==='sedate'){
  populate(s,'low');prime(s,1);
 }
 bio.reset();cues.reset();prepare();run(false);
 note(`${spec.id} · ${spec.title} — ${example==='normal'?'room ready':example==='pressure'?'isolated Guard Pressure':example==='training'?'Hold practice':'isolated Sedate'}`);
 if(example==='normal')note(`Threats: ${spec.enemies.map(id=>gallery.attacks[id]).join(' · ')||'None'}`,'enemy');
 if(example==='sedate')events(step(s,['hold']));
 update();draw();
 if(example==='normal')dock.begin(field,options.reduce);
}
function jump(i){patch={};select('preset','original');setup(i)}
function ensureRoom(){if(scene!=='room'||s.status!=='playing')setup()}
function start(){
 if(playing)return;
 run(true);
 if(s.tick<=1&&scene==='room')sound.event({type:'spawn',id:s.piece.id});
}
function example(which){
 const id=which==='sedate'?1:6;$('monster').value=id;describe();
 setup(index,which);start();
 if(which==='sedate')note('Press Space to activate Sedate','friend');
}
function events(batch){
 for(const e of batch){
  effects.event(e,s,field);
  gallery.event(e,s);
  chamberSignal(e,s,cues,equipmentAudio,sound,options.circuit,effects.view);
  if(e.type==='hold'){
   const incoming=batch[batch.indexOf(e)+1];
   note(`${names[e.id]} stored · ${names[incoming.id]} ${e.retrieved?'retrieved':'from queue'}`,'friend');
  }
  switch(e.type){
   case 'lock':note(`${names[e.id]} landed`);break;
   case 'guarded':note(`Guarded · ${gallery.attacks[e.id]} intercepted`,'friend');break;
   case 'reserve':note(`${e.count<0?'On deck':'Reserve '+(e.count+1)} · ${ABILITIES[e.id]} ${e.text}`,'friend');break;
   case 'clear':note(`${e.count} line${e.count===1?'':'s'} cleared · score ${s.score}`,'friend');break;
   case 'charge':note(`Hold charged · ${e.count} / ${s.config.lab.threshold}`,'friend');break;
   case 'stored':note(`${ABILITIES[e.id]} stored · waiting for a target`,'friend');break;
   case 'preserved':note(`${ABILITIES[e.id]} · no target, charge kept`);break;
   case 'released':note(`${ABILITIES[e.id]} released · ${e.count} affected`,'friend');break;
   case 'assist':note(`${names[e.id]} · ${ABILITIES[e.id]} · ${e.id===active(s)?help[e.id]:e.text}`,'friend');break;
   case 'attack':note(`${names[e.id]} · ${gallery.attacks[e.id]} · ${e.text==='rush pressure'?'extra pressure row':threats[e.id]}`,'enemy');break;
    case 'relief':note(`${e.id===6?'Pressure released':e.id===4?'Vision protected':'Assists available again'} · ${e.text==='clear'?'line clear':e.text}`,'friend');break;
   case 'warning':note(e.text==='strike'?`${gallery.attacks[e.id]} incoming`:e.text==='pressure'?'Guard Pressure · floor rises in 2s':e.text,'enemy');break;
   case 'lose':case 'win':note(e.text);break;
  }
 }
 if(s.status==='won')exitRoom();
 if(s.status==='lost'){
  run(false);$('play').disabled=true;signal(`${s.reason} · R to reset`,0);$('state').textContent='Lost';
 }
 dirty=true;
}
function tick(){
 const prior=active(s);
 const batch=step(s,keys);keys.length=0;
 if(batch.length)events(batch);
 if(prior!==-1&&active(s)!==prior)note(`${ABILITIES[prior]} ${s.spit>s.time?'interrupted':'ended'}`);
}
function update(){
 const time=fmt(s.time);
 if($('clock').textContent!==time)$('clock').textContent=time;
 const stats=`${s.score} pts · ${s.lines} lines · ${s.drops} placed`;
 if($('stats').textContent!==stats)$('stats').textContent=stats;
 if(options.circuit){
  const bank=`1 · ${ABILITIES[s.reserves[0]]??'Empty'}   /   2 · ${ABILITIES[s.reserves[1]]??'Empty'}`;
  const status=bank+(s.shield?' · Guarded':'')+(s.config.lab.finale?` · ${s.incoming>=0?gallery.attacks[s.incoming]+' incoming':s.untilStrike+' to strike'}`:'');
  if($('reserveInfo').textContent!==status)$('reserveInfo').textContent=status;
 }
 if(document.activeElement!==$('charge')&&Number($('charge').value)!==s.charge)$('charge').value=s.charge;
 const locked=!missions[index].hold;
 for(const id of ['charge','prime','assist'])$(id).disabled=locked;
 const msg=locked?'Hold locked in this room. Enable it under Balance.':s.spit>s.time?'Assists blocked. Clear a line to recover.':s.prepared>=0?`Land to release ${ABILITIES[s.prepared]} from reserve.`:s.storedAssist>=0?`${ABILITIES[s.storedAssist]} is waiting for a target.`:s.fromHold?`Land ${names[s.piece.id]} to ${s.charge>=s.config.lab.threshold-1?'activate '+ABILITIES[s.piece.id]:'gain a charge'}.`:s.swapped?'Place this piece before swapping again.':s.hold===null?'C stores a monster. Retrieve it later and land it to earn a charge.':`C retrieves ${names[s.hold]}. ${help[s.hold]}`;
 if($('holdHelp').textContent!==msg)$('holdHelp').textContent=msg;
}
let lastTempo=0,lastRows=0,lastFriendly=-1,lastHostile=-1,lastBreak=false,lastTrack;
function musicReadout(score){
 const bpm=score?.bpm??0,friend=score?.friendly??0,enemy=score?.hostile??0;
 const rest=!!score?.break;
 const rows=score?.rowsPerMinute??0;
 if(lastTempo!==bpm||lastRows!==rows||lastFriendly!==friend||lastHostile!==enemy||lastBreak!==rest||lastTrack!==score?.track){
  lastTrack=score?.track;
  lastRows=rows;
  lastBreak=rest;
  lastTempo=bpm;lastFriendly=friend;lastHostile=enemy;
  const layers=[lastTrack||$('floor').selectedOptions[0].textContent,`${bpm} BPM · ${rows} rows/min`];
  if(rest)layers.push('Clear break');
  if(friend)layers.push('Assist: '+ABILITIES.filter((_,i)=>friend&(1<<i)).join(', '));
  if(enemy)layers.push('Threat: '+gallery.attacks.filter((_,i)=>enemy&(1<<i)).join(', '));
  $('score').textContent=bpm?layers.join(' · '):playing?'Music off':'Play to hear the chapter score';
 }
}
function draw(){
 dock.finish();
 if(scene==='room'){
  options.readout=cues.readout(s);
  const life=options.organism=effects.sample(s);
  life.mix=Number($('adaptive').value);
  if(!$('feel').hidden)$('vitals').textContent=`${life.state} · pressure ${Math.round(life.pressure*100)}% · chain ${life.chain}`;
  if(playing){
   const score=sound.score(s,Number($('rate').value),life);
   life.beat=options.reduce?0:score?.heart??0;
   const audible=muted||!options.music?null:score;
   musicReadout(audible);
   if(!options.reduce)options.readout.rhythm=audible;
   ambience(s,options.readout,equipmentAudio,life);
  }
  gallery.matchFrame(s,options,down,sound.voice,!playing);
  cues.draw(ctx,s,field,options.reduce,options.dither);
  gallery.foreground(s,options);
  effects.draw(s,field,options);
  options.circuit?.feedback(ctx,s,field,options.reduce);
  update();
 }else if(scene==='hall')gallery.hallFrame(age,focus);
 else if(scene==='exit'&&gallery.exitFrame(age)){
  switchScene('door');run(false);$('enter').hidden=false;$('enter').textContent=index===19?'Step into daylight':'Return to hallway';
 }else if(scene==='film'){
  gallery.cinema(film);$('endTitle').hidden=film.currentTime<13.5;$('endTitle').style.opacity=Math.min(1,(film.currentTime-13.5)/3.2);
 }
 dirty=false;
}
function frame(now){
 controller.poll();
 if(playing){
  const delta=Math.max(0,Math.min(.25,(now-last)/1000))*Number($('rate').value);last=now;age+=delta;
  if(scene==='room'){
   lag+=delta*HZ;
   while(lag>=1&&playing&&scene==='room'){lag--;tick()}
  }
 }
 if(playing||dirty)draw();
 else if(dock.moving)dock.paint(now);
 requestAnimationFrame(frame);
}
function hall(){
 switchScene('hall');prepare();doors=gallery.targets().map(d=>{
  const path=new Path2D();for(let i=0;i<d.polygon.length;i+=2)path.lineTo(d.polygon[i],d.polygon[i+1]);path.closePath();return {...d,path};
 });
 focus=doors.findIndex(d=>d.index===index);run(true);signal('← → Select door · Enter to visit');
}
function enterDoor(){
 if(scene==='door'){if(index===19)ending();else hall();return}
 if(scene==='end'){setup();return}
 const target=doors[focus];if(target.index>=0)jump(target.index);
 else if(index>=17)ending();else{jump(doors.at(-2).index+1);hall()}
}
function hit(e){
 const b=canvas.getBoundingClientRect();return doors.findIndex(d=>ctx.isPointInPath(d.path,(e.clientX-b.left)*1600/b.width,(e.clientY-b.top)*900/b.height));
}
function exitRoom(){
 // Capture only settled tissue for the drain, not the active monster or test overlay.
 options.readout=cues.readout(s);
 const settled={...s,status:'won'};
 gallery.matchFrame(settled,options,down,sound.voice,true);
 cues.draw(ctx,settled,field,options.reduce,options.dither);
 gallery.foreground(settled,options);
 gallery.beginExit(s);switchScene('exit');run(true);
}
function ending(){
 switchScene('film');film.currentTime=0;film.playbackRate=Number($('rate').value);film.muted=muted;film.volume=options.master*options.effects/10000;run(true);
}
film.onended=()=>{switchScene('end');run(false);$('endTitle').hidden=false;$('endTitle').style.opacity=1;$('enter').hidden=false;$('enter').textContent='Return to chamber'};
function describe(){
 const id=monster();
  $('lesson').textContent=`Practice both sides · ${names[id]}`;
 for(const [control,label,value] of [['assist','Friendly',ABILITIES[id]],['attack','Enemy',gallery.attacks[id]]]){
  const small=document.createElement('small');small.textContent=label;$(control).replaceChildren(small,value);
 }
 $('description').textContent=help[id]+' / '+threats[id];
}
function manual(fn){
 ensureRoom();release();start();
 const batch=fn(s,monster());
 events(batch);update();
 if(batch.length===1&&batch[0].type==='warning')signal(batch[0].text);
}
function clean(){
 const hidden=document.body.classList.toggle('clean');
 signal(hidden?'V to show tools · P to play or pause':'');
}
function fullscreen(){if(document.fullscreenElement)document.exitFullscreen();else document.documentElement.requestFullscreen()}
function toggle(){
 if(playing){
  if(scene==='room'&&keys.length)tick();
  run(false);
 }else if(!$('play').disabled)start();
}
function submit(action){
 if(action==='retry'){setup();return}
 if(action==='pause'){toggle();return}
 if(scene!=='room'||s.status!=='playing')return;
 if(action.startsWith('-')){lights.delete(action.slice(1));if(!playing)return}
 else {start();lights.set(action,['left','right','soft'].includes(action)?Infinity:s.tick+16)}
 keys.push(action);
}
function navigate(code){
 if(scene==='room'&&options.circuit&&/^Digit[12]$/.test(code)){
  submit('reserve'+code.at(-1));return true;
 }
 if(code==='KeyV'){clean();return true}
 if(scene==='hall'){
  if(code.startsWith('Arrow')){focus=(focus+doors.length+(['ArrowLeft','ArrowUp'].includes(code)?-1:1))%doors.length;dirty=true;return true}
  if(code==='Enter'||code==='Space'){enterDoor();return true}
 }
 if((scene==='door'||scene==='end')&&(code==='Enter'||code==='Space')){enterDoor();return true}
 if(scene!=='room'&&code==='Escape'){setup();return true}
 if(code==='Enter'||scene==='film'&&code==='Space'){toggle();return true}
 return false;
}
function wire(){
 gallery.floors.forEach((name,i)=>$('floor').add(new Option(`0${i+1} · ${name}`,i)));
 sizes.forEach(([w,h],i)=>$('size').add(new Option(`${w} × ${h}`,i)));
 $('size').value=3;
 options.actionFirst=true;select('layout','response');
 $('circuit').onchange=()=>jump(index);
 $('creation').onclick=()=>{ $('size').value=3;jump(19) };
 $('probe').onclick=()=>{ensureRoom();start();events(triggerEnemy(s,6));update()};
 $('protect').onclick=()=>{
  setup(index,'training');
  $('monster').value=6;describe();prime(s,6);
  events(step(s,['hold']));
  $('guide').textContent='Space arms Guard Break. Press Test hit to intercept pressure. Or press 1 to store, land, then press 1 and land again to fire.';
  note('Aggraso ready · Space to arm or 1 / 2 to reserve','friend');
  update();draw();
 };
 for(const id of ['next','monster'])names.forEach((name,i)=>$(id).add(new Option(name,i)));
 $('monster').value=1;describe();$('monster').onchange=describe;
 $('floor').onchange=()=>jump(catalog.findIndex((_,i)=>floorOf(i)===Number($('floor').value)));
 $('room').onchange=()=>jump(Number($('room').value));
 $('size').onchange=$('threshold').onchange=$('policy').onchange=$('reset').onclick=()=>setup();
 $('view').onclick=clean;$('play').onclick=toggle;$('hall').onclick=()=>scene==='hall'?setup():hall();
 $('audio').onclick=()=>{muted=!muted;sound.set({master:muted?0:options.master});film.muted=muted;$('audio').textContent=muted?'Sound off':'Sound on';$('audio').setAttribute('aria-pressed',String(!muted));if(!muted)soundOn()};
 $('step').onclick=()=>{run(false);for(let i=0;i<HZ/10&&scene==='room'&&s.status==='playing';i++)tick()};
 $('audio').addEventListener('click',syncAudio);
 $('music').value=options.music;
 $('music').oninput=()=>{options.music=Number($('music').value);sound.set({music:options.music});mixEnding()};
 $('rate').onchange=()=>{film.playbackRate=Number($('rate').value);syncAudio()};
 $('door').onclick=exitRoom;$('enter').onclick=enterDoor;$('ending').onclick=()=>scene==='film'?setup():ending();
 $('expand').onclick=()=>{const open=$('log').parentElement.classList.toggle('open');$('expand').textContent=open?'Collapse':'Expand';$('expand').setAttribute('aria-expanded',String(open))};
 canvas.onpointermove=e=>{if(scene==='hall'){const i=hit(e);if(i>=0){focus=i;dirty=true}}};
 canvas.onclick=e=>{
  if(scene==='hall'){const i=hit(e);if(i>=0){focus=i;enterDoor()}}
  else if(scene==='door'||scene==='end')enterDoor();else toggle();
 };
 const tabs=document.querySelectorAll('[data-tab]');
 for(const tab of tabs)tab.onclick=()=>{
  for(const t of tabs){$(t.dataset.tab).hidden=tab!==t;t.setAttribute('aria-pressed',String(t===tab))}
  document.querySelector('.scroll').scrollTop=0;
  dirty=true;
 };
 $('lesson').onclick=()=>{location.href=`./?lesson=${$('monster').value}`};
 $('holdDemo').onclick=()=>{
  setup(index,'training');
  forceNext(s,1);$('log').replaceChildren();
  $('guide').textContent='C stores the falling monster. Space lands its replacement. Press C again to retrieve your stored monster, then Space to earn a dose.';
  note('Hold training · press C to store '+names[s.piece.id]);dirty=true;
 };
 for(const b of $('layout').children)b.onclick=()=>{select('layout',b.value);options.actionFirst=b.value==='response';dirty=true};
 $('pressure').onclick=()=>example('pressure');$('sedate').onclick=()=>example('sedate');
 $('assist').onclick=()=>manual(triggerAssist);$('attack').onclick=()=>manual(triggerEnemy);
 $('prime').onclick=()=>{ensureRoom();run(false);prime(s,monster());cues.reset();prepare();note(`${names[monster()]} ready · C retrieves, Space activates`,'friend')};
 $('charge').onchange=()=>{
  const count=Number($('charge').value);ensureRoom();
  if(count===s.config.lab.threshold)manual(triggerAssist);
  else{run(false);s.charge=count;cues.reset();prepare();note(`Set charge to ${count} / ${s.config.lab.threshold}`)}
 };
 $('queue').onclick=()=>{ensureRoom();forceNext(s,Number($('next').value));note(`Next · ${names[s.queue[0]]}`);dirty=true};
 function pile(kind){
  ensureRoom();run(false);const changes=populate(s,kind);
  bio.reset();cues.reset();prepare();note(`Board setup · ${kind}`);
  events(changes);
 }
 for(const b of $('setups').children)b.onclick=()=>pile(b.value);
 feelTools(options,{
  pause:()=>run(false),
  change(){s.config.das=options.das;s.config.arr=options.arr;sound.set({reactions:options.reactions,impactScale:options.impactScale});dirty=true},
  clear(n){
   setup(index,'training');pile('gap');
   s.cells=s.cells.filter(a=>a.y>=s.rows-n);
   $('guide').textContent=`Space to clear ${n} · watch the valves and listen for the release.`;
   note(`Press Space · ${n} line${n===1?'':'s'} ready`);draw();
  }
 });
 $('waste').onclick=()=>pile('waste');
 $('contrast').checked=options.contrast;
 $('reduce').checked=options.reduce;$('dither').value=options.dither;$('amount').textContent=options.dither+'%';
 for(const key of ['fusionEyes','ripples']){
  $(key).checked=options[key];
  $(key).onchange=()=>{options[key]=$(key).checked;dirty=true};
 }
 for(const k of ['reduce','contrast','dither'])$(k).onchange=()=>{
  options[k]=k==='dither'?Number($(k).value):$(k).checked;$('amount').textContent=options.dither+'%';sound.set(options);if(muted)sound.set({master:0});
  if(scene==='room'||scene==='hall')prepare();else setup();
 };
 for(const b of $('preset').children)b.onclick=()=>{
  $('circuit').checked=false;
  if(b.value==='original'){jump(index);return}
  select('preset',b.value);patch={time:150,gravity:.32,lock:.30,preview:2,hold:true};setup(19);
 };
 $('tuning').onsubmit=e=>{
  e.preventDefault();patch={hold:$('hold').checked};for(const [id,key] of Object.entries(tuning))patch[key]=Number($(id).value);
  select('preset','');setup();
 };
 // Keep keyboard controls off form fields, but return pointer users straight to play.
 document.addEventListener('keydown',e=>{
  if(e.target.matches?.('input, select, button')&&e.code!=='KeyV'){
   if(e.code==='Escape'){e.preventDefault();canvas.focus()}
   e.stopPropagation();
  }
 });
 document.addEventListener('click',e=>{if(e.detail&&e.target.closest('button'))canvas.focus({preventScroll:true})});
 document.addEventListener('change',e=>{if(e.target.matches('select,input[type=checkbox],input[type=range]'))canvas.focus({preventScroll:true})});
 controller=input({settings:options,menu:{},unlock:soundOn,submit,navigate,fullscreen,suspend(){if(playing)run(false)}});
}
async function boot(){
 document.querySelector('main').inert=true;document.querySelector('header').inert=true;
 [bio,circuit,effects]=await Promise.all([createBiology(),loadCirculation(),chamberEffects(ctx),cues.load()]);await gallery.loadGallery(bio);wire();setup();
 $('boot').hidden=true;document.querySelector('main').inert=false;document.querySelector('header').inert=false;
 requestAnimationFrame(frame);
}
boot().catch(error=>{$('boot').textContent='Cannot load the lab: '+error.message;console.error(error)});
