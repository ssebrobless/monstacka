import { parts } from './content.js';
import { jointLayer, prepareJoints, emoteFrame, awareFrame, reachBox, EMOTE_PAD } from './rig-joints.js';
import { fits } from './engine.js';
import {bite} from './aggraso.js';
import {grin} from './sorrisol.js';
import { hash, clamp, reactionTuning, readOrganism, distressOf, gazeVector, qHalf, recoilBands, bandDistance, recoilPower, planFragment } from './fragments.js';

const bayer = [0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
const assetRoot = `${import.meta.env?.BASE_URL ?? '/'}rigs/`;
const DOT = 4, LEVELS = 6;
function occupiedAt(s,x,y,positions){
  return y>=s.rows-(s.guard?.length??0)||s.repairs?.some(a=>a.x===x&&a.y===y)||
    (positions?positions.has(`${x},${y}`):s.cells.some(a=>a.x===x&&a.y===y));
}

// A rejected spawn never entered the chamber. Do not leave a fragment of
// it on the ceiling, even when only one of its four cells was obstructed.
export function visiblePiece(s, locked = null) {
  const p = s.piece;
  if (!p || s.status === 'won' || !parts[p.id]) return null;
  const cells = parts[p.id][p.rot].cells.map(([a, b]) => ({ x: p.x + a, y: p.y + b }));
  if (s.status === 'playing') return cells;
  // A top-out lock never joins the pile, so it stays the visible piece.
  if (locked && locked.id === p.id && locked.x === p.x && locked.y === p.y && cells.every(c => c.y >= 0)) return null;
  return cells.some(c=>occupiedAt(s,c.x,c.y))?null:cells;
}

// Whether a free-reaching emote (tongue, jaws) would poke into the pile, a wall
// or the floor. Only the area beyond the piece's own bounding box counts.
export function emoteBlocked(s, id, rot, x, y, emo, size, positions) {
  const [l, t, r, b] = reachBox(id, emo);
  if (l + t + r + b <= 0) return false;
  const base = parts[id][0], shape = parts[id][rot];
  const kx = base.w / (size[0] - 64), ky = base.h / (size[1] - 64);
  const hw = base.w / 2, hh = base.h / 2, a = rot * Math.PI / 2;
  const co = Math.round(Math.cos(a)), si = Math.round(Math.sin(a));
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const px of [-l * kx - hw, base.w + r * kx - hw]) for (const py of [-t * ky - hh, base.h + b * ky - hh]) {
    const wx = px * co - py * si, wy = px * si + py * co;
    x0 = Math.min(x0, wx); x1 = Math.max(x1, wx); y0 = Math.min(y0, wy); y1 = Math.max(y1, wy);
  }
  const cx = x + shape.w / 2, cy = y + shape.h / 2, eps = 1e-3;
  for (let iy = Math.floor(cy + y0 + eps); iy < Math.ceil(cy + y1 - eps); iy++) for (let ix = Math.floor(cx + x0 + eps); ix < Math.ceil(cx + x1 - eps); ix++) {
    if (ix >= x && ix < x + shape.w && iy >= y && iy < y + shape.h) continue;
    if (ix < 0 || ix >= s.cols || occupiedAt(s,ix,iy,positions)) return true;
  }
  return false;
}

// Keep the original yellow outside the socket. Cast a warm, directional
// shadow around the mouth without changing the teeth, sclera or ink.
// amount (0..1) is the dither slider: 0 gives a plain soft shadow.
export function gradeMuwerde(p, W, H, offset, focus, amount) {
  const cx = focus.x + focus.w / 2 - offset.x, cy = focus.y + focus.h / 2 - offset.y;
  const rx=focus.w/2,ry=focus.h/2,k=Math.SQRT1_2/DOT;
  for(let y=Math.max(0,Math.floor(cy-ry*1.5));y<Math.min(H,cy+ry*1.8);y++){
    for(let x=Math.max(0,Math.floor(cx-rx*1.5));x<Math.min(W,cx+rx*1.8);x++){
      const i=(y*W+x)*4;
      if(!p[i+3])continue;
      const nx=(x-cx)/rx,ny=(y-cy)/ry;
      const falloff=1-Math.abs(Math.hypot(nx-.08,ny-.12)-.96)/.58;
      if(falloff<=0)continue;
      const shade=falloff*falloff*Math.min(1,.72+.13*nx+.2*ny);
      const dot=(bayer[(Math.floor((y-x)*k)&3)*4+(Math.floor((x+y)*k)&3)]+.5)/16;
      const m=shade+amount*(Math.floor(shade*4+dot)/4-shade);
      p[i]*=1-.11*m;p[i+1]*=1-.19*m;p[i+2]*=1-.14*m;
    }
  }
}

async function image(url) {
  const im = new Image();
  im.src = url;
  await im.decode();
  return im;
}

