import {names} from './content.js';
import {lesson} from './lessons.js';
import './lesson.css';

export function createLessonView(stage,settings,{reset,emit,finish}){
 const panel=document.createElement('section');
 panel.className='lesson';panel.hidden=true;
 panel.innerHTML=`<header><img alt=""><span></span></header><div aria-live="polite"><strong></strong><p></p></div><button class="perform"></button><button class="skip">Skip practice</button>`;
 stage.append(panel);
 const find=q=>panel.querySelector(q),perform=find('.perform'),skip=find('.skip');
 let current,ids,index,size,preview;
 function show(){
  const {id,phase,prompt}=current;
  panel.dataset.side=phase<2?'enemy':'friend';
  find('img').src=`./assets/monster${id}.png`;
  find('span').textContent=`${names[id]} · ${phase+1}/8`;
  find('strong').textContent=prompt.title;
  find('p').textContent=prompt.body;
  const key=settings.controls[prompt.action];
  perform.blur();
  const label=phase===7?(index+1<ids.length?'Next monster':preview?'Return to lab':'Begin room'):prompt.label;
  perform.textContent=`${key?key.replace(/^Key/,'').replace('Arrow',''):'Enter'} · ${label}`;
  skip.hidden=phase===7&&index+1===ids.length;
  skip.textContent=preview?'Return to lab':'Skip practice';
  panel.hidden=false;
 }
 function start(){current=lesson(ids[index],size);reset();show()}
 function close(){panel.hidden=true;finish(ids)}
 function input(action){
  if(action==='pause'){close();return}
  const expected=current.prompt.action;
  if(action!==expected&&!(expected==='next'&&action==='drop'))return;
  const before=current.state,events=current.advance(expected);
  if(current.done){if(++index<ids.length)start();else close();return}
  if(before!==current.state)reset();
  for(const e of events)emit(e,current.state);
  show();
 }
 perform.onclick=()=>input(current.prompt.action);
 skip.onclick=close;
 return {
  open(sequence,boardSize,isPreview){ids=sequence;size=boardSize;index=0;preview=isPreview;start()},
  input,skip:close,
  get state(){return current.state},
  tick(){for(const e of current.tick())emit(e,current.state)}
 };
}
