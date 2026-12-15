import test from 'node:test';
import assert from 'node:assert/strict';
import {create,step,digest} from '../src/engine.js';
import {fresh,load,persist,checkpoint,record,tape,validReplay} from '../src/profile.js';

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