// Print the ordered dither into each actual painted layer, keeping it attached
// to the art during joints and rotations rather than to the screen.
function printed(im, amount, skin, relief, part, shape, focus = null) {
  if (!amount && !skin) return im;
  const canvas = document.createElement('canvas');
  canvas.width = im.width; canvas.height = im.height;
  const c = canvas.getContext('2d', {willReadFrequently:true});
  c.drawImage(im, 0, 0);
  const pixels = c.getImageData(0, 0, im.width, im.height);
  const fade=skin&&!focus ? .16*amount : 0;
  // Model the stitched pads in the original rig's coordinates. Split parts
  // (especially tongue slices) must not each acquire an artificial bevel.
  const broad=skin||/Socket|Backing|Mouth|Lip and gum|Bridge/.test(part.name);
  const edge=skin?18:Math.max(2,Math.min(9,Math.floor(Math.min(im.width,im.height)/5)));
  const cellW=im.width/shape.w,cellH=im.height/shape.h;
  const ox=relief?part.x:0,oy=relief?part.y:0;
  const p = pixels.data, W=im.width, H=im.height, R=skin?5:3;
  // Alpha is never modified, so it doubles as the shape for modeled lighting.
  const alpha=(x,y) => x<0||y<0||x>=W||y>=H ? 0 : p[(y*W+x)*4+3];
  // Rigs are several times larger than a board cell, so the dots are sized to
  // survive downscaling and still read as pixel dither at game scale.
  for (let y=0,k=0; y<im.height; y++) for (let x=0; x<im.width; x++,k+=4) {
    if (!p[k+3]) continue;
    const l = (p[k]*.26+p[k+1]*.62+p[k+2]*.12)/255;
    const dot = (bayer[((((y+oy)/DOT)|0)&3)*4+((((x+ox)/DOT)|0)&3)]+.5)/16;
    // Dither concentrates in the midtones; highlights and deep shadow stay clean.
    const mid=.4+.6*4*l*(1-l);
    let delta;
    if (relief) {
      // The top and left edges catch the lamp. Let the lower rim turn into
      // an ordered shadow rather than putting the same grain on every tone.
      let light=0;
      if (broad) {
        const left=alpha(x-edge,y),right=alpha(x+edge,y);
        const top=alpha(x,y-edge),bottom=alpha(x,y+edge);
        const facing=(.42*(right-left)+.58*(bottom-top))/255;
        light=.19*facing-.09*(1-(left+right+top+bottom)/1020);
      }
      if (skin) {
        const nx=2*((x+.5)%cellW)/cellW-1,ny=2*((y+.5)%cellH)/cellH-1;
        light+=.045-.077*(nx*nx+ny*ny)-.036*nx-.059*ny;
      }
      const value=Math.max(0,Math.min(1,l+light));
      const dots=Math.floor(value*LEVELS+dot)/LEVELS-value;
      const keepInk=Math.min(1,l*5);
      delta=255*amount*keepInk*(light+1.03*dots*mid+(l-.47)*.075);
    } else {
      const contrast=(l-.32)*(skin?.17:.22);
      delta=amount*255*((Math.floor(l*LEVELS+dot)/LEVELS-l)*1.14*mid+contrast);
    }
    if(skin&&!relief){
      const ax=alpha(x-R,y),bx=alpha(x+R,y),ay=alpha(x,y-R),by=alpha(x,y+R);
      const e=1-(ax+bx+ay+by)/1020, facing=((bx-ax)+(by-ay))/510;
      delta += 255*(-facing*.09*Math.min(1,e*2.5) - .15*e*e*2 + (.5-y/H)*.05);
    }
    // Keep the faces bright; pull only the skin towards the room's muted print.
    for(let ch=k;ch<k+3;ch++)p[ch]+=delta+(l*255-p[ch])*fade;
  }
  if (skin && focus) gradeMuwerde(p, W, H, part, focus, amount);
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
      const result={...rig, images, ink:images};
      if(rig.id==='S01'){result.jaws=rig.parts.slice(1,5);result.jawInk=images.slice(1,5)}
      return result;
    })),
    image(`${assetRoot}tissue.png`)
  ]);
  let inkAmount = -1, inkRelief=false, impact = null, movement = null, falling = null;
  // Skin never animates, so it is painted once per dither setting. Animated
  // features live in their own layer and are drawn after seams and tears.
  const canvasFor = rig => {
    const canvas=document.createElement('canvas');
    canvas.width=rig.size[0];canvas.height=rig.size[1];
    return canvas;
  };
  const frames = rigs.map(rig => ({skin:canvasFor(rig),feat:canvasFor(rig)}));
  // Free-reaching emotes paint into a canvas padded around the rig, so nothing is cut at its edge.
  const emoCanvas = rig => {
    const pad=EMOTE_PAD[rigs.indexOf(rig)]||0, canvas=document.createElement('canvas');
    canvas.width=rig.size[0]+2*pad;canvas.height=rig.size[1]+2*pad;
    return canvas;
  };
  const stamps=new Int32Array(rigs.length).fill(-1), emoStamps=new Float64Array(rigs.length).fill(-1), demStamps=new Float64Array(rigs.length).fill(-1);
  // Spawn emote of the active piece: {id,at}; pending until the matching piece is drawn.
  let emote = null, spawned = null;
  const skinReady=new Uint8Array(rigs.length);
  let locked = null;
  let layout = null, snapshot = [], samples = new Map(), seams = new Map(), eyeSets = new Map(), eyeTints = new Map();
  // Environmental awareness. Reaction frames are cached by quantized state in a
  // small pool of rig-sized canvases, so same-state monsters share one paint.
  let frameNo = 0, clears = [], reliefAt = -9, born = new Map(), activeMode = 0, activeImpact = 1;
  const gazes = new Map(), groupSets = new Map(), occs = new Map(), pool = new Map(), POOL = 24;
  const pileCanvas=document.createElement('canvas'), pileContext=pileCanvas.getContext('2d');

  function ink(settings) {
    const amount = Math.max(0, Math.min(100, Number(settings?.dither ?? 0)));
    const relief=!!settings?.circuit;
    if (amount === inkAmount && relief === inkRelief) return;
    inkAmount=amount;inkRelief=relief;
    stamps.fill(-1);emoStamps.fill(-1);demStamps.fill(-1);skinReady.fill(0);
    rigs.forEach((rig,id)=>{
      const focus=id===2?{x:rig.parts[1].x,y:rig.parts[1].y,w:rig.images[1].width,h:rig.images[1].height}:null;
      rig.ink=rig.images.map((im,i)=>printed(im,amount/100,i===0,relief,rig.parts[i],parts[id][0],i===0?focus:null));
      if(id===3)rig.jawInk=rig.ink.slice(1,5);
    });
    samples.clear();seams.clear();eyeSets.clear();eyeTints.clear();groupSets.clear();pool.clear();
    if (layout) for (const join of layout.joins) { join.image=null;join.eye=undefined; }
  }

  // layer: 0 bare skin, 1 animated features, 2 both.
  function paintRig(c, id, t, settings, level=0, layer=2, emo=null, mods=null) {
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
      if (layer===0 ? i!==0 : layer===1 && i===0) continue;
      const m=mods?.slots[i];
      if (m) {
        if (!m.sx || !m.sy) continue;
        c.save();c.translate(m.ax+m.dx,m.ay+m.dy);c.scale(m.sx,m.sy);c.translate(-m.ax,-m.ay);
      }
      if(id===3&&i===1&&!mods){
        const level=reduced?0:emo?.reach?emo.open:Math.max(phase()*.085,(emo?.open??0)*.28);
        grin(c,level,rig.jaws,rig.jawInk);i+=3;
      }else if(id===6&&!reduced&&emo?.chomp>0&&rig.parts[i].keys[0]==='Teeth'){
        // Render both original layers together so the lip follows its teeth.
        const gum=rig.parts[i];
        c.save();c.translate(gum.x,gum.y);
        bite(c,rig.ink[i+1],rig.ink[i],emo.chomp*(emo.reach?1:.38));
        c.restore();i++;
      }else jointLayer(c, rig.parts[i], rig.ink[i], phase, time, reduced ? 0 : null, emo);
      if (m) c.restore();
    }
    if (mods && layer!==0) for (const r of mods.regrow) drawGrown(c,id,r,mods.ease,emo,time,reduced);
  }

  // Animate the painted joints at 30 Hz. Board transforms, eyes responding
  // to a new voice, and impacts can still change between those samples.
  function paintFrame(c,id,clock,settings,voice,layer=2,emo=null,variant=null) {
    const frame=frames[id];
    if(layer!==1){
      if(!skinReady[id]){
        const fc=frame.skin.getContext('2d');
        fc.clearRect(0,0,frame.skin.width,frame.skin.height);
        paintRig(fc,id,0,{reduce:true},0,0);
        skinReady[id]=1;
      }
      c.drawImage(frame.skin,0,0);
    }
    if(layer===0) return;
    const speaking=voice?.id===id;
    const stamp=settings.reduce ? -2 : Math.floor(clock*30)*2+Number(speaking);
    if(emo){
      // The active piece gets its own layer, so same-species pile pieces stay calm.
      // A requested portrait emote has another, keyed by its own age.
      const own=!!emo.demand, pad=EMOTE_PAD[id];
      const es=own ? stamp*1024+Math.min(1023,Math.round(emo.age*60))
        : (stamp*2+Number(emo.landed))*64+Math.round(emo.brace*32);
      const stampsOf=own ? demStamps : emoStamps, slot=own ? 'dem' : 'emo';
      if(stampsOf[id]!==es){
        frame[slot] ??= emoCanvas(rigs[id]);
        const fc=frame[slot].getContext('2d');
        fc.clearRect(0,0,frame[slot].width,frame[slot].height);
        fc.save();fc.translate(pad,pad);
        paintRig(fc,id,clock+id*1.61,settings,speaking?voice.level:0,1,emo);
        fc.restore();
        stampsOf[id]=es;
      }
      drawFeatures(c,frame[slot],settings,emo,pad);
      return;
    }
    if(variant){
      const vs=settings.reduce ? -2 : Math.floor(clock*variant.hz)*2+Number(speaking);
      const v=pool.get(variant.key) || claim(variant.key,rigs[id]);
      if(v){
        v.used=frameNo;
        if(v.stamp!==vs){
          const fc=v.canvas.getContext('2d');
          fc.clearRect(0,0,v.canvas.width,v.canvas.height);
          const t=clock+id*1.61;
          const e=variant.r ? awareFrame(id,t,variant.r) : null;
          const mods=variant.plan ? modsFor(id,variant.plan,variant.ease) : null;
          paintRig(fc,id,t,settings,speaking?voice.level:0,1,e,mods);
          v.stamp=vs;
        }
        drawFeatures(c,v.canvas,settings,null);
        return;
      }
    }
    if(stamps[id]!==stamp){
      const fc=frame.feat.getContext('2d');
      fc.clearRect(0,0,frame.feat.width,frame.feat.height);
      paintRig(fc,id,clock+id*1.61,settings,speaking?voice.level:0,1);
      stamps[id]=stamp;
    }
    drawFeatures(c,frame.feat,settings,null);
  }
  function drawFeatures(c,canvas,settings,emo,pad=0) {
    if(!settings.circuit||!settings.dither){c.drawImage(canvas,-pad,-pad);return}
    // Cast the assembled face once, not every tooth, eyelid and pupil.
    const lift=emo?1+.6*emo.env+.35*emo.brace-.38*emo.hit:1;
    c.save();
    c.shadowOffsetX=.8*lift;c.shadowOffsetY=1.45*lift;
    c.shadowColor=`rgba(27,5,23,${settings.dither*.006})`;
    c.shadowBlur=1.2;
    c.drawImage(canvas,-pad,-pad);c.restore();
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
      if (a.group!==b.group) joins.push({a,b,dx,dy,image:null});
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
    // Identity and metrics for reactions. A fragment keeps its birth time while
    // its cells are unchanged, so the wound and regrowth animate once.
    const first=!layout, now=phaseAge(s), nextBorn=new Map(), live=new Set();
    for (const f of fragments) {
      f.sig=`${f.owner}:${f.mask}`;
      f.born=born.get(f.sig) ?? (first ? -Infinity : now);
      nextBorn.set(f.sig,f.born);live.add(`${f.id}:${f.sig}`);
      let sx=0,sy=0,y0=Infinity,y1=-Infinity;
      for (const n of f.cells) { sx+=n.x+.5;sy+=n.y+.5;if (n.y<y0) y0=n.y;if (n.y>y1) y1=n.y; }
      f.cx=sx/f.cells.length;f.cy=sy/f.cells.length;f.y0=y0;f.y1=y1;f.joined=0;
    }
    born=nextBorn;
    for (const key of gazes.keys()) if (!live.has(key)) gazes.delete(key);
    // Contact belongs to two source cells, not a board coordinate: an intact
    // cluster can drop after a clear without re-growing all its old seams.
    const contacts=new Map();
    for(const j of joins){
      const {a,b}=j;
      a.group.joined++;b.group.joined++;
      const key=`${a.owner}:${a.source}/${b.owner}:${b.source}`;
      j.since=layout?.contacts.get(key)??(first?-Infinity:now);
      contacts.set(key,j.since);
    }
    for (const f of fragments) f.surround=Math.min(1,f.joined/(f.cells.length*1.3+1));
    layout={cols:s.cols,groups:fragments,nodes,joins,contacts,occupied,impact:null};
    return layout;
  }

  // Every feature of a rig, grouped by name (tongue slices form one tongue).
  // Sprites for regrowing are cut from the dithered art on first use.
  function featuresOf(id) {
    let set=groupSets.get(id);
    if (set) return set;
    const rig=rigs[id], by=new Map();
    rig.parts.forEach((p,i) => {
      if (!i) return;
      const raw=p.keys[0], name=raw.startsWith('Tongue') ? 'Tongue' : raw;
      let g=by.get(name);
      if (!g) by.set(name,g={name,kind:name==='Tongue'||name.endsWith('ear')||/nose/i.test(name)?'long':
        /eye/i.test(name)?'eye':/jaw|^Mouth|^Teeth|Sewn mouth/.test(name)?'mouth':'other',
        indices:[],x0:Infinity,y0:Infinity,x1:-Infinity,y1:-Infinity,back:null});
      const im=rig.images[i];
      g.indices.push(i);
      g.x0=Math.min(g.x0,p.x);g.y0=Math.min(g.y0,p.y);g.x1=Math.max(g.x1,p.x+im.width);g.y1=Math.max(g.y1,p.y+im.height);
    });
    set={groups:[...by.values()],byName:by};
    groupSets.set(id,set);return set;
  }
  function spriteOf(id,g) {
    if (g.back) return g;
    const rig=rigs[id], w=g.x1-g.x0, h=g.y1-g.y0;
    const layer=list => {
      if (!list.length) return null;
      const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
      const c=canvas.getContext('2d');
      for (const i of list) c.drawImage(rig.ink[i],rig.parts[i].x-g.x0,rig.parts[i].y-g.y0);
      return canvas;
    };
    const eyeLayer=i => g.kind==='eye' && /^(Gaze|Reflections)$/.test(rig.parts[i].keys[1]);
    g.w=w;g.h=h;g.shift=Math.min(5,w*.14);
    g.back=layer(g.indices.filter(i => !eyeLayer(i)))||layer(g.indices);
    g.gaze=layer(g.indices.filter(eyeLayer));
    return g;
  }
  // Coarse map of a rig: 0 empty, 1 bare skin, 2 any feature. Regrown features
  // only land on bare skin so they never overprint the original face.
  function occOf(id) {
    let o=occs.get(id);
    if (o) return o;
    const rig=rigs[id], G=8, w=Math.ceil(rig.size[0]/G), h=Math.ceil(rig.size[1]/G);
    const make=() => { const cv=document.createElement('canvas');cv.width=w;cv.height=h;
      const c=cv.getContext('2d',{willReadFrequently:true});c.imageSmoothingQuality='high';return c; };
    const skin=make(), face=make();
    rig.parts.forEach((p,i) => { const im=rig.images[i];(i?face:skin).drawImage(im,p.x/G,p.y/G,im.width/G,im.height/G); });
    const a=skin.getImageData(0,0,w,h).data, b=face.getImageData(0,0,w,h).data, data=new Uint8Array(w*h);
    for (let k=0;k<w*h;k++) data[k]=b[k*4+3]>10?2:a[k*4+3]>240?1:0;
    o={g:G,w,h,data};occs.set(id,o);return o;
  }
  function planOf(g,tuning) {
    if (g.plan!==undefined && g.planMode===tuning.mode) return g.plan;
    const base=parts[g.id][0];
    g.planMode=tuning.mode;
    return g.plan=planFragment({cells:base.cells,w:base.w,h:base.h,size:rigs[g.id].size,mask:g.mask,
      groups:featuresOf(g.id).groups,occ:occOf(g.id),seed:g.owner*31+g.id,tuning});
  }
  function modsFor(id,plan,ease) {
    const set=featuresOf(id), slots=new Array(rigs[id].parts.length).fill(null);
    for (const r of plan.retract) {
      const sy=1+(r.sy-1)*ease, sx=1+(r.sx-1)*ease;
      for (const i of set.byName.get(r.name).indices) slots[i]={ax:r.ax,ay:r.ay,sx,sy,dx:(r.dx??0)*ease,dy:(r.dy??0)*ease};
    }
    return {slots,regrow:plan.regrow,ease};
  }
  function drawGrown(c,id,r,ease,emo,time,reduced) {
    const g=spriteOf(id,featuresOf(id).byName.get(r.name));
    c.save();
    c.globalAlpha*=ease;
    c.translate(r.x+g.w*r.k/2,r.y+g.h*r.k/2);
    const k=r.k*(.35+.65*ease);
    c.scale(k,k);c.translate(-g.w/2,-g.h/2);
    c.drawImage(g.back,0,0);
    if (g.gaze) c.drawImage(g.gaze,((emo?.gx||0)*.9+(reduced?0:Math.sin(time*1.3+r.x)*.4))*g.shift,0);
    c.restore();
  }
  function claim(key,rig) {
    let v;
    if (pool.size<POOL) v={canvas:document.createElement('canvas')};
    else {
      let oldest=null;
      for (const [k,e] of pool) if (e.used!==frameNo && (!oldest || e.used<oldest.e.used)) oldest={k,e};
      if (!oldest) return null;
      pool.delete(oldest.k);v=oldest.e;
    }
    if (v.canvas.width!==rig.size[0]) v.canvas.width=rig.size[0];
    if (v.canvas.height!==rig.size[1]) v.canvas.height=rig.size[1];
    v.stamp=null;v.used=frameNo;pool.set(key,v);return v;
  }

  // Decide, for each settled fragment, how it reacts this frame: a quantized
  // reaction (gaze, brace, flinch, distress, relief) plus its regrowth plan.
  function prepare(graph,s,settings,now) {
    const tuning=reactionTuning(settings), reduced=!!settings.reduce;
    activeMode=tuning.mode;activeImpact=tuning.impact;
    if (!tuning.mode) { for (const g of graph.groups) { g.variant=null;g.recoil=null; } return; }
    const org=readOrganism(settings.organism,s), aware=org.state!=='dormant'&&!reduced;
    clears=clears.filter(c => now>=c.at && now-c.at<1.2);
    const p=s.status!=='won'&&s.piece&&parts[s.piece.id] ? s.piece : null;
    let pcells=null,px=0,py=0;
    if (p) { const sh=parts[p.id][p.rot];pcells=sh.cells.map(([a,b]) => [p.x+a,p.y+b]);px=p.x+sh.w/2;py=p.y+sh.h/2; }
    const sinceRelief=now-reliefAt;
    const relax=Math.max(org.relief,org.clear*.8,sinceRelief>=0&&sinceRelief<2?.9*Math.exp(-sinceRelief*1.6):0);
    for (const g of graph.groups) {
      const cut=g.mask!==15;
      const plan=cut ? planOf(g,tuning) : null;
      const ease=plan&&!reduced ? Math.round(smooth((now-g.born-.15)/.9)*6)/6 : 1;
      let r=null;
      g.recoil=null;
      if (aware) {
        const key=`${g.id}:${g.sig}`;
        let tx=0,ty=0,d=Infinity;
        if (pcells) {
          [tx,ty]=gazeVector(px-g.cx,py-g.cy,g.rot,tuning.reach);
          for (const n of g.cells) for (const [a,b] of pcells) { const m=Math.abs(n.x-a)+Math.abs(n.y-b);if (m<d) d=m; }
        }
        let st=gazes.get(key);
        if (!st) gazes.set(key,st={x:tx,y:ty,at:now});
        const k=1-Math.exp(-Math.min(.25,Math.max(0,now-st.at))*9);
        st.x+=(tx-st.x)*k;st.y+=(ty-st.y)*k;st.at=now;
        let power=0,age=-1;
        if (impact && Number.isFinite(g.distance)) {
          const a=now-impact.at-g.distance*.045, pw=g.distance===0 ? 1 : .8-.22*(g.distance-1);
          if (pw>0 && a>=0 && a<.46) { power=pw*tuning.impact*tuning.gain;age=a; }
        }
        for (const c of clears) {
          const dd=bandDistance(g.y0,g.y1,c.bands), pw=recoilPower(c.count,dd,tuning.impact,tuning.gain,cut&&now-g.born<.6);
          const a=now-c.at-dd*.06;
          if (pw>0 && a>=0 && a<.46 && pw*(1-a/.46)>power*(1-Math.max(0,age)/.46)) { power=pw;age=a;g.recoil={age:a,power:pw}; }
        }
        const dist=distressOf(org,g.surround)*(.88+.24*org.beat)*(1-.6*relax);
        const incoming=Number.isFinite(d) ? smooth(1-(d-1)/(3*tuning.gain)) : 0;
        const q={gx:qHalf(st.x),gy:qHalf(st.y),
          brace:Math.round(clamp(Math.max(incoming*.9,.3*dist))*4),
          hit:age>=0 ? Math.round(age*30) : -1,hp:Math.max(1,Math.round(clamp(power,0,1.6)*4)),
          distress:Math.round(clamp(dist)*3),relax:Math.round(clamp(relax)*3)};
        if (q.gx||q.gy||q.brace||q.hit>=0||q.distress||q.relax) r=q;
      }
      if (!r && !plan) { g.variant=null;continue; }
      const key=`${g.id}|${plan?`${g.sig}|${ease}`:''}|${r?`${r.gx},${r.gy},${r.brace},${r.hit},${r.hp},${r.distress},${r.relax}`:''}`;
      g.variant={key,r,plan,ease,hz:r&&r.hit>=0 ? 30 : 12};
    }
  }

  // The source pixels are the real layered rig, registered in rotated cell
  // coordinates. They are generated once per rotation and dither setting.
  function sampleRig(id,rot,layer=0) {
    const key=(id*4+rot)*2+layer;
    if (samples.has(key)) return samples.get(key);
    const rig=rigs[id],base=parts[id][0],shape=parts[id][rot], unit=64;
    const canvas=document.createElement('canvas');
    canvas.width=shape.w*unit;canvas.height=shape.h*unit;
    const c=canvas.getContext('2d',{willReadFrequently:true});
    c.translate(canvas.width/2,canvas.height/2);c.rotate(rot*Math.PI/2);
    c.translate(-base.w*unit/2,-base.h*unit/2);
    c.scale(base.w*unit/(rig.size[0]-64),base.h*unit/(rig.size[1]-64));
    c.translate(-32,-32);paintRig(c,id,0,{reduce:true},0,layer);
    const result=c.getImageData(0,0,canvas.width,canvas.height);
    samples.set(key,result);return result;
  }

  const smooth = value => { const v=Math.max(0,Math.min(1,value));return v*v*(3-2*v); };
  const SEAM=20, HALF=SEAM/2;
  const pixel = (img,cell,dx,across,along) => {
    const px=cell[0]*64+(dx?across:along), py=cell[1]*64+(dx?along:across);
    return (py*img.width+px)*4;
  };
  // A narrow strip of blended bare skin. Sampling skin only means no eye,
  // tooth or tongue pixels can be smeared across the join.
  function makeSeam(a,b,dx,key) {
    const aa=sampleRig(a.group.id,a.group.rot),bb=sampleRig(b.group.id,b.group.rot);
    const ac=parts[a.group.id][a.group.rot].cells[a.source],bc=parts[b.group.id][b.group.rot].cells[b.source];
    const canvas=document.createElement('canvas');canvas.width=SEAM;canvas.height=64;
    const ctx=canvas.getContext('2d'), out=ctx.createImageData(SEAM,64), o=out.data;
    let tr=0,tg=0,tb=0,tw=0;
    // Nearest painted skin to each cell edge, searching inward and along the
    // edge, so art that stops short of the border cannot leave a gap.
    const edge=(img,cell,left,y) => {
      const lon=dx?y:63-y;
      for (let j=0;j<=10;j++) for (const s of j?[-j,j]:[0]) {
        const along=lon+s;
        if (along<0||along>63) continue;
        for (let k=0;k<28;k++) {
          const at=pixel(img,cell,dx,left?63-k:k,along);
          if (img.data[at+3]>=140) return at;
        }
      }
      return -1;
    };
    const dither=inkAmount/100,h=hash(...key.split(':').map(Number),dx);
    const phase=(h%31)*.2;
    const fold=y=>Math.sin(y*.21+phase)*1.55+Math.sin(y*.49-phase)*.65;
    for(let y=0;y<64;y++) {
      const along=.55+.45*smooth(Math.min(y,63-y)/6);
      const wave=fold(y);
      const longitudinal=dx?y:63-y;
      // Sample past the dark stitched outline, but keep the edge as fallback
      // where a tapered corner doesn't contain a full inset of bare skin.
      const li=pixel(aa,ac,dx,56,longitudinal),ri=pixel(bb,bc,dx,7,longitudinal);
      const l=aa.data[li+3]>190?li:edge(aa,ac,true,y);
      const r=bb.data[ri+3]>190?ri:edge(bb,bc,false,y);
      for(let x=0;x<SEAM;x++) {
        const d=x-HALF+.5, ad=Math.abs(d), blend=smooth((d-wave)/14+.5);
        const left=!(x>=HALF), src=left?aa:bb;
        const original=pixel(src,left?ac:bc,dx,left?64-HALF+x:x-HALF,longitudinal);
        const la=l>=0?1-blend:0, ra=r>=0?blend:0, ma=la+ra;
        // Opaque core wherever either side has skin: never a hole.
        const strength=ma>0?smooth((HALF-ad)/7)*along:0;
        const dest=(y*SEAM+x)*4, oa=src.data[original+3]/255;
        let mr=0,mg=0,mb=0;
        if(ma>0) {
          mr=((l>=0?aa.data[l]*la:0)+(r>=0?bb.data[r]*ra:0))/ma;
          mg=((l>=0?aa.data[l+1]*la:0)+(r>=0?bb.data[r+1]*ra:0))/ma;
          mb=((l>=0?aa.data[l+2]*la:0)+(r>=0?bb.data[r+2]*ra:0))/ma;
          if(ad<4) { tr+=mr*ma;tg+=mg*ma;tb+=mb*ma;tw+=ma; }
        }
        const coverage=Math.max(strength,ma>0?(1-oa)*smooth((HALF-ad)/3):0);
        const fa=oa*(1-coverage)+ma*coverage;
        if(fa>0) {
          const wo=oa*(1-coverage), wm=ma*coverage;
          let pr=(src.data[original]*wo+mr*wm)/fa, pg=(src.data[original+1]*wo+mg*wm)/fa, pb=(src.data[original+2]*wo+mb*wm)/fa;
          if (dither && wm>wo) {
            // Same ordered dither as the art, so the join is not a flat patch.
    // (Seams sample the lit skin, so they inherit its modeling.)
            const lum=(pr*.26+pg*.62+pb*.12)/255;
            const dot=(bayer[(((y/DOT)|0)&3)*4+((((x+(dx?0:7))/DOT)|0)&3)]+.5)/16;
            const delta=dither*255*(Math.floor(lum*LEVELS+dot)/LEVELS-lum)*1.25;
            pr+=delta;pg+=delta;pb+=delta;
          }
          o[dest]=pr;o[dest+1]=pg;o[dest+2]=pb;
          o[dest+3]=fa*255;
        }
      }
    }
    ctx.putImageData(out,0,0);
    const tint=tw?[tr/tw,tg/tw,tb/tw].map(Math.round):[255,140,110];
    // Raised, stitched scar tissue along the join, drawn only on seam skin.
    const gap=14+(h%4)*2, offset=(h>>>4)%gap, lean=((h>>>8)%3-1);
    const mix=(f,add)=>`rgb(${tint.map((v,i)=>Math.max(0,Math.min(255,Math.round(v*f+add[i])))).join()})`;
    const ridge=mix(.42,[8,0,10]),lip=mix(1.05,[46,26,26]),thread=mix(.3,[24,4,16]),knot=mix(1,[58,36,34]);
    ctx.globalCompositeOperation='source-atop';
    for(let y=0;y<64;y++) {
      const cx=Math.round(HALF+fold(y));
      ctx.globalAlpha=.32+.12*Math.sin(y*.36+phase);
      ctx.fillStyle=ridge;ctx.fillRect(cx+1,y,2,1);
      ctx.fillStyle=lip;ctx.fillRect(cx-2,y,3,1);
      if ((y+offset)%gap===0) {
        ctx.globalAlpha=.72;
        ctx.fillStyle=thread;
        for(let k=-6;k<=6;k++) ctx.fillRect(cx+k,y+(k*lean>>2),1,2);
        ctx.fillStyle=knot;ctx.fillRect(cx-7,y-1,2,1);ctx.fillRect(cx+6,y-1,2,1);
      }
    }
    ctx.globalCompositeOperation='source-over';
    return {canvas,data:o,key,tint};
  }
  function contact(join) {
    if (join.image) return join.image;
    const {a,b,dx}=join, key=`${a.group.id}:${a.group.rot}:${a.source}:${b.group.id}:${b.group.rot}:${b.source}:${dx}`;
    let seam=seams.get(key);
    if (!seam) seams.set(key,seam=makeSeam(a,b,dx,key));
    join.seam=seam;
    return join.image=seam.canvas;
  }

  // Real ocular layers (backing, socket, gaze, reflections) from each rig.
  function eyesOf(id) {
    let set=eyeSets.get(id);
    if (set) return set;
    const rig=rigs[id], groups=new Map();
    rig.parts.forEach((p,i) => {
      const [name,feature='']=p.keys;
      const eye=/^((left|right|small) )?eye( \d+)?$/i.test(name) || (name==='Eye and teeth' && /^(Socket|Gaze|Reflections)$/.test(feature));
      if (!eye) return;
      let g=groups.get(name);
      if (!g) groups.set(name,g={back:[],gaze:[],hasGaze:false});
      if (feature==='Gaze'||feature==='Reflections') { g.gaze.push(i);g.hasGaze||=feature==='Gaze'; } else g.back.push(i);
    });
    set=[];
    for (const g of groups.values()) {
      if (!g.back.length || !g.hasGaze) continue;
      const all=[...g.back,...g.gaze];
      let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
      for (const i of all) {
        const p=rig.parts[i],im=rig.ink[i];
        x0=Math.min(x0,p.x);y0=Math.min(y0,p.y);x1=Math.max(x1,p.x+im.width);y1=Math.max(y1,p.y+im.height);
      }
      const layer=list => {
        const canvas=document.createElement('canvas');canvas.width=x1-x0;canvas.height=y1-y0;
        const c=canvas.getContext('2d');
        for (const i of list) c.drawImage(rig.ink[i],rig.parts[i].x-x0,rig.parts[i].y-y0);
        return canvas;
      };
      set.push({w:x1-x0,h:y1-y0,back:layer(g.back),gaze:layer(g.gaze),shift:Math.min(5,(x1-x0)*.14)});
    }
    eyeSets.set(id,set);return set;
  }
  function tinted(src,tint,alpha) {
    const canvas=document.createElement('canvas');canvas.width=src.width;canvas.height=src.height;
    const c=canvas.getContext('2d');
    c.drawImage(src,0,0);c.globalCompositeOperation='source-atop';
    c.fillStyle=`rgba(${tint[0]},${tint[1]},${tint[2]},${alpha})`;c.fillRect(0,0,canvas.width,canvas.height);
    return canvas;
  }
  // Occasionally a small eye sits in the middle of a seam, only where both
  // neighbouring cells have bare skin and none of their features reach.
  function eyeFor(join) {
    if (join.eye!==undefined) return join.eye;
    join.eye=null;
    contact(join);
    const {a,b,dx,dy,seam}=join;
    const h=hash(a.x,a.y,dx,dy,a.group.id,b.group.id,a.source,b.source);
    if (h%100>=24) return null;
    const first=(h>>>8)&1, ids=[a.group.id,b.group.id];
    let id=ids[first], set=eyesOf(id);
    if (!set.length) { id=ids[1-first];set=eyesOf(id); }
    if (!set.length) return null;
    const index=(h>>>12)%set.length, sprite=set[index];
    const k=12.8/Math.max(sprite.w,sprite.h), ew=sprite.w*k, eh=sprite.h*k;
    const fa=sampleRig(a.group.id,a.group.rot,1),fb=sampleRig(b.group.id,b.group.rot,1);
    const ac=parts[a.group.id][a.group.rot].cells[a.source],bc=parts[b.group.id][b.group.rot].cells[b.source];
    const spots=[14,22,32,42,50], start=(h>>>16)%spots.length;
    for (let n=0;n<spots.length;n++) {
      const cy=spots[(start+n)%spots.length];
      const x0=Math.max(0,Math.floor(HALF-ew/2-2)),x1=Math.min(SEAM-1,Math.ceil(HALF+ew/2+2));
      const y0=Math.max(0,Math.floor(cy-eh/2-2)),y1=Math.min(63,Math.ceil(cy+eh/2+2));
      let free=true;
      for (let y=y0;y<=y1&&free;y++) for (let x=x0;x<=x1;x++) {
        if (seam.data[(y*SEAM+x)*4+3]<200) { free=false;break; }
        const left=x<HALF, f=left?fa:fb;
        const at=pixel(f,left?ac:bc,dx,left?64-HALF+x:x-HALF,dx?y:63-y);
        if (f.data[at+3]>8) { free=false;break; }
      }
      if (!free) continue;
      const ly=(cy-32)/64, tk=`${seam.key}|${id}|${index}`;
      let tint=eyeTints.get(tk);
      if (!tint) eyeTints.set(tk,tint={back:tinted(sprite.back,seam.tint,.2),gaze:tinted(sprite.gaze,seam.tint,.14)});
      return join.eye={back:tint.back,gaze:tint.gaze,w:ew/64,h:eh/64,k:k/64,shift:sprite.shift,
        ox:dx?0:-ly,oy:dx?ly:0,seed:(h>>>4)%628/100};
    }
    return null;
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

  // mode 0 paints a whole piece, 1 only its skin, 2 its tears and features
  // (so joins can be laid between the two).
  function body(c, id, rot, ox, oy, cells, mask, x, y, u, clock, settings, voice, s, isActive, distance=Infinity, mode=0, group=null) {
    const base=parts[id][0], shape=parts[id][rot], rig=rigs[id];
    const reduced=!!settings?.reduce;
    const t=clock + id*1.61 + ox*.13 + oy*.07;
    const now=phaseAge(s);
    let emo=null;
    if(settings.circuit&&!reduced&&mode!==1){
      if(isActive&&emote?.id===id&&s.status==='playing'){
        emo=emoteFrame(id,now-emote.at,emote.brace);
        if(emo){
          emo.reach=1;
          // Stacked near the top, the gesture stays inside the piece's own footprint.
          if(EMOTE_PAD[id]&&emoteBlocked(s,id,rot,ox,oy,emo,rig.size,layout.occupied))emo.reach=0;
        }
      }
      else if(!activeMode&&distance===0&&mask===15&&impact)emo=emoteFrame(id,now-impact.at,0,true);
    }
    let squash = reduced ? 0 : .012*Math.sin(t*2.4);
    if (!reduced && impact && Number.isFinite(distance)) {
      const age=now-impact.at-distance*.045;
      if (age>=0 && age<.65) squash+=.16*activeImpact*Math.exp(-distance*.25-age*6.6)*Math.sin(age*23);
    }
    if (!reduced && group?.recoil) squash+=.05*group.recoil.power*Math.exp(-group.recoil.age*7)*Math.sin(group.recoil.age*21);
    if (!reduced && isActive && movement && now-movement.at<.25) squash-=.035*Math.exp(-(now-movement.at)*8);
    c.save();
    c.beginPath();
    const grow=mode===1 ? .6 : .15;
    const fresh=group&&activeMode&&!reduced ? clamp(1-(now-group.born-.1)/3) : 0;
    for (const cell of cells) c.rect(x+cell.x*u-(mode===1?.3:0),y+cell.y*u-(mode===1?.3:0),u+grow,u+grow);
    c.clip();
    // A tall piece must never pull its end farther back than the scar covers.
    if (!isActive) squash=Math.min(squash,.18/shape.h);
    // One registration for skin, wounds and face. Compress into the
    // footprint only slightly; never shrink the pile away from its joins.
    if(settings.circuit)squash=isActive?squash*.58:Math.max(-.025,Math.min(.018/shape.h,squash));
    const place=() => {
      c.translate(x+(ox+shape.w/2)*u,y+(oy+shape.h/2)*u);
      if(settings.circuit)c.translate(0,shape.h*u*squash*.5);
      c.scale(1+squash*.26,1-squash);
      c.rotate(rot*Math.PI/2);
      c.translate(-base.w*u/2,-base.h*u/2);
    };
    place();
    const rigScale=() => {
      c.save();
      c.scale(base.w*u/(rig.size[0]-64),base.h*u/(rig.size[1]-64));
      c.translate(-32,-32);
    };
    if (mode!==2) { rigScale();paintFrame(c,id,clock,settings,voice,0);c.restore(); }
    if(isActive&&settings.circuit&&settings.readout.holdEnabled){
      settings.circuit.outline(c,u,s,settings.readout,settings.reduce);
    }
    // Exposed original neighbours are tears even if a collapsed row makes
    // the remaining cells touch again in board space.
    if (mode!==1 && mask!==15) {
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
          // Surgical stitches across the wound, so it reads as scarred, not just cut.
          c.restore();
          c.save();
          c.translate((a+.5+dx*.5)*u,(b+.5+dy*.5)*u);
          c.rotate(Math.atan2(-dx,dy));
          for(let k=0;k<5;k++) {
            const sx=-u*.4+k*u*.2+Math.sin(a*3+b*5+k)*u*.015;
            c.fillStyle='#2a0f1ccc';c.fillRect(sx,-u*.2,Math.max(1,u*.035),u*.27);
            c.fillStyle='#d9998fbb';c.fillRect(sx-Math.max(1,u*.02),-u*.2,Math.max(1,u*.02),u*.27);
          }
          c.fillStyle='#c98f86aa';c.fillRect(-u/2,u*.045,u,Math.max(1,u*.03));
          if (fresh>0) {
            // A new wound glistens and beads, then settles into its seal.
            const gl=.5+.5*Math.sin(clock*7+a*3+b);
            c.fillStyle=`rgba(255,150,135,${.5*fresh*(.6+.4*gl)})`;c.fillRect(-u/2,-u*.2,u,Math.max(1,u*.03));
            c.fillStyle=`rgba(255,215,200,${.7*fresh})`;
            for(let k=0;k<3;k++)c.fillRect(-u*.32+k*u*.29+Math.sin(a+k*2+b)*u*.03,-u*.17,Math.max(1,u*.04),Math.max(1,u*.05));
          } else if (activeMode) { c.fillStyle='#6b2432aa';c.fillRect(-u/2,-u*.215,u,Math.max(1,u*.022)); }
          c.restore();
        }
      }
    }
    if (mode!==1) {
      // A free emote leaves the footprint: draw it again outside the cell clip,
      // on top of the skin and body painted inside it.
      if (emo?.reach && EMOTE_PAD[id]) { c.restore();c.save();place(); }
      rigScale();paintFrame(c,id,clock,settings,voice,1,emo,emo?null:group?.variant);c.restore();
    }
    c.restore();
  }

  function tile(c,kind,x,y,u) { c.drawImage(tissue,kind*144,0,144,144,x,y,u,u); }

  function draw(c,s,x,y,u,clock,settings={},voice=null) {
    ink(settings);
    frameNo++;
    const graph=connectivity(s);
    propagate(graph);
    prepare(graph,s,settings,phaseAge(s));
    for (let row=0; row<(s.guard?.length||0); row++) for (let col=0;col<s.cols;col++) tile(c,0,x+col*u,y+(s.rows-1-row)*u,u);
    for (const cell of s.repairs || []) tile(c,cell.waste?3:2,x+cell.x*u,y+cell.y*u,u);
    const width=Math.ceil(s.cols*u),height=Math.ceil(s.rows*u);
    if (pileCanvas.width!==width) pileCanvas.width=width;
    if (pileCanvas.height!==height) pileCanvas.height=height;
    pileContext.clearRect(0,0,width,height);
    for (const g of graph.groups) body(pileContext,g.id,g.rot,g.ox,g.oy,g.cells,g.mask,0,0,u,clock,settings,voice,s,false,g.distance,1,g);
    // The skin reaches across the contact on impact and settles without
    // continuing to slide over the two bodies on a separate animation clock.
    const now=phaseAge(s);
    for (const join of graph.joins) {
      const {a,dx,dy}=join, ex=(a.x+(dx?1:.5))*u,ey=(a.y+(dy?1:.5))*u;
      pileContext.save();pileContext.translate(ex,ey);
      if (dy) pileContext.rotate(Math.PI/2);
      const age=now-join.since;
      if(!settings.reduce&&age<.42){
        const reach=smooth(age/.32);
        pileContext.globalAlpha=.2+.8*reach;
        pileContext.scale(.36+.64*reach+.09*Math.sin(Math.PI*smooth(age/.42)),1);
      }
      pileContext.drawImage(contact(join),-u*SEAM/128,-u*.5,u*SEAM/64,u);
      pileContext.restore();
    }
    // Keep the wash on the skin. Both kinds of eyes sit above it.
    const waves=settings.reduce ? null : settings.readout?.waves;
    if (waves?.length) {
      const pc=pileContext;
      pc.save();pc.globalCompositeOperation='source-atop';
      for (let i=0;i<waves.length&&i<4;i++) {
        const w=waves[i];
        if (!/^#[0-9a-f]{6}$/i.test(w.color)) continue;
        const f=w.phase%1, cy=(w.reverse?f:1-f)*height, half=u*2.4;
        const g=pc.createLinearGradient(0,cy-half,0,cy+half);
        g.addColorStop(0,w.color+'00');g.addColorStop(.5,w.color+'26');g.addColorStop(1,w.color+'00');
        pc.globalAlpha=1-f*.6;pc.fillStyle=g;pc.fillRect(0,cy-half,width,half*2);
      }
      pc.restore();
    }
    if(settings.fusionEyes) for (const join of graph.joins) {
      const age=now-join.since;
      if(!settings.reduce&&age<.32)continue;
      const eye=eyeFor(join);
      if (!eye) continue;
      const {a,dx,dy}=join, cx=(a.x+(dx?1:.5))*u+eye.ox*u, cy=(a.y+(dy?1:.5))*u+eye.oy*u;
      const look=settings.reduce ? 0 : Math.sin(clock*1.3+eye.seed)*eye.shift;
      pileContext.save();
      pileContext.translate(cx,cy);
      if(!settings.reduce&&age<.64)pileContext.scale(1,smooth((age-.32)/.32));
      pileContext.translate(-eye.w*u/2,-eye.h*u/2);
      pileContext.scale(eye.k*u,eye.k*u);
      pileContext.drawImage(eye.back,0,0);
      pileContext.drawImage(eye.gaze,look,0);
      pileContext.restore();
    }
    // Even a moving eyelid or tongue crossing a new eye keeps its original pixels.
    for (const g of graph.groups) body(pileContext,g.id,g.rot,g.ox,g.oy,g.cells,g.mask,0,0,u,clock,settings,voice,s,false,g.distance,2,g);
    c.save();
    if (s.vision > phaseAge(s)) c.globalAlpha *= settings.reduce ? .35 : .39+.13*Math.cos((s.vision-phaseAge(s))*3);
    c.drawImage(pileCanvas,x,y);c.restore();
    const shown=s.status==='playing'?s.piece:visiblePiece(s,locked);
    if (shown && s.status!=='playing') {
      // Freeze a legal final pose without interpolation or an entry gesture.
      const p=s.piece;
      falling=null;emote=null;
      body(c,p.id,p.rot,p.x,p.y,shown,15,x,y,u,clock,settings,voice,s,true);
    } else if (shown) {
      const p=s.piece, shape=parts[p.id][p.rot], now=phaseAge(s);
      // Initial piece has no spawn event; a held or dealt piece does.
      if(spawned||!emote||emote.id!==p.id){
        emote={id:p.id,at:spawned?.id===p.id?spawned.at:now,brace:0,last:now};
        spawned=null;
      }
      if(settings.circuit&&!settings.reduce){
        const target=smooth(1-((settings.landingY??s.rows)-p.y)/3);
        emote.brace+=(target-emote.brace)*(1-Math.exp(-16*(now-emote.last)));
        emote.last=now;
      }
      if (!falling || falling.id!==p.id || falling.rot!==p.rot || p.y<falling.y || p.y-falling.y>1) {
        falling={id:p.id,rot:p.rot,y:p.y,at:now-.08};
      } else if (p.y!==falling.y) {
        falling.y=p.y;falling.at=now;
      }
      const lag=settings.reduce ? 0 : Math.max(0,1-(now-falling.at)/.07);
      // A sideways move beneath an overhang can invalidate the interpolated
      // pose even when the actual piece fits at its current position.
      const py=lag&&fits(s,p.id,p.rot,p.x,p.y-1)?p.y-lag:p.y;
      const cells=shape.cells.map(([a,b])=>({x:p.x+a,y:py+b}));
      body(c,p.id,p.rot,p.x,py,cells,15,x,y,u,clock,settings,voice,s,true);
    } else { falling=null;emote=null; }
  }

  function event(e,s) {
    const now=phaseAge(s);
    if (e.type==='lock') {
      impact={at:now,owner:s.nextOwner-1,x:e.x,y:e.y};
      locked={id:e.id,x:e.x,y:e.y};
    } else if (e.type==='clear' && e.rows?.length) {
      clears.push({at:now,count:e.count||e.rows.length,bands:recoilBands(e.rows)});
      if (clears.length>6) clears.shift();
    } else if (e.type==='relief' || e.type==='released') reliefAt=now;
    else if (e.type==='spawn') { spawned={id:e.id,at:now};locked=null; }
    else if (e.type==='move' || e.type==='rotate') movement={at:now};
  }
  function reset() {
    impact=null; movement=null; falling=null; emote=null; spawned=null; locked=null; layout=null; snapshot=[];
    clears=[]; reliefAt=-9; born=new Map(); gazes.clear();
  }
  // emoteAge (seconds, null for none) plays that species' emote at that age
  // without touching the active piece. Whatever it reaches beyond the body is
  // fitted inside maxW x maxH, so a caller's canvas never clips it.
  function portrait(c,id,cx,cy,maxW,maxH,clock,settings={},emoteAge=null) {
    if (!rigs[id]) return;
    ink(settings);
    const base=parts[id][0],rig=rigs[id];
    const emo=emoteAge!=null&&!settings.reduce ? emoteFrame(id,emoteAge,0) : null;
    if (emo) { emo.reach=1;emo.demand=true; }
    const kx=base.w/(rig.size[0]-64),ky=base.h/(rig.size[1]-64);
    const [l,t,r,b]=reachBox(id,emo).map((v,i) => v*(i%2?ky:kx));
    const u=Math.min(maxW/(base.w+l+r),maxH/(base.h+t+b));
    c.save();c.translate(cx-(base.w+l+r)*u/2+l*u,cy-(base.h+t+b)*u/2+t*u);
    c.scale(u*kx,u*ky);c.translate(-32,-32);
    paintFrame(c,id,clock,settings,null,2,emo);c.restore();
  }
  return {draw,event,reset,portrait};
}
