import { create, step, digest, HZ } from './engine.js';
import { missions, sizes } from './content.js';
import { defaults, load, persist, checkpoint, record, tape, validReplay } from './profile.js';
import { createMenu } from './menu.js';
import { createSound } from './sound.js';
import {scoreEnding} from './ending.js';
import {createCues} from './lab-cues.js';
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
const previewId=new URLSearchParams(location.search).get('lesson');
const practiceOnly=/^[0-6]$/.test(previewId);
const tutorial=createLessonView(stage,settings,{
 reset(){
  chamber.reset();biology.reset();lights.clear();lag=0;
  sound.pause(true);sound.pause(false);
 },
 emit(e,state){
  chamber.event(e,state);gallery.event(e,state);sound.event(e);
  if(e.type==='hold'||e.type==='drop'||e.type==='rotate')lights.set(e.type==='rotate'?'cw':e.type,state.tick+16);
 },
 finish(ids){
  if(practiceOnly){location.href='./lab.html';return}
  for(const id of ids)progress.taught=(progress.taught||0)|(1<<id);
  chamber.reset();roomView();sound.pause(true);mode='brief';play();
 }
});
const campaignView=Object.assign(Object.create(settings),{labBench:true,ripples:true,fusionEyes:true});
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
 start,resume,play,retry,home,hall,fullscreen,exportReplay,importReplay,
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
 menu.hide();targets.replaceChildren();ribbon.replaceChildren();controller.reset();lights.clear();pending=[];
 film.pause();film.hidden=true;$('endTitle').hidden=true;$('endTitle').style.opacity=1;stage.classList.remove('arrive');
 if(!settings.reduce){void stage.offsetWidth;stage.classList.add('arrive')}
 previous=performance.now();lag=phaseTime=0;
}
function home(){
 clearSurface();mode='home';s=null;replay=null;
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
function visitFloor(index){
 clearSurface();mode='hall';s=null;replay=null;
 const floor=+missions[index].id[0]-1;
 gallery.prepare('hall',index,settings,progress);sound.pause(false);sound.scene('hall',floor);
 doors=gallery.targets();focus=doors.findIndex(d=>!progress.completed.includes(d.index));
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
 if(d.index>=0){start({mode:'campaign',room:d.index,size:settings.options.size,assists:true});return}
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
 if(config.mode==='campaign')config.unlocked=unlocks(Math.max(config.room,progress.completed.length-1));
 replay=null;inputs=[];s=create(config);brief();
}
function roomView(){
 roomOptions=s.config.mode==='campaign'?campaignView:settings;
 gallery.prepare('room',s.config.room,roomOptions,progress,sizes[s.config.size]);
 field=gallery.threshold();biology.reset();
}
function renderRoom(frozen=false){
 const rhythm=frozen?null:sound.score(s);
 if(roomOptions===campaignView){
  campaignView.readout=chamber.readout(s);
  if(!settings.reduce&&settings.music&&settings.master)campaignView.readout.rhythm=rhythm;
 }
 gallery.matchFrame(s,roomOptions,down,sound.voice,frozen);
 if(roomOptions===campaignView)chamber.draw(ctx,s,field,settings.reduce,settings.dither);
}
function brief(){
 dock.finish();
 clearSurface();mode='brief';started=false;readHead=lastCheckpoint=0;
 chamber.reset();roomView();sound.pause(false);sound.scene('room',+missions[s.config.room].id[0]-1);
 renderRoom(true);
 if(roomOptions===campaignView)dock.begin(field,settings.reduce);
 menu.show('brief',{config:s.config});
}
function resume(name){
 const run=profile.runs[name];if(!run)return;
 s=structuredClone(run.state);inputs=run.inputs.slice();replay=null;brief();started=true;play();
}
function retry(){if(!s||replay)return;start(s.config)}
function teach(ids){
 dock.finish();clearSurface();mode='lesson';
 tutorial.open(ids,s.config.size,practiceOnly);
}
function play(){
 dock.finish();
 if(!s)return;
 const fresh=!started;
 if(fresh&&mode==='brief'&&s.config.mode==='campaign'&&!replay&&!progress.completed.includes(s.config.room)){
  const ids=arrivals(s.config.room).filter(id=>!(progress.taught&(1<<id)));
  if(ids.length){teach(ids);return}
 }
 if(mode==='pause')roomView();
 clearSurface();started=true;mode='playing';sound.pause(false);
 if(fresh){
  if(!replay){stats.plays++;delete profile.runs[s.config.mode];save()}
  sound.event({type:'spawn',id:s.piece.id});
 }else if(!replay){
  for(const k of ['left','right','soft'])if(s.keys[k])pending.push('-'+k);
 }
 if(replay){ribbon.textContent='REPLAY · Esc to pause';if(!replay.ticks)finishReplay()}
}
function store(){
 if(!replay&&s?.status==='playing'&&started){checkpoint(profile,s,inputs);lastCheckpoint=s.tick;save()}
}
function suspend(){
 if(mode==='lesson'){sound.pause(true);return}
 if(mode==='film'){film.pause();return}
 if(mode!=='playing')return;
 mode='pause';store();controller.reset();lights.clear();sound.pause(true);menu.show('pause',{state:s,replay:!!replay});
}
function complete(){
 const isBest=record(profile,s,inputs);save();
 if(s.status==='won'&&s.config.mode==='campaign'){
  mode='exit';phaseTime=0;sound.pause(true);gallery.beginExit(s);
 }else{mode='results';sound.pause(true);menu.show('results',{state:s,record:isBest})}
}
function doorway(){
 mode='door';const {x,y,w,h}=gallery.threshold(),final=s.config.room===19;
 const label=final?'Step into daylight':'Return to the hallway';
 area([x,y,x+w,y,x+w,y+h,x,y+h],label,through);
 button(ribbon,'Menu',home);button(ribbon,label+' →',through);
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
 button(ribbon,'Return to menu',home);sound.scene('end',4);
}
film.onended=endFilm;
function exportReplay(){
 const data=replay??(s?.tick?tape(s,inputs):profile.lastReplay);if(!data)return warn('Play a match first.');
 const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
 link.download=`MonStacka-${data.config.mode}-${data.hash}.json`;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}
async function importReplay(file){
 if(file.size>16*1024*1024)return warn('Replay file too large.');
 let data;try{data=JSON.parse(await file.text())}catch{return warn('Unreadable replay file.')}
 if(!validReplay(data))return warn('Incompatible replay.');
 replay=data;inputs=data.inputs;s=create(data.config);brief();play();
}
function finishReplay(){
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
 if(roomOptions===campaignView){
  // Observe campaign state without enabling practice-only Hold rules or changing tapes.
  if(s.charge>charge)chamber.event({type:'charge'},s);
  if(s.guard.length<pressure)chamber.event({type:'relief',id:6},s);
 }
 for(const e of events){
  gallery.event(e,s);sound.event(e);
  if(roomOptions===campaignView)chamber.event(e,s);
  if(!replay){if(e.type==='lock')stats.drops++;if(e.type==='clear')stats.lines+=e.count;stats.bestCombo=Math.max(stats.bestCombo,s.combo)}
 }
 if(s.status!=='playing'||replay&&s.tick>=replay.ticks){
  renderRoom(true);
  if(replay)finishReplay();else complete();
 }else if(!replay&&s.tick-lastCheckpoint>=HZ*15)store();
}
function submit(action){
 if(mode==='lesson'){sound.pause(false);tutorial.input(action);return}
 if(mode!=='playing')return;
 if(action==='pause')return suspend();
 if(replay)return;
 if(action==='retry')return retry();
 if(pending.length<64)pending.push(action);
}
function navigate(key){
 if(mode==='lesson'){
  sound.pause(false);
  if(key==='Escape'){tutorial.skip();return true}
  if(key==='Enter'){
   if(document.activeElement?.matches('.lesson button'))document.activeElement.click();
   else tutorial.input('next');
   return true;
  }
  if(key==='Space'&&!Object.values(settings.controls).includes('Space'))return true;
  return false;
 }
 const ok=key==='Enter'||key==='Space';
 if(mode!=='playing'&&ok&&document.activeElement?.matches('#ribbon button,#targets .escape')){
  document.activeElement.click();return true;
 }
 if(mode==='hall'){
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
  lag+=Math.min(dt,.1)*HZ;
  while(lag>=1){lag--;tutorial.tick()}
  campaignView.readout=chamber.readout(state);
  const rhythm=sound.score(state);
  if(!settings.reduce&&settings.music&&settings.master)campaignView.readout.rhythm=rhythm;
  gallery.matchFrame(state,campaignView,k=>lights.get(k)>state.tick,sound.voice);
  chamber.draw(ctx,state,field,settings.reduce,settings.dither);
 }else if(mode==='brief')dock.paint(now);
 else if(mode==='hall')gallery.hallFrame(phaseTime,focus);
 else if(mode==='exit'&&gallery.exitFrame(phaseTime))doorway();
 else if(mode==='film'){
  gallery.cinema(film);
  if(film.currentTime>13.5){$('endTitle').hidden=false;$('endTitle').style.opacity=Math.min(1,(film.currentTime-13.5)/3.2)}
 }
 requestAnimationFrame(frame);
}
async function boot(){
 [biology]=await Promise.all([createBiology(),chamber.load()]);await gallery.loadGallery(biology);
 controller=input({settings,menu,unlock,submit,navigate,accept:play,back:()=>{if(menu.page==='brief'||menu.page==='results')home();else menu.back()},suspend,fullscreen});
 window.addEventListener('pagehide',store);
 window.addEventListener('error',e=>{if(e.error){suspend();warn('Game interrupted: '+e.message)}});
 if(native&&settings.fullscreen)await native.invoke('set_fullscreen',{on:true});
 if(!native)settings.fullscreen=!!document.fullscreenElement;
 $('loading').hidden=true;
 if(practiceOnly){
  const room=introductions[Number(previewId)];
  s=create(freshConfig({mode:'campaign',room,size:settings.options.size}));
  roomView();sound.scene('room',+missions[room].id[0]-1);teach([Number(previewId)]);
 }else home();
 requestAnimationFrame(frame);
}
boot().catch(err=>{$('loading').textContent='Could not open the game: '+err.message;console.error(err)});
