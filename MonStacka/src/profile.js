import { missions, sizes } from './content.js';
import { digest } from './engine.js';

const key='monstacka.player.v1';
export const defaults={
  das:110,arr:0,lock:250,master:76,music:38,effects:76,ambient:48,voices:80,dither:98,
  reduce:false,contrast:false,fullscreen:false,nickname:'Player',
  controls:{left:'ArrowLeft',right:'ArrowRight',soft:'ArrowDown',drop:'Space',cw:'ArrowUp',ccw:'KeyZ',flip:'KeyA',hold:'KeyC',pause:'Escape',retry:'KeyR',reserve1:'Digit1',reserve2:'Digit2'},
  pad:{left:14,right:15,soft:13,drop:12,cw:0,ccw:1,flip:3,hold:4,pause:9,retry:8,reserve1:5,reserve2:2},
  options:{mode:'campaign',assists:true,feedback:'show',size:0}
};
export const modes=['campaign','sprint','endless','training'];
export const actions=Object.keys(defaults.controls).filter(a=>a!=='pause'&&a!=='retry');
const int=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
const validConfig=c=>c&&modes.includes(c.mode)&&int(c.room,0,missions.length-1)&&int(c.size,0,sizes.length-1)&&int(c.seed,0,4294967295)&&typeof c.assists==='boolean'&&['off','show','redo'].includes(c.feedback)&&int(c.das,40,300)&&int(c.arr,0,80)&&int(c.lock,100,600);
function validRules(c){
  if(!validConfig(c)||c.lab!==undefined||c.quiet!==undefined)return false;
  if(c.revision!==undefined&&!(c.revision===3&&c.circulation===true))return false;
  if(c.circulation===undefined)return true;
  return c.circulation===true&&c.mode==='campaign'&&c.size===3&&c.assists&&int(c.unlocked,0,127);
}
const tapeVersion=c=>c.revision??(c.circulation?2:1);
export function validReplay(data){
  if(!data||!validRules(data.config)||data.version!==tapeVersion(data.config)||!int(data.ticks,0,120*86400)||!Array.isArray(data.inputs)||!/^[a-f0-9]{8}$/.test(data.hash))return false;
  let last=0;
  for(const row of data.inputs){
    if(!Array.isArray(row)||!int(row[0],last+1,data.ticks)||row.length<2||row.length>65)return false;
    for(let i=1;i<row.length;i++)if(typeof row[i]!=='string'||!actions.includes(row[i].replace(/^-/ ,'')))return false;
    last=row[0];
  }
  return true;
}
export function tape(s,inputs){return {version:tapeVersion(s.config),config:s.config,ticks:s.tick,inputs,hash:digest(s)}}
export function fresh(){return {version:1,settings:structuredClone(defaults),progress:{completed:[],best:{},finished:false},runs:{},records:[],stats:{plays:0,drops:0,lines:0,wins:0,bestCombo:0},lastReplay:null}}
function parse(raw){
  if(!raw)return null;
  let p;try{p=JSON.parse(raw)}catch{return null}
  if(p?.version!==1||!p.settings?.controls||!p.settings.pad||!p.settings.options||!p.stats||!p.runs||!Array.isArray(p.progress?.completed)||!p.progress.best||!Array.isArray(p.records))return null;
  if(!p.progress.completed.every((v,i)=>v===i&&i<missions.length))return null;
  for(const [mode,run] of Object.entries(p.runs)){
    const s=run?.state;
    if(!s||!validRules(s.config)||mode!==s.config.mode||s.status!=='playing'||!s.piece||!Array.isArray(s.cells)||!Array.isArray(run.inputs)||digest(s)!==run.hash)return null;
  }
  for(const group of ['controls','pad']){
    const map=p.settings[group];
    for(const action of ['reserve1','reserve2']){
      const value=defaults[group][action];
      if(!(action in map))map[action]=Object.values(map).includes(value)?(group==='pad'?-1:''):value;
    }
  }
  return p;
}
export function load(storage,warning){
  try{
    const current=storage.getItem(key),p=parse(current);if(p)return p;
    const backup=parse(storage.getItem(key+'.backup'));
    if(backup){warning('Recovered your previous checkpoint.');return backup}
    if(current)warning('Unreadable profile. Starting a new session.');
  }catch{warning('Storage unavailable. This session may not persist.')}
  const p=fresh();p.settings.reduce=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches??false;return p;
}
export function persist(storage,p,warning){
  try{
    const raw=JSON.stringify(p),prior=storage.getItem(key);
    if(prior){try{if(parse(prior))storage.setItem(key+'.backup',prior)}catch{storage.removeItem(key+'.backup')}}
    storage.setItem(key,raw);return true;
  }catch{warning('Unable to save. Free storage space and pause to try again.');return false}
}
// Keep an immutable checkpoint. Never serialize a half-advanced engine state.
export function checkpoint(profile,s,inputs){
  if(s.status!=='playing')return;
  const {mode}=s.config;
  const run={config:s.config,time:s.time,lines:s.lines,score:s.score,state:structuredClone(s),inputs:inputs.slice(),hash:digest(s)};
  delete profile.runs[mode];profile.runs={[mode]:run,...profile.runs};
}
export function record(profile,s,inputs){
  const {mode,size,assists,room}=s.config,won=s.status==='won';
  delete profile.runs[mode];profile.lastReplay=tape(s,inputs);
  if(won)profile.stats.wins++;
  if(mode==='training'||(!won&&mode!=='endless'))return false;
  if(mode==='campaign'){
    const {completed,best}=profile.progress;
    if(room===completed.length)completed.push(room);
    best[room]=Math.max(best[room]||0,s.score);
    profile.progress.finished=completed.length===missions.length;
  }
  const entry={mode,size,assists,room,score:s.score,lines:s.lines,drops:s.drops,time:s.time,nickname:profile.settings.nickname||'Player',date:new Date().toISOString()};
  const same=r=>r.mode===mode&&r.size===size&&r.assists===assists&&(mode!=='campaign'||r.room===room);
  const list=profile.records.filter(same);list.push(entry);
  list.sort((a,b)=>mode==='sprint'?a.time-b.time:b.score-a.score||a.time-b.time);
  profile.records=profile.records.filter(r=>!same(r)).concat(list.slice(0,10));
  return list[0]===entry;
}
