const rigFocus={LYS01:'Tongue / Tip',S01:'Lower jaw / Tooth row',G01:'Middle ear / Fold',M01:'Eye and teeth / Gaze',D01:'Sewn mouth / Stitches',A01:'Teeth / Bite',B01:'Eye 03 / Gaze'};
// Warp in drawing coordinates, not around each trimmed PNG. Two neighboring
// bands sample the same boundary, including when the tip reverses direction.
// Spawn emotes: one short, per-monster gesture for the falling piece, built from
// the same rig layers (tongue, jaws, lids, ears, noses, eyes). Seconds long.
const EMOTE_SECONDS=[1.1,1,.9,1,1.1,1,.92];
// Rig pixels of free canvas around the art that an emote may reach into. Only
// Lysergicada's tongue, Sorrisol's jaws and Aggraso's bite leave their silhouette.
const EMOTE_PAD=[0,120,0,120,0,0,120];
const TAU=Math.PI*2,ease=x=>x*x*(3-2*x);
const sm=x=>ease(Math.max(0,Math.min(1,x)));
// A free emote (frame.reach, set by the caller for the falling piece or a
// requested portrait) may leave the silhouette; a settled gesture never does.
const TONGUE_REACH=.62;
// Liquid layers are flowing streams, not rigid art: anchored where they leave
// the body, swaying more towards the free end, narrowing and carrying beads.
// u runs 0 at the anchor to 1 at the tip. wl/bwl are wavelengths in rig pixels.
const STREAMS={
 // Both tear paths share a PNG. Narrowing an entire row would pull them together.
 tear:{axis:'v',amp:1,wl:190,hz:.35,lon:1,bulge:0,bwl:120,bhz:.8,min:1,t0:.3},
 saliva:{axis:'v',amp:4,wl:110,hz:.9,lon:4,bulge:.3,bwl:60,bhz:1.4,min:.4,t0:.15,org:114},
 left:{axis:'h',fromEnd:true,amp:1.4,wl:90,hz:.6,lon:1,bulge:.16,bwl:60,bhz:1.1,min:.65,t0:.2},
 right:{axis:'h',amp:1.4,wl:90,hz:.6,lon:1,bulge:.16,bwl:60,bhz:1.1,min:.65,t0:.2}
};
function streamKind(part,feature){
 if(part==='Saliva')return STREAMS.tear;
 if(feature==='Free saliva')return STREAMS.saliva;
 if(part==='Left thread')return STREAMS.left;
 if(part==='Right thread')return STREAMS.right;
 return null;
}
// Free canvas an emote frame needs beyond the rig silhouette [left,top,right,bottom].
function reachBox(id,E){
 if(!E?.reach)return [0,0,0,0];
 if(id===1)return [0,0,0,Math.max(0,201*TONGUE_REACH*Math.min(1,Math.max(0,E.ext))-8)];
 if(id===3)return [14*E.open,0,0,Math.max(0,112*E.open-28)];
 if(id===6)return [Math.max(0,10*E.chomp),0,0,0];
 return [0,0,0,0];
}
// Two bites: open wide, hold, snap shut past closed, rebound.
function chompWave(t){
 if(t>=.9)return 0;
 const c=t%.45;
 return c<.2?ease(c/.2):c<.25?1:c<.3?1-2*(c-.25)/.05:-1+(c-.3)/.15;
}
function emoteFrame(id,age,brace=0,landed=false,power=1){
 const dur=EMOTE_SECONDS[id];
 if(age<0||(landed&&age>=.46))return null;
 const u=age/dur;
 const env=landed||u>=1?0:u<.14?ease(u/.14):1-((u-.14)/.86)**1.6;
 // A landing is its own gesture, including after a hard drop that skipped
 // anticipation. Neither a rotation nor a pause starts a new gesture.
 const hit=landed?power*Math.sin(Math.PI*ease(age/.46))**.65:0;
 const tense=brace+hit;
 const look=landed?0:Math.sin(TAU*age*.64)*.5;
 const e={age,env,eye:0,eyeY:0,dart:0,open:0,chomp:0,lash:0,flap:0,blink:0,sniff:0,strain:0,mouth:0,thread:0,flare:0,wob:0,ext:0};
 switch(id){
  case 0: // The row of eyes searches in sequence, then squeezes together.
   e.eye=.24*env+.13*brace;e.eyeY=-.34*hit;e.dart=env+.22*look;
   e.mouth=env+.7*tense;e.wob=env+hit;break;
  case 1: // Reach, draw back from the stack, flick on impact.
   e.lash=env+.24*Math.max(0,look)+.84*brace-.58*hit;
   e.eye=.21*env;e.eyeY=-.25*hit;e.dart=.7*env;e.mouth=env+.4*hit;
   e.ext=env*(1-.4*Math.min(1,brace));break;
  case 2:
   e.blink=Math.max(1.35*env*Math.max(0,Math.sin(age*TAU/.45))**.7,brace*.65,hit*1.48);
   e.dart=env+.34*look;e.thread=env+.8*hit;break;
  case 3: // Grin at the stack, then clamp down and rebound.
   e.open=Math.max(.56*brace,.27*hit,env*sm(age/.21)*(1-sm((age-.38)/.14))+.46*env*sm((age-.53)/.11)*(1-sm((age-.69)/.12)));
   e.eye=.2*env;e.eyeY=-.26*hit;e.dart=.6*env;break;
  case 4:
   e.flap=env+.35*Math.max(0,look)+.55*brace+.95*hit;
   e.eye=.16*env;e.eyeY=-.25*hit;e.dart=.5*env;break;
  case 5:
   e.sniff=env+.4*Math.max(0,look)+.72*brace;e.eye=.14*env;
   e.eyeY=-.32*env-.36*tense;e.dart=.5*env;e.strain=env+.9*tense;break;
  default:
   e.chomp=landed?-.88*hit:chompWave(age)+brace*.66*(1-env);
   e.flare=Math.max(0,e.chomp)*.8+.65*hit;e.eye=.16*env;e.eyeY=-.31*hit;e.dart=.5*env;
 }
 e.brace=brace;e.hit=hit;e.landed=landed;
 return e;
}
// Ambient reaction of a settled monster, from the same gestures as the spawn
// emote: brace is the pre-impact tension, hit>=0 a flinch (age in seconds,
// scaled by hp quarters), and the rest are quantized levels so frames can be
// cached and shared. Adds a small gaze offset and species-specific unease.
function awareFrame(id,age,a){
 const dur=EMOTE_SECONDS[id],distress=a.distress/3,relax=a.relax/3,brace=a.brace/4;
 const base=brace+.3*distress;
 let e=a.hit>=0?emoteFrame(id,a.hit/30,base,true,a.hp/4):null;
 e??=emoteFrame(id,age+dur,base);
 e.gx=a.gx/2;e.gy=a.gy/2;
 e.eye+=.09*distress-.04*relax;
 e.eyeY+=.08*relax;
 e.dart=Math.max(e.dart,.6*distress);
 e.blink=Math.max(e.blink,.9*distress*Math.max(0,Math.sin(age*TAU*.7))**8);
 switch(id){
  case 0:e.mouth+=.35*distress;break;
  case 1:e.lash+=.18*distress;break;
  case 2:e.thread+=.6*distress;break;
  case 3:e.open+=.2*relax+.08*distress;break;
  case 4:e.flap+=.25*distress;break;
  case 5:e.sniff+=.5*relax;e.strain+=.5*distress;break;
  default:if(a.hit<0)e.chomp+=.18*relax-.12*distress;
 }
 return e;
}
// Draw an anchored stream one source row (or column) at a time.
function streamLayer(c,p,image,sec,boost,g,bend,wave){
 const S=p.stream,vert=S.axis==='v',n=vert?image.height:image.width,cross=vert?image.width:image.height;
 const org=S.org??0,base=vert?p.y:p.x;
 // A bead accelerates down the painted path and fades before the next one.
 const phase=(sec*S.bhz+p.delay)%1,head=phase*(.48+.52*phase);
 const width=Math.min(.2,19/n),light=Math.sin(Math.PI*phase)*.83;
 const root=(base-org)/201;
 let prev=0;
 for(let i=0;i<=n;i++){
  const f=i/n,u=S.fromEnd?1-f:f;
  const lat=S.amp*boost*u**1.2*Math.sin(TAU*(u*n/S.wl-S.hz*sec));
  const lon=S.lon*Math.sin(Math.PI*f)*Math.sin(TAU*(u*n/(S.wl*.8)-S.hz*1.3*sec));
  // Carry the saliva's root with the tongue, but let its tip hang under gravity.
  const a=Math.min(1,root+i/201);
  const anchor=S.org===undefined?0:15*bend*Math.sin(Math.PI*a)+a*a*(32*bend+wave*12);
  const pos=Math.round(S.org===undefined?base+i+lon:org+(base+i-org)*(1+g)+lon-201*.19*bend*a*a);
  if(i&&pos>prev){
   const s=(1-(1-S.min)*sm((u-S.t0)/(1-S.t0)))*(1+S.bulge*Math.min(1,u*5)*Math.sin(TAU*(u*n/S.bwl-S.bhz*sec)));
   const cen=p.cen[i-1],off=cen*(1-s)+lat+anchor;
   const x=vert?p.x+off:prev,y=vert?prev:p.y+off,w=vert?cross*s:pos-prev,h=vert?pos-prev:cross*s;
   const sx=vert?0:i-1,sy=vert?i-1:0,sw=vert?cross:1,sh=vert?1:cross;
   c.drawImage(image,sx,sy,sw,sh,x,y,w,h);
   const delta=(u-head)/width;
   if(Math.abs(delta)<1){
    c.save();c.globalCompositeOperation='screen';c.globalAlpha*=light*(1-delta*delta)**2;
    c.drawImage(image,sx,sy,sw,sh,x,y,w,h);c.restore();
   }
  }
  prev=pos;
 }
}
function jointLayer(c,p,image,phase,time,manual,E=null){
 const [part,feature]=p.keys;
 const R=E?.reach?1:0;
 if(p.stream&&manual===null){
  const boost=E?1+1.4*Math.max(E.wob,E.thread,.7*E.lash):1;
  const bend=Math.min(1.68,phase()+(E?E.lash*(.625+.275*Math.sin(E.age*TAU*3)):0));
  const wave=Math.sin(time*TAU)+(E?(E.flap*1.6+E.lash*1.35)*Math.sin(E.age*TAU*3.5):0);
  streamLayer(c,p,image,time*2.6,boost,R&&p.stream.org!==undefined?TONGUE_REACH*E.ext:0,bend,wave);
  return;
 }
 const swing=(d,hz)=>E?Math.sin((E.age-d)*hz*TAU):0;
 const k=phase(),wave=manual===null?Math.sin(time*2*Math.PI):0;
 const x=p.x,y=p.y,w=image.width,h=image.height;
 function pivot(cx,cy,dx,dy,sx=1,sy=1){
  c.drawImage(image,cx+(x-cx)*sx+dx,cy+(y-cy)*sy+dy,w*sx,h*sy);
 }
 if(p.stream)c.drawImage(image,p.x,p.y);
 else if(part==='Tongue'||part==='Tongue drip'||part.endsWith('ear')){
  const ear=part.endsWith('ear'),wet=feature==='Wet streak'&&manual===null,g=R&&!ear?TONGUE_REACH*E.ext:0;
  const start=ear?p.start:114,length=ear?p.length:201;
  // Sweep from root to tip; a free emote lengthens the tongue from its root.
  let prevY;
  // Contiguous tongue slices share a wave, including the painted reflection.
  const delay=ear?p.delay:0;
  const pulse=E?.5+.5*Math.sin((E.age-delay)*TAU*3):0,flapAmt=E?(ear?E.flap:E.lash):0;
  for(let i=0;i<=h;i++){
   const a=Math.max(0,(y+i-start)/length),u=a;
   const bend=ear?Math.min(1.54,phase(p.delay)+flapAmt*(.45+.55*pulse)):Math.min(1.68,k+flapAmt*(.35+.65*pulse));
   const wv=wave+(E?(E.flap*1.6+E.lash*1.35)*Math.sin((E.age-delay)*TAU*3.5):0);
   const dx=ear?((part==='Upper ear'?9:-15)*bend+3*wv)*u*u:
     15*bend*Math.sin(Math.PI*u)*u+u*u*(32*bend+wv*12);
   const rel=y+i-start,flow=wet?2.5*Math.sin(Math.PI*Math.min(1,a))*Math.sin(TAU*(a*3-time*2.6*1.1)):0;
   const dstY=Math.round(start+(rel>0?rel*(1+g):rel)-length*(ear?.26:.19)*bend*u*u+flow);
   if(i&&dstY>prevY)c.drawImage(image,0,i-1,w,1,x+dx,prevY,w,dstY-prevY);
   prevY=dstY;
  }
 }else if(E&&p.eye&&(feature==='Socket'||feature==='Backing'||feature==='Gaze')&&part!=='Eye and teeth'){
  // All parts of one eye use the socket's clock and pivot. Only the pupil
  // may translate within that shared transform.
  const pulse=.5+.5*Math.sin((E.age-p.eyeDelay)*TAU*2.5);
  const sx=1+E.eye*pulse,sy=sx*(1+E.eyeY);
  const gaze=feature==='Gaze';
  const dx=gaze?p.dir*phase(p.delay)*Math.min(5,w*.14)+E.dart*swing(p.eyeDelay,2)*Math.min(7,w*.22)+(E.gx||0)*Math.min(6,w*.2):0;
  const dy=gaze?wave*Math.min(2,h*.06)+E.brace*Math.min(4,h*.14)+(E.gy||0)*Math.min(4,h*.14):0;
  pivot(p.eye[0],p.eye[1],dx,dy,sx,sy);
 }else if(feature==='Gaze'){
  const dart=E?E.dart*swing(0,1.65):0;
  pivot(0,0,p.dir*phase(p.delay)*Math.min(5,w*.14)+dart*7+(E?.gx||0)*Math.min(6,w*.2),wave*Math.min(2,h*.06)+(E?.brace??0)*5+(E?.gy||0)*Math.min(4,h*.14));
 }else if(part==='Eye and teeth'&&feature==='Reflections'){
  const kk=E?Math.min(1.7,k+E.blink):k;
  pivot(184,172,0,4*kk,1,1-.12*kk);
 }else if(part==='Eye and teeth'){
  const upper=feature.startsWith('Upper'),lower=feature.startsWith('Lower'),kk=E?Math.min(1.7,k+E.blink):k;
  pivot(184,172,0,upper?13*kk:lower?-13*kk:0,1,1-(upper||lower?.12:.04)*kk);
 }else if(part==='Sewn mouth'){
  const kk=E?Math.min(1.5,k+E.strain):k;
  pivot(253,86,E?E.strain*3*swing(0,5):0,-2*kk,1+.08*kk,1-.26*kk);
 }else if(part==='Teeth'){
  const ch=E?E.chomp:0;
  pivot(104,125,0,8*ch,1,1-.18*k+.22*ch);
 }else if(part.toLowerCase().includes('nose')){
  const sn=E?E.sniff*(.5+.5*swing(p.delay,3.5))+E.flare:0;
  pivot(p.anchorX,p.start,0,-3*phase(p.delay)-7*sn,1+.05*k+.14*sn,1+.06*sn);
 }else if(part.startsWith('Mouth')&&E&&E.mouth){
  const m=E.mouth*(.5+.5*swing(0,3));
  pivot(x+w/2,y+h/2,0,0,1+.05*m,1+.1*m);
 }else c.drawImage(image,x,y);
}
function prepareJoints(parts,images){
 const ears=new Map(),sockets=new Map();
 parts.forEach((p,i)=>{
  p.keys=p.name.split(' / ');const name=p.keys[0];
  p.stream=streamKind(name,p.keys[1]);
  if(p.stream){
   // Centre of the painted liquid in each row/column, so tapering narrows
   // the real art around its own line.
   const {width,height}=images[i],vert=p.stream.axis==='v',tmp=document.createElement('canvas');
   tmp.width=width;tmp.height=height;
   const ctx=tmp.getContext('2d',{willReadFrequently:true});ctx.drawImage(images[i],0,0);
   const px=ctx.getImageData(0,0,width,height).data,n=vert?height:width,cross=vert?width:height;
   p.cen=new Float32Array(n).fill(cross/2);
   for(let a=0;a<n;a++){
    let sum=0,count=0;
    for(let b=0;b<cross;b++)if(px[((vert?a*width+b:b*width+a))*4+3]>96){sum+=b+.5;count++}
    if(count)p.cen[a]=sum/count;
   }
  }
  p.delay=(i*.13)%.49;p.dir=i%2?1:-1;
  if(p.keys[1]==='Socket')sockets.set(name,[p.x+images[i].width/2,p.y+images[i].height/2,sockets.size*.057]);
  if(name.endsWith('ear')||name.toLowerCase().includes('nose')){
   if(!ears.has(name))ears.set(name,{start:p.y,end:p.y,delay:p.delay,anchorX:p.x+images[i].width/2});
   const ear=ears.get(name);ear.end=Math.max(ear.end,p.y+images[i].height);
  }
 });
 parts.forEach((p,i)=>{
  p.eye=sockets.get(p.keys[0])||null;
  p.eyeDelay=p.eye?.[2]??0;
  const ear=ears.get(p.keys[0]);if(ear){p.start=ear.start;p.length=ear.end-ear.start;p.delay=ear.delay;p.anchorX=ear.anchorX}
  const margin=p.keys[0].startsWith('Tongue')?45:ear?30:15;
  p.bounds=[p.x-margin,p.y-margin,images[i].width+margin*2,images[i].height+margin*2];
 });
}

export { jointLayer, prepareJoints, emoteFrame, awareFrame, reachBox, EMOTE_PAD };
