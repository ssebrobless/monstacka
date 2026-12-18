import { create, step, digest, HZ } from './engine.js';
import { missions, sizes } from './content.js';
import { defaults, load, persist, checkpoint, record, tape, validReplay } from './profile.js';
import { createMenu } from './menu.js';
import { createSound } from './sound.js';
import {scoreEnding} from './ending.js';
import {createCues} from './lab-cues.js';
import {createLabAudio} from './lab-audio.js';
import {loadCirculation} from './circulation.js';
import {signal,ambience} from './chamber.js';
import {chamberEffects} from './chamber-effects.js';
import {createTrial,feedbackPanel,saveJSON} from './playtest.js';
import {createDock} from './docking.js';
import {arrivals,introductions,unlocks} from './lessons.js';
import {createLessonView} from './lesson-view.js';
import { createBiology } from './biology.js';
import { input } from './input.js';
import * as gallery from './gallery.js';

const $=id=>document.getElementById(id),stage=$('stage'),targets=$('targets'),ribbon=$('ribbon'),film=$('film');
const native=window.__TAURI__?.core;
let toastTimer;
function warn(text){$('toast').textContent=text;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').textContent='',4800)}
let storage;
try{storage=window.localStorage}catch{warn('Local storage is disabled.')}
const profile=load(storage,warn),{settings,progress,stats}=profile;
const save=()=>persist(storage,profile,warn);
const sound=createSound(settings);
scoreEnding(film,settings);
const chamber=createCues(),ctx=$('screen').getContext('2d');
const dock=createDock(ctx);
const equipment=createLabAudio();
let circuit,effects,collection=false,returnPage='home';
const trial=createTrial(),feedback=feedbackPanel(trial);
function machineAudio(enabled){
 const level=settings.master*settings.effects/10000;
 equipment.sync(enabled&&!!campaignView.circuit,level===0,1,level);
}
function present(e,state){
 if(mode==='playing'&&!replay)trial.event(e,state);
 effects.event(e,state,field);
 gallery.event(e,state);
 if(state.config.circulation)signal(e,state,chamber,equipment,sound,circuit,effects.view);
 else{
  sound.event(e,true,effects.view);
  if(state.config.mode==='campaign')chamber.event(e,state);
 }
}
const previewId=new URLSearchParams(location.search).get('lesson');
const practiceOnly=/^[0-6]$/.test(previewId);
let lessonReview;
const tutorial=createLessonView(stage,settings,{
 reset(){
  chamber.reset();biology.reset();circuit.reset();equipment.reset();effects.reset();lights.clear();lag=0;
  sound.pause(true);sound.pause(false);machineAudio(true);
 },
 emit(e,state){
  present(e,state);
  if(e.type==='hold'||e.type==='drop'||e.type==='rotate')lights.set(e.type==='rotate'?'cw':e.type,state.tick+16);
 },
 finish(ids,stoppedAt){
  if(lessonReview){
   mode='review';machineAudio(false);sound.pause(true);
   lessonReview.rate(ids[0],stoppedAt);return;
  }
  if(practiceOnly){location.href='./lab.html';return}
  machineAudio(false);
  if(collection){collection=false;home();menu.show('collection');return}
  for(const id of ids)progress.taught=(progress.taught||0)|(1<<id);
  save();prepareRoom();play();
 }
});
const campaignView=Object.assign(Object.create(settings),{labBench:true,ripples:true,fusionEyes:true,actionFirst:true});
let roomOptions,field;
let mode='home',s=null,inputs=[],pending=[],replay=null,readHead=0,biology,controller;
let previous=0,lag=0,phaseTime=0,focus=0,doors=[],lastCheckpoint=0,started=false;
const lights=new Map(),down=k=>lights.has(k)&&lights.get(k)>s.tick;
let audioReady=false;
function unlock(){
 if(!audioReady){audioReady=true;sound.unlock().catch(()=>{audioReady=false;warn('Audio unavailable.')})}
}
const menu=createMenu($('menu'),{
 get settings(){return settings},get config(){return s?.config},get progress(){return progress},get runs(){return profile.runs},get records(){return profile.records},get stats(){return stats},
 start,resume,play,retry,home,hall,fullscreen,exportReplay,importReplay,startFilm,feedback,
 practice,confirmStart,
 cancelStart(){if(returnPage==='hall')visitFloor(hallRoom);else menu.show(returnPage)},
 audition:(...args)=>sound.audition(...args),defaults:()=>defaults,
 sfx:n=>sound.event({type:n==='back'?'rotate':'move'}),
 settingsChanged(patch){const full=settings.fullscreen;Object.assign(settings,structuredClone(patch));settings.fullscreen=full;sound.set(settings);save()},
 exit(){suspend();save();if(native)native.invoke('exit_app');else{window.close();warn('Close this browser tab to exit.')}}
});
async function fullscreen(){
 const on=!settings.fullscreen;
 try{if(native)await native.invoke('set_fullscreen',{on});else if(!document.fullscreenElement)await document.documentElement.requestFullscreen();else await document.exitFullscreen();settings.fullscreen=native?on:!!document.fullscreenElement;save()}
 catch{warn('Fullscreen unavailable. Maximize the window instead.')}
}
document.addEventListener('fullscreenchange',()=>{if(!native){settings.fullscreen=!!document.fullscreenElement;save()}});
function clearSurface(){
 machineAudio(false);
 menu.hide();targets.replaceChildren();ribbon.replaceChildren();controller.reset();lights.clear();pending=[];
 film.pause();film.hidden=true;$('endTitle').hidden=true;$('endTitle').style.opacity=1;stage.classList.remove('arrive');
 if(!settings.reduce){void stage.offsetWidth;stage.classList.add('arrive')}
 previous=performance.now();lag=phaseTime=0;
}
function home(){
 trial.leave();clearSurface();mode='home';s=null;replay=null;started=false;
 gallery.prepare('entry',0,settings,progress);sound.pause(false);sound.scene('home',0);menu.show('home');
}
function button(parent,label,fn){const b=document.createElement('button');b.textContent=label;b.onclick=fn;parent.append(b);return b}
function area(poly,label,fn){
 const b=button(targets,label,fn);b.className='area';const path=[];
 for(let j=0;j<poly.length;j+=2)path.push(`${poly[j]/16}% ${poly[j+1]/9}%`);
 b.style.clipPath=`polygon(${path.join(',')})`;return b;
}
function hall(){
 const index=s?.config.mode==='campaign'&&!replay?s.config.room:Math.min(progress.completed.length,19);
 visitFloor(index);
}
let hallRoom=0;
function visitFloor(index){
 trial.leave();hallRoom=index;clearSurface();mode='hall';s=null;replay=null;
 const floor=+missions[index].id[0]-1;
 gallery.prepare('hall',index,settings,progress);sound.pause(false);sound.scene('hall',floor);
 doors=gallery.targets(); focus=doors.findIndex(d=>!progress.completed.includes(d.index));
 if(focus<0)focus=doors.length-1;
 doors.forEach((d,i)=>{
  const b=area(d.polygon,d.label,()=>enterDoor(i));b.onpointerenter=b.onfocus=()=>focus=i;
  b.setAttribute('aria-disabled',String(d.locked));
 });
 button(ribbon,'Menu',home);const help=document.createElement('span');help.textContent='← → Select door · Enter to step through';ribbon.append(help);
 button(ribbon,'Enter →',()=>enterDoor(focus));
}
function enterDoor(i){
 if(mode!=='hall')return;const d=doors[i];
 if(d.locked){warn('Clear the preceding rooms first.');return}
 sound.event({type:'hold'});
 if(d.index>=0){
  if(profile.runs.campaign?.config.room===d.index)return resume('campaign');
  start({mode:'campaign',room:d.index});return;
 }
 const next=doors.at(-2).index+1;
 if(next===missions.length)startFilm();else visitFloor(next);
}
function freshConfig(opts){
 const {das,arr,lock}=settings;
 return {mode:opts.mode,room:opts.room??0,size:opts.size??0,assists:opts.mode==='campaign'||!!opts.assists,feedback:opts.feedback??'show',seed:crypto.getRandomValues(new Uint32Array(1))[0],das,arr,lock};
}
function start(opts){
 if(opts.mode==='campaign'&&opts.room>progress.completed.length)return warn('Room locked.');
 const config=freshConfig(opts);
 if(config.mode==='campaign'){
  config.size=3;config.circulation=true;config.revision=3;
  config.unlocked=unlocks(Math.max(config.room,progress.completed.length-1));
 }
 const previous=profile.runs[config.mode]?.config;
 if(previous&&!['results','pause','playing'].includes(mode)){
  returnPage=menu.page??'hall';
  menu.show('replace',{config,previous});return;
 }
 confirmStart(config);
}
function confirmStart(config){
 replay=null;inputs=[];s=create(config);brief();
}
function practice(id){
 collection=true;started=false;
 const room=introductions[id];
 s=create({...freshConfig({mode:'campaign',room,size:3}),circulation:true,unlocked:unlocks(room)});
 replay=null;roomView();sound.scene('room',+missions[room].id[0]-1);teach([id]);
}
function roomView(){
 roomOptions=s.config.mode==='campaign'?campaignView:settings;
 campaignView.circuit=s.config.circulation?circuit:null;
 campaignView.actionFirst=!!campaignView.circuit;
 gallery.prepare('room',s.config.room,roomOptions,progress,sizes[s.config.size]);
 field=gallery.threshold();biology.reset();
}
function renderRoom(frozen=false,state=s){
 const organism=effects.sample(state);
 const rhythm=frozen?null:sound.score(state,1,organism);
 organism.beat=settings.reduce?0:rhythm?.heart??0;
 if(roomOptions===campaignView)campaignView.organism=organism;
 if(roomOptions===campaignView){
  const ui=campaignView.readout=chamber.readout(state,settings.controls);
  if(!settings.reduce&&settings.music&&settings.master)ui.rhythm=rhythm;
  if(!frozen&&campaignView.circuit)ambience(state,ui,equipment,organism);
 }
 gallery.matchFrame(state,roomOptions,mode==='lesson'?k=>lights.get(k)>state.tick:down,sound.voice,frozen);
 if(roomOptions===campaignView){
  chamber.draw(ctx,state,field,settings.reduce,settings.dither);
  gallery.foreground(state,campaignView);
  effects.draw(state,field,campaignView);
  campaignView.circuit?.feedback(ctx,state,field,settings.reduce);
 }
}
function prepareRoom(){
 dock.finish();
 started=false;readHead=lastCheckpoint=0;
 chamber.reset();circuit.reset();equipment.reset();effects.reset();roomView();sound.pause(false);sound.scene('room',+missions[s.config.room].id[0]-1);
}
function brief(){
 clearSurface();mode='brief';prepareRoom();
 renderRoom(true);
 if(roomOptions===campaignView)dock.begin(field,settings.reduce);
 menu.show('brief',{config:s.config});
}
function resume(name){
 const run=profile.runs[name];if(!run)return;
 s=structuredClone(run.state);inputs=run.inputs.slice();replay=null;prepareRoom();trial.begin(s);started=true;play();
}
function retry(){if(!s||replay)return;start(s.config)}
function teach(ids){
 dock.finish();clearSurface();mode='lesson';
 tutorial.open(ids,s.config.size,practiceOnly,collection&&!lessonReview,!!lessonReview);
}
function play(){
 dock.finish();
 if(!s)return;
 const fresh=!started;
 if(fresh&&mode==='brief'&&s.config.circulation&&!replay&&!progress.completed.includes(s.config.room)){
  const ids=arrivals(s.config.room).filter(id=>!(progress.taught&(1<<id)));
  if(ids.length){teach(ids);return}
 }
 if(mode==='pause')roomView();
 clearSurface();started=true;mode='playing';sound.pause(false);machineAudio(true);
 if(fresh){
  if(!replay){trial.begin(s);stats.plays++;checkpoint(profile,s,inputs);save()}
  present({type:'spawn',id:s.piece.id},s);
 }else if(!replay){
  for(const k of ['left','right','soft'])if(s.keys[k])pending.push('-'+k);
 }
 if(replay){ribbon.textContent='REPLAY · Esc to pause';if(!replay.ticks)finishReplay()}
}
function store(){
 if(!replay&&s?.status==='playing'&&mode!=='lesson'&&started){checkpoint(profile,s,inputs);lastCheckpoint=s.tick;save()}
}
function suspend(){
 if(mode==='lesson'){tutorial.pause();sound.pause(true);machineAudio(false);return}
 if(mode==='film'){film.pause();return}
 if(mode!=='playing')return;
 mode='pause';store();controller.reset();lights.clear();sound.pause(true);machineAudio(false);menu.show('pause',{state:s,replay:!!replay});
}
function complete(){
 machineAudio(false);
 const isBest=record(profile,s,inputs);save();
 if(s.status==='won'&&s.config.mode==='campaign'){
  mode='exit';phaseTime=0;sound.pause(true);gallery.beginExit(s);
 }else if(s.status==='lost'&&!settings.reduce&&s.config.circulation){
  mode='shutdown';phaseTime=0;failureBest=isBest;effects.shutdown(field);
  button(ribbon,'Skip shutdown',showFailure);
  button(ribbon,'Retry',retry);
 }else showResults(isBest);
}
let failureBest=false;
function showFailure(){if(mode==='shutdown')showResults(failureBest)}
function showResults(isBest){
 mode='results';ribbon.replaceChildren();sound.pause(true);menu.show('results',{state:s,record:isBest});
}
function doorway(){
 mode='door';const {x,y,w,h}=gallery.threshold(),final=s.config.room===19;
 const room=missions[s.config.room],next=missions[s.config.room+1];
 const floorClear=next&&next.id[0]!==room.id[0];
 const label=final?'Step into daylight':floorClear?'Return to the elevator':'Return to the hallway';
 const summary=document.createElement('span');
 const milestone=final?'Building defeated':floorClear?`Chapter ${room.id[0]} cleared`:`Room ${room.id} cleared`;
 summary.textContent=`${milestone} · ${s.score.toLocaleString()} points · ${s.lines} ${s.lines===1?'line':'lines'}`;
 area([x,y,x+w,y,x+w,y+h,x,y+h],label,through);
 button(ribbon,'Menu',home);ribbon.append(summary);button(ribbon,label+' →',through);
}
function through(){if(s.config.room===19)startFilm();else hall()}
function startFilm(){
 clearSurface();mode='film';sound.scene('film',4);film.currentTime=0;film.volume=settings.master/100*settings.effects/100;
 film.play().catch(()=>warn('Click the film to begin playback.'));
 $('screen').onclick=()=>{if(film.paused)film.play().catch(()=>warn('Playback unavailable. Press Esc to skip.'));else film.pause()};
 button(targets,'Skip film',endFilm).className='escape';
}
function endFilm(){
 if(mode!=='film')return;mode='end';film.pause();$('screen').onclick=null;targets.replaceChildren();$('endTitle').hidden=false;$('endTitle').style.opacity=1;
 const summary=document.createElement('span');
 const total=progress.completed.reduce((sum,id)=>sum+(progress.best[id]||0),0);
 summary.textContent=`${progress.completed.length} rooms cleared · ${total.toLocaleString()} combined best score`;
 ribbon.append(summary);
 button(ribbon,'Return to menu',home);sound.scene('end',4);
}
film.onended=endFilm;
function exportReplay(){
 const data=replay??(s?.tick?tape(s,inputs):profile.lastReplay);if(!data)return warn('Play a match first.');
 saveJSON(`MonStacka-${data.config.mode}-${data.hash}.json`,data);
}
async function importReplay(file){
 if(file.size>16*1024*1024)return warn('Replay file too large.');
 let data;try{data=JSON.parse(await file.text())}catch{return warn('Unreadable replay file.')}
 if(!validReplay(data))return warn('Incompatible replay.');
 replay=data;inputs=data.inputs;s=create(data.config);brief();play();
}
function finishReplay(){
 machineAudio(false);
 const ok=digest(s)===replay.hash&&s.tick===replay.ticks;
 mode='results';sound.pause(true);ribbon.replaceChildren();
 menu.show('results',{state:{...s,reason:ok?'Replay verified':'Replay differs from this build'},replay:true});warn(ok?'Replay verified · no records changed':'Replay differs from this build.');
}
function tick(){
 const next=s.tick+1;
 let keys;
 if(replay){if(inputs[readHead]?.[0]===next)keys=inputs[readHead++].slice(1)}
 else if(pending.length){keys=pending;pending=[];inputs.push([next,...keys])}
 if(keys)for(const k of keys){if(k.startsWith('-'))lights.delete(k.slice(1));else lights.set(k,['left','right','soft'].includes(k)?Infinity:next+16)}
 const charge=s.charge,pressure=s.guard.length;
 const events=step(s,keys);
 if(roomOptions===campaignView&&!s.config.circulation){
  // Older campaigns did not emit these events.
  if(s.charge>charge)chamber.event({type:'charge'},s);
  if(s.guard.length<pressure)chamber.event({type:'relief',id:6},s);
 }
 for(const e of events){
  present(e,s);
  if(!replay){if(e.type==='lock')stats.drops++;if(e.type==='clear')stats.lines+=e.count;stats.bestCombo=Math.max(stats.bestCombo,s.combo)}
 }
 if(s.status!=='playing'||replay&&s.tick>=replay.ticks){
  renderRoom(true);
  if(replay)finishReplay();else complete();
 }else if(!replay&&s.tick-lastCheckpoint>=HZ*15)store();
}
function submit(action){
 if(mode==='shutdown'){if(action==='retry')retry();else if(action==='pause')showFailure();return}
 if(mode==='lesson'){tutorial.input(action);return}
 if(mode!=='playing')return;
 if(action==='pause')return suspend();
 if(replay)return;
 if(action==='retry')return retry();
 if(pending.length<64)pending.push(action);
}
function navigate(key){
 if(mode==='lesson'){
  if(key==='Escape'){tutorial.input('pause');return true}
  if(key==='Enter'){
   if(document.activeElement?.matches('.lesson button'))document.activeElement.click();
   else tutorial.input(tutorial.paused?'pause':'next');
   return true;
  }
  if(key==='Space'&&!Object.values(settings.controls).includes('Space'))return true;
  return false;
 }
 const ok=key==='Enter'||key==='Space';
 if(mode!=='playing'&&ok&&document.activeElement?.matches('#ribbon button,#targets .escape')){
  document.activeElement.click();return true;
 }
 if(mode==='shutdown'){
  if(key==='Enter'||key==='Escape')showFailure();
  else return false;
 }else if(mode==='hall'){
  if(key==='Escape')home();else if(ok)enterDoor(focus);
  else if(key.startsWith('Arrow'))focus=(focus+doors.length+(['ArrowLeft','ArrowUp'].includes(key)?-1:1))%doors.length;
 }else if(mode==='door'){if(ok)through();else if(key==='Escape')home()}
 else if(mode==='end'){if(ok||key==='Escape')home()}
 else if(mode==='film'){if(key==='Escape')endFilm();else if(ok)$('screen').click()}
 else return false;
 return true;
}
function frame(now){
 controller.poll();const dt=Math.max(0,(now-previous)/1000);previous=now;phaseTime+=dt;
 if(mode==='playing'){
  if(dt>1){suspend();warn('Paused after interruption.')}else{
   lag+=dt*HZ;while(lag>=1&&mode==='playing'){lag--;tick()}
   if(mode==='playing')renderRoom();
  }
 }else if(mode==='lesson'&&!document.hidden){
  const state=tutorial.state;
  if(lessonPaused!==tutorial.paused){
   lessonPaused=tutorial.paused;sound.pause(lessonPaused);machineAudio(!lessonPaused);
  }
  if(!lessonPaused){
   lag+=Math.min(dt,.1)*HZ;
   while(lag>=1){lag--;tutorial.tick()}
   renderRoom(false,state);
  }
 }else if(mode==='shutdown'){
  effects.failFrame(phaseTime,field);
  if(phaseTime>=1.75)showFailure();
 }else if(mode==='brief')dock.paint(now);
 else if(mode==='hall')gallery.hallFrame(phaseTime,focus);
 else if(mode==='exit'&&gallery.exitFrame(phaseTime))doorway();
 else if(mode==='film'){
  gallery.cinema(film);
  if(film.currentTime>13.5){$('endTitle').hidden=false;$('endTitle').style.opacity=Math.min(1,(film.currentTime-13.5)/3.2)}
 }
 requestAnimationFrame(frame);
}
let lessonPaused=false;
async function boot(){
 [biology,circuit,effects]=await Promise.all([createBiology(),loadCirculation(),chamberEffects(ctx),chamber.load()]);await gallery.loadGallery(biology);
 controller=input({settings,menu,unlock,submit,navigate,accept:play,
  lessonAction:()=>mode==='lesson'?(tutorial.paused?'pause':tutorial.expected):null,retry,
  lessonAlternate:()=>tutorial.alternate,
  back:()=>{if(menu.page==='brief'||menu.page==='results')home();else menu.back()},suspend,fullscreen});
 window.addEventListener('pagehide',store);
 window.addEventListener('error',e=>{if(e.error){suspend();warn('Game interrupted: '+e.message)}});
 if(native&&settings.fullscreen)await native.invoke('set_fullscreen',{on:true});
 if(!native)settings.fullscreen=!!document.fullscreenElement;
 $('loading').hidden=true;
 if(new URLSearchParams(location.search).has('reviewLessons')){
  mode='review';
  const {createReview}=await import('./lesson-review.js');
  lessonReview=createReview(storage,practice,warn);
 }else if(practiceOnly){
  practice(Number(previewId));
 }else home();
 requestAnimationFrame(frame);
}
boot().catch(err=>{$('loading').textContent='Could not open the game: '+err.message;console.error(err)});
