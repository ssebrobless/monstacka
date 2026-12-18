import test from 'node:test';
import assert from 'node:assert/strict';
import {parts} from '../src/content.js';
import {visiblePiece,emoteBlocked,gradeMuwerde} from '../src/biology.js';

const field=(status,piece,cells=[])=>({status,piece,cells,cols:10,rows:20});
const shapeCells=p=>parts[p.id][p.rot].cells.map(([a,b])=>({x:p.x+a,y:p.y+b}));

test('a blocked spawn leaves no clipped fragment, even for one occupied cell',()=>{
 const piece={id:0,x:3,y:0,rot:0};
 const all=shapeCells(piece);
 for(const cell of all)assert.equal(visiblePiece(field('lost',piece,[cell])),null);
 assert.deepEqual(visiblePiece(field('lost',piece,[])),all);
 assert.equal(visiblePiece(field('lost',piece,all)),null);
});

test('a failed spawn cannot cover repaired tissue or pressure rows',()=>{
 const piece={id:2,x:3,y:0,rot:0};
 const s=field('lost',piece,[]);
 s.repairs=[{x:3,y:0}];assert.equal(visiblePiece(s),null);
 s.repairs=[];s.rows=2;s.guard=[6];assert.equal(visiblePiece(s),null);
});

test('a piece that locked then ended the run is not painted twice, a top-out lock is',()=>{
 const piece={id:0,x:3,y:10,rot:0};
 const locked={id:0,x:3,y:10};
 // Rows cleared below shifted the pile, so no cell coincides any more.
 assert.equal(visiblePiece(field('lost',piece,[]),locked),null);
 const high={id:0,x:3,y:-1,rot:1};
 const hl={id:0,x:3,y:-1};
 assert.ok(visiblePiece(field('lost',high,[]),hl).length>0);
 assert.equal(visiblePiece(field('won',piece),null),null);
 assert.equal(visiblePiece(field('playing',piece),locked).length,4);
});

test('a reaching emote is held inside the footprint by walls and pile, not in open space',()=>{
 const emo={reach:1,ext:1,open:1,chomp:1};
 const size=[496,355],shape=parts[1][0];
 const free=field('playing',{id:1,x:3,y:4,rot:0});
 assert.equal(emoteBlocked(free,1,0,3,4,emo,size),false);
 assert.equal(emoteBlocked(free,1,0,3,20-shape.h,emo,size),true);
 const walled=field('playing',{id:1,x:3,y:4,rot:0},[]);
 for(let y=0;y<20;y++)for(let x=0;x<10;x++)if(x<3||x>=3+shape.w||y<4||y>=4+shape.h)walled.cells.push({x,y});
 assert.equal(emoteBlocked(walled,1,0,3,4,emo,size),true);
 assert.equal(emoteBlocked(walled,1,0,3,4,{reach:1},size),false);
});

test('Muwerde keeps the original yellow outside a local dithered socket shadow',()=>{
 const W=96,H=96,focus={x:24,y:24,w:24,h:24},off={x:0,y:0};
 const make=()=>{const p=new Uint8ClampedArray(W*H*4);for(let i=0;i<W*H;i++)p.set([255,235,30,i%W>90?0:255],i*4);return p};
 const run=a=>{const p=make();gradeMuwerde(p,W,H,off,focus,a);return p};
 const soft=run(0),dith=run(1),at=(x,y)=>(y*W+x)*4;
 for(const p of [soft,dith]){
  assert.deepEqual([...p.slice(at(70,10),at(70,10)+4)],[255,235,30,255]);
  assert.equal(p[at(93,5)+3],0,'transparent stays transparent');
  assert.equal(p[at(40,40)+3],255);
 }
 const lum=(p,x,y)=>p[at(x,y)]*.3+p[at(x,y)+1]*.59;
 assert.ok(lum(soft,45,46)<lum(soft,8,8)-5,'eye side is shaded');
 assert.notDeepEqual(soft,dith);
});
