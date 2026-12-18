// Image credits and adaptations: public/credits.html.
import {circ} from './engine.js';
import {growthAt} from './growth.js';
import {bite} from './aggraso.js';
import {grin} from './sorrisol.js';
import {loadMounting,mountPlate,lamp,screw,wire,plate} from './mounting.js';
export const tint=['#74eaff','#d795ff','#ffe658','#ff7052','#ffae58','#ff92c6','#b4f875'];
const mint='#a6f6df',cream='#ffdfae';
const clamp=n=>Math.max(0,Math.min(1,n));
const img={},textures=new Map();
export async function loadInjectors(){
 const files=['strip.webp','clear.png','mycelium.png','samples.png','recess.webp','tray.webp','sight.webp','neck.webp','clamp.webp','foot.webp','manifold.webp','rotor.webp','convection.webp','loom.png','rack.webp','/socket.png'];
 await Promise.all([loadMounting(),...[...files,'sheaths.webp','braid.webp','/rigs/S01-base-1.png','/rigs/S01-base-2.png','/rigs/S01-base-3.png','/rigs/S01-base-4.png'].map(async path=>{
  const name=path.replace('/',''),im=new Image();
  im.src=path.startsWith('/rigs/')?'./'+name:(path.startsWith('/')?'./assets/':'./assets/equipment/')+name;
  await im.decode();img[name.split('.')[0]]=im;
 })]);
 img.jaws=[1,2,3,4].map(i=>img['rigs/S01-base-'+i]);
}
// Print each moving piece in its own coordinates once per grade, never read
// back the live frame. Liquid, text and light lenses keep their full range.
const originals=new Map(),strips=new Map();
const dots=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
let printedAt=-1;
function printCabinet(amount){
 if(printedAt===amount)return;
 printedAt=amount;
 for(const name of ['recess','tray','sight','neck','clamp','foot','manifold','rotor','loom','braid']){
  if(!originals.has(name))originals.set(name,img[name]);
  const source=originals.get(name),layer=document.createElement('canvas');
  layer.width=source.width;layer.height=source.height;
  const ctx=layer.getContext('2d');
  ctx.drawImage(source,0,0);
  const pixels=ctx.getImageData(0,0,source.width,source.height),p=pixels.data;
  const scale=name==='sight'?2:4;
  for(let y=0,k=0;y<source.height;y++)for(let x=0;x<source.width;x++,k+=4){
   if(!p[k+3])continue;
   const l=(p[k]*.26+p[k+1]*.62+p[k+2]*.12)/255;
   const v=l*(.69+.26*l);
   const d=(dots[((y/scale&3)<<2)+(x/scale&3)]+.5)/16;
   const delta=255*((v-l)+amount*.01*(Math.floor(v*8+d)/8-v));
   for(let j=k;j<k+3;j++)p[j]+=delta;
  }
  ctx.putImageData(pixels,0,0);img[name]=layer;
 }
}
function strip(color){
 if(!strips.has(color)){
  const layer=document.createElement('canvas');layer.width=540;layer.height=30;
  const ctx=layer.getContext('2d');ctx.drawImage(img.strip,0,0,540,30);
  ctx.globalCompositeOperation='multiply';ctx.fillStyle=color;ctx.fillRect(0,0,540,30);
  strips.set(color,layer);
 }
 return strips.get(color);
}
// Charge bank: one steel plate bolted to the cabinet carries a lamp per dose.
// The lenses are single diodes cropped from the photographed strip. Charged =
// lit lens; empty = dark glass; next dose = pulsing ring; locked = steel blank
// screwed over every lens; contaminated = red. Leads run into a loom below.
function charge(c,x,y,ui,t,reduce,ink){
 const goal=ui.goal||3,spit=ui.charge==='SPIT',locked=!ui.holdEnabled&&!spit;
 const pot=locked||spit?0:clamp(ui.amount)*goal,step=44,r=12,wave=reduce?.7:.62+.38*Math.sin(t*6);
 const amount=Math.max(0,printedAt)/100,w=(goal-1)*step+48,h=42,left=Math.round(x-w/2),top=y-21;
 // Loom under the plate, entering it through a gland at either end.
 const loom=top+h+5;
 c.save();
 c.fillStyle='#0009';c.beginPath();c.roundRect(left+8,loom-1,w-16,7,3);c.fill();
 c.fillStyle='#0b1113';c.beginPath();c.roundRect(left+8,loom-2.5,w-16,5.5,2.7);c.fill();
 c.fillStyle='#ffffff26';c.fillRect(left+11,loom-1.7,w-22,1);
 c.fillStyle='#000a';for(let k=left+13;k<left+w-13;k+=4)c.fillRect(k,loom-2.3,1,5);
 for(const gx of [left+5,left+w-12]){
  c.fillStyle='#000a';c.fillRect(gx+.5,loom-3,8,8);
  c.drawImage(plate(8,8,amount,1.5,'#9aa7a3'),gx,loom-4);
 }
 c.restore();
 for(let i=0;i<goal;i++){
  const cx=Math.round(x+(i-(goal-1)/2)*step);
  const lead=i%2?'#a5523f':'#3d5f7a';
  wire(c,cx-3,top+h-1,cx-3,loom-1,2,lead,1.6);
 }
 mountPlate(c,left,top,w,h,amount,6);
 screw(c,left+6,top+6,2.5,.4);screw(c,left+w-6,top+6,2.5,2.1);
 screw(c,left+6,top+h-6,2.5,1.2);screw(c,left+w-6,top+h-6,2.5,2.8);
 for(let i=0;i<goal;i++){
  const cx=x+(i-(goal-1)/2)*step,fill=clamp(pot-i);
  const next=!locked&&!spit&&ui.ready&&!ui.firing&&i===goal-1&&fill<1;
  const color=spit?'#ff7052':ui.denied&&!fill?'#ff996d':ink;
  const power=spit?wave*.9:fill;
  const ring=locked?0:next?wave:ui.denied&&!fill?.8:0;
  lamp(c,Math.round(cx),y,r,amount,{color,power,capped:locked,ring,k:i});
 }
}
// Light behind each rack handle. The photograph's own metal is turned into a
// mask once, so the glow only shows in the opening and never over the grip.
const gripMask=new Map();
let gripLayer;
const gripIn=[[22,150,27,142],[507,150,27,142]],rackScale=[332/540,254/420];
function grip(side){
 if(gripMask.has(side))return gripMask.get(side);
 const [ix,iy,iw,ih]=gripIn[side],w=Math.round(iw*rackScale[0]),h=Math.round(ih*rackScale[1]);
 const layer=document.createElement('canvas');layer.width=w;layer.height=h;
 const g=layer.getContext('2d');g.drawImage(img.rack,ix,iy,iw,ih,0,0,w,h);
 const pixels=g.getImageData(0,0,w,h),p=pixels.data;
 for(let k=0;k<p.length;k+=4){
  const l=p[k]*.26+p[k+1]*.62+p[k+2]*.12;
  p[k]=p[k+1]=p[k+2]=0;p[k+3]=255*clamp((132-l)/32);
 }
 g.putImageData(pixels,0,0);
 const result={layer,w,h,x:ix*rackScale[0]-166,y:252+iy*rackScale[1]};gripMask.set(side,result);return result;
}
// Seat each photographed strip inside its bezel. Let the glass catch the
// reflection, rather than painting a halo over the labels or the playfield.
function bezel(c,x,y,w,color,level){
 c.save();c.fillStyle='#05090b';c.fillRect(x-2,y-2,w+4,13);
 c.globalAlpha=.65;c.drawImage(img.strip,0,0,1080,60,x,y,w,9);
 c.globalCompositeOperation='screen';c.globalAlpha=.41+.52*level;
 c.drawImage(strip(color),x,y,w,9);
 c.globalAlpha=.09+.16*level;c.drawImage(strip(color),x,y-5,w,18);
 c.restore();
}
function handles(c,center,color,beat){
 gripLayer??=document.createElement('canvas');
 for(const side of [0,1]){
  const m=grip(side);
  if(gripLayer.width!==m.w||gripLayer.height!==m.h){gripLayer.width=m.w;gripLayer.height=m.h}
  const g=gripLayer.getContext('2d');
  g.globalCompositeOperation='source-over';g.clearRect(0,0,m.w,m.h);
  g.save();g.translate(m.w/2,m.h/2);g.rotate(Math.PI/2);
  g.globalAlpha=.4;g.drawImage(img.strip,0,0,1080,60,-m.h/2+2,-4,m.h-4,8);
  g.globalAlpha=.25+.75*beat;g.globalCompositeOperation='lighter';
  g.drawImage(strip(color),-m.h/2+2,-4,m.h-4,8);g.restore();
  g.globalCompositeOperation='lighter';g.globalAlpha=.1+.28*beat;
  g.fillStyle=color;g.fillRect(0,0,m.w,m.h);
  g.globalAlpha=1;g.globalCompositeOperation='destination-in';g.drawImage(m.layer,0,0);
  c.save();c.globalCompositeOperation='screen';c.drawImage(gripLayer,Math.round(center+m.x),Math.round(m.y));c.restore();
 }
}
// Top edge of the board housing, above the field: the beat flashes out from
// the center of the same LED photograph.
function crown(c,x,y,w,color,beat){
 c.save();c.beginPath();c.rect(x+3,y-18,w-6,16);c.clip();
 c.fillStyle='#03080a';c.fillRect(x,y-20,w,20);
 c.globalAlpha=.34;c.drawImage(img.strip,x+3,y-17,w-6,14);
 c.globalCompositeOperation='lighter';
 const n=16,step=(w-6)/n;
 for(let i=0;i<n;i++){
  const u=Math.abs((i+.5)/n*2-1),power=clamp(.3+beat*1.25-u*beat*.8);
  c.globalAlpha=power*.9;c.drawImage(strip(color),540*i/n,0,540/n,30,x+3+i*step,y-17,step+.5,14);
 }
 c.restore();
}
// Bottom-up doses on the left, top-down danger on the right. Dark spaces
// between banks distinguish the dose count without relying on color.
function rail(c,x,y,height,side,ui,reduce){
 const hold=side<0,slot=ui.priority;
 const color=hold?ui.activeColor??ui.ink:ui.threatInk;
 const lit=strip(color),banks=hold?ui.goal:3,span=height/banks;
 const value=hold?ui.holdEnabled?ui.amount:0:slot?.amount??0;
 const hot=hold?ui.active||ui.firing:slot?.urgent||slot?.live;
 // Echo the same light in the vent between the CRT and gauge chassis.
 c.save();
 const vent=hold?43:1251;
 c.globalAlpha=.35;c.drawImage(img.strip,vent,510,306,10);
 if(value||hot){
  c.globalAlpha=hot?.97:.78;
  const fraction=hot?1:value;
  const left=hold?1-fraction:0;
  c.drawImage(lit,540*left,0,540*fraction,30,vent+306*left,510,306*fraction,10);
 }
 c.restore();
 c.save();c.translate(x,y);c.rotate(side*Math.PI/2);
 for(let i=0;i<banks;i++){
  const offset=span*i+3,w=span-6;
  c.globalAlpha=.33;c.drawImage(img.strip,offset,-7,w,14);
  const fill=hot?1:clamp(value*banks-i);
  if(fill>0){
   c.globalAlpha=hot?.74:.86;
   c.drawImage(lit,0,0,540*fill,30,offset,-7,w*fill,14);
  }
  if(!reduce)for(const wave of ui.waves){
   if(wave.reverse===hold)continue;
   const center=wave.phase*height;
   const start=Math.max(offset,center-72),end=Math.min(offset+w,center+72);
   if(end<=start)continue;
   c.globalAlpha=1;c.globalCompositeOperation='lighter';
   c.drawImage(strip(wave.color),(start-offset)*540/w,0,(end-start)*540/w,30,start,-7,end-start,14);
   c.globalCompositeOperation='source-over';
  }
 }
 c.restore();
}
function emission(c,x,y,w,h,color,power){
 if(!textures.has(color)){
  const im=img.mycelium,layer=document.createElement('canvas');layer.width=im.width;layer.height=im.height;
  const g=layer.getContext('2d');
  g.filter='blur(8px)';g.drawImage(im,0,0);g.filter='none';
  g.globalCompositeOperation='multiply';g.fillStyle=color;g.fillRect(0,0,im.width,im.height);
  // Feather the photographed highlights into the glass instead of lighting the scenery.
  g.translate(im.width/2,im.height/2);g.scale(im.width/2,im.height/2);
  const falloff=g.createRadialGradient(0,0,.12,0,0,1);
  falloff.addColorStop(0,'white');falloff.addColorStop(1,'transparent');
  g.globalCompositeOperation='destination-in';g.fillStyle=falloff;g.fillRect(-1,-1,2,2);
  textures.set(color,layer);
 }
 c.save();c.globalCompositeOperation='screen';c.globalAlpha=clamp(power);c.drawImage(textures.get(color),x,y,w,h);c.restore();
}
function pool(c,x,y,w,color,level){
 if(level<=0)return;
 c.save();c.translate(x,y);c.scale(1,.12);
 const g=c.createRadialGradient(0,0,0,0,0,w*.6);g.addColorStop(0,color+'aa');g.addColorStop(1,color+'00');
 c.globalCompositeOperation='screen';c.globalAlpha=.55*clamp(level);c.fillStyle=g;c.fillRect(-w*.6,-w*.6,w*1.2,w*1.2);c.restore();
}
function text(c,str,x,y,width,size,color=cream){
 c.fillStyle=color;c.font=`bold ${size}px Consolas,monospace`;c.textAlign='center';c.textBaseline='middle';
 c.strokeStyle='#050a0b';c.lineWidth=4;c.strokeText(str,x,y,width);c.fillText(str,x,y,width);
}
// Opaque extents of every sample sprite (x0,x1,y0,y1 in its 144px cell).
const bounds=[[25,118,2,141],[8,133,2,141],[2,141,6,137],[2,141,33,110],[30,112,23,120],[14,128,49,94],[2,141,41,102]];
// Size by the visible silhouette so flat and tall samples both clear the glass.
export function specimen(id,w,h,fill){
 const [x0,x1,y0,y1]=bounds[id%7],bw=(x1-x0+1)/144,bh=(y1-y0+1)/144;
 const d=Math.min(w*.72/bw,(h-29)*.8/bh,h*.8);
 const down=(y1+1)/144*d-d/2,up=d/2-y0/144*d;
 const rest=h-14-down,travel=rest-up-15;
 // A shallow dose wets the underside first. Even wide or tall specimens
 // keep headroom for the collar, bob and rotation at full charge.
 const lift=clamp((fill-.09)/.91);
 return {d,down,up,lift,center:rest-lift*travel};
}
// Animate just the extracted feature. All slices remain under the dye, lip and glass.
const smileParts=[{x:32,y:54},{x:35,y:70},{x:33,y:83},{x:38,y:84}];
function wakeSample(c,id,d,t,awake){
 const phase=(t+id*.47)%3.8;
 const pulse=awake&&phase<1?Math.sin(phase*Math.PI)**2:0;
 if(id===3){
  const open=pulse*.66,scale=d/(438+135*open);
  c.save();c.shadowBlur=0;c.scale(scale,scale);c.translate(-247,-173-53*open);
  grin(c,open,smileParts,img.jaws);c.restore();return;
 }
 if(!pulse){c.drawImage(img.samples,id*144,0,144,144,-d/2,-d/2,d,d);return}
 const draw=(y,h,dx,dy,dw,dh)=>c.drawImage(img.samples,id*144,y,144,h,dx,dy,dw,dh);
 const u=d/144;
 c.save();c.scale(u,u);
 if(id===6){
  // Leave headroom under the stopper and keep the back molar planted.
  c.shadowBlur=0;c.translate(-70,-31-10*pulse);c.scale(140/145,62/64);
  bite(c,img.samples,null,.68*pulse);
 }else if(id===1){
  for(let y=0;y<144;y+=4){
   const v=y/144;
   draw(y,4,-72+12*v*v*pulse, y-72-18*v*v*pulse,144,4.3);
  }
 }else{
  const sy=1-pulse*[.32,0,.54,0,.09,.47][id];
  c.rotate(id===4?.27*pulse:id===0?-.09*pulse:0);
  draw(0,144,-72,-72*sy,144,144*sy);
 }
 c.restore();
}
// The collar and foot overlap the glass edges, not the specimen.
function bath(c,x,y,w,h,id,amount,t,lit,goal,stroke,contents){
 const color=tint[id]??mint,v=clamp(amount),level=h*(1-v),left=-w/2;
 // Pin both contact points to the glass. A pressure stroke raises the centre
 // of the meniscus; neither reflections nor the dye can escape the curve.
 const liquid=v>0?new Path2D():null;
 if(liquid){
  const ripple=Math.min(level,h-level,1.4+stroke*2)*Math.sin(t*3.8+x*.017);
  liquid.moveTo(left,level-2);
  liquid.bezierCurveTo(left+w*.22,level+4+ripple,w*.28,level+4-ripple,-left,level-2);
  liquid.lineTo(-left,h+5);liquid.lineTo(left,h+5);liquid.closePath();
 }
 c.save();c.translate(x,y);
 if(v>0&&id!=null){
  // Light spills from the liquid body itself and falls off past the glass.
  const cy=level+(h-level)*.55,r=w*.62+(h-level)*.2,g=c.createRadialGradient(0,cy,0,0,cy,r);
  g.addColorStop(0,color+'88');g.addColorStop(.55,color+'26');g.addColorStop(1,color+'00');
  c.save();c.globalCompositeOperation='screen';c.globalAlpha=(lit?.62:.42)*(.2+.8*v)*(1+stroke*.2);
  c.fillStyle=g;c.fillRect(left-16,-22,w+32,h+44);c.restore();
 }
 c.save();c.beginPath();c.roundRect(left,-3,w,h+5,[w*.09,w*.09,w*.18,w*.18]);c.clip();
 c.fillStyle='#061015';c.fillRect(left,-3,w,h+5);
 if(v>0){
  const dye=c.createLinearGradient(left,0,-left,0);
  for(const [stop,alpha] of [[0,'33'],[.18,'76'],[.51,'a8'],[.8,'68'],[1,'28']])dye.addColorStop(stop,color+alpha);
  c.save();c.clip(liquid);
  c.fillStyle=dye;c.fillRect(left,level-3,w,h-level+3);
  c.restore();
 }
 if(contents)contents(c);
 else if(id!=null){
  // The sample sits behind the dye and glass: tinted where submerged,
  // dimmed above the surface, and only ever lifted away from the floor.
  const {d,center,lift}=specimen(id,w,h,v);
  const sway=Math.sin(t*(lit?3.2:1.4)+id*1.7);
  const cy=center-lift*(sway*1.4+stroke*1.2),cx=Math.sin(t*.9+id)*3*lift;
  c.save();c.translate(cx,cy);c.rotate(Math.sin(t*1.2+id)*.05*lift);
  c.shadowColor='#03060a';c.shadowBlur=5;c.globalAlpha=.92;
  wakeSample(c,id,d,t,t>0&&(lit||v>=.99));c.restore();
 }
 // Hold uses a whole animated rig; the other vats use a single feature.
 // Both must sit behind the same moving water, even during a swap.
 if(id!=null&&level>0){
  c.save();c.fillStyle='#061015';c.globalAlpha=contents?.24:.5;
  if(liquid){
   const dry=new Path2D(liquid);dry.rect(left,-3,w,h+8);c.fill(dry,'evenodd');
  }else c.fillRect(left,-3,w,h+3);
  c.restore();
 }
 if(liquid){
  c.save();c.clip(liquid);
  if(id!=null){
   const front=c.createLinearGradient(left,0,-left,0);
   for(const [stop,alpha] of [[0,'30'],[.18,'52'],[.5,'66'],[.82,'44'],[1,'1c']])front.addColorStop(stop,color+alpha);
   c.globalAlpha=contents?.62:1;c.fillStyle=front;c.fillRect(left,level-3,w,h-level+8);
  }
  const frame=47-Math.abs(Math.floor(t*12)%94-47);
  c.globalCompositeOperation='screen';c.globalAlpha=(lit?.31:.17)+stroke*.19;
  c.drawImage(img.convection,(frame%8)*144,Math.floor(frame/8)*100,144,100,left,level-16,w,h-level+21);
  if(lit)emission(c,left,level-h*.17,w,h*.55,color,.56+.12*Math.sin(t*4));
  c.restore();
  c.save();c.beginPath();c.rect(left+1,level-3,w-2,7);c.clip();
  c.strokeStyle=color+'ce';c.lineWidth=1.6;c.stroke(liquid);
  c.translate(0,-1);c.strokeStyle='#e5ffff7a';c.lineWidth=.8;c.stroke(liquid);c.restore();
 }
 c.save();c.globalCompositeOperation='screen';c.globalAlpha*=.7;
 c.drawImage(img.sight,left,-6,w,h+10);
 c.restore();
 if(goal){c.fillStyle=cream;for(let i=1;i<goal;i++)c.fillRect(left,h*i/goal,w*.15,3)}
 c.restore();
 // The fitting buries the supply end; the curved skirt casts onto the glass.
 c.save();c.translate(0,-19);c.rotate(Math.PI/2);c.drawImage(img.socket,-9,-7,17,14);c.restore();
 c.shadowColor='#000b';c.shadowBlur=4;c.shadowOffsetY=3;
 c.drawImage(img.clamp,left-3,-25,w+6,33);
 c.drawImage(img.foot,left-3,h-10,w+6,19);
 c.restore();
}
// Precompute cross sections of a slack hose from the sample manifold to the lip.
// Segments stay fixed to both sockets; only the fluid travels along the route.
const harness=new Map();
function route(startX,startY,endX,endY,bow){
 const key=`${startX}:${endX}:${startY}:${endY}:${bow}`;
 if(harness.has(key))return harness.get(key);
 const sign=Math.sign(endX-startX),path=new Path2D(),strips=[];
 let x=startX,y=startY;path.moveTo(x,y);
 for(let k=1;k<=28;k++){
  const a=k/28,b=1-a;
  const px=startX+sign*bow*3*b*b*a+(endX-startX)*a*a*(3-2*a)-sign*14*3*b*a*a;
  const py=startY+22*3*b*b*a+(endY-startY)*a*a*(3-2*a)+32*3*b*a*a;
  const dx=px-x,dy=py-y;
  strips.push({x,y,angle:Math.atan2(dy,dx),length:Math.hypot(dx,dy)});
  path.lineTo(px,py);x=px;y=py;
 }
 // Use arc length: short segments at a socket must not slow the bolus down.
 let distance=0;
 for(const strip of strips){strip.offset=distance;distance+=strip.length}
 for(const strip of strips){strip.offset/=distance;strip.span=strip.length/distance}
 const result={path,strips};harness.set(key,result);return result;
}
// Tubing stays on its own side of `edge`: the socket (drawn last) buries the
// end, so no sleeve or dye ever reaches the board rail.
function hose(c,sx,sy,ex,ey,bow,color,level,travel,inlet=false,edge=null,sleeve=-1){
 const {path,strips}=route(sx,sy,ex,ey,bow);
 c.save();c.lineJoin='round';
 if(edge!=null){c.beginPath();if(ex>sx)c.rect(-60,-60,edge+60,1400);else c.rect(edge,-60,2200,1400);c.clip()}
 c.save();c.translate(2,4);c.lineWidth=12;c.strokeStyle='#000';c.globalAlpha=.3;c.stroke(path);c.restore();
 c.lineWidth=9;c.strokeStyle='#060a0d';c.stroke(path);
 if(sleeve>=0){
  c.globalAlpha=1;
  for(const seg of strips){
   c.save();c.translate(seg.x,seg.y);c.rotate(seg.angle);
   c.drawImage(img.sheaths,seg.offset*640,sleeve*32,seg.span*640,32,-.5,-5.5,seg.length+1,11);
   c.restore();
  }
 }
 c.lineWidth=5;c.strokeStyle=color;c.globalAlpha=level;c.stroke(path);
 for(const strip of strips){
  c.save();c.translate(strip.x,strip.y);c.rotate(strip.angle);
  const delta=Math.abs(strip.offset-travel)/.15;
  if(travel>=0&&travel<1&&delta<1){c.globalAlpha=.95*(1-delta*delta)**2;c.fillStyle=color;c.fillRect(-.5,-2.5,strip.length+1,5)}
  c.globalAlpha=sleeve>=0?.2:.64;c.drawImage(img.clear,strip.offset*640,0,strip.span*640,88,-.4,-4,strip.length+.8,8);c.restore();
 }
 c.globalAlpha=.2;c.lineWidth=5;c.strokeStyle='#000';c.setLineDash([1.2,3.8]);c.stroke(path);c.setLineDash([]);
 if(!inlet){
  c.restore();c.save();
  c.globalAlpha=1;c.translate(ex,ey);if(ex<sx)c.scale(-1,1);
  c.drawImage(img.socket,-10,-9,20,18);
 }
 c.restore();
}
function power(c,side,living){
 c.save();c.translate(800,0);c.scale(side,1);
 // Braided sleeve exits the fascia. The entire fan of connectors tucks
 // behind the cabinet's lower return, not over a free-standing jack.
 c.translate(300,767);
 c.save();c.rotate(-1.16);c.drawImage(living?img.braid:img.loom,-14,0,153,110);c.restore();
 // Align the collar with the existing bolt in the sloping fascia.
 c.rotate(Math.PI/2);c.drawImage(img.socket,-22,-12,29,24);
 c.restore();
}
// Two clear return tubes follow the outside of the rack to the inlet ferrules.
// A Hold exchange flushes both lines, but only a reserve event fills a syringe.
const returns=[];
function returnLine(index){
 const y=618+90*index,left=22-index*13;
 const path=new Path2D(),strips=[],clips=[];
 let x=374,py=201,total=0;
 path.moveTo(x,py);
 function push(nx,ny){
  const len=Math.hypot(nx-x,ny-py);
  strips.push({x,y:py,angle:Math.atan2(ny-py,nx-x),len,start:total});
  path.lineTo(nx,ny);total+=len;x=nx;py=ny;
 }
 function bend(cx,cy,ex,ey,n){
  const sx=x,sy=py;
  for(let j=1;j<=n;j++){const t=j/n,u=1-t;push(u*u*sx+2*u*t*cx+t*t*ex,u*u*sy+2*u*t*cy+t*t*ey)}
 }
 const clip=()=>clips.push({x,y:py,angle:strips[strips.length-1].angle});
 // The run over the top clears the gauge (x180-301, y93-254) and droops
 // deepest toward the left, each line with its own slack.
 const top=50+10*index,sag=16-5*index,x0=306,x1=140,y0=top+6,y1=top+14;
 bend(340,203,333,150,8);
 bend(331,top-4,x0,y0,8);clip();
 for(let k=1;k<=18;k++){
  const u=k/18;
  push(x0+(x1-x0)*u,y0+(y1-y0)*u+sag*Math.sin(Math.PI*Math.pow(u,1.45)));
 }
 clip();
 bend(left+3,100+12*index,left,241,14);
 bend(left-2,300,left+2,360,8);clip();
 bend(left,420,left,y-23,16);
 bend(left,y,40,y,7);
 for(const seg of strips){seg.start/=total;seg.span=seg.len/total}
 return {path,strips,clips};
}
// Deterministic sub-pixel tremor for a machine under alert; the glass moves
// as a whole, so its liquid can never leave it. Reduced motion skips it.
function rattle(c,t,k,power){
 const a=power*1.1;
 c.translate(a*Math.sin(t*79+k*2.3)*Math.sin(t*13+k),a*.6*Math.sin(t*97+k*1.7));
}
export function drawHoldJar(c,s,opts,biology){
 printCabinet(opts.dither);
 const e=opts.circuit.exchange,t=opts.reduce?0:s.time;
 const still=opts.reduce||s.status!=='playing'||s.time===0;
 const swap=still?1:clamp((t-e.at)/.46),dose=still?1:clamp((t-e.flowAt)/.38);
 const kick=still?0:opts.circuit.jarKick(t);
 for(let i=0;i<2;i++){
  const {path,strips,clips}=returns[i]??=returnLine(i);
  const living=growthAt(s.config.room)>=(i? .58:.28);
  const pump=i===e.port&&dose<1;
  const outward=pump?e.into>=0:i===0;
  const hue=tint[pump?(outward?e.into:e.from):outward?e.old:s.hold]??mint;
  const progress=pump?dose:swap;
  const travel=outward?progress:1-progress;
  const pivot=618+90*i;
  const shear=kick/(pivot-201);
  c.save();c.transform(1,0,-shear,1,shear*pivot,0);
  c.lineJoin='round';
  c.save();c.translate(3,5);c.lineWidth=13;c.strokeStyle='#000';c.globalAlpha=.3;c.stroke(path);c.restore();
  c.lineWidth=11;c.strokeStyle='#05080a';c.stroke(path);
  c.lineWidth=6;c.strokeStyle=hue+'41';c.stroke(path);
  for(const seg of strips){
   c.save();c.translate(seg.x,seg.y);c.rotate(seg.angle);
   if(living){
    const radius=5.8+.7*Math.cos(t*3-seg.start*8);
    c.globalAlpha=.8;c.drawImage(img.sheaths,seg.start*640,i*32,seg.span*640,32,-.5,-radius,seg.len+1,radius*2);
   }
   if(progress>0&&progress<1&&Math.abs(seg.start-travel)<.1){
    c.fillStyle=hue;c.fillRect(-.4,-3,seg.len+1,6);
   }
   c.globalAlpha=living?.17:.72;c.drawImage(img.clear,seg.start*640,0,seg.span*640,88,-.4,-4,seg.len+1,8);
   c.restore();
  }
  // Corrugation ribs and a soft top highlight, then saddle clips where the line rests on the cabinet.
  c.globalAlpha=.2;c.lineWidth=6;c.strokeStyle='#000';c.setLineDash([1.2,4]);c.stroke(path);c.setLineDash([]);
  c.globalAlpha=.1;c.lineWidth=1.2;c.strokeStyle='#fff';c.translate(-1.5,-1.5);c.stroke(path);
  c.restore();
  for(const k of clips){
   c.save();c.translate(k.x,k.y);c.rotate(k.angle);c.shadowColor='#0009';c.shadowBlur=3;c.shadowOffsetY=2;
   c.drawImage(img.foot,-4,-9,8,18);c.restore();
  }
  c.drawImage(img.socket,29,609+90*i,23,18);
 }
 const outgoing=e.old!=null&&swap<.44;
 const id=outgoing?e.old:s.hold;
 const amount=outgoing?1-swap/.44:clamp((swap-(e.old==null?0:.44))/(e.old==null?1:.56));
 const visible=amount*amount*(3-2*amount);
 c.save();c.translate(444,234);c.rotate(kick*.008);c.translate(-444,-234);
 bath(c,444,98,169,130,id,id==null?.14:.88,t,swap<1,0,0,ctx=>{
  if(id==null){
   text(ctx,'EMPTY',0,73,113,21,'#acbdb7');return;
  }
  // Drain the original silhouette in narrow horizontal slices into the outlet.
  if(visible<1){
   if(!portraitBuffer){
    portraitBuffer=document.createElement('canvas');
    portraitBuffer.width=150;portraitBuffer.height=108;
   }
   const b=portraitBuffer.getContext('2d');
   b.clearRect(0,0,150,108);biology.portrait(b,id,75,54,147,103,t,opts);
   for(let y=0;y<108;y+=3){
    const v=y/108,stretch=visible+(1-visible)*v*v*.17;
    const x=(1-visible)*(-69+Math.sin(v*13+t*18)*5);
    ctx.drawImage(portraitBuffer,0,y,150,3,x-75*stretch,110-(108-y)*visible,150*stretch,3*visible+.5);
   }
  }else{
   const age=(t-e.at-.46)%4.3;
   biology.portrait(ctx,id,0,60+Math.sin(t*2)*2,143,98,t,opts,still||age<0||age>1.1?null:age);
  }
 });
 c.drawImage(img.socket,359,193,25,19);
 c.restore();
}
let portraitBuffer;
function cabinet(c,x){
 c.save();c.shadowColor='#000b';c.shadowBlur=11;c.shadowOffsetY=6;c.drawImage(img.recess,x-111,264,222,457);c.restore();
}
function shelf(c,x,y){c.drawImage(img.tray,x-103,y,206,12)}
function supply(c,x,color,turn,fill=0){
 // A horizontal sight glass feeds the photographed four-line roller head.
 const v=clamp(fill);
 c.save();c.translate(x,302);
 c.fillStyle='#091114';c.beginPath();c.roundRect(-99,-27,198,55,7);c.fill();
 if(v>0){
  // Light stays in the housing, centered on the liquid column.
  c.save();c.beginPath();c.roundRect(-99,-27,198,55,7);c.clip();
  const mid=-47-44+88*v/2,g=c.createRadialGradient(mid,0,0,mid,0,24+88*v*.6);
  g.addColorStop(0,color+'80');g.addColorStop(1,color+'00');
  c.globalCompositeOperation='screen';c.globalAlpha=.25+.55*v;c.fillStyle=g;c.fillRect(-99,-27,198,55);c.restore();
 }
 c.translate(-47,0);c.rotate(-Math.PI/2);
 c.fillStyle=color+'22';c.beginPath();c.roundRect(-18,-44,36,88,12);c.fill();
 if(v>0){
  c.save();c.beginPath();c.roundRect(-18,-44,36,88,12);c.clip();
  c.fillStyle=color+'7c';c.fillRect(-18,-44,36,88*v);c.restore();
 }
 c.globalCompositeOperation='screen';c.drawImage(img.sight,-18,-44,36,88);
 c.globalCompositeOperation='source-over';c.drawImage(img.neck,-20,32,40,30);
 c.drawImage(img.foot,-21,-51,42,16);c.restore();
 c.drawImage(img.manifold,x+8,275,91,55);
 c.save();c.translate(x+69.35,306.77);
 c.beginPath();c.arc(0,0,14,0,Math.PI*2);c.clip();c.rotate(turn);
 c.globalAlpha=.63;c.drawImage(img.rotor,-14.31,-14.31,28.62,28.62);c.restore();
}
function intake(c,source,x,y,color,phase,level,sleeve){
 // The lower pair feeds through the gap between the upper vessels.
 const lower=y>500;
 const port=lower?source+(x<source?-5:6):source+24;
 hose(c,port,313,x,y-19,lower?-15:x===source?-69:21,color,level,phase,true,null,sleeve);
}
export function drawInjectors(c,s,f,ui,reduce,dither=98){
 printCabinet(dither);
 const {x,y,w,h}=f,base=y+h,right=x+w,t=reduce?0:s.time;
 const {slots,owner,assist,heldName,instruction,focus,denied,rhythm}=ui;
 const splash=rhythm?.splash??0,bass=rhythm?.bass??0;
 const pulse=reduce ? .65 : .54-.38*Math.cos(t*5.5),signal=ui.urgent?pulse:.12;
 const ink=tint[assist]??mint,flow=ui.activeColor??ink;
 const organic=circ(s)?growthAt(s.config.room):0;
 c.save();power(c,-1,organic>=.875);power(c,1,organic>=.94);cabinet(c,462);cabinet(c,1138);
 const pot=assist==null?0:ui.amount;
 const strength=ui.firing ? .92 : ui.active ? .65 : pot*.46;
 hose(c,518,511,x-8,base-92,66,flow,strength,reduce?-1:ui.travel,false,x-18,organic>=.7?1:-1);
 intake(c,462,462,387,ink,reduce?-1:ui.intake,ui.intake>=0?.9:.14,organic>=.15?2:-1);
 const locked=!ui.holdEnabled&&ui.charge!=='SPIT',spit=ui.charge==='SPIT',grey='#8fa0a2';
 const beat=reduce||!rhythm?.heart&&!rhythm?.bass?.15:clamp(Math.max(rhythm.heart??0,(rhythm.bass??0)*.9));
 crown(c,x,y,w,ui.urgent?tint[owner]??ink:flow,reduce?.3:rhythm?.rowPulse??beat);
 handles(c,196,ink,reduce?.4:beat);
 handles(c,1404,tint[owner]??ui.threatInk??mint,reduce?.4:beat);
 if(circ(s)){
  const threat=ui.threatInk??mint;
  bezel(c,113,271,184,ink,ui.ready?1:beat*.65);
  bezel(c,1321,271,184,threat,ui.urgent?signal:beat*.65);
  bezel(c,1323,704,158,threat,ui.urgent?signal:beat*.45);
 }
 supply(c,462,ink,(rhythm?.turn??0)+(reduce||ui.intake<0?0:ui.intake*Math.PI*2),pot);
 text(c,heldName,462,346,178,22,locked||spit?grey:heldName==='EMPTY'?'#9bb8bb':ink);
 c.save();
 if(!reduce&&(ui.denied||spit))rattle(c,t,9,.55+.45*pulse);
 bath(c,462,387,140,137,assist,pot,t,ui.ready||ui.firing,ui.goal,splash*.55+(rhythm?.friendly?bass*.45:0));c.restore();
 shelf(c,462,533);pool(c,462,536,150,ink,pot);
 text(c,focus,462,566,165,24,spit?'#ff7052':locked?'#d9a26a':focus==='NO ASSIST'?'#9bb8bb':ink);
 charge(c,462,609,ui,t,reduce,ink);
 const ready=instruction.endsWith(' · ARM')||instruction==='DROP TO FIRE',stop=locked||instruction==='STOPPED';
 text(c,instruction,462,652,165,22,spit?'#ff7052':denied||instruction==='LAND FIRST'?'#ff996d':stop?grey:ready?'#b4f875':instruction==='DROP +1'?ink:cream);
 if(ui.active)text(c,ui.timer,462,686,165,21,ui.activeColor);
 // Keep inactive ports in the same physical positions without lit labels.
 for(let i=0;i<4;i++){
  const slot=slots[i],col=i%2,row=i>>1,xx=1090+col*98,yy=382+row*185;
  const color=slot?tint[slot.id]:'#687778';
  const power=!slot ? .02 : slot.live ? .89 : slot.urgent ? pulse : slot.amount*.48;
  intake(c,1138,xx,yy,color,!reduce&&slot?.amount>0?(t*.8+i*.23)%1:-1,slot?.amount>0?.46:.05,organic>=.2+i*.13?i%3:-1);
  hose(c,xx,yy+86,right+9,yy+30+col*56,62+col*34,color,power,reduce?-1:slot?.travel??-1,false,right+19,organic>=.4+i*.14?(i+1)%3:-1);
 }
 for(let i=0;i<4;i++){
  const slot=slots[i],xx=1090+i%2*98,yy=382+(i>>1)*185;
  const color=slot?tint[slot.id]:'#687778';
  if(slot)text(c,slot.label,xx,yy-36,89,20,color);
  c.save();
  if(!reduce&&slot?.urgent)rattle(c,t,i,.55+.45*pulse);
  if(!slot){
   c.fillStyle='#060d11';c.beginPath();c.roundRect(xx-42,yy,84,91,10);c.fill();
   c.globalAlpha=.67;
  }
  const fill=slot?Math.max(slot.amount,1-clamp(slot.travel)):0;
  const stroke=splash*.45+(slot&&(rhythm?.hostile&(1<<slot.id))?bass*.55:0);
  bath(c,xx,yy,84,91,slot?.id,fill,t,slot?.urgent||slot?.live,0,stroke);c.restore();
  if(slot)text(c,slot.id===owner?'› '+slot.status:slot.status,xx,yy+124,88,20,slot.id===owner?'#fffce0':color);
  if(i%2){
   shelf(c,1138,yy+100);
   for(const k of [i-1,i])if(slots[k])pool(c,1090+k%2*98,yy+103,84,tint[slots[k].id],Math.max(slots[k].amount,1-clamp(slots[k].travel)));
  }
 }
 const focusColor=tint[owner]??cream;
 supply(c,1138,focusColor,reduce||owner<0?0:rhythm?.turn??t*2.2,slots.find(slot=>slot?.id===owner)?.amount??0);
 rail(c,x-11,base-14,h-28,-1,ui,reduce);
 rail(c,right+11,y+14,h-28,1,ui,reduce);
 if(ui.warning)text(c,ui.warning,1134,735,188,21,focusColor);
 // The CRT phosphor is the warning light. Nothing floats above the case.
 if(ui.urgent){
  c.save();c.beginPath();c.roundRect(1413-96,288,192,169,9);c.clip();
  c.fillStyle=focusColor;c.globalAlpha=signal*.08;c.fillRect(1317,288,192,169);
  emission(c,1284,276,238,193,focusColor,signal*.51);c.restore();
  // Response glass (1283,566,238x138): light only escapes around its edge,
  // the diagram inside stays unlit.
  c.save();c.beginPath();c.rect(1243,526,318,218);c.roundRect(1283,566,238,138,34);c.clip('evenodd');
  const halo=c.createRadialGradient(1402,635,70,1402,635,150);
  halo.addColorStop(0,focusColor+'cc');halo.addColorStop(1,focusColor+'00');
  c.globalCompositeOperation='screen';c.globalAlpha=signal*.75;c.fillStyle=halo;c.fillRect(1243,526,318,218);c.restore();
 }
 c.restore();
}
