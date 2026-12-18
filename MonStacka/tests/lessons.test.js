import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {create,step,active,HZ,reserveSlots} from '../src/engine.js';
import {arrivals,lesson,reserveLessons,unlocks} from '../src/lessons.js';
import {sizes,names} from '../src/content.js';

// Plays a lesson by following each prompt; every action also runs 3 s of ticks, like a slow reader.
function play(demo,hook=()=>{}){
 const log=[];
 while(!demo.done){
  const {action}=demo.prompt,phase=demo.phase;
  const events=demo.advance(action);
  for(let n=0;n<3*HZ;n++)events.push(...demo.tick());
  assert.equal(demo.state.status,'playing');
  log.push({phase,action,events});
  hook(log.at(-1),demo);
 }
 return log;
}
const find=(log,action,type,nth=0)=>log.filter(l=>l.action===action).flatMap(l=>l.events).filter(e=>e.type===type)[nth];

for(const [id,name] of names.entries())test(`${name} demonstrates both sides without a deadline`,()=>{
 for(const size of sizes.keys()){
  const demo=lesson(id,size);
  assert.equal(demo.prompt.action,id===2?'cw':'next');
  assert.equal(demo.advance('hold').length,0);assert.equal(demo.phase,0);
  const log=play(demo);
  assert.ok(find(log,id===2?'cw':'next','attack')&&log[0].events.some(e=>e.type==='attack'&&e.id===id),`${name} enemy ${size}`);
  assert.equal(demo.done,true);
  const assist=log.flatMap(l=>l.events).find(e=>e.type==='assist');
  assert.equal(assist?.id,id,`assist ${size}`);
  if([3,5,6].includes(id))assert.ok(assist.count>0,`${name} needs a target`);
 }
});

test('basic controls open the first encounter only and leave the guided board untouched',()=>{
 const basic=lesson(6,0,{basics:true});
 const actions=[];
 while(basic.prompt.action!=='next'){actions.push(basic.prompt.action);basic.advance(basic.prompt.action)}
 assert.deepEqual(actions,['right','cw','soft','drop']);
 assert.equal(basic.state.drops,1);
 assert.ok(basic.state.cells.length>0);
 basic.advance('next');
 const fresh=lesson(6,0);
 assert.equal(JSON.stringify(basic.state.cells),JSON.stringify(fresh.state.cells));
 assert.deepEqual(basic.state.piece,fresh.state.piece);
 assert.equal(basic.state.drops,0);
 // Either direction counts as the movement step.
 const left=lesson(6,0,{basics:true});left.advance('left');assert.equal(left.phase,1);
 assert.equal(lesson(2,0).prompt.action,'cw');
});

test('Guard Break vents one raised row, arms a shield and blocks the next strike',()=>{
 for(const size of sizes.keys()){
  const demo=lesson(6,size);
  const log=play(demo,(entry,d)=>{
   if(entry.action==='drop'&&entry.events.some(e=>e.type==='assist')){assert.equal(d.state.shield,true);assert.equal(d.state.guard.length,0)}
  });
  assert.equal(log.flatMap(l=>l.events).filter(e=>e.type==='guarded').length,1);
  assert.ok(log.some(l=>l.events.some(e=>e.type==='relief')),'vented a raised row');
  assert.equal(demo.state.shield,false);
  assert.equal(demo.state.guard.length,0);
 }
});

test('chapter 2 and 3 first encounters bank a real dose and withdraw it',()=>{
 assert.deepEqual(reserveLessons,{2:'reserve1',4:'reserve2'});
 for(const [id,bank] of [[2,'reserve1'],[4,'reserve2']])for(const size of sizes.keys()){
  const demo=lesson(id,size);
  assert.ok(reserveSlots(demo.state)>=(id===2?1:2));
  const log=play(demo,(entry,d)=>{
   if(entry.action===bank&&entry.events.some(e=>e.type==='reserve'&&e.text==='stored'))
    assert.equal(d.state.reserves[bank==='reserve1'?0:1],id);
  });
  const events=log.flatMap(l=>l.events).filter(e=>e.type==='reserve');
  assert.deepEqual(events.map(e=>e.text),['stored','withdrawn']);
  assert.ok(events.every(e=>e.id===id&&e.count===(bank==='reserve1'?0:1)));
  // The dose fires only after the withdrawal, never when it was stored.
  const assists=log.map(l=>l.events.some(e=>e.type==='assist'));
  assert.equal(assists.filter(Boolean).length,1);
  assert.ok(assists.lastIndexOf(true)>log.findIndex(l=>l.action===bank&&l.events.some(e=>e.text==='withdrawn'))-1);
  assert.deepEqual(demo.state.reserves,[-1,-1]);
 }
 for(const id of [0,1,3,5,6])assert.ok(!play(lesson(id,0)).some(l=>l.action.startsWith('reserve')));
});

