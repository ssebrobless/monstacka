import test from 'node:test';
import assert from 'node:assert/strict';
import {create,step,active,HZ} from '../src/engine.js';
import {arrivals,lesson,unlocks} from '../src/lessons.js';
import {sizes,names} from '../src/content.js';

for(const [id,name] of names.entries())test(`${name} demonstrates both sides without a deadline`,()=>{
 for(const size of sizes.keys()){
  const demo=lesson(id,size);
  const act=action=>{
   const events=demo.advance(action);
   for(let n=0;n<3*HZ;n++)events.push(...demo.tick());
   assert.equal(demo.state.status,'playing');
   return events;
  };
  act('hold');assert.equal(demo.phase,0);
  const enemy=act(id===2?'cw':'next');
  assert.ok(enemy.some(e=>e.type==='attack'&&e.id===id),`${name} enemy ${size}`);
  if(id===6)assert.equal(demo.state.guard.length,1);
  act('drop');
  if(id===6)assert.equal(demo.state.guard.length,0);
  if(id===1)assert.equal(demo.state.spit,0);
  act('next');act('hold');assert.equal(demo.state.hold,id);
  act('drop');act('hold');assert.equal(demo.state.piece.id,id);
  assert.equal(demo.state.charge,2);
  const assist=act('drop').find(e=>e.type==='assist');
  assert.equal(assist?.id,id,`assist ${size}`);
  if([3,5,6].includes(id))assert.ok(assist.count>0,`${name} needs a target`);
  else assert.equal(active(demo.state),id);
  act('next');assert.equal(demo.done,true);
 }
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
