// Lab gameplay cues: a canvas overlay drawn on the 1600x900 #screen after the gallery frame.
// Everything lives in the gutters beside the stack (edge frames, a pressure rail, side tabs) and in two
// panels under the Hold/Next CRTs, so the stack and the CRTs themselves are never painted over.
// All animation is driven by the engine clock (s.time); `reduce` swaps motion for steady states.
import {missions, parts, letters} from './content.js';
import {ABILITIES, guardInterval, active, holdEnabled, claimMax, meal} from './engine.js';

const FONT='"Seb Hand",sans-serif';
const clamp=(v,a=0,b=1)=>v<a?a:v>b?b:v;
const lerp=(a,b,t)=>a+(b-a)*t;
const ease=t=>t*t*(3-2*t);
const sec=t=>Math.max(0,t).toFixed(1);

// ---------------------------------------------------------------- palette (mechanical -> biological)
const MECH={ink:[6,18,20],glass:[10,34,38],edge:[158,190,186],text:[244,236,210],good:[128,244,208],warn:[255,190,80],hot:[255,104,60],dim:[70,98,100]};
const BIO={ink:[24,8,16],glass:[40,14,32],edge:[226,150,172],text:[255,238,226],good:[186,255,130],warn:[255,218,110],hot:[255,86,138],dim:[112,62,84]};
const palettes=new Map();
function palette(m){
 const key=Math.round(m*24);let p=palettes.get(key);if(p)return p;
 const t=key/24;p={m:t};
 for(const k in MECH)p[k]=MECH[k].map((v,i)=>lerp(v,BIO[k][i],t));
 palettes.set(key,p);return p;
}
const rgba=(rgb,a=1)=>`rgba(${rgb[0]|0},${rgb[1]|0},${rgb[2]|0},${a})`;
const mixRgb=(a,b,t)=>a.map((v,i)=>lerp(v,b[i],t));

