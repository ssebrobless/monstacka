import {names,missions} from './content.js';
import {arrivals} from './lessons.js';
import {saveJSON} from './playtest.js';
import './lesson-review.css';

const route=missions.flatMap((m,i)=>arrivals(i).map(id=>({id,room:m.id,name:names[id]})));
const questions={enemy:'What did the enemy change?',assist:'What did your assist do, and how did you trigger it?',notes:'Where did you hesitate? Was a sound, light or instruction unclear?'};
const key='monstacka-lesson-review-1';
export function createReview(storage,practice,warn){
 const panel=document.createElement('dialog');panel.className='lesson-review';
 document.body.append(panel);
 let answers={};
 try{answers=JSON.parse(storage?.getItem(key)??'{}')}catch{warn('Could not restore tutorial notes.')}
 panel.oncancel=e=>{e.preventDefault();list()};
 const answered=id=>!!answers[id]?.clarity;
 function render(title,body){
  panel.innerHTML=`<small>MONSTACKA / FIRST IMPRESSIONS</small><h1>${title}</h1>${body}<footer><span></span><button class="export">Download answers</button></footer>`;
  panel.querySelector('.export').onclick=()=>saveJSON('MonStacka-tutorial-answers.json',{format:key,lessons:route.map(row=>({...row,...answers[row.id]}))});
  status();if(!panel.open)panel.showModal();panel.scrollTop=0;
 }
 function status(saved=true){panel.querySelector('footer span').textContent=`${route.filter(r=>answered(r.id)).length} / ${route.length} rated · ${saved&&storage?'Notes autosave here':'Download before leaving'}`}
 function play(id){panel.close();practice(id)}
 function list(){
  render('Try the tutorials',`<p>Play in campaign order or pick any monster. After each lesson, explain what happened in your own words. If you get stuck, stop there and tell us why. Your campaign stays untouched.</p><nav></nav>`);
  const nav=panel.querySelector('nav');
  for(const {id,name,room} of route){
   const row=document.createElement('div');
   row.innerHTML=`<button class="play"><img alt="" src="./assets/monster${id}.png"><small>${room}</small>${name}<span>${answers[id]?'Replay':'Play'} ›</span></button>`;
   row.firstChild.onclick=()=>play(id);
   if(answers[id]){const edit=document.createElement('button');edit.textContent=answered(id)?'Rated · Edit':'Notes';edit.onclick=()=>rate(id,answers[id].stoppedAt);row.append(edit)}
   nav.append(row);
  }
  nav.querySelector('.play').focus();
 }
 function rate(id,stoppedAt){
  const i=route.findIndex(r=>r.id===id),next=route[i+1];
  const answer=answers[id]??={};answer.stoppedAt=stoppedAt;
  render(names[id],`<p>${stoppedAt?'Stopped at '+stoppedAt:'Lesson complete'} · How clear was it on your first try?</p><form><div>${['Clear','Had to guess','Lost me'].map(v=>`<label><input type="radio" name="clarity" value="${v}"> ${v}</label>`).join('')}</div>${Object.entries(questions).map(([k,q])=>`<label>${q}<textarea name="${k}" rows="2"></textarea></label>`).join('')}</form><div><button class="all">All lessons</button><button class="again">Retry</button>${next?`<button class="next">Next · ${next.name} ›</button>`:''}</div>`);
  const form=panel.querySelector('form');
  for(const field of ['clarity',...Object.keys(questions)])form.elements[field].value=answer[field]??'';
  form.oninput=()=>{
   Object.assign(answer,Object.fromEntries(new FormData(form)));
   try{storage?.setItem(key,JSON.stringify(answers));status()}catch{status(false)}
  };
  form.oninput();panel.querySelector('.all').onclick=list;panel.querySelector('.again').onclick=()=>play(id);
  if(next)panel.querySelector('.next').onclick=()=>play(next.id);
  form.querySelector('input').focus();
 }
 list();return {rate};
}
