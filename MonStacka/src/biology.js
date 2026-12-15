import { parts } from './content.js';
import { jointLayer, prepareJoints } from './rig-joints.js';

const bayer = [0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
const assetRoot = `${import.meta.env.BASE_URL}rigs/`;

async function image(url) {
  const im = new Image();
  im.src = url;
  await im.decode();
  return im;
}

// Print the ordered dither into each actual painted layer, keeping it attached
// to the art during joints and rotations rather than to the screen.
function printed(im, amount) {
  if (!amount) return im;
  const canvas = document.createElement('canvas');
  canvas.width = im.width; canvas.height = im.height;
  const c = canvas.getContext('2d', {willReadFrequently:true});
  c.drawImage(im, 0, 0);
  const pixels = c.getImageData(0, 0, im.width, im.height);
  const p = pixels.data;
  for (let y=0,k=0; y<im.height; y++) for (let x=0; x<im.width; x++,k+=4) {
    if (!p[k+3]) continue;
    const l = (p[k]*.26+p[k+1]*.62+p[k+2]*.12)/255;
    const dot = (bayer[((y>>1)&3)*4+((x>>1)&3)]+.5)/16;
    const delta = amount*255*(Math.floor(l*12+dot)/12-l)*.82;
    p[k] += delta; p[k+1] += delta; p[k+2] += delta;
  }
  c.putImageData(pixels, 0, 0);
  return canvas;
}

export async function createBiology() {
  const response = await fetch(`${assetRoot}rigs.json`);
  if (!response.ok) throw new Error(`Unable to load monster rigs: ${response.status}`);
  const manifest = await response.json();
  const [rigs, tissue] = await Promise.all([
    Promise.all(manifest.map(async rig => {
      const images = await Promise.all(rig.parts.map(p => image(assetRoot+p.url)));
      prepareJoints(rig.parts, images);
      return {...rig, images, ink:images};
    })),
    image(`${assetRoot}tissue.png`)
  ]);
  let inkAmount = 0, impact = null, movement = null, falling = null;
  const frames = rigs.map(rig => {
    const canvas=document.createElement('canvas');
    canvas.width=rig.size[0];canvas.height=rig.size[1];
    return canvas;
  });
  const stamps=new Int32Array(rigs.length).fill(-1);
  let layout = null, snapshot = [], samples = new Map(), seams = new Map();
  const pileCanvas=document.createElement('canvas'), pileContext=pileCanvas.getContext('2d');

  function ink(settings) {
    const amount = Math.max(0, Math.min(100, Number(settings?.dither ?? 0)));
    if (amount === inkAmount) return;
    inkAmount = amount;
    stamps.fill(-1);
    for (const rig of rigs) rig.ink = rig.images.map(im => printed(im, amount/100));
    samples.clear();seams.clear();
    if (layout) for (const join of layout.joins) join.image=null;
  }

  function paintRig(c, id, t, settings, level=0) {
    const rig = rigs[id];
    const reduced = !!settings?.reduce;
    const time = reduced ? 0 : t/2.6 + id*.11;
    const phase = (offset=0) => {
      if (reduced) return 0;
      const wave = .5-.5*Math.cos((time-offset)*Math.PI*2);
      const shape = id===6 ? wave**4 : id===2 || id===4 ? wave**2 : wave;
      return Math.min(1, shape + level*.55);
    };
    for (let i=0; i<rig.parts.length; i++) {
      jointLayer(c, rig.parts[i], rig.ink[i], phase, time, reduced ? 0 : null);
    }
  }

  // Animate the painted joints at 30 Hz. Board transforms, eyes responding
  // to a new voice, and impacts can still change between those samples.
  function paintFrame(c,id,clock,settings,voice) {
    const frame=frames[id], speaking=voice?.id===id;
    const stamp=settings.reduce ? -2 : Math.floor(clock*30)*2+Number(speaking);
    if(stamps[id]!==stamp){
      const fc=frame.getContext('2d');
      fc.clearRect(0,0,frame.width,frame.height);
      paintRig(fc,id,clock+id*1.61,settings,speaking?voice.level:0);
      stamps[id]=stamp;
    }
    c.drawImage(frame,0,0);
  }
  function phaseAge(s) { return s.time ?? (s.tick || 0)/120; }

  // Layout changes only when settled cells move, appear or disappear. Reuse
  // groups, adjacency, and contact textures across all the intervening frames.
  function connectivity(s) {
    let changed=!layout || snapshot.length!==s.cells.length*6 || layout.cols!==s.cols;
    if (!changed) for (let i=0;i<s.cells.length;i++) {
      const cell=s.cells[i], owner=s.owners[cell.owner], j=i*6;
      if (!owner || snapshot[j]!==cell.x || snapshot[j+1]!==cell.y ||
          snapshot[j+2]!==cell.owner || snapshot[j+3]!==cell.source ||
          snapshot[j+4]!==owner.id || snapshot[j+5]!==owner.rot) { changed=true;break; }
    }
    if (!changed) return layout;
    const groups=new Map(), occupied=new Map(), nodes=[], joins=[];
    snapshot=[];
    for (const cell of s.cells) {
      const owner=s.owners[cell.owner];
      snapshot.push(cell.x,cell.y,cell.owner,cell.source,owner?.id,owner?.rot);
      if (!owner || !parts[owner.id]) continue;
      const rot=((owner.rot%4)+4)%4, offset=parts[owner.id][rot].cells[cell.source];
      if (!offset) continue;
      const ox=cell.x-offset[0], oy=cell.y-offset[1], key=`${cell.owner}:${ox}:${oy}`;
      let group=groups.get(key);
      if (!group) groups.set(key,group={id:owner.id,rot,ox,oy,cells:[],mask:0,owner:cell.owner,distance:Infinity});
      const node={x:cell.x,y:cell.y,source:cell.source,owner:cell.owner,group,neighbors:[]};
      group.cells.push(node);group.mask|=1<<cell.source;
      nodes.push(node);occupied.set(`${cell.x},${cell.y}`,node);
    }
    for (const a of nodes) for (const [dx,dy] of [[1,0],[0,1]]) {
      const b=occupied.get(`${a.x+dx},${a.y+dy}`);
      if (!b) continue;
      a.neighbors.push(b);b.neighbors.push(a);
      if (a.owner!==b.owner) joins.push({a,b,dx,dy,image:null});
    }
    // A cleared row can leave disconnected islands with the same owner and
    // original origin. Keep their tears and impact reactions independent.
    const fragments=[], visited=new Set();
    for (const original of groups.values()) for (const first of original.cells) {
      if (visited.has(first)) continue;
      const fragment={id:original.id,rot:original.rot,ox:original.ox,oy:original.oy,
        owner:original.owner,cells:[],mask:0,distance:Infinity};
      const queue=[first];visited.add(first);
      for(let i=0;i<queue.length;i++) {
        const node=queue[i];
        fragment.cells.push(node);fragment.mask|=1<<node.source;
        for(const next of node.neighbors) if (next.group===original && !visited.has(next)) {
          visited.add(next);queue.push(next);
        }
        node.group=fragment;
      }
      fragments.push(fragment);
    }
    layout={cols:s.cols,groups:fragments,nodes,joins,impact:null};
    return layout;
  }

  // The source pixels are the real layered rig, registered in rotated cell
  // coordinates. They are generated once per rotation and dither setting.
  function sampleRig(id,rot) {
    const key=id*4+rot;
    if (samples.has(key)) return samples.get(key);
    const rig=rigs[id],base=parts[id][0],shape=parts[id][rot], unit=64;
    const canvas=document.createElement('canvas');
    canvas.width=shape.w*unit;canvas.height=shape.h*unit;
    const c=canvas.getContext('2d',{willReadFrequently:true});
    c.translate(canvas.width/2,canvas.height/2);c.rotate(rot*Math.PI/2);
    c.translate(-base.w*unit/2,-base.h*unit/2);
    c.scale(base.w*unit/(rig.size[0]-64),base.h*unit/(rig.size[1]-64));
    c.translate(-32,-32);paintRig(c,id,0,{reduce:true});
    const result=c.getImageData(0,0,canvas.width,canvas.height);
    samples.set(key,result);return result;
  }

  const smooth = value => { const v=Math.max(0,Math.min(1,value));return v*v*(3-2*v); };
  function contact(join) {
    if (join.image) return join.image;
    const {a,b,dx}=join, key=`${a.group.id}:${a.group.rot}:${a.source}:${b.group.id}:${b.group.rot}:${b.source}:${dx}`;
    if (seams.has(key)) return join.image=seams.get(key);
    const aa=sampleRig(a.group.id,a.group.rot),bb=sampleRig(b.group.id,b.group.rot);
    const ac=parts[a.group.id][a.group.rot].cells[a.source],bc=parts[b.group.id][b.group.rot].cells[b.source];
    const canvas=document.createElement('canvas');canvas.width=32;canvas.height=64;
    const ctx=canvas.getContext('2d'), out=ctx.createImageData(32,64);
    const index=(img,cell,across,along) => {
      const px=cell[0]*64+(dx?across:along), py=cell[1]*64+(dx?along:across);
      return (py*img.width+px)*4;
    };
    for(let y=0;y<64;y++) {
      const along=smooth(Math.min(y,63-y)/8);
      const wave=(Math.sin(y/64*17-.8)*.78+Math.sin(y/64*31+.4)*.22)*3;
      for(let x=0;x<32;x++) {
        const d=x-16, blend=smooth((d-wave+9)/18), strength=smooth((16-Math.abs(d))/11)*along;
        const longitudinal=dx?y:63-y;
        const src=x<16?aa:bb, original=index(src,x<16?ac:bc,x<16?48+x:x-16,longitudinal);
        const left=index(aa,ac,Math.max(0,Math.min(63,Math.round(54-Math.abs(d)*.3))),longitudinal);
        const right=index(bb,bc,Math.max(0,Math.min(63,Math.round(10+Math.abs(d)*.3))),longitudinal);
        const dest=(y*32+x)*4;
        for(let ch=0;ch<4;ch++) {
          const mixed=aa.data[left+ch]*(1-blend)+bb.data[right+ch]*blend;
          out.data[dest+ch]=src.data[original+ch]*(1-strength)+mixed*strength;
        }
      }
    }
    ctx.putImageData(out,0,0);seams.set(key,canvas);return join.image=canvas;
  }

  function propagate(graph) {
    if (!impact || graph.impact===impact) return;
    graph.impact=impact;
    for (const group of graph.groups) group.distance=Infinity;
    const queue=[];
    let seed=null, nearest=Infinity;
    for (const node of graph.nodes) {
      node.distance=Infinity;
      if (node.owner===impact.owner) {
        const d=Math.abs(node.x-impact.x)+Math.abs(node.y-impact.y);
        if (d<nearest) { nearest=d;seed=node; }
      }
    }
    if (seed) { seed.distance=0;queue.push(seed); }
    for(let i=0;i<queue.length;i++) {
      const node=queue[i];
      node.group.distance=Math.min(node.group.distance,node.distance);
      for(const next of node.neighbors) if (next.distance>node.distance+1) {
        next.distance=node.distance+1;queue.push(next);
      }
    }
  }

  function body(c, id, rot, ox, oy, cells, mask, x, y, u, clock, settings, voice, s, isActive, distance=Infinity) {
    const base=parts[id][0], shape=parts[id][rot], rig=rigs[id];
    const reduced=!!settings?.reduce;
    const t=clock + id*1.61 + ox*.13 + oy*.07;
    const now=phaseAge(s);
    let squash = reduced ? 0 : .012*Math.sin(t*2.4);
    if (!reduced && impact && Number.isFinite(distance)) {
      const age=now-impact.at-distance*.045;
      if (age>=0 && age<.65) squash+=.16*Math.exp(-distance*.25-age*6.6)*Math.sin(age*23);
    }
    if (!reduced && isActive && movement && now-movement.at<.25) squash-=.035*Math.exp(-(now-movement.at)*8);
    c.save();
    c.beginPath();
    for (const cell of cells) c.rect(x+cell.x*u,y+cell.y*u,u+.15,u+.15);
    c.clip();
    c.translate(x+(ox+shape.w/2)*u,y+(oy+shape.h/2)*u);
    c.scale(1+squash*.26,1-squash);
    c.rotate(rot*Math.PI/2);
    c.translate(-base.w*u/2,-base.h*u/2);
    c.save();
    c.scale(base.w*u/(rig.size[0]-64),base.h*u/(rig.size[1]-64));
    c.translate(-32,-32);
    paintFrame(c,id,clock,settings,voice);
    c.restore();
    // Exposed original neighbours are tears even if a collapsed row makes
    // the remaining cells touch again in board space.
    if (mask!==15) {
      const bc=base.cells;
      for (let i=0;i<4;i++) if (mask & (1<<i)) {
        const [a,b]=bc[i];
        for (let j=0;j<4;j++) if (!(mask & (1<<j))) {
          const dx=bc[j][0]-a,dy=bc[j][1]-b;
          if (Math.abs(dx)+Math.abs(dy)!==1) continue;
          c.save();
          c.translate((a+.5+dx*.5)*u,(b+.5+dy*.5)*u);
          c.rotate(Math.atan2(-dx,dy));
          c.beginPath();c.moveTo(-u/2,0);
          for(let k=0;k<=18;k++) c.lineTo(-u/2+k*u/18,-u*(.085+.025*Math.sin(k*2.61+a)+.018*Math.cos(k*4.15+b)));
          c.lineTo(u/2,0);c.closePath();c.clip();
          c.fillStyle='#48192c';c.fillRect(-u/2,-u*.2,u,u*.2);
          c.drawImage(tissue,144,94,144,50,-u/2,-u*.17,u,u*.15);
          c.fillStyle='#370e26aa';c.fillRect(-u/2,-u*.055,u,u*.055);
          for(let k=0;k<8;k++) { const a=-u*.46+k*u*.115; c.fillStyle=k%3?'#f5978d':'#ffc1a3';c.fillRect(a,-u*.075,u*.025,u*.025);c.fillStyle='#4d152f';c.fillRect(a+u*.025,-u*.105,u*.022,u*.09); }
          c.restore();
        }
      }
    }
    c.restore();
  }

  function tile(c,kind,x,y,u) { c.drawImage(tissue,kind*144,0,144,144,x,y,u,u); }

  function draw(c,s,x,y,u,clock,settings={},voice=null) {
    ink(settings);
    const graph=connectivity(s);
    propagate(graph);
    for (let row=0; row<(s.guard?.length||0); row++) for (let col=0;col<s.cols;col++) tile(c,0,x+col*u,y+(s.rows-1-row)*u,u);
    for (const cell of s.repairs || []) tile(c,cell.waste?3:2,x+cell.x*u,y+cell.y*u,u);
    const width=Math.ceil(s.cols*u),height=Math.ceil(s.rows*u);
    if (pileCanvas.width!==width) pileCanvas.width=width;
    if (pileCanvas.height!==height) pileCanvas.height=height;
    pileContext.clearRect(0,0,width,height);
    for (const g of graph.groups) body(pileContext,g.id,g.rot,g.ox,g.oy,g.cells,g.mask,0,0,u,clock,settings,voice,s,false,g.distance);
    // Every joining edge shares one deformation, and only touches its two cells.
    const pulse=settings.reduce ? 0 : .5+.5*Math.sin(clock*3.2);
    for (const join of graph.joins) {
      const {a,dx,dy}=join, ex=(a.x+(dx?1:.5))*u,ey=(a.y+(dy?1:.5))*u;
      pileContext.save();pileContext.translate(ex,ey);
      if (dy) pileContext.rotate(Math.PI/2);
      pileContext.clearRect(-u*.25,-u*.5,u*.5,u);
      pileContext.scale(1+pulse*.025,1);
      pileContext.drawImage(contact(join),-u*.25,-u*.5,u*.5,u);
      pileContext.restore();
    }
    c.save();
    if (s.vision > phaseAge(s)) c.globalAlpha *= settings.reduce ? .35 : (Math.floor((s.vision-phaseAge(s))*2)%2===0 ? .23 : .8);
    c.drawImage(pileCanvas,x,y);c.restore();
    if (s.status!=='won' && s.piece && parts[s.piece.id]) {
      const p=s.piece, shape=parts[p.id][p.rot], now=phaseAge(s);
      if (!falling || falling.id!==p.id || falling.rot!==p.rot || p.y<falling.y || p.y-falling.y>1) {
        falling={id:p.id,rot:p.rot,y:p.y,at:now-.08};
      } else if (p.y!==falling.y) {
        falling.y=p.y;falling.at=now;
      }
      const lag=settings.reduce ? 0 : Math.max(0,1-(now-falling.at)/.07);
      const py=p.y-lag;
      const cells=shape.cells.map(([a,b])=>({x:p.x+a,y:py+b}));
      body(c,p.id,p.rot,p.x,py,cells,15,x,y,u,clock,settings,voice,s,true);
    } else falling=null;
  }

  function event(e,s) {
    const now=phaseAge(s);
    if (e.type==='lock') {
      impact={at:now,owner:s.nextOwner-1,x:e.x,y:e.y};
    } else if (e.type==='move' || e.type==='rotate') movement={at:now};
  }
  function reset() { impact=null; movement=null; falling=null; layout=null; snapshot=[]; }
  function portrait(c,id,cx,cy,maxW,maxH,clock,settings={}) {
    if (!rigs[id]) return;
    ink(settings);
    const base=parts[id][0],u=Math.min(maxW/base.w,maxH/base.h),rig=rigs[id];
    c.save();c.translate(cx-base.w*u/2,cy-base.h*u/2);
    c.scale(base.w*u/(rig.size[0]-64),base.h*u/(rig.size[1]-64));c.translate(-32,-32);
    paintFrame(c,id,clock,settings);c.restore();
  }
  return {draw,event,reset,portrait};
}