test('both new encounters unlock in 4.1; earlier unknown assists charge but never spend',()=>{
 assert.deepEqual(arrivals(12),[3,1]);
 assert.equal(unlocks(0),1<<6);assert.equal(unlocks(15),127);
 const s=create({room:0,unlocked:unlocks(0)});
 for(let i=0;i<3;i++){
  s.hold=2;step(s,['hold']);const events=step(s,['drop']);
  assert.equal(s.charge,Math.min(2,i+1));
  assert.ok(!events.some(e=>e.type==='assist'));
 }
 s.hold=6;step(s,['hold']);assert.ok(step(s,['drop']).some(e=>e.type==='assist'&&e.id===6));
 assert.equal(s.charge,0);
});

// ---- view: pause, per-lesson skip, collection playback (no DOM library: a tiny stub) ----
register('data:text/javascript,'+encodeURIComponent(`export async function load(u,c,n){return u.endsWith('.css')?{format:'module',source:'',shortCircuit:true}:n(u,c)}`));
function el(){
 const kids={};
 return {dataset:{},hidden:false,textContent:'',className:'',src:'',blur(){},focus(){},append(){},
  set innerHTML(v){},querySelector:q=>kids[q]??={hidden:false,textContent:'',dataset:{},focus(){},src:''},kids};
}
globalThis.document={createElement:el};
const {createLessonView}=await import('../src/lesson-view.js');
function view(){
 const log={reset:0,emits:[],finished:[]},stage=el(),settings={controls:{right:'ArrowRight',left:'ArrowLeft',cw:'ArrowUp',drop:'Space',hold:'KeyC',reserve1:'Digit1'}};
 const v=createLessonView(stage,settings,{reset(){log.reset++},emit(e){log.emits.push(e)},finish(ids){log.finished.push(ids)}});
 return {v,log};
}
const finishAll=v=>{for(let n=0;n<300&&v.expected;n++){v.input(v.expected);if(!v.expected)break}};

test('pause freezes the lesson; escape-equivalent input toggles and never skips',()=>{
 const {v,log}=view();
 v.open([4,2],0,false);
 const state=v.state,expected=v.expected;
 v.input('pause');assert.equal(v.paused,true);
 v.input(expected);for(let n=0;n<HZ;n++)v.tick();
 assert.equal(v.state,state);assert.equal(v.expected,expected);assert.equal(log.emits.length,0);
 v.input('pause');assert.equal(v.paused,false);
 v.input(expected);assert.equal(v.expected,'drop');
 v.pause();v.pause();assert.equal(v.paused,true);
 assert.deepEqual(log.finished,[]);
});

test('movement requires a direction, not an unrelated confirm; Spit leaves the lamps exposed',()=>{
 const {v}=view();
 v.open([6],3,false);
 assert.equal(v.alternate,'left');
 v.input('next');assert.equal(v.expected,'right');
 v.input('left');assert.equal(v.expected,'cw');
 const spit=lesson(1,3);assert.ok(spit.prompt.showLeft);
 assert.equal(spit.state.charge,2);spit.advance('next');
 assert.ok(spit.prompt.showLeft);assert.equal(spit.state.charge,0);
});
test('skip leaves only the current monster',()=>{
 const {v,log}=view();
 v.open([4,2,6],1,false);
 const first=v.state;
 v.skip();assert.notEqual(v.state,first);assert.equal(v.expected,'cw');assert.deepEqual(log.finished,[]);
 v.skip();assert.equal(v.expected,'right');assert.deepEqual(log.finished,[]);
 v.skip();assert.deepEqual(log.finished,[[4,2,6]]);
});

test('collection playback finishes with the same ids and starts without the first-encounter controls',()=>{
 const {v,log}=view();
 v.open([6],0,false,true);
 // Collection replays skip the first-encounter controls and start with the enemy.
 assert.equal(v.expected,'next');
 finishAll(v);
 assert.deepEqual(log.finished,[[6]]);
 const second=view();
 second.v.open([6],0,false,false);assert.equal(second.v.expected,'right');
 for(let n=0;n<4;n++){second.v.pause();second.v.input('pause')}
 second.v.pause();assert.equal(second.v.paused,true);
 second.v.leave();assert.deepEqual(second.log.finished,[[6]]);
 second.v.input('pause');assert.equal(second.v.paused,false);
});
