import test from 'node:test';
import assert from 'node:assert/strict';
import {create,step,fireEnemy,active,HZ,roomRules} from '../src/engine.js';
import {introductions} from '../src/lessons.js';
import {populate} from '../src/lab-sim.js';
import {organism} from '../src/organism.js';
import {tape,validReplay} from '../src/profile.js';
const room=(index=12,modern=true)=>create({mode:'campaign',size:3,room:index,assists:true,unlocked:127,circulation:true,...(modern?{revision:3}:{})});

test('a floor kick rescues a half turn without rewriting old tapes',()=>{
 for(const modern of [true,false]){
  const s=room(0,modern);s.piece={id:1,x:4,y:s.rows-2,rot:2};
  const turned=step(s,['flip']).some(e=>e.type==='rotate');
  assert.equal(turned,modern);assert.equal(s.piece.y,s.rows-2);
  const saved=tape(s,[[1,'flip']]);assert.ok(validReplay(saved));
  assert.equal(validReplay({...saved,version:modern?2:3}),false);
 }
});
test('repeat assists stop growing at 150, failed reserve releases are never scored',()=>{
 const s=room();s.fromHold=true;s.charge=2;s.combo=20;s.lastAssist=0;s.piece={id:1,x:4,y:0,rot:0};
 const events=step(s,['drop']);assert.equal(active(s),1);
 assert.equal(s.score-2*events.find(e=>e.type==='drop').count,150);
 const empty=room();empty.repairs=[];empty.prepared=3;
 const batch=step(empty,['drop']);assert.equal(empty.score,2*batch.find(e=>e.type==='drop').count);assert.equal(empty.reserves[0],3);
});
test('a banked Echo clears dimming and deflects a new attack without repeated triggers',()=>{
 const s=room(introductions[4]);fireEnemy(s,4);assert.ok(s.vision>s.time);
 s.reserves[0]=4;const events=step(s,['reserve1','drop']);assert.equal(s.vision,0);assert.equal(active(s),4);
 assert.equal(s.score-2*events.find(e=>e.type==='drop').count,200);
 s.visionAt=s.time;const deflection=step(s);assert.ok(deflection.some(e=>e.type==='relief'&&e.id===4));assert.equal(s.vision,0);
 assert.ok(s.visionAt>s.time+11);assert.ok(!step(s).some(e=>e.id===4));
});
test('Calculation protects rotation count only until expiry',()=>{
 const s=room(introductions[2]);s.activeId=2;s.activeEnd=6/HZ;
 for(let i=0;i<5;i++)step(s,['cw']);assert.equal(s.turns,0);
 for(let i=0;i<5;i++)step(s,['cw']);assert.ok(s.penalty<1);
});
test('timed line bonus is versioned, including a four-row release',()=>{
 for(const modern of [true,false]){
  const s=room(0,modern);populate(s,'gap');s.activeId=1;s.activeEnd=8;
  const events=step(s,['drop']);assert.equal(s.lines,4);
  assert.equal(s.score-2*events.find(e=>e.type==='drop').count,800+4*(modern?60:200));
 }
});
test('near-loss recovery vents pressure; chains break after a blank placement; room reset clears transients',()=>{
 const s=room(19),life=organism();s.repairs.push({x:1,y:1,waste:true});const high=life.sample(s).pressure;
 s.repairs=[];s.drops=1;life.event({type:'clear',count:1},s);assert.ok(life.view.pressure<high);assert.equal(life.view.relief,1);
 s.drops++;life.event({type:'clear',count:2},s);assert.equal(life.view.chain,2);
 s.drops+=2;s.time+=3;life.event({type:'clear',count:1},s);assert.equal(life.view.chain,1);
 s.score=roomRules(s.config).hp*.71;assert.equal(life.sample(s).phase,3);
 life.reset();assert.equal(life.view.clear,0);assert.equal(life.view.phase,1);
});
