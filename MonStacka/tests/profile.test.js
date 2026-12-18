import test from 'node:test';
import assert from 'node:assert/strict';
import {create,step,digest} from '../src/engine.js';
import {fresh,load,persist,checkpoint,record,tape,validReplay} from '../src/profile.js';

test('a new campaign starts with a resumable board and versioned reserve inputs',()=>{
 const storage=disk(),profile=fresh();
 const s=create({mode:'campaign',size:3,room:12,circulation:true,unlocked:127,assists:true,seed:42});
 checkpoint(profile,s,[]);persist(storage,profile,assert.fail);
 const restored=load(storage,assert.fail).runs.campaign.state;
 assert.equal(digest(restored),digest(s));
 const actions=['hold','drop','hold','drop','reserve1','reserve2'];
 const inputs=actions.map((a,i)=>[i+1,a]);
 for(const a of actions)step(s,[a]);
 const data=JSON.parse(JSON.stringify(tape(s,inputs)));
 assert.ok(validReplay(data));
 const other=create(data.config);
 for(const [,a] of data.inputs)step(other,[a]);
 assert.equal(digest(other),data.hash);
 assert.ok(!validReplay({...data,version:1}));
 assert.ok(!validReplay({...data,config:{...data.config,lab:{threshold:2}}}));
});
test('old profiles gain available reserve keys without taking a custom binding',()=>{
 const storage=disk(),p=fresh();
 delete p.settings.controls.reserve1;delete p.settings.controls.reserve2;
 p.settings.controls.left='Digit1';
 persist(storage,p,assert.fail);
 const {controls}=load(storage,assert.fail).settings;
 assert.equal(controls.left,'Digit1');assert.equal(controls.reserve1,'');assert.equal(controls.reserve2,'Digit2');
});
function disk(){
 const data=new Map();return {getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
}
test('a damaged current save recovers an earlier deterministic checkpoint including held keys',()=>{
 const storage=disk(),profile=fresh(),s=create({seed:77}),inputs=[[1,'left']];
 step(s,['left']);checkpoint(profile,s,inputs);persist(storage,profile,assert.fail);
 for(let i=0;i<28;i++)step(s);
 inputs.push([30,'-left','drop']);step(s,inputs[1].slice(1));
 checkpoint(profile,s,inputs);persist(storage,profile,assert.fail);
 storage.setItem('monstacka.player.v1','{');
 const warnings=[],p=load(storage,m=>warnings.push(m)),run=p.runs.campaign;
 assert.equal(warnings.length,1);assert.equal(run.inputs.length,1);
 for(let i=0;i<28;i++)step(run.state);
 step(run.state,inputs[1].slice(1));assert.equal(digest(run.state),digest(s));
});
test('recording replays across JSON preserves input order and rejects malformed actions and ticks',()=>{
 const s=create({mode:'training',seed:738,size:3}),inputs=[[1,'cw','left'],[30,'-left','drop']];
 for(let t=1;t<=45;t++)step(s,inputs.find(row=>row[0]===t)?.slice(1));
 const replay=JSON.parse(JSON.stringify(tape(s,inputs)));assert.ok(validReplay(replay));
 const restored=create(replay.config);for(let t=1;t<=replay.ticks;t++)step(restored,replay.inputs.find(row=>row[0]===t)?.slice(1));
 assert.equal(digest(restored),replay.hash);
 for(const bad of [[[1,'retry']],[[1,'left'],[1,'-left']],[[46,'drop']],[[0,'hold']]])assert.ok(!validReplay({...replay,inputs:bad}));
});
test('training never earns a record, sprint times are partitioned, and a room replay cannot skip ahead',()=>{
 const p=fresh();const finish=(mode,room,size,assists,time)=>record(p,{...create({mode,room,size,assists}),status:'won',time},[]);
 finish('training',0,0,true,1);assert.equal(p.records.length,0);
 assert.ok(finish('sprint',0,0,true,100));assert.ok(!finish('sprint',0,0,true,110));
 assert.ok(finish('sprint',0,1,true,115));assert.ok(finish('sprint',0,0,false,120));
 finish('campaign',0,0,true,29);finish('campaign',0,0,true,22);assert.deepEqual(p.progress.completed,[0]);
 for(let i=1;i<20;i++)finish('campaign',i,0,true,90);
 assert.equal(p.progress.finished,true);assert.equal(p.progress.completed.length,20);
});
