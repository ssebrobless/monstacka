import {names} from './content.js';
import {lesson} from './lessons.js';
import './lesson.css';

const fallback={reserve1:'Digit1',reserve2:'Digit2'};
const keyLabel=code=>code.replace(/^(Key|Digit)/,'').replace('Arrow','');

export function createLessonView(stage,settings,{reset,emit,finish}){
 const panel=document.createElement('section');
 panel.className='lesson';panel.hidden=true;panel.tabIndex=-1;
 panel.innerHTML=`<header><img alt=""><span></span></header><div aria-live="polite"><strong></strong><p></p></div><button class="perform"></button><button class="skip"></button><button class="leave">Leave practice</button>`;
 stage.append(panel);
 const find=q=>panel.querySelector(q),perform=find('.perform'),skip=find('.skip'),leave=find('.leave');
 let current,ids,index,size,preview,collection,review,paused=false;
 const keyFor=action=>{const code=settings.controls[action]??fallback[action];return code?keyLabel(code):'Enter'};
 function show(){
  const {id}=current,{side,title,body,action,label,also,showLeft}=current.prompt,last=index+1===ids.length;
  panel.classList?.toggle('show-left',showLeft);
  panel.dataset.side=side;
  panel.dataset.paused=paused;
  find('img').src=`./assets/monster${id}.png`;
  find('span').textContent=`${names[id]} · ${current.phase+1}/${current.total}${ids.length>1?` · ${index+1} of ${ids.length}`:''}`;
  find('strong').textContent=paused?'Paused':title;
  find('p').textContent=paused?'Practice is frozen. Resume with Escape or use Tab to choose another action.':body;
  const exit=review?'Review lesson':preview?'Return to lab':collection?'Back to collection':'Begin room';
  const done=current.last?(last?exit:'Next monster'):label;
  const keys=also?`${keyFor(also)}/${keyFor(action)}`:keyFor(action);
  perform.textContent=paused?'Resume':`${keys} · ${done}`;
  skip.textContent=review?'Stop and give feedback':last?(preview||collection?exit:'Skip practice'):'Skip this monster';
  skip.hidden=current.last&&last||paused&&last;
  leave.hidden=!paused;
  leave.textContent=last?exit:'Leave all practice';
  panel.hidden=false;
  // Only auto-focus confirmation. Tab still offers an accessible button for every action.
  (paused||action==='next'?perform:panel).focus({preventScroll:true});
 }
 function start(){current=lesson(ids[index],size,{basics:ids[index]===6&&!collection});paused=false;reset();show()}
 function close(){paused=false;panel.hidden=true;finish(ids,current.done?null:current.prompt.title)}
 function skipCurrent(){if(index+1<ids.length){index++;start()}else close()}
 function setPaused(on){if(panel.hidden||paused===on)return;paused=on;show()}
 function input(action){
  if(action==='pause'){setPaused(!paused);return}
  if(paused)return;
  const {action:expected,also}=current.prompt;
  const go=action===expected||action===also?action:expected==='next'&&action==='drop'?expected:null;
  if(go===null)return;
  const before=current.state,events=current.advance(go);
  if(current.done){if(++index<ids.length)start();else close();return}
  if(before!==current.state)reset();
  for(const e of events)emit(e,current.state);
  show();
 }
 perform.onclick=()=>paused?setPaused(false):input(current.prompt.action);
 skip.onclick=skipCurrent;
 leave.onclick=close;
 return {
  open(sequence,boardSize,isPreview,isCollection=false,isReview=false){ids=sequence;size=boardSize;index=0;preview=isPreview;collection=isCollection;review=isReview;start()},
  input,skip:skipCurrent,leave:close,pause(){setPaused(true)},
  get expected(){return panel.hidden?undefined:current.prompt.action},
  get alternate(){return panel.hidden?undefined:current.prompt.also},
  get paused(){return paused},
  get state(){return current.state},
  tick(){if(paused)return;for(const e of current.tick())emit(e,current.state)}
 };
}