// ---------------------------------------------------------------- shape helpers
// Corners are bevelled at m=0 and bulge into curves at m=1, so one path covers all three styles.
function box(c,x,y,w,h,m,r){
 r=Math.min(r??lerp(7,15,m),h/2,w/2);
 const k=Math.max(0,Math.min(1,m));
 const corner=(px,py,cx,cy,ex,ey)=>{c.lineTo(px,py);c.quadraticCurveTo(lerp((px+ex)/2,cx,k),lerp((py+ey)/2,cy,k),ex,ey)};
 c.beginPath();c.moveTo(x+r,y);
 corner(x+w-r,y,x+w,y,x+w,y+r);
 corner(x+w,y+h-r,x+w,y+h,x+w-r,y+h);
 corner(x+r,y+h,x,y+h,x,y+h-r);
 corner(x,y+r,x,y,x+r,y);
 c.closePath();
}
function txt(c,s,x,y,size,col,align='left',mw){
 c.font=`${size}px ${FONT}`;c.textAlign=align;c.textBaseline='alphabetic';c.lineJoin='round';
 c.lineWidth=2;c.strokeStyle='rgba(0,0,0,.65)';
 if(mw){c.strokeText(s,x,y,mw);c.fillStyle=col;c.fillText(s,x,y,mw)}else{c.strokeText(s,x,y);c.fillStyle=col;c.fillText(s,x,y)}
}
function panel(c,x,y,w,h,P,tone){
 const m=P.m,g=c.createLinearGradient(0,y,0,y+h);
 g.addColorStop(0,rgba(P.glass,.9));g.addColorStop(1,rgba(P.ink,.92));
 box(c,x,y,w,h,m);c.fillStyle=g;c.fill();
 c.lineWidth=2.5;c.strokeStyle=rgba(tone||P.edge,.95);c.stroke();
 box(c,x+5,y+5,w-10,h-10,m,Math.max(3,lerp(5,11,m)));c.lineWidth=1.4;c.strokeStyle=rgba(P.dim,.65);c.stroke();
 if(m<.7){ // rivets
  c.fillStyle=rgba(P.edge,.8*(1-m));
  for(const [rx,ry] of [[12,12],[w-12,12],[12,h-12],[w-12,h-12]]){c.beginPath();c.arc(x+rx,y+ry,2.6,0,6.2832);c.fill()}
 }
 if(m>.25){ // veins and nodules
  c.save();box(c,x,y,w,h,m);c.clip();c.lineWidth=2;c.strokeStyle=rgba(P.hot,.2*m);
  c.beginPath();c.moveTo(x-4,y+h*.78);c.bezierCurveTo(x+w*.3,y+h*.55,x+w*.6,y+h*.98,x+w+4,y+h*.7);c.stroke();
  c.beginPath();c.moveTo(x+w*.15,y+h+4);c.bezierCurveTo(x+w*.25,y+h*.8,x+w*.1,y+h*.65,x+w*.34,y+h*.5);c.stroke();
  c.fillStyle=rgba(P.hot,.28*m);c.beginPath();c.arc(x+w*.34,y+h*.5,3.4,0,6.2832);c.arc(x+w-14,y+h-14,3,0,6.2832);c.fill();
  c.restore();
 }
}
// Perimeter of a set of cells as unit-edge segments.
function perimeter(cells){
 const has=new Set(cells.map(([i,j])=>i+','+j)),out=[];
 for(const [i,j] of cells){
  if(!has.has(i+','+(j-1)))out.push([i,j,i+1,j]);
  if(!has.has(i+','+(j+1)))out.push([i,j+1,i+1,j+1]);
  if(!has.has((i-1)+','+j))out.push([i,j,i,j+1]);
  if(!has.has((i+1)+','+j))out.push([i+1,j,i+1,j+1]);
 }
 return out;
}
function outline(c,f,id,rot,px,py,col,width,dash,offset,grow=0){
 const u=f.unit,cells=parts[id][rot].cells.map(([i,j])=>[px+i,py+j]).filter(([,j])=>j>=0);
 c.save();c.lineCap='round';c.lineWidth=width;c.strokeStyle=col;c.setLineDash(dash||[]);c.lineDashOffset=offset||0;
 const cx=f.x+(px+parts[id][rot].w/2)*u,cy=f.y+(py+parts[id][rot].h/2)*u;
 c.beginPath();
 for(const [a,b,d,e] of perimeter(cells)){
  let x1=f.x+a*u,y1=f.y+b*u,x2=f.x+d*u,y2=f.y+e*u;
  if(grow){const k=1+grow;x1=cx+(x1-cx)*k;y1=cy+(y1-cy)*k;x2=cx+(x2-cx)*k;y2=cy+(y2-cy)*k}
  c.moveTo(x1,y1);c.lineTo(x2,y2);
 }
 c.stroke();c.restore();
}
function tick(c,x,y,s,col,w=3){c.beginPath();c.moveTo(x-s*.5,y);c.lineTo(x-s*.12,y+s*.4);c.lineTo(x+s*.55,y-s*.45);c.lineWidth=w;c.strokeStyle=col;c.lineCap='round';c.lineJoin='round';c.stroke()}

// ---------------------------------------------------------------- copy
const MEANING=['1.5× points at 14 rows','slower fall, longer lock','+2 next pieces','eats up to 8 waste cells','landing outline','seals one hole','breaks up to 6 waste cells'];
const TIMED=[true,true,true,false,true,false,false];
const DURATION=8;
const MSG={stored:'STORED',preserved:'PRESERVED',released:'RELEASED'};

const spec=s=>s.config.mode==='campaign'?missions[s.config.room]:null;
const pressureOn=(s,sp)=>!!sp&&(sp.enemies.includes(6)||(sp.enemies.includes(0)&&s.boost>s.time));
const relayMode=sp=>!!sp&&sp.enemies.includes(0)&&!sp.enemies.includes(6);

function blendFor(style,s){
 if(style==='mechanical')return 0;
 if(style==='biological')return 1;
 const room=clamp((s.config.room||0)/19);
 return lerp(.12,.88,room);
}

