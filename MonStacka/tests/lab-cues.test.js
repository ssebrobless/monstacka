import {test} from 'node:test';
import assert from 'node:assert/strict';
import {create,step,HZ,guardInterval} from '../src/engine.js';
import {createCues} from '../src/lab-cues.js';
import {lesson} from '../src/lessons.js';
import {specimen} from '../src/injectors.js';
import {populate,triggerEnemy,triggerAssist} from '../src/lab-sim.js';

test('each room 4.1 lesson identifies its own enemy without hiding threats in normal play',()=>{
 const cues=createCues();
 for(const id of [3,1]){
  cues.reset();
  const demo=lesson(id,3);
  assert.equal(cues.readout(demo.state).owner,id);
  for(const e of demo.advance('next'))cues.event(e,demo.state);
  assert.equal(cues.readout(demo.state).owner,id);
 }
 cues.reset();
 const room=cues.readout(create({room:12,circulation:true}));
 assert.ok([3,1].every(id=>room.slots.some(slot=>slot?.id===id)));
});

function fixture(){
 const s=create({lab:{policy:'store',threshold:3},seed:17});
 const cues=createCues();cues.reset();
 function send(events){for(const e of events)cues.event(e,s);return cues.readout(s)}
 return {s,send};
}
test('a specimen rests on the glass floor, rises and stays inside the neck',()=>{
 for(const [w,h] of [[84,91],[140,137]])for(let id=0;id<7;id++){
  const samples=[0,.25,.5,.75,1].map(amount=>specimen(id,w,h,amount));
  const foot=samples[0].center+samples[0].down;
  assert.ok(foot<=h-10&&foot>=h-18);
  assert.ok(samples[4].center-samples[4].up>=12);
  assert.ok(samples.slice(1).every((v,i)=>v.center<samples[i].center));
 }
});
test('Hold distinguishes storage, denied swap, retrieval and earned charge',()=>{
 const {s,send}=fixture(),id=s.piece.id;
 const stored=send(step(s,['hold']));
 assert.equal(stored.instruction,'LAND FIRST');assert.equal(stored.amount,0);
 const refused=step(s,['hold']);assert.equal(refused[0].text,'Place before swapping');
 send(step(s,['drop']));const back=send(step(s,['hold']));
 assert.equal(back.focus,stored.heldName.replace('HELD:','NOW:'));assert.equal(back.instruction,'DROP +1');assert.equal(s.piece.id,id);
 const earned=send(step(s,['drop']));assert.equal(earned.charge,'+1 · 1/3');
});
test('campaign prompts separate storing, retrieval and the landing that earns a charge',()=>{
 const s=create({room:0,mode:'campaign',circulation:true,unlocked:127,assists:true});
 const cues=createCues();
 const read=key=>{for(const e of step(s,[key]))cues.event(e,s);return cues.readout(s)};
 assert.deepEqual(read('hold').left,['LAND FIRST','THEN SWAP']);
 assert.deepEqual(read('drop').left,['SWAP BACK','THEN LAND']);
 assert.deepEqual(read('hold').left,['LAND TO','CHARGE']);
 assert.equal(s.charge,0);read('drop');assert.equal(s.charge,1);
});
test('a fast loss leaves the earned dose and the occupied equipment on display',()=>{
 const {s,send}=fixture();
 for(const key of ['hold','drop','hold','drop'])send(step(s,[key]));
 assert.equal(s.charge,1);
 for(let n=0;n<24&&s.status==='playing';n++)send(step(s,['drop']));
 assert.equal(s.status,'lost');
 const view=send([]);
 assert.equal(view.amount,1/3);
 assert.equal(view.charge,'1 / 3 DOSES');
 assert.equal(view.assist,s.hold);
 assert.equal(view.slots[0].id,6);
 assert.equal(view.intake,-1);
});
test('four chamber ports stay in their original positions through simultaneous threats',()=>{
 const s=create({room:19,lab:{threshold:3,policy:'store'}}),c=createCues();
 const before=c.readout(s).slots.map(slot=>slot.id);
 for(const id of [0,6])for(const e of triggerEnemy(s,id))c.event(e,s);
 const view=c.readout(s);
 assert.deepEqual(view.slots.map(slot=>slot.id),before);
 assert.deepEqual(view.slots.filter(slot=>slot.live).map(slot=>slot.id).sort(),[0,6]);
});
test('friendly and enemy waves move in opposite directions and expire independently',()=>{
 const {s,send}=fixture();
 send(triggerAssist(s,1));
 for(let i=0;i<HZ/2;i++)send(step(s));
 const both=send(triggerEnemy(s,4));
 assert.deepEqual(both.waves.map(w=>w.reverse),[true,false]);
 assert.ok(both.waves[1].phase>.49);
 assert.equal(both.waves[0].phase,0);
 assert.notEqual(both.waves[0].color,both.waves[1].color);
 while(s.vision>s.time+1/HZ)send(step(s));
 const ended=send(step(s));
 assert.ok(ended.ended);
 assert.deepEqual(ended.waves.map(w=>w.reverse),[false]);
 assert.equal(send(step(s)).ended,false);
});
test('Guard Pressure identifies the source, warning, counter and actual early release',()=>{
 const {s,send}=fixture();populate(s,'gap');s.guardElapsed=guardInterval(s)-.5;
 const warning=send(step(s));assert.match(warning.right.join(' '),/AGGRASO GUARD PRESSURE/);
 assert.ok(warning.response.includes('LEAVE SPACE'));
 for(let i=0;i<HZ/2;i++)send(step(s));
 assert.ok(send([]).response.includes('CLEAR A LINE'));
 assert.ok(send(step(s,['drop'])).response.includes('VENTED'));
});
test('Friendly Sedate and enemy Spit are distinct even with the same source color',()=>{
 const {s,send}=fixture();const dose=send(triggerAssist(s,1));
 assert.equal(dose.left[0],'SEDATE');
 for(let i=0;i<HZ*2;i++)send(step(s));
 assert.ok(send([]).left.includes('SLOW FALL'));
 const hit=send(triggerEnemy(s,1));assert.match(hit.right.join(' '),/LYSERGICADA SEDATING SPIT/);
 assert.ok(hit.left.includes('CONTAMINATED'));assert.ok(hit.response.includes('TO UNBLOCK'));
});
test('Sedate returns to normal speed after eight simulation seconds',()=>{
 const {s,send}=fixture();send(triggerAssist(s,1));
 for(let i=0;i<8*HZ;i++)send(step(s));
 assert.ok(send([]).left.includes('NORMAL FALL'));
});
