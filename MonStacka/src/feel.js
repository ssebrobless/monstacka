import {names,parts} from './content.js';
import {createBiology} from './biology.js';
import {create} from './engine.js';
import {saveJSON} from './playtest.js';

const $=id=>document.getElementById(id);
export const handling={classic:[110,0],precise:[150,35],fast:[80,12]};
export function feelTools(options,{pause,change,clear}){
 const fields=['handling','impactScale','reactions','clearStyle','adaptive'];
 function settings(){return Object.fromEntries(fields.map(k=>[k,$(k).value]))}
 for(const id of fields)$(id).onchange=()=>{
  options.reactions=+$('reactions').value;options.impactScale=+$('impactScale').value;
  options.clearStyle=$('clearStyle').value;
  [options.das,options.arr]=handling[$('handling').value];
  change();
 };
 for(const b of $('release').children)b.onclick=()=>clear(+b.value);
 $('saveFeel').onclick=()=>saveJSON('MonStacka-feel.json',{...settings(),lock:+$('lock').value,dither:options.dither,reduce:options.reduce,notes:$('feelNotes').value});
 const dialog=$('surgery'),canvas=$('specimen'),c=canvas.getContext('2d');
 const sample=create({mode:'campaign',circulation:true,size:3});
 sample.cols=sample.rows=6;sample.piece=null;sample.owners={1:{id:0,rot:0,claimed:false,penalty:1}};
 let bio,id=0,rot=0,mask=15,frame,last=0;
 function refresh(){
  const shape=parts[id][rot],px=(6-shape.w)/2,py=(6-shape.h)/2;
  sample.owners[1].id=id;sample.owners[1].rot=rot;
  // Keep origins integral for connectivity. Center the odd span in the viewport instead.
  sample.cells=shape.cells.flatMap(([i,j],source)=>mask&(1<<source)?[{x:Math.floor(px)+i,y:Math.floor(py)+j,owner:1,i,j,source}]:[]);
  $('remaining').textContent=`${names[id]} · ${rot*90}° · ${sample.cells.length} / 4 cells`;
  for(const [i,b] of [...$('cuts').children].entries())b.setAttribute('aria-pressed',String(!!(mask&(1<<i))));
  if(bio)draw(performance.now());
 }
 function draw(now){
  const shape=parts[id][rot],ox=shape.w%2*40,oy=shape.h%2*40;
  sample.time=now/1000;c.fillStyle='#040c0e';c.fillRect(0,0,480,480);
  c.strokeStyle='#28403e';c.setLineDash([4,5]);
  for(const [i,j] of shape.cells)c.strokeRect((3-shape.w/2+i)*80+1,(3-shape.h/2+j)*80+1,78,78);
  c.setLineDash([]);bio.draw(c,sample,ox,oy,80,sample.time,options);
 }
 function animate(now){if(now-last>32){draw(now);last=now}frame=requestAnimationFrame(animate)}
 names.forEach((n,i)=>$('species').add(new Option(n,i)));
 $('species').onchange=()=>{id=+$('species').value;mask=15;refresh()};
 $('turnRig').onclick=()=>{rot=(rot+1)%4;refresh()};
 $('restoreRig').onclick=()=>{mask=15;refresh()};
 function cut(i){if(i<0)return;mask^=1<<i;refresh()}
 for(const [i,b] of [...$('cuts').children].entries())b.onclick=()=>cut(i);
 canvas.onclick=e=>{
  const shape=parts[id][rot],x=Math.floor(e.offsetX/canvas.clientWidth*6-3+shape.w/2),y=Math.floor(e.offsetY/canvas.clientHeight*6-3+shape.h/2);
  cut(shape.cells.findIndex(([i,j])=>x===i&&y===j));
 };
 $('inspectRig').onclick=async()=>{
  pause();dialog.showModal();refresh();
  bio??=await createBiology();if(dialog.open)animate(performance.now());
 };
 dialog.onclose=()=>cancelAnimationFrame(frame);
 $('reviewTrial').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  const out=$('trialReport');out.textContent='';
  try{
   if(file.size>8*1024*1024)throw Error();
   const data=JSON.parse(await file.text());
   if(data.format!=='monstacka-playtest-1'||!Array.isArray(data.attempts)||data.attempts.length>50)throw Error();
   const lines=Object.entries(data.answers).map(([k,v])=>`${k}: ${v}`);
   for(const r of data.attempts){
    const count=type=>r.events.filter(row=>row[1]===type).length;
    lines.push(`\n${r.room} · ${r.status} · ${r.seconds}s\n${r.placements} drops · ${r.lines} lines · peak ${r.peak}\n${count('hold')} holds · ${count('assist')} assists · ${count('reserve')} reserve actions · ${count('attack')} attacks`);
   }
   out.textContent=lines.join('\n');
  }catch{out.textContent='Choose a MonStacka playtest JSON file.'}
 };
}