export function createCues(){
 let flashes,rot,lockSnap,pulses,act,full,msg,noTarget,rowIn,relief,warn,threat,triggers,stepFlash;
 function reset(){
  flashes=[];rot=0;lockSnap=null;pulses=[];act=null;full=-1;msg=null;noTarget=-1;rowIn=null;relief=null;warn=-1;threat=null;triggers=[];stepFlash=-1;
 }
 reset();
 const flash=(t,tone,dur=.7)=>flashes.push({t0:t,tone,dur});
 function event(e,s){
  const t=s.time;
  switch(e.type){
   case 'spawn':rot=0;break;
   case 'rotate':rot=e.count;break;
   case 'lock':lockSnap={id:e.id,x:e.x,y:e.y,rot,t};break;
   case 'hold':stepFlash=t;full=-1;msg=null;break;
   case 'charge':
    pulses.push({i:e.count-1,t0:t});
    flash(t,'good',.5);
    if(lockSnap&&Math.abs(t-lockSnap.t)<.05)triggers.push({...lockSnap,t0:t,tone:'good'});
    break;
   case 'assist':{
    const timed=TIMED[e.id];
    act={id:e.id,t0:t,end:timed?t+DURATION:t,timed};
    full=t+1.4;flash(t,'good',.9);
    if(lockSnap&&Math.abs(t-lockSnap.t)<.05)triggers.push({...lockSnap,t0:t,tone:'good',big:true});
    if(!timed&&!e.count){noTarget=t+2.2;msg={t0:t,dur:2.2,text:'NO TARGET',tone:'warn'}}
    else msg={t0:t,dur:1.6,text:timed?`${ABILITIES[e.id]} ON`:e.text,tone:'good'};
    break;}
   case 'stored':case 'preserved':case 'released':
    msg={t0:t,dur:1.8,text:(e.text||MSG[e.type]).toUpperCase(),tone:e.type==='released'?'warn':'good'};
    flash(t,e.type==='released'?'warn':'good',.6);
    if(lockSnap&&Math.abs(t-lockSnap.t)<.05)triggers.push({...lockSnap,t0:t,tone:'good'});
    break;
   case 'warning':
    if(e.id===6)warn=t;
    else if(e.text&&/hold|swap/i.test(e.text))msg={t0:t,dur:1.6,text:e.text.toUpperCase(),tone:'warn'};
    break;
   case 'attack':
    if(e.id===1){act=null;full=-1;msg=null}
    if(e.id===6){rowIn={t0:t,count:e.count};flash(t,'hot',.9)}
    else{threat={t0:t,id:e.id};flash(t,'warn',.6)}
    break;
   case 'relief':
    if(e.id===6){rowIn=null;relief={t0:t,count:1,text:e.text}}
    else msg={t0:t,dur:1.6,text:'ASSISTS RESTORED',tone:'good'};
    flash(t,'good',.8);break;
  }
 }

 // ------------------------------------------------------------ drawing
 function draw(c,s,f,style='hybrid',reduce=false){
  if(!s||!f)return;
  const sp=spec(s),m=blendFor(style,s),P=palette(m),t=s.time,u=f.unit;
  const th=s.config.lab.threshold;
  c.save();c.setLineDash([]);c.globalAlpha=1;c.shadowBlur=0;c.lineCap='butt';
  const tone=name=>P[name];
  // prune stale / rewound animations
  const live=(a,d)=>a&&a.t0<=t+1e-6&&t-a.t0<d;
  flashes=flashes.filter(a=>a.t0<=t+1e-6&&t-a.t0<a.dur);
  triggers=triggers.filter(a=>live(a,1.4));pulses=pulses.filter(a=>live(a,.7));
  if(!live(rowIn,1))rowIn=null;if(!live(relief,1.6))relief=null;if(msg&&!live(msg,msg.dur))msg=null;
  if(act&&act.t0>t+1e-6)act=null;

  // 1. field frame flashes (outside the stack only)
  for(const a of flashes){
   const k=1-(t-a.t0)/a.dur,al=reduce?.6*(k>0?1:0):k*k;
   box(c,f.x-4,f.y-4,f.w+8,f.h+8,m,6);c.lineWidth=4;c.strokeStyle=rgba(tone(a.tone),.85*al);c.stroke();
  }

  // 2. Guard pressure on the field edges
  const pOn=pressureOn(s,sp);
  const iv=guardInterval(s),rem=Math.max(0,iv-s.guardElapsed),prog=pOn?clamp(s.guardElapsed/iv):0;
  const warnAge=t-warn,anticip=pOn&&(rem<2||(warnAge>=0&&warnAge<.8))?clamp(Math.max(1-rem/2,.35)):0;
  const pulse=reduce?1:.55+.45*Math.sin(t*(7+8*anticip));
  const rx=f.x+f.w+8,rw=14;
  if(pOn||s.guard.length){
   // rail
   box(c,rx,f.y,rw,f.h,m,6);c.fillStyle=rgba(P.ink,.72);c.fill();c.lineWidth=2;c.strokeStyle=rgba(P.edge,.9);c.stroke();
   const zone=f.h*clamp(2/iv);
   if(pOn){
    c.save();box(c,rx,f.y,rw,f.h,m,6);c.clip();
    c.fillStyle=rgba(P.hot,.18+.3*anticip*pulse);c.fillRect(rx,f.y,rw,zone);
    const g=c.createLinearGradient(0,f.y+f.h,0,f.y);g.addColorStop(0,rgba(P.good,.95));g.addColorStop(.6,rgba(P.warn,.95));g.addColorStop(1,rgba(P.hot,.98));
    c.fillStyle=g;c.fillRect(rx,f.y+f.h*(1-prog),rw,f.h*prog);
    c.restore();
    // 2s threshold marker
    c.lineWidth=2;c.strokeStyle=rgba(P.hot,.95);c.beginPath();c.moveTo(rx-3,f.y+zone);c.lineTo(rx+rw+3,f.y+zone);c.stroke();
    // head
    const hy=f.y+f.h*(1-prog),hc=rem<2?P.hot:P.warn;
    c.fillStyle=rgba(hc,1);c.beginPath();
    if(m>.5){c.arc(rx+rw/2,hy,rw*.62+anticip*2*pulse,0,6.2832)}
    else{c.moveTo(rx+rw+1,hy);c.lineTo(rx+rw+11,hy-7);c.lineTo(rx+rw+11,hy+7);c.closePath()}
    c.fill();
   }
   if(m<.75){c.lineWidth=1.5;c.strokeStyle=rgba(P.edge,.55*(1-m));c.beginPath();for(let i=1;i<10;i++){const y=f.y+f.h*i/10;c.moveTo(rx+rw-5,y);c.lineTo(rx+rw,y)}c.stroke()}
  }
  // incoming row: dashed outline on the floor row (stroke only, the stack stays visible)
  if(anticip>0){
   const y0=f.y+f.h-u,col=rgba(P.hot,(.4+.55*anticip)*(reduce?1:.65+.35*pulse));
   c.save();c.lineWidth=3;c.strokeStyle=col;c.setLineDash([9,6]);c.lineDashOffset=reduce?0:-t*26;
   c.beginPath();c.rect(f.x+2,y0+2,f.w-4,u-4);c.stroke();c.restore();
   // rising chevrons beside the stack
   const bob=reduce?0:(t*2.4%1)*u*.8;
   for(const sx of [f.x-16,f.x+f.w+0]){
    for(let k=0;k<2;k++){
     const cy=f.y+f.h-u*.35-k*u*.75-bob,al=clamp(1-k*.4-(reduce?0:bob/(u*.8))*.35);
     c.beginPath();c.moveTo(sx-7+(sx>f.x+f.w/2?12:0),cy+5);c.lineTo(sx+(sx>f.x+f.w/2?12:0),cy-4);c.lineTo(sx+7+(sx>f.x+f.w/2?12:0),cy+5);
     c.lineWidth=3.2;c.strokeStyle=rgba(P.hot,al*anticip);c.lineCap='round';c.lineJoin='round';c.stroke();
    }
   }
  }
  // incoming-row hit: rising wave through the gutters
  if(rowIn){
   const a=(t-rowIn.t0)/1,e=ease(a);
   for(const sx of [f.x-14,f.x+f.w+14]){
    for(let k=0;k<4;k++){
     const cy=f.y+f.h-u*.5-(reduce?0:e*u*(2.5+k*1.1))-k*u*.4,al=clamp(1-a)*(1-k*.18);
     c.beginPath();c.moveTo(sx-7,cy+5);c.lineTo(sx,cy-4);c.lineTo(sx+7,cy+5);c.lineWidth=3.4;c.strokeStyle=rgba(P.hot,al);c.lineCap='round';c.lineJoin='round';c.stroke();
    }
   }
   c.fillStyle=rgba(P.hot,.35*(1-a));c.fillRect(f.x,f.y+f.h+1,f.w,5);
  }
  // lingering obstruction: hatch strip on the left edge and a countdown tab per held row
  const gl=s.guard.length;
  if(gl){
   for(let i=0;i<gl;i++){
    const cy=f.y+f.h-(i+.5)*u,left=s.guard[i]-t,soon=left<1.5;
    const blink=soon&&!reduce?.5+.5*Math.sin(t*14):1;
    c.save();c.beginPath();c.rect(f.x-11,cy-u/2+1,7,u-2);c.clip();
    c.fillStyle=rgba(P.warn,.32);c.fillRect(f.x-11,cy-u/2,7,u);
    c.lineWidth=2;c.strokeStyle=rgba(P.warn,.9);c.beginPath();
    for(let k=-1;k<4;k++){c.moveTo(f.x-12,cy-u/2+k*u/3+u/3);c.lineTo(f.x-3,cy-u/2+k*u/3);}
    c.stroke();c.restore();
    const tx=rx+rw+5,tw=48,th2=Math.min(u-4,28);
    box(c,tx,cy-th2/2,tw,th2,m,Math.min(8,th2/2));
    c.fillStyle=rgba(soon?P.hot:P.ink,soon?.5*blink+.25:.82);c.fill();c.lineWidth=2;c.strokeStyle=rgba(soon?P.hot:P.warn,.95);c.stroke();
    txt(c,sec(left),tx+tw/2,cy+7,22,rgba(P.text),'center',tw-6);
    // bridge from tab to the rail
    c.lineWidth=2;c.strokeStyle=rgba(P.warn,.7);c.beginPath();c.moveTo(rx+rw,cy);c.lineTo(tx,cy);c.stroke();
   }
  }
  // release: streaks leaving the freed rows
  if(relief){
   const a=(t-relief.t0)/1.6,e=ease(clamp(a)),rows=Math.max(1,relief.count);
   for(let i=0;i<rows;i++){
    const cy=f.y+f.h-(gl+i+.5)*u,al=clamp(1-a*1.1);
    for(const sx of [f.x-8,f.x+f.w+8]){
     c.lineWidth=3;c.strokeStyle=rgba(P.good,al);c.lineCap='round';c.beginPath();
     const dy=reduce?0:e*u*1.8;c.moveTo(sx,cy-dy+u*.3);c.lineTo(sx,cy-dy-u*.3);c.stroke();
    }
    c.lineWidth=2;c.strokeStyle=rgba(P.good,al*.8);
    c.beginPath();c.moveTo(rx+rw+4,cy);c.lineTo(rx+rw+4+34*(reduce?1:e),cy);c.stroke();
   }
  }

  // 3. Hold: outline the piece that will charge/trigger, and the one that just did
  const holdOn=holdEnabled(s);
  const fromHold=s.fromHold&&s.spit<=t;
  if(fromHold){
   const trig=s.charge+1>=th,col=rgba(trig?P.good:P.warn,.95);
   outline(c,f,s.piece.id,s.piece.rot,s.piece.x,s.piece.y,'rgba(0,0,0,.7)',6,null,0);
   outline(c,f,s.piece.id,s.piece.rot,s.piece.x,s.piece.y,col,3,[7,5],reduce?0:-t*22);
  }
  for(const a of triggers){
   const k=(t-a.t0)/1.4,al=clamp(1-k);
   outline(c,f,a.id,a.rot,a.x,a.y,rgba(P.good,al),4,null,0,reduce?0:ease(clamp(k*2))*.22);
   if(!reduce)outline(c,f,a.id,a.rot,a.x,a.y,rgba(P.text,al*.6),2,null,0);
  }

  // 4. Left panel: Hold charge
  const T=487,pw=208,lx=f.x-pw-24,ix=lx+12,iw=pw-24;
  const disp=(()=>{ // retain full briefly after activation, then drain
   if(t<full&&full-t<=1.4+1e-6)return th;
   const d=clamp((t-full)/.55);return full>0&&d<1?lerp(th,s.charge,ease(d)):s.charge;
  })();
  const activeNow=active(s),activated=t<full;
  const ptone=!holdOn?P.dim:activated?P.good:(disp>=th-.01?P.good:P.edge);
  const durationVisible=activeNow>=0||(act?.timed&&t>=act.end&&t-act.end<1.4)||t<noTarget;
  const H=durationVisible?248:s.storedAssist>=0?232:s.hold!=null?199:146;
  // Readable in peripheral vision: segments for charge, one draining rail for time.
  if(holdOn){
   const ax=f.x-19,ay=f.y+8,span=f.h*.49;
   const progress=activeNow>=0?clamp((s.activeEnd-t)/DURATION):disp/th;
   const n=activeNow>=0?1:th,block=span/n;
   const pigment=s.spit>t?P.hot:activeNow===1?[205,148,255]:activated||activeNow>=0?P.good:P.warn;
   for(let j=0;j<n;j++){
    const y=ay+span-(j+1)*block,h=block-6,amount=clamp(progress*n-j);
    box(c,ax,y,13,h,m,6);c.fillStyle=rgba(P.ink,.92);c.fill();c.strokeStyle=rgba(P.edge,.8);c.lineWidth=2;c.stroke();
    c.save();c.clip();
    c.fillStyle=rgba(pigment,.88);c.fillRect(ax,y+h*(1-amount),13,h*amount);
    if(m>.2){
     c.lineWidth=2.5;c.strokeStyle=rgba(pigment,.72*m);c.beginPath();
     for(let k=0;k<=h;k+=3)c.lineTo(ax+6.5+3.4*Math.sin(k*.073+(reduce?0:t*3)),y+k);
     c.stroke();
    }else{
     c.fillStyle=rgba(P.ink,.75);for(let k=8;k<h;k+=9)c.fillRect(ax,y+k,13,2);
    }
    c.restore();
   }
  }
  panel(c,lx,T,pw,H,P,ptone);
  txt(c,holdOn?`CHARGE  ${Math.min(th,Math.round(disp))} / ${th}`:'HOLD LOCKED',ix,T+31,27,rgba(P.text),'left',iw);
  // charge segments
  const gap=6,sw=(iw-gap*(th-1))/th,sy=T+42,sh=30;
  for(let i=0;i<th;i++){
   const x=ix+i*(sw+gap),fillA=clamp(disp-i);
   box(c,x,sy,sw,sh,m,m>.5?sh/2:7);c.fillStyle=rgba(P.ink,.85);c.fill();c.lineWidth=2;c.strokeStyle=rgba(holdOn?P.edge:P.dim,.8);c.stroke();
   if(fillA>0&&holdOn){
    c.save();box(c,x,sy,sw,sh,m,m>.5?sh/2:7);c.clip();
    const g=c.createLinearGradient(0,sy,0,sy+sh);
    const base=disp>=th-.01?P.good:P.warn;
    g.addColorStop(0,rgba(mixRgb(base,P.text,.35),fillA));g.addColorStop(1,rgba(base,fillA*.85));
    c.fillStyle=g;c.fillRect(x,sy,sw,sh);
    if(m<.6){c.fillStyle=rgba(P.ink,.3*(1-m));for(let k=1;k<4;k++)c.fillRect(x+k*sw/4-1,sy+sh-9,2,9)}
    else{c.fillStyle=rgba(P.text,.4*m*fillA);c.beginPath();c.ellipse(x+sw*.5,sy+sh*.3,sw*.3,sh*.14,0,0,6.2832);c.fill()}
    c.restore();
   }
  }
  for(const a of pulses){
   const k=(t-a.t0)/.7,i=Math.max(0,Math.min(th-1,a.i)),x=ix+i*(sw+gap),g=reduce?0:ease(k)*10;
   box(c,x-g,sy-g,sw+2*g,sh+2*g,m,m>.5?(sh+2*g)/2:7);c.lineWidth=3;c.strokeStyle=rgba(P.good,clamp(1-k));c.stroke();
  }
  // steps: STORE -> TAKE -> DROP
  let step=0,done=0;
  if(fromHold){step=2;done=2}else if(s.hold===null){step=0}else if(s.swapped){step=1;done=1}else{step=1;done=1}
  const waiting=!fromHold&&s.hold!==null&&s.swapped;
  if(activated){step=-1;done=3}
  const labels=['STORE','TAKE','DROP'],cy=T+78,ch=26,cg=5,cw=(iw-cg*2)/3;
  for(let i=0;i<3;i++){
   const x=ix+i*(cw+cg),cur=holdOn&&i===step&&!waiting||(waiting&&i===1),isDone=holdOn&&i<done;
   const sf=!reduce&&cur&&t-stepFlash<.5&&stepFlash>=0?1-(t-stepFlash)/.5:0;
   box(c,x,cy,cw,ch,m,8);
   c.fillStyle=cur&&!waiting?rgba(P.warn,.16):rgba(P.ink,.8);c.fill();
   c.lineWidth=2;c.strokeStyle=rgba(cur?P.warn:isDone?P.good:P.dim,cur||isDone?.95:.7);c.setLineDash(waiting&&cur?[4,3]:[]);c.stroke();c.setLineDash([]);
   if(sf>0){box(c,x-3,cy-3,cw+6,ch+6,m,9);c.lineWidth=2;c.strokeStyle=rgba(P.warn,sf);c.stroke()}
   const col=cur&&!waiting?rgba(P.warn):isDone?rgba(P.good):rgba(P.edge,cur?1:.7);
   if(isDone&&!cur){tick(c,x+11,cy+ch/2+1,13,rgba(P.good),2.6);txt(c,labels[i],x+cw/2+7,cy+ch-6,20,col,'center',cw-24)}
   else txt(c,labels[i],x+cw/2,cy+ch-6,20,col,'center',cw-8);
  }
  // caption (messages take priority)
  const holdId=fromHold?s.piece.id:s.hold,name=holdId!=null?ABILITIES[holdId]:'';
  let cap,capCol=rgba(P.text);
  if(s.spit>t){cap='ASSISTS BLOCKED';capCol=rgba(P.hot)}
  else if(msg){cap=msg.text;capCol=rgba(tone(msg.tone))}
  else if(!holdOn){cap='HOLD LOCKED';capCol=rgba(P.dim)}
  else if(fromHold){const trig=s.charge+1>=th;cap=trig?`DROP: ${name} FIRES`:`DROP: CHARGE ${s.charge+1}/${th}`;capCol=rgba(trig?P.good:P.warn)}
  else if(s.hold===null)cap='C: STORE THIS PIECE';
  else if(s.swapped)cap='PLACE, THEN C: TAKE';
  else cap=`C: TAKE ${letters[s.hold]} OUT`;
  txt(c,cap,ix,T+132,24,capCol,'left',iw);
  // what the held piece will do
  if(holdOn&&activeNow===1&&activated){
   txt(c,'SLOWER FALL',ix,T+162,24,rgba(P.good),'left',iw);
   txt(c,'More time to place',ix,T+186,22,rgba(P.text),'left',iw);
  }else if(holdOn&&holdId!=null){
   const lc=letters[holdId];
   txt(c,`${lc} = ${name}`,ix,T+162,24,rgba(P.good),'left',iw);
   txt(c,MEANING[holdId]+(TIMED[holdId]?` · ${DURATION}s`:''),ix,T+186,21,rgba(P.text,.9),'left',iw);
  }
  // stored assist token
  if(s.storedAssist>=0&&!durationVisible){
   box(c,ix,T+196,iw,26,m,9);c.fillStyle=rgba(P.good,.2);c.fill();c.lineWidth=2;c.strokeStyle=rgba(P.good,.95);c.stroke();
   txt(c,`STORED  ${ABILITIES[s.storedAssist]}`,ix+iw/2,T+215,22,rgba(P.good),'center',iw-10);
  }
  // active duration, ending, or no-target
  const nt=t<noTarget;
  c.save();c.translate(0,-19);
  if(activeNow>=0){
   const left=Math.max(0,s.activeEnd-t),dur=act&&act.timed&&act.id===activeNow?act.end-act.t0:DURATION;
   txt(c,ABILITIES[activeNow],ix,T+241,22,rgba(P.good),'left',iw-56);
   txt(c,sec(left)+'s',ix+iw,T+241,22,rgba(P.text),'right',50);
   box(c,ix,T+247,iw,10,m,5);c.fillStyle=rgba(P.ink,.9);c.fill();c.lineWidth=1.5;c.strokeStyle=rgba(P.edge,.8);c.stroke();
   c.save();box(c,ix,T+247,iw,10,m,5);c.clip();c.fillStyle=rgba(left<2?P.warn:P.good,.95);c.fillRect(ix,T+247,iw*clamp(left/dur),10);c.restore();
  }else if(act&&act.timed&&t-act.end<1.4&&t>=act.end){
   txt(c,`${ABILITIES[act.id]} ENDED`,ix,T+241,22,rgba(P.dim),'left',iw);
   box(c,ix,T+247,iw,10,m,5);c.fillStyle=rgba(P.ink,.9);c.fill();c.lineWidth=1.5;c.strokeStyle=rgba(P.dim,.7);c.stroke();
  }else if(nt){
   txt(c,'NOTHING TO AFFECT',ix,T+241,22,rgba(P.warn),'left',iw);
  }

  c.restore();
  // 5. Right panels: pressure and other threats
  const px=f.x+f.w+39,prw=194,pix=px+12,piw=prw-24;let y=T;
  if(pOn||s.guard.length||relief){
   const hh=136;
   panel(c,px,y,prw,hh,P,rem<2&&pOn?P.hot:gl?P.warn:P.edge);
   txt(c,relayMode(sp)?'RUSH PRESSURE':'GUARD PRESSURE',pix,y+30,24,rgba(P.text),'left',piw);
   let big,bigCol;
   if(rowIn){big='ROW ADDED';bigCol=P.hot}
   else if(relief){big='LIFTED';bigCol=P.good}
   else if(pOn){big=`ROW IN ${sec(rem)}`;bigCol=rem<2?P.hot:P.warn}
   else{big='NO NEW ROWS';bigCol=P.dim}
   txt(c,big,pix,y+64,30,rgba(bigCol),'left',piw);
   // horizontal progress with the 2s zone
   const by=y+76,bh=14;
   box(c,pix,by,piw,bh,m,6);c.fillStyle=rgba(P.ink,.9);c.fill();c.lineWidth=1.8;c.strokeStyle=rgba(P.edge,.85);c.stroke();
   if(pOn){
    c.save();box(c,pix,by,piw,bh,m,6);c.clip();
    const zw=piw*clamp(2/iv);c.fillStyle=rgba(P.hot,.22+.2*anticip*pulse);c.fillRect(pix+piw-zw,by,zw,bh);
    const g=c.createLinearGradient(pix,0,pix+piw,0);g.addColorStop(0,rgba(P.good,.95));g.addColorStop(.65,rgba(P.warn,.95));g.addColorStop(1,rgba(P.hot,.98));
    c.fillStyle=g;c.fillRect(pix,by,piw*prog,bh);
    c.restore();
    c.lineWidth=2;c.strokeStyle=rgba(P.hot,.95);c.beginPath();c.moveTo(pix+piw-piw*clamp(2/iv),by-3);c.lineTo(pix+piw-piw*clamp(2/iv),by+bh+3);c.stroke();
   }
   let sub,subCol=P.text;
   if(relief){sub=relief.text==='clear'?'CLEARED BY A ROW':'TIMED OUT';subCol=P.good}
   else if(gl){sub=`${gl} HELD · LIFT ${sec(s.guard[0]-t)}`;subCol=s.guard[0]-t<1.5?P.hot:P.warn}
   else if(anticip>0){sub='STACK RISES';subCol=P.hot}
   else{sub='CLEAR A LINE TO LIFT';subCol=P.edge}
   txt(c,sub,pix,y+122,22,rgba(subCol),'left',piw);
   y+=hh+8;
  }
  // other abilities and enemies: compact chips
  const chips=[];
  if(sp){
   const hot=id=>threat&&threat.id===id&&t-threat.t0<1.2;
   for(const e of sp.enemies){
    if(e===0)chips.push({t:s.boost>t?`RUSH ${sec(s.boost-t)}`:`RUSH IN ${Math.ceil(s.boostAt-t)}`,on:s.boost>t,hot:hot(0)});
    else if(e===1)chips.push({t:s.spit>t?`BLOCK ${sec(s.spit-t)}`:`SPIT IN ${Math.ceil(s.spitAt-t)}`,on:s.spit>t,hot:hot(1)});
    else if(e===3)chips.push({t:`HUNGER ${s.hunger}/${meal(s)}`,on:false,hot:hot(3)});
    else if(e===4)chips.push({t:s.vision>t?`BLIND ${sec(s.vision-t)}`:`VISION ${Math.ceil(s.visionAt-t)}`,on:s.vision>t,hot:hot(4)});
    else if(e===5)chips.push({t:`CLAIMS ${s.claims.length}/${claimMax(s)}`,on:s.claims.length>0,hot:hot(5)});
   }
  }
  if(chips.length){
   const rows=Math.ceil(chips.length/2),hh=18+rows*34;
   if(y+hh<=T+H+2){
    panel(c,px,y,prw,hh,P,chips.some(k=>k.on)?P.warn:P.edge);
    const cw2=(piw-6)/2;
    chips.forEach((k,i)=>{
     const x=pix+(i%2)*(cw2+6),cy2=y+12+Math.floor(i/2)*34,fl=k.hot?(reduce?1:.5+.5*Math.sin(t*16)):0;
     box(c,x,cy2,cw2,28,m,9);c.fillStyle=k.on?rgba(P.warn,.28+.2*fl):rgba(P.ink,.7+0*fl);c.fill();
     c.lineWidth=2;c.strokeStyle=rgba(k.on||k.hot?P.warn:P.dim,.95);c.stroke();
     txt(c,k.t,x+cw2/2,cy2+22,21,rgba(k.on?P.text:P.edge),'center',cw2-8);
    });
   }
  }
  c.restore();
 }
 return {reset,event,draw};
}
