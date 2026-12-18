import {missions,names,letters,parts} from './content.js';
import {defaults} from './profile.js';
import {create,reserveSlots} from './engine.js';
import {createBiology} from './biology.js';
import {createCues} from './lab-cues.js';
import {loadCirculation} from './circulation.js';
import {populate} from './lab-sim.js';
import * as gallery from './gallery.js';
import tracks from './tracks.json';
import {chapters,personalities,photos,screens,art} from './atmosphere-data.js';
import {storyBoard} from './story-study.js';
import {growthAt} from './growth.js';

const $=id=>document.getElementById(id),screen=$('screen'),raw=screen.getContext('2d'),c=$('working').getContext('2d');
const groups=gallery.floors.map((_,i)=>missions.map((m,j)=>+m.id[0]===i+1?j:-1).filter(j=>j>=0));
const tabs=['Chapters','Story & finales','Monsters','Hardware','Screen audit','Your review'];
const sections=[...document.querySelectorAll('main>section')],key='monstacka.atmosphere.1';
const questions=new Map(),cues=createCues(),options={...defaults,labBench:true,fusionEyes:true,ripples:true,reduce:matchMedia('(prefers-reduced-motion: reduce)').matches};
let answers={},page=0,chapter=0,index=0,id=0,scene='room',s,field,bio,loaded=false,clock=0,landing=0,model,last=0,mix=0;
try{answers=JSON.parse(localStorage.getItem(key))||{}}catch{$('saved').textContent='Local storage unavailable. Download before leaving.'}
const el=(tag,parent,text)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;parent.append(node);return node};
function button(parent,text,action){const b=el('button',parent,text);b.onclick=action;return b}
function highlight(parent,n){[...parent.children].forEach((b,j)=>b.setAttribute('aria-pressed',String(n===j)))}
function tally(){
 const done=[...questions.keys()].filter(k=>answers[k]?.choice).length;
 $('count').textContent=`${done} / ${questions.size} decisions`;
 $('summary').textContent=`${done} answered. Skip any question. Select a row to revisit it. Save answers downloads your selections, notes and chapter settings.`;
}
function save(){
 tally();try{localStorage.setItem(key,JSON.stringify(answers));$('saved').textContent='Draft saved on this browser.'}catch{$('saved').textContent='No local storage. Download before leaving.'}
}
function vote(parent,k,title,choices,tab,select){
 const box=el('fieldset',parent);el('legend',box,title);questions.set(k,{title,tab,select,box});
 const update=data=>{answers[k]={...answers[k],...data};save()};
 for(const choice of choices){
  const label=el('label',box),input=el('input',label);input.type='radio';input.name=k;input.value=choice;input.checked=answers[k]?.choice===choice;
  input.onchange=()=>{if(tab===0&&k.startsWith('floor'))storeLook();update({choice})};label.append(choice);
 }
 const note=el('textarea',box);note.rows=2;note.placeholder='Notes or a different idea…';note.setAttribute('aria-label',title+' notes');note.value=answers[k]?.notes??'';note.oninput=()=>update({notes:note.value});
 return box;
}
function download(){
 const decisions=[...questions].map(([k,q])=>({id:k,question:q.title,...answers[k]}));
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({format:'MonStacka-atmosphere-1',decisions,notes:$('general').value},null,2)],{type:'application/json'}));a.download='MonStacka-atmosphere-answers.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
$('download').onclick=$('export').onclick=download;
$('general').value=answers.notes??'';$('general').oninput=()=>{answers.notes=$('general').value;save()};
function tab(n){
 stop();page=n;sections.forEach((node,j)=>node.hidden=n!==j);highlight($('tabs'),n);$('next').textContent=tabs[(n+1)%tabs.length]+' →';
 if(n===2)specimen(id);
 if(n===5){$('answers').replaceChildren();for(const [k,{title,tab:to,select,box}] of questions)button($('answers'),`${answers[k]?.choice??'Open'} · ${title}`,()=>{tab(to);select?.();box.scrollIntoView({block:'center'})})}
 window.scrollTo(0,0);
}
tabs.forEach((t,i)=>button($('tabs'),`0${i+1}  ${t}`,()=>tab(i)));$('next').onclick=()=>tab((page+1)%tabs.length);
function enlarge(src,text){const d=$('viewer');d.querySelector('img').src=src;d.querySelector('img').alt=text;d.querySelector('p').textContent=text;d.showModal()}
$('zoom').onclick=()=>enlarge($('working').toDataURL('image/webp',.95),`${missions[index].id} · ${missions[index].title} / ${$('light').selectedOptions[0].text}`);
function build(){
 gallery.floors.forEach((name,i)=>{
  const b=button($('reel'),'',()=>choose(groups[i][0]));const preview=el('canvas',b);preview.width=400;preview.height=225;el('span',b,`0${i+1} · ${name}`);
  const card=el('article',$('stories')),story=chapters[i];el('small',card,`0${i+1} / ${name}`);el('h2',card,story[3]);const row=el('div',card);row.className='pair';
  storyBoard(row,i,groups[i],story,missions);
  el('small',card,'Finale proposal / '+missions[groups[i].at(-1)].id);el('h3',card,story[5]);el('p',card,story[6]);
  button(card,'Inspect this hallway',()=>{tab(0);scene='hall';choose(groups[i].at(-1))});
  vote(card,'story'+i,name+' · what should change on each return?',['Build the whole sequence','Only the last clue','Leave the hall unmarked','Discuss before changing anything'],1);
  vote(card,'finale'+i,story[5]+' · encounter direction',['Try this encounter','Keep the current rules','Keep only the audiovisual cues'],1);
  vote($('floorVote'),'floor'+i,name+' · desired atmosphere',['Keep current presentation','Use my preview settings','Try a different direction'],0,()=>choose(answers['floor'+i]?.roomIndex??groups[i][0]));
 });
 vote($('floorVote'),'score','How much background sound?',['Music only','Layer in machinery','Only during attacks'],0);
 names.forEach((n,i)=>{button($('castNav'),n,()=>specimen(i));vote($('castVote'),'monster'+i,n+' · rare interaction',['Try the interaction','Only at high pressure','Keep the current motion'],2,()=>specimen(i))});
 for(const [i,[title,a,al,b,bl,description]] of photos.entries()){
  const card=el('article',$('pairs'));el('h2',card,title);const pair=el('div',card);pair.className='pair';
  for(const [file,label] of [[a,al],[b,bl]]){const fig=el('figure',pair),img=el('img',fig);img.src=file;img.alt=label;el('figcaption',fig,label)}
  el('p',card,description);vote(card,'plate'+i,title+' · material preference',[al,bl,'Combine both','Neither'],3);
 }
 for(const [file,title,note] of screens){const card=el('article',$('contact'));card.className='capture';const img=el('img',button(card,'',()=>enlarge(img.src,note)));img.src=`/art-review/${file}.webp`;img.alt=title;const desc=el('div',card);el('h3',desc,title);el('p',desc,note)}
 vote($('screenVote'),'screens','Where did you have to stop and search?',['No issues · leave these alone','Arrival and directory','Briefing and lessons','Pause, help and records','Defeat and escape','I need to try it in motion'],4);
 names.forEach((n,i)=>$('sample').add(new Option(n,i)));
 for(const [i,title,body] of art){const card=el('article',$('tasks'));const img=el('img',card);img.src=`/assets/monster${i}.png`;img.alt=names[i];el('h3',card,title);el('p',card,body);vote(card,'art'+i,title,['I’ll draw it','Use existing layers','Defer'],5)}
 tally();tab(0);
}
function stop(){for(const a of [$('track'),$('bed'),$('voice')])a.pause();mix=0;$('music').setAttribute('aria-pressed','false');$('mixed').setAttribute('aria-pressed','false');$('soundInfo').textContent='Switch mixes without restarting the track.'}
function playMix(n){
 const t=$('track'),bed=$('bed');mix=n;t.volume=.43;bed.volume=.17;
 if(!t.src.endsWith('/'+tracks[chapter].file+'.ogg')){t.src='/audio/'+tracks[chapter].file+'.ogg';t.currentTime=tracks[chapter].start;bed.src='/lab-media/'+chapters[chapter][7]+'.ogg'}
 if(n===1)bed.pause();
 $('music').setAttribute('aria-pressed',String(n===1));$('mixed').setAttribute('aria-pressed',String(n===2));$('soundInfo').textContent=n===1?'Chapter loop · no effects':'Chapter loop + recorded '+chapters[chapter][7].slice(4).replaceAll('-',' ');
 Promise.all([t.play(),n===2&&bed.play()]).catch(e=>{if(e.name!=='AbortError')$('soundInfo').textContent='Audio unavailable: '+e.message});
}
$('music').onclick=()=>playMix(1);$('mixed').onclick=()=>playMix(2);$('stop').onclick=stop;document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
function voice(kind){const a=$('voice');a.src=`/audio/monstos/${letters[id].toLowerCase()}-${kind}-1.mp3`;a.volume=.55;a.play()}
$('call').onclick=()=>voice('neutral');$('hit').onclick=()=>voice('impact');
function setup(i,mode){
 bio.reset();options.circuit.reset();cues.reset();
 gallery.prepare(mode,i,options,{completed:missions.slice(0,i).map((_,k)=>k)},[12,22]);field=gallery.threshold();
 if(mode==='room'){
  s=create({mode:'campaign',room:i,seed:19,revision:3,circulation:true,size:3,assists:true,unlocked:127});populate(s,'low');s.piece={id:2,x:5,y:6,rot:0};s.hold=1;s.charge=2;
  const sample=+$('sample').value;
  if(sample>=0){
   s.hold=sample;s.charge=3;
   for(let j=0;j<reserveSlots(s);j++)s.reserves[j]=(sample+j)%names.length;
  }
 }
 paintBase(mode,i);
}
function paintBase(mode,i){
 if(mode==='hall'){gallery.hallFrame(clock,+missions[i].id[2]-1);return}
 s.time=clock;options.readout=cues.readout(s);gallery.matchFrame(s,options,()=>false,null,false);cues.draw(raw,s,field,options.reduce,options.dither);
 if(!loaded)gallery.foreground(s,options);
}
function choose(i){
 index=i;const m=missions[i],old=chapter;chapter=Number(m.id[0])-1;
 if(old!==chapter&&mix)playMix(mix);
 highlight($('reel'),chapter);const floor=chapters[chapter],saved=answers['floor'+chapter];
 $('code').textContent=`${m.id} / ${gallery.floors[chapter]}`;$('room').textContent=m.title;$('direction').textContent=floor[1]+'. '+floor[2];$('stage').textContent=m.id;$('progress').value=i;
 $('growth').value=saved?.growth??Math.round(100*growthAt(i));$('light').value=saved?.lighting??1;
 $('hall').textContent=scene==='room'?'View hallway':'View chamber';$('song').textContent=tracks[chapter].name+' · '+tracks[chapter].bpm+' BPM';
 $('jarDemo').hidden=$('coverage').hidden=scene==='hall';
 for(const [j,box] of [...$('floorVote').children].entries())box.hidden=j<5&&j!==chapter;
 if(loaded)setup(i,scene);composite();
}
function storeLook(){const k='floor'+chapter;answers[k]={...answers[k],roomIndex:index,room:missions[index].id,growth:+$('growth').value,lighting:+$('light').value,treatment:$('light').selectedOptions[0].text};save()}
function composite(){
 const level=+$('growth').value/100,split=+$('split').value*16,tone=+$('light').value;
 $('amount').textContent=Math.round(level*100)+'%';$('splitText').textContent=$('split').value+'%';if(!loaded)return;
 c.drawImage(screen,0,0);
 if(scene==='room'){
  const normal=growthAt(index);
  const pass=(x,w,coverage)=>{
   if(!w||!coverage)return;
   c.save();c.beginPath();c.rect(x,0,w,900);c.clip();
   gallery.foreground(s,options,c,coverage);c.restore();
  };
  pass(0,split,normal);pass(split,1600-split,level);
 }
 if(split===1600)return;
 c.save();c.beginPath();c.rect(split,0,1600-split,900);c.clip();
 if(tone){
  const hue=chapter===4&&!options.reduce?Math.floor(clock/5)%5:chapter;
  const shade=c.createRadialGradient(800,423,225,800,423,914);shade.addColorStop(0,'#00000000');shade.addColorStop(1,tone===2?'#01060cf0':'#040c154d');c.fillStyle=shade;c.fillRect(0,0,1600,900);
  c.globalCompositeOperation='soft-light';c.globalAlpha=tone===2?.56:.42;c.fillStyle=chapters[hue][0];c.fillRect(0,0,1600,900);
  if(chapter===4&&!options.reduce){
   c.globalAlpha*=clock/5%1;c.fillStyle=chapters[(hue+1)%5][0];c.fillRect(0,0,1600,900);
  }
  // Keep the well and the CRT readouts on their own supply.
  if(scene==='room'){
   c.globalCompositeOperation='source-over';c.globalAlpha=.88;
   for(const [x,y,w,h] of [[109,288,192,169],[1317,288,192,169],[1317,577,192,119],[field.x,field.y,field.w,field.h]])c.drawImage(screen,x,y,w,h,x,y,w,h);
  }
 }
 c.globalCompositeOperation='source-over';
 c.restore();if(split){c.fillStyle='#ffe7aa';c.fillRect(split,0,2,900)}
}
$('growth').oninput=$('light').onchange=()=>{storeLook();composite()};$('split').oninput=composite;
$('sample').onchange=()=>{if(loaded){setup(index,scene);composite()}};
for(const [name,v] of [['original',100],['half',50],['proposal',0]])$(name).onclick=()=>{$('split').value=v;composite()};
$('progress').oninput=()=>{const i=+$('progress').value;cancelAnimationFrame(scrub);scrub=requestAnimationFrame(()=>choose(i))};
let scrub;
$('hall').onclick=()=>{scene=scene==='room'?'hall':'room';choose(index)};
let paused=options.reduce;function pauseLabel(){$('pause').textContent=paused?'Play motion':'Pause motion'}pauseLabel();$('pause').onclick=()=>{paused=!paused;options.reduce=paused;pauseLabel();choose(index)};
let slow=false,freeze=false;
function holdPose(on){
 freeze=on;$('freeze').setAttribute('aria-pressed',String(on));$('freeze').textContent=on?'Continue':'Freeze';
}
$('freeze').onclick=()=>holdPose(!freeze);
$('slow').onclick=()=>{slow=!slow;$('slow').setAttribute('aria-pressed',String(slow));specimen(id)};
function specimen(n){
 holdPose(false);
 id=n;highlight($('castNav'),id);$('voice').pause();const card=$('character');card.replaceChildren();el('small',card,'Specimen 0'+(n+1)+' / '+personalities[n][0]);el('h2',card,names[n]);el('p',card,personalities[n][1]);el('small',card,'Proposed rare behavior');el('p',card,personalities[n][2]);
 [...$('castVote').children].forEach((box,i)=>box.hidden=i!==id);landing=0;
 if(!loaded)return;
 bio.reset();model=create({mode:'campaign',room:19,size:3,circulation:true});model.cols=6;model.rows=6;model.piece={id,x:1,y:0,rot:0};model.time=0;drawRig();
}
$('repeat').onclick=()=>specimen(id);
function drawRig(){
 const ctx=$('rig').getContext('2d'),p=parts[id][0],u=75,dx=Math.floor((6-p.w)/2),dy=6-p.h;
 ctx.clearRect(0,0,650,500);model.time=landing;
 if(model.piece){model.piece.x=dx;model.piece.y=Math.max(0,dy-3+Math.floor(landing*2));
  if(landing>=1.5){model.piece=null;model.cells=p.cells.map(([i,j],source)=>({x:dx+i,y:dy+j,i,j,source,owner:1}));model.owners[1]={id,rot:0,claimed:false,penalty:1};model.nextOwner=2;bio.event({type:'lock',id,x:dx,y:dy},model)}
 }
 bio.draw(ctx,model,100+(p.w%2)*u/2,0,u,landing,{...options,reduce:matchMedia('(prefers-reduced-motion: reduce)').matches,readout:{holdEnabled:false},landingY:dy,reactions:2});
}
function frame(now){
 if(now-last>50&&(!page||page===2)){
  const dt=Math.min(.1,(now-last)/1000);last=now;
  if(!page&&!paused){clock+=dt;paintBase(scene,index);composite()}
  if(page===2&&!freeze&&model){landing+=dt*(slow?.25:1);drawRig()}
 }
 requestAnimationFrame(frame);
}
async function boot(){
 build();choose(0);
 [bio,options.circuit]=await Promise.all([createBiology(),loadCirculation(),cues.load()]);await gallery.loadGallery(bio);
 for(const [i,rooms] of groups.entries()){
  setup(rooms[0],'room');$('reel').children[i].querySelector('canvas').getContext('2d').drawImage(screen,0,0,400,225);
  setup(rooms.at(-1),'hall');$('hall'+i).getContext('2d').drawImage(screen,0,0,704,396);
  await new Promise(requestAnimationFrame);
 }
 loaded=true;choose(index);if(page===2)specimen(id);$('loading').hidden=true;requestAnimationFrame(frame);
}
boot().catch(e=>{$('loading').textContent='Unable to load review: '+e.message;console.error(e)});
