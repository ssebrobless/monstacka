import { create, step, digest, HZ } from './engine.js';
import { missions, sizes } from './content.js';
import { defaults, load, persist, checkpoint, record, tape, validReplay } from './profile.js';
import { createMenu } from './menu.js';
import { createSound } from './sound.js';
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
 const config=freshConfig(opts);replay=null;inputs=[];s=create(config);brief();
}
function roomView(){gallery.prepare('room',s.config.room,settings,progress,sizes[s.config.size]);biology.reset()}
function brief(){
 clearSurface();mode='brief';started=false;readHead=lastCheckpoint=0;
 roomView();sound.pause(false);sound.scene('room',+missions[s.config.room].id[0]-1);
 gallery.matchFrame(s,settings,down,sound.voice,true);
 menu.show('brief',{config:s.config});
}
function resume(name){
 const run=profile.runs[name];if(!run)return;
 s=structuredClone(run.state);inputs=run.inputs.slice();replay=null;brief();started=true;play();
}
function retry(){if(!s||replay)return;start(s.config)}
function play(){
 if(!s)return;
 const fresh=!started;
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
 if(mode==='film'){film.pause();return}
 if(mode!=='playing')return;
 mode='pause';store();controller.reset();lights.clear();sound.pause(true);menu.show('pause',{state:s,replay:!!replay});
}
function complete(){
 const isBest=record(profile,s,inputs);save();
 if(s.status==='won'&&s.config.mode==='campaign'){
  mode='exit';phaseTime=0;gallery.beginExit(s);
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
 const events=step(s,keys);
 for(const e of events){
  gallery.event(e,s);sound.event(e);
  if(!replay){if(e.type==='lock')stats.drops++;if(e.type==='clear')stats.lines+=e.count;stats.bestCombo=Math.max(stats.bestCombo,s.combo)}
 }
 if(s.status!=='playing'||replay&&s.tick>=replay.ticks){
  gallery.matchFrame(s,settings,down,sound.voice,true);
  if(replay)finishReplay();else complete();
 }else if(!replay&&s.tick-lastCheckpoint>=HZ*15)store();
}
function submit(action){
 if(mode!=='playing')return;
 if(action==='pause')return suspend();
 if(replay)return;
 if(action==='retry')return retry();
 if(pending.length<64)pending.push(action);
}
function navigate(key){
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
   if(mode==='playing')gallery.matchFrame(s,settings,down,sound.voice);
  }
 }else if(mode==='hall')gallery.hallFrame(phaseTime,focus);
 else if(mode==='exit'&&gallery.exitFrame(phaseTime))doorway();
 else if(mode==='film'){
  gallery.cinema(film);
  if(film.currentTime>13.5){$('endTitle').hidden=false;$('endTitle').style.opacity=Math.min(1,(film.currentTime-13.5)/3.2)}
 }
 requestAnimationFrame(frame);
}
async function boot(){
 biology=await createBiology();await gallery.loadGallery(biology);
 controller=input({settings,menu,unlock,submit,navigate,accept:play,back:()=>{if(menu.page==='brief'||menu.page==='results')home();else menu.back()},suspend,fullscreen});
 window.addEventListener('pagehide',store);
 window.addEventListener('error',e=>{if(e.error){suspend();warn('Game interrupted: '+e.message)}});
 if(native&&settings.fullscreen)await native.invoke('set_fullscreen',{on:true});
 if(!native)settings.fullscreen=!!document.fullscreenElement;
 $('loading').hidden=true;home();requestAnimationFrame(frame);
}
boot().catch(err=>{$('loading').textContent='Could not open the game: '+err.message;console.error(err)});
