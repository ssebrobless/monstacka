import {missions,names} from './content.js';
import {filledRows,HZ} from './engine.js';
import './playtest.css';

const questions=[['charge','Did you understand how to trigger a friendly ability?'],['warning','Could you tell when an enemy was about to strike?'],['reserves','Did you understand how to store and use a reserve?'],['clarity','Could you read the equipment while stacking?'],['fair','Did losing feel fair?'],['alive','Did the facility feel more alive as you progressed?'],['again','Would you play another room?']];
const types=new Set(['hold','charge','assist','preserved','reserve','attack','guarded','clear','warning','lock','lose','win']);
export function createTrial(){
 const attempts=[];let recording=false,run=null;
 function begin(s){
  if(!recording)return;
  run={room:s.config.mode==='campaign'?missions[s.config.room].id:s.config.mode,start:s.tick,seconds:0,placements:0,lines:0,peak:filledRows(s),status:'in progress',events:[]};
  if(attempts.length===50)attempts.shift();attempts.push(run);
 }
 function event(e,s){
  if(!recording||!types.has(e.type))return;
  if(!run)begin(s);
  run.seconds=+(s.time-run.start/HZ).toFixed(2);
  run.status=s.status;run.peak=Math.max(run.peak,filledRows(s));
  if(e.type==='lock'){run.placements++;return}
  if(e.type==='clear')run.lines+=e.count;
  if(run.events.length<1200)run.events.push([run.seconds,e.type,e.id??null,e.count??null,e.text??'']);
 }
 return {begin,event,leave(){run=null},get recording(){return recording},get attempts(){return attempts},toggle(){recording=!recording;run=null},clear(){attempts.length=0;run=null;recording=false}};
}
export function saveJSON(file,data){
 const link=document.createElement('a');link.download=file;
 link.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}
export function feedbackPanel(trial){
 const panel=document.createElement('dialog');panel.className='trial';panel.setAttribute('aria-labelledby','trial-title');
 panel.innerHTML=`<form method="dialog"><header><strong id="trial-title">Playtest feedback</strong><button>Close</button></header>
 <p>Optional · Nothing is sent. Start a recording before playing, then return here from Pause or the main menu. This window keeps the last 50 attempts in memory until you close the game. No name, device data, recordings of your screen or raw keys.</p>
 <section><button type="button" id="trial-toggle"></button><button type="button" id="trial-clear">Discard data & answers</button></section><output></output>
 ${questions.map(([id,q])=>`<fieldset><legend>${q}</legend>${['Yes','Partly','No','Not seen'].map(a=>`<label><input type="radio" name="${id}" value="${a}">${a}</label>`).join('')}</fieldset>`).join('')}
 ${[['memorable','Most memorable monster'],['favorite','Most satisfying ability · choose its monster']].map(([key,title])=>`<label>${title}<select name="${key}"><option value="">Not sure</option>${names.map(n=>`<option>${n}</option>`).join('')}</select></label>`).join('')}
 <label>What confused you, or would bring you back?<textarea name="notes" rows="3" maxlength="2000" placeholder="Leave out personal information."></textarea></label>
 <p>Export includes your answers and, if enabled, room, timing, stack height, clears, ability events and result. Share the file only if you choose.</p><button type="button" id="trial-export">Save feedback JSON</button></form>`;
 document.body.append(panel);
 const form=panel.querySelector('form'),toggle=form.querySelector('#trial-toggle');
 const refresh=()=>{
  toggle.textContent=trial.recording?'Stop recording':'Start recording';toggle.setAttribute('aria-pressed',String(trial.recording));
  const n=trial.attempts.length,drops=trial.attempts.reduce((n,r)=>n+r.placements,0);
  form.querySelector('output').textContent=`${trial.recording?'Recording enabled':'Recording off'} · ${n} attempt${n===1?'':'s'} · ${drops} placement${drops===1?'':'s'}`;
 };
 toggle.onclick=()=>{trial.toggle();refresh()};
 form.querySelector('#trial-clear').onclick=()=>{trial.clear();form.reset();refresh()};
 form.querySelector('#trial-export').onclick=()=>saveJSON('MonStacka-playtest.json',{format:'monstacka-playtest-1',answers:Object.fromEntries(new FormData(form)),attempts:trial.attempts});
 return ()=>{refresh();panel.showModal()};
}
