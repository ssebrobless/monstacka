const rigFocus={LYS01:'Tongue / Tip',S01:'Lower jaw / Tooth row',G01:'Middle ear / Fold',M01:'Eye and teeth / Gaze',D01:'Sewn mouth / Stitches',A01:'Teeth / Bite',B01:'Eye 03 / Gaze'};
// Warp in drawing coordinates, not around each trimmed PNG. Two neighboring
// bands sample the same boundary, including when the tip reverses direction.
// Spawn emotes: one short, per-monster gesture for the falling piece, built from
// the same rig layers (tongue, jaws, lids, ears, noses, eyes). Seconds long.
const EMOTE_SECONDS=[1.1,1,.9,1,1.1,1,.92];
const TAU=Math.PI*2,ease=x=>x*x*(3-2*x);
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
 const e={age,env,eye:0,eyeY:0,dart:0,open:0,chomp:0,lash:0,flap:0,blink:0,sniff:0,strain:0,mouth:0,thread:0,flare:0,wob:0};
 switch(id){
  case 0: // The row of eyes searches in sequence, then squeezes together.
   e.eye=.24*env+.13*brace;e.eyeY=-.34*hit;e.dart=env+.22*look;
   e.mouth=env+.7*tense;e.wob=env+hit;break;
  case 1: // Reach, draw back from the stack, flick on impact.
   e.lash=env+.24*Math.max(0,look)+.84*brace-.58*hit;
   e.eye=.21*env;e.eyeY=-.25*hit;e.dart=.7*env;e.mouth=env+.4*hit;break;
  case 2:
   e.blink=Math.max(1.35*env*Math.max(0,Math.sin(age*TAU/.45))**.7,brace*.65,hit*1.48);
   e.dart=env+.34*look;e.thread=env+.8*hit;break;
  case 3: // Grin at the stack, then clamp down and rebound.
   e.open=Math.max(env,.57*brace,.32*hit)+.1*Math.max(0,look);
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
const biteLine=[[0,36],[8,36],[9,46],[34,20],[41,9],[41,36],[46,39],[59,15],[70,41],[74,41],[84,15],[96,38],[100,37],[107,15],[118,34],[122,33],[123,7],[139,20],[143,20]];
function jointLayer(c,p,image,phase,time,manual,E=null){
 const [part,feature]=p.keys;
 const swing=(d,hz)=>E?Math.sin((E.age-d)*hz*TAU):0;
 const k=phase(),wave=manual===null?Math.sin(time*2*Math.PI):0;
 const x=p.x,y=p.y,w=image.width,h=image.height;
 function pivot(cx,cy,dx,dy,sx=1,sy=1){
  c.drawImage(image,cx+(x-cx)*sx+dx,cy+(y-cy)*sy+dy,w*sx,h*sy);
 }
 if(part==='Tongue'||part==='Tongue drip'||part.endsWith('ear')){
  const ear=part.endsWith('ear'),free=feature==='Free saliva';
  const start=ear?p.start:114,length=ear?p.length:201;
  // Sweep from root to tip. The free liquid follows the attachment, not the curl.
  let prevY;
  // Contiguous tongue slices share a wave, including the painted reflection.
  const delay=ear?p.delay:0;
  const pulse=E?.5+.5*Math.sin((E.age-delay)*TAU*3):0,flapAmt=E?(ear?E.flap:E.lash):0;
  for(let i=0;i<=h;i++){
   const a=Math.max(0,(y+i-start)/length),u=free?Math.min((y-start)/length,a):a;
   const bend=ear?Math.min(1.54,phase(p.delay)+flapAmt*(.45+.55*pulse)):Math.min(1.68,k+flapAmt*(.35+.65*pulse));
   const wv=wave+(E?(E.flap*1.6+E.lash*1.35)*Math.sin((E.age-delay)*TAU*3.5):0);
   const dx=ear?((part==='Upper ear'?9:-15)*bend+3*wv)*u*u:
     15*bend*Math.sin(Math.PI*u)*u+u*u*(32*bend+wv*12)+
     (free?(a-u)*(wv*13+4*bend):0);
   const dstY=Math.round(y+i-length*(ear?.26:.19)*bend*u*u+(free?(a-u)*8*wv:0));
   if(i&&dstY>prevY)c.drawImage(image,0,i-1,w,1,x+dx,prevY,w,dstY-prevY);
   prevY=dstY;
  }
 }else if(part.endsWith('jaw')){
  // The middle opens furthest; the corners remain pinned.
  if(E?.open&&p.cavity){
   // Extend the painted mouth behind the moving lip, following the actual
   // profile instead of leaving a strip of red skin inside an open jaw.
   c.save();c.fillStyle='#2c080c';
   for(let i=0;i<w;i++){
    const edge=p.cavity[i];if(edge<0)continue;
    const amount=Math.sin(Math.PI*(x+i-32)/430)**2;
    const gap=Math.ceil(amount*((part==='Upper jaw'?-44:56)*E.open));
    c.fillRect(x+i,y+edge,1,gap);
   }
   c.restore();
  }
  for(let i=0;i<w;i++){
   const u=(x+i-32)/430,open=Math.sin(Math.PI*u)**2;
   const upper=part==='Upper jaw',dy=Math.round(open*((upper?-7:13)*k+(E?E.open*(upper?-44:56):0)));
   c.drawImage(image,i,0,1,h,x+i,y+dy,1,h);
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
  if(ch>0&&feature==='Bite'){
   // Follow the interlocking tips of the original Bite layer. The exposed
   // space is the gum underpainting, not a stretched row of teeth.
   for(const upper of [true,false]){
    c.save();c.translate(x,y+(upper?-6:18)*ch);
    c.beginPath();c.moveTo(0,upper?-1:h+1);
    for(const [dx,dy] of biteLine)c.lineTo(dx,dy);
    c.lineTo(w,upper?-1:h+1);c.closePath();c.clip();
    c.drawImage(image,0,0);c.restore();
   }
  }else pivot(104,125,0,8*ch,1,1-.18*k+(ch>0?.55:.22)*ch);
 }else if(part.toLowerCase().includes('nose')){
  const sn=E?E.sniff*(.5+.5*swing(p.delay,3.5))+E.flare:0;
  pivot(p.anchorX,p.start,0,-3*phase(p.delay)-7*sn,1+.05*k+.14*sn,1+.06*sn);
 }else if(part.startsWith('Mouth')&&E&&E.mouth){
  const m=E.mouth*(.5+.5*swing(0,3));
  pivot(x+w/2,y+h/2,0,0,1+.05*m,1+.1*m);
 }else if(part.endsWith('thread')&&E&&E.thread){
  c.save();c.translate(x+w/2,y);c.rotate(p.dir*.12*E.thread*swing(0,3.5));c.drawImage(image,-w/2,0);c.restore();
 }else if(part==='Saliva')pivot(x,y,3*wave+(E?E.wob*9*swing(p.delay,4):0),0,1,1-.015*k);
 else c.drawImage(image,x,y);
}
function prepareJoints(parts,images){
 const ears=new Map(),sockets=new Map();
 parts.forEach((p,i)=>{
  p.keys=p.name.split(' / ');const name=p.keys[0];
  p.delay=(i*.13)%.49;p.dir=i%2?1:-1;
  if(name.endsWith('jaw')&&p.keys[1]==='Lip and gum'){
   const {width,height}=images[i],tmp=document.createElement('canvas');
   tmp.width=width;tmp.height=height;
   const ctx=tmp.getContext('2d');ctx.drawImage(images[i],0,0);
   const pixels=ctx.getImageData(0,0,width,height).data;
   p.cavity=new Int16Array(width).fill(-1);
   const upper=name==='Upper jaw';
   for(let x=0;x<width;x++){
    for(let j=0;j<height;j++){
     const row=upper?height-1-j:j;
     if(pixels[(row*width+x)*4+3]>128){p.cavity[x]=row;break}
    }
   }
  }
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

export { jointLayer, prepareJoints, emoteFrame, awareFrame };
