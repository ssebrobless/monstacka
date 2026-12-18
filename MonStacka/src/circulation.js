import { ABILITIES, chargeNeed, finale, preview, reserveSlots, roomRules } from './engine.js';
import { missions, parts } from './content.js';
import { tint } from './injectors.js';
import { loadMounting, mountPlate, lamp, screw, wire, shield } from './mounting.js';
import {growthAt} from './growth.js';

// Simulation time keeps the photographic plates in sync across pauses and replays.
export async function loadCirculation(){
 await loadMounting();
 const [dial,driver,feed,tray,socket,membrane,roller,grafts]=await Promise.all(['dial','driver','feed','tray','socket','membrane','return','grafts'].map(async name=>{
  const im=new Image();
  im.src=name==='tray'?'./assets/equipment/tray.webp':name==='socket'?'./assets/socket.png':new URL(`../lab-media/${name}.webp`,import.meta.url).href;
  await im.decode();return im;
 }));
 // Print once at the size each material occupies on the console. Dithering
 // before reducing a large photograph averages the dots back into flat gray.
 function print(im,w,h,tone,strength,steps=9){
  const surface=document.createElement('canvas');surface.width=w;surface.height=h;
  const ctx=surface.getContext('2d');ctx.drawImage(im,0,0,w,h);
  const px=ctx.getImageData(0,0,w,h),p=px.data;
  const screen=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
  for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i+=4){
   if(!p[i+3])continue;
   const lum=p[i]*.29+p[i+1]*.59+p[i+2]*.12;
   const value=Math.max(0,(lum-10)*1.16);
   const dot=(screen[(x&3)+4*(y&3)]+.5)/16;
   const ink=value+strength*(Math.floor(value*steps/255+dot)*255/steps-value);
   for(let k=0;k<3;k++)p[i+k]=(p[i+k]-lum+ink)*tone[k];
  }
  ctx.putImageData(px,0,0);return surface;
 }
 const neutral=[1,1,1];
 let metal,barrel,needlePlate,printLevel,tread;
 function grade(dither){
  if(printLevel===dither)return;
  printLevel=dither;
  const amount=dither/100;
  metal=print(roller,136,99,[.85,.94,.9],amount,7);
  // Print the entire motion strip on the same dot grid. The film keeps
  // its original timing, with no readback or quantization during delivery.
  tread=print(feed,feed.width,feed.height,[.95,1.02,1.01],amount,8);
  barrel=print(driver,300,84,neutral,amount);
  needlePlate=print(dial,dial.width,dial.height,neutral,amount*.65,12);
 }
 let advance,marker,landing,needle,needleTime,outgoing,retrieval;
 const strokes=[-1,-1];
 // Short damped responses, sampled from the game clock (pause freezes them).
 let strike=-1,land=-1;
 function settle(age,frequency){
  return age<0||age>.48?0:Math.sin(age*frequency)*Math.exp(-age*9);
 }
 function jarKick(t){return settle(t-exchange.at,57)*1.7+settle(t-land,82)*.65}
 const exchange={at:-1,old:null,port:-1,into:-1,from:-1,flowAt:-1};
 function reset(){
  advance=exchange.at=exchange.flowAt=land=strike=-1;marker=landing=null;needle=needleTime=0;
  outgoing=exchange.port=-1;retrieval=false;strokes.fill(-1);
 }
 reset();
 function event(e,s){
  if(e.type==='lock'){landing=e;land=s.time}
  if(e.type==='attack'||e.type==='guarded'||e.type==='clear'||(e.type==='warning'&&e.id>=0))strike=s.time;
  if(e.type==='hold'){
   retrieval=e.retrieved;exchange.at=s.time;exchange.old=null;
  }
  if(e.type==='spawn'){
   if(retrieval)exchange.old=e.id;
   else {advance=s.time;outgoing=e.id}
   retrieval=false;
  }
  let label,color=tint[e.id];
  if(e.type==='charge'&&e.count<chargeNeed(s))label='ASSIST!';
  if(e.type==='assist'||e.type==='released')label=ABILITIES[e.id]+'!';
  if(e.type==='reserve'){
   if(e.count>=0){
    strokes[e.count]=exchange.flowAt=s.time;exchange.port=e.count;
    exchange.from=e.text==='withdrawn'||e.text==='swapped'?e.id:-1;
    exchange.into=e.text==='withdrawn'?-1:e.text==='swapped'?e.x:e.id;
   }
   if(e.text==='kept')label='DOSE KEPT';
  }
  if(e.type==='guarded'){label='GUARDED!';color=tint[6]}
  if(e.type==='preserved')label='CHARGE KEPT';
  if(e.type==='warning'&&e.text.startsWith('Reserve ')){
   label=e.text.toUpperCase();color='#ffd395';
  }
  if(label)marker={at:s.time,label,color,anchor:e.type==='guarded'?null:landing};
 }
 function text(c,t,x,y,width,color='#f5efde',size=21){
  c.fillStyle=color;c.textAlign='center';c.font=`bold ${size}px Consolas,monospace`;c.fillText(t,x,y,width);
 }
 function mount(c,img,dither){
  grade(dither);
  c.save();c.shadowColor='#000e';c.shadowBlur=10;c.shadowOffsetY=6;
  // The vented chassis rail runs under the roller as well as the belt, so the
  // discharge end is carried by the same frame as the rest of the conveyor.
  c.drawImage(img.slide,1030,206,574,46);
  c.drawImage(img.metal,1060,196,544,23);
  c.fillStyle='#03101975';c.fillRect(1060,196,544,23);
  // One continuous shelf carries the gauge and the glass. The gauge's
  // threaded stem seats behind the shelf lip rather than floating above it.
  c.drawImage(tray,162,229,403,25);
  c.drawImage(img.metal,173,93,131,147);
  c.fillStyle='#081010ad';c.fillRect(173,93,131,147);
  c.drawImage(tray,169,88,139,14);
  c.drawImage(tray,31,539,319,15);
  c.restore();
  for(const x of [173,290,536,1112,1565])c.drawImage(img.screw,x,233,13,13);
 }
 const rim=document.createElement('canvas');rim.width=576;rim.height=75;
 const r=rim.getContext('2d'),shade=r.createLinearGradient(0,0,0,75);
 shade.addColorStop(0,'#020505dc');shade.addColorStop(.2,'#0308063a');
 shade.addColorStop(.6,'#02050511');shade.addColorStop(.73,'#9eb2a735');
 shade.addColorStop(.76,'#03060960');shade.addColorStop(1,'#010203fa');
 r.fillStyle=shade;r.fillRect(0,0,576,75);
 // The belt is one continuous strip that curves round the discharge roller.
 const belt=new Path2D();
 belt.roundRect(17,150,573,67,[33,0,0,33]);
 function drive(c,frame){
  const col=(frame%5)*320,row=Math.floor(frame/5)*64;
  // Return run, glimpsed beneath the lip before it wraps back to the roller.
  c.save();c.beginPath();c.rect(44,222,546,10);c.clip();
  c.drawImage(tread,col,row+38,320,16,0,221,578,12);
  c.fillStyle='#010506c8';c.fillRect(44,222,546,10);
  c.fillStyle='#000b';c.fillRect(44,222,546,2);c.restore();
  // Rear guard rail along the whole run.
  c.drawImage(tray,40,142,550,12);
  c.save();c.clip(belt);
  c.imageSmoothingEnabled=false;
  c.drawImage(tread,col,row,320,64,0,149,578,71);
  c.drawImage(rim,0,147);
  // The surface falls away and darkens as it turns over the roller.
  const wrap=c.createLinearGradient(14,0,98,0);
  wrap.addColorStop(0,'#010404f0');wrap.addColorStop(.3,'#02080a90');
  wrap.addColorStop(.62,'#8fa89c1c');wrap.addColorStop(1,'#0000');
  c.fillStyle=wrap;c.fillRect(14,150,84,67);
  c.restore();
  c.drawImage(tray,40,206,543,15);
  // Bearing block from the roller photograph, bolted to the chassis rail.
  c.drawImage(metal,26,51,86,32,2,220,96,33);
  c.fillStyle='#02080a70';c.fillRect(8,224,84,24);
  // Rubber roller: the photographed drum body, shaded into a rounded cylinder.
  const rx=13,rw=34,mid=rx+rw/2;
  c.save();
  c.shadowColor='#000d';c.shadowBlur=8;c.shadowOffsetX=3;
  c.beginPath();c.roundRect(rx,145,rw,79,rw/2);c.fillStyle='#050a0b';c.fill();
  c.shadowBlur=c.shadowOffsetX=0;c.clip();
  for(let y=147;y<224;y+=32)c.drawImage(metal,9,16,20,32,rx,y,rw,32);
  const round=c.createLinearGradient(rx,0,rx+rw,0);
  round.addColorStop(0,'#000e');round.addColorStop(.2,'#0005');round.addColorStop(.36,'#c8e0d442');
  round.addColorStop(.62,'#0004');round.addColorStop(1,'#000e');
  c.fillStyle=round;c.fillRect(rx,145,rw,79);
  c.fillStyle=c.createPattern(metal,'repeat');c.globalAlpha=.85;
  c.fillRect(rx,145,rw,8);c.fillRect(rx,216,rw,8);c.globalAlpha=1;
  c.fillStyle='#000a';c.fillRect(rx,153,rw,2);c.fillRect(rx,214,rw,2);
  c.beginPath();c.arc(mid,149,2.5,0,Math.PI*2);c.arc(mid,220,2.5,0,Math.PI*2);c.fill();
  c.restore();
 }
 function delivery(c,s,portrait,reduce){
  const count=preview(s),normal=roomRules(s.config).preview;
  const travel=reduce||s.status!=='playing'?1:Math.min(1,(s.time-advance)/.23);
  const frame=Math.min(19,Math.floor(20*travel));
  const width=547,step=width/count,offset=(1-travel)**2;
  const first=Math.min(step/2,86),pitch=count===1?width:(width-2*first)/(count-1);
  c.save();c.translate(1026,reduce?0:1.9*settle(s.time-land,74)+settle(s.time-strike,63));
  drive(c,frame);
  c.translate(27,0);
  c.beginPath();c.rect(-24,0,width+24,207);c.clip();
  for(let i=offset&&outgoing>=0?-1:0;i<count;i++){
   // For shorter queues keep the first specimen at the discharge end.
   const cx=first+pitch*(i+offset);
   const drop=i===-1?Math.max(0,first-cx):0;
   c.save();
   if(drop){c.translate(0,drop*.36);c.globalAlpha=Math.max(0,1-drop/(first+25))}
   const w=Math.min(142,step-10),h=Math.min(113,w*1.4);
   const id=i===-1?outgoing:s.queue[i],shape=parts[id][0],height=Math.min(h,w*shape.h/shape.w);
   c.fillStyle='#000b';c.beginPath();c.ellipse(cx,195,Math.min(w,h*shape.w/shape.h)*.5,8,0,0,Math.PI*2);c.fill();
   portrait(c,id,cx,194-height/2,w,h);
   if(i>=normal){c.fillStyle='#ffcf83';c.fillRect(cx-w*.35,202,w*.7,3)}
   c.restore();
  }
  c.restore();
 }
 // Each 240px atlas tile has its own alpha relief traced over a cabinet seam.
 // Only the interior moves; even at peak pressure the footprint stays fixed.
 const seams=[[19,242,148,102],[1425,243,149,157],[308,430,133,106],[1213,472,126,113],[1424,545,139,192],
  [286,217,184,73],[1032,242,198,72],[525,280,51,176],[235,519,124,128],[1150,637,176,87],
  [146,73,102,107],[990,214,62,104],[377,732,196,54],[984,724,191,69],[1509,208,91,115,52],[15,655,231,87,78]];
 // Grow out of the two specimen rails first, then climb around the monitors.
 const order=[5,6,2,3,10,1,0,9,11,8,4,7,12,13,15,14];
 const layer=document.createElement('canvas');layer.width=layer.height=240;
 const tissueCtx=layer.getContext('2d');
 // Feather the recorded vapor into a plume with a narrow origin at the vent.
 const vapor=tissueCtx.createRadialGradient(66,68,4,66,68,66);
 vapor.addColorStop(0,'#fff');vapor.addColorStop(.56,'#ffffff85');vapor.addColorStop(1,'#fff0');
 function tissue(c,s,reduce,beat,img,life,coverage,impactScale){
  const size=coverage??growthAt(s.config.room),t=reduce?0:s.time;
  if(size<=0)return;
  const recoil=reduce?0:settle(t-strike,38);
  const response=reduce?0:beat*.18+recoil*.13+(life?life.pressure*.11-life.clear*.18:0);
  const displacement=reduce?0:shake(t)*impactScale*(1+(life?.clear??0)*Math.min(2,(life?.lines??0)*.35));
  c.save();c.shadowColor='#130505ea';c.shadowOffsetY=3;c.shadowBlur=4;
  for(let n=0;n<order.length;n++){
   const j=order[n],alpha=Math.min(1,size*order.length-n);if(alpha<=0)break;
   const [x,y,w,h,height=h]=seams[j],p=tissueCtx;
   p.clearRect(0,0,w,h);
   p.drawImage(grafts,j%5*240,Math.floor(j/5)*240,w,h,0,0,w,h);
   const k=35-Math.abs((Math.floor(t*10)+j*23)%70-35);
   p.save();p.globalCompositeOperation='source-atop';p.globalAlpha=.37+response;
   p.translate(w/2,h/2);p.scale(j%2?1:-1,1);p.rotate((j%4-2)*.48);
   const span=Math.max(w,h)*(2.05+response);
   p.drawImage(membrane,k%6*192,Math.floor(k/6)*156,192,156,-span*.5,-span*.44,span,span*.88);
   p.restore();
   // Reflect the same filmed highlights as the cable jackets, but only on
   // the raised tissue. Source-atop preserves the hand-fitted alpha edge.
   const wet=31-Math.abs((Math.floor(t*9)+j*11)%62-31);
   p.save();p.globalCompositeOperation='source-atop';p.globalAlpha=.12+response*.33;
   p.drawImage(img.specular,wet%8*96,Math.floor(wet/8)*72,96,72,0,0,w,h);
   p.restore();c.globalAlpha=alpha;
   const follow=y>=242&&y<700&&(x+w<=360||x>=1210)?displacement:0;
   c.drawImage(layer,0,0,w,h,x,y+follow,w,height);
  }
  c.restore();
  if(!reduce){
   const i=23-Math.abs(Math.floor(t*9)%46-23);
   const p=tissueCtx;
   p.clearRect(0,0,132,132);
   p.drawImage(img.steam,(i%6)*192,Math.floor(i/6)*192,192,192,0,0,132,132);
   p.save();p.globalCompositeOperation='destination-in';p.fillStyle=vapor;p.fillRect(0,0,132,132);p.restore();
   c.save();c.globalCompositeOperation='screen';
   const vent=life?.relief??0;
   c.globalAlpha=size*(.16+vent*.48);
   const rise=76+vent*52;
   c.drawImage(layer,0,0,132,132,18,468-rise*.66,94,rise);
   c.restore();
  }
 }
 function instruments(c,s,ui,reduce,controls,life){
  const mission=roomRules(s.config),final=finale(s),ports=reserveSlots(s);
  const damage=Math.min(1,s.score/mission.hp);
  const pressure=final?damage*.63+(s.surge?.16:0)+(s.incoming>=0?.21:0):Math.min(1,damage*.45+(ui.priority?.amount||0)*.4+s.guard.length*.15);
  const target=life?Math.min(1,Math.max(0,pressure*.68+life.pressure*.45-life.relief*.34)):Math.min(1,pressure);
  const elapsed=s.time-needleTime;needleTime=s.time;
  needle=reduce||elapsed<0?target:needle+(target-needle)*(1-Math.exp(-elapsed*9));
  const k=Math.round(needle*39);
  c.save();c.shadowColor='#000b';c.shadowBlur=6;c.shadowOffsetY=3;
  c.translate(253,235);
  if(!reduce)c.rotate(settle(s.time-strike,63)*.023+settle(s.time-land,76)*.006);
  c.drawImage(needlePlate,(k%8)*126,Math.floor(k/8)*192,126,192,-65,-136,95,145);
  c.restore();
  c.save();c.drawImage(tray,166,229,143,17);
  c.fillStyle='#070e10';c.fillRect(38,544,310,183);
  for(let i=0;i<2;i++){
   const y=547+i*90,id=s.reserves[i],locked=i>=ports,loaded=!locked&&id>=0;
   const ink=loaded?tint[id]:'#b2c2bd';
   const fill=loaded&&!reduce?Math.min(1,(s.time-strokes[i])/.28):+loaded;
   const ease=1-(1-fill)**2;
   const pumpKick=reduce?0:settle(s.time-strokes[i],83)*2.2+settle(s.time-strike,57+i*9)*.85;
   c.save();c.translate(pumpKick,0);
   // The pusher block and rod are cut from the photograph at the rod so the
   // plunger can draw back as the dose fills, and sit pushed in when empty.
   const push=loaded?-(1-ease)*7:-7;
   c.drawImage(barrel,0,0,208,84,40,y,208,84);
   c.drawImage(barrel,208,0,92,84,248+push,y,92,84);
   c.drawImage(socket,29,y+62,23,18);
   c.drawImage(tray,37,y+80,313,9);
   if(!loaded){c.fillStyle=locked?'#050b0da8':'#050b0d58';c.fillRect(40,y,300,80)}
   if(!locked&&!loaded){
    // Empty receptacle: dry sight glass waiting for a dose.
    c.save();c.strokeStyle='#9aaaa44a';c.lineWidth=1.2;c.beginPath();c.roundRect(113,y+47,82,26,4);c.stroke();c.restore();
   }
   // Dye sits inside the real barrel, bounded by a rubber piston that follows the fill.
   if(loaded){
    c.save();c.globalCompositeOperation='screen';c.globalAlpha=.7;
    c.beginPath();c.roundRect(114,y+48,80,24,4);c.clip();
    const glass=c.createLinearGradient(0,y+48,0,y+72);
    glass.addColorStop(0,ink+'58');glass.addColorStop(.42,ink);glass.addColorStop(1,ink+'70');
    c.fillStyle=glass;c.fillRect(114,y+48,80*ease,24);
    c.globalAlpha=.4;c.fillStyle='#fff';c.fillRect(114,y+49,80*ease,1.5);
    c.restore();
    if(fill<1){c.fillStyle='#060b0c';c.fillRect(114+80*ease-3,y+48,4,24)}
    c.save();c.strokeStyle=ink+'99';c.lineWidth=1.5;c.shadowColor=ink;c.shadowBlur=5;
    c.beginPath();c.roundRect(113,y+47,82,26,4);c.stroke();c.restore();
   }
   const key=controls?.['reserve'+(i+1)]?.replace(/^(Key|Digit|Arrow)/,'')||String(i+1);
   const head=locked?'LOCKED':id<0?'EMPTY':ABILITIES[id];
   // The pump's LCD carries the large label; the shared glass sits over it.
   c.fillStyle='#071214';c.fillRect(72,y+6,159,33);
   c.fillStyle=loaded?ink+'50':'#9aaaa41c';c.fillRect(72,y+6,30,33);
   c.fillStyle='#000a';c.fillRect(102,y+8,1.5,29);
   c.shadowColor=loaded?ink+'aa':'#0000';c.shadowBlur=loaded?5:0;
   text(c,key,87,y+32,26,loaded?ink:'#82948e',30);
   text(c,head,167,y+31,124,loaded?ink:locked?'#d3b57f':'#82948e',25);
   c.shadowBlur=0;
   // Status pod bolted above the drive head: a photographed lens in a steel
   // boss, wired into the pump case. Lit = dose loaded; dark = empty;
   // steel blank = locked.
   const grade8=(printLevel||0)/100;
   wire(c,254,y+25,240,y+31,3,'#273033',2.4);
   c.fillStyle='#04080a';c.beginPath();c.ellipse(240,y+31,2.4,3,0,0,7);c.fill();
   mountPlate(c,252,y+3,82,30,grade8,5);
   c.fillStyle='#04080a';for(let g=0;g<6;g++)c.fillRect(284+g*5,y+11,2,14);
   c.fillStyle='#ffffff30';for(let g=0;g<6;g++)c.fillRect(286+g*5,y+11,1,14);
   screw(c,325,y+9,2.4,.5+i);screw(c,325,y+27,2.4,2.2+i);
   lamp(c,274,y+18,9,grade8,{color:ink,power:loaded?ease:0,capped:locked,k:i});
   if(locked){
    // Lock-out cover screwed over the syringe, floor requirement stamped on it.
    c.save();c.shadowColor='#000d';c.shadowBlur=5;c.shadowOffsetY=3;c.fillStyle='#000';c.fillRect(108,y+45,96,30);c.restore();
    c.drawImage(shield(96,30,grade8),108,y+45);
    screw(c,196,y+51,2.3,.9);screw(c,196,y+69,2.3,2.4);
    c.fillStyle='#ffffff66';text(c,`FLOOR 0${i+2}`,164,y+67,52,'#ffffff66',17);
    text(c,`FLOOR 0${i+2}`,164,y+66,52,'#1a2225',17);
   }
   c.restore();
  }
  c.restore();
 }
 // Paint only the outside edges of the unrotated body, between skin and face.
 // Its transform already includes rotation, movement easing and impact squash.
 const contours=parts.map(([shape])=>{
  const path=new Path2D();
  for(const [x,y] of shape.cells){
   const has=(dx,dy)=>shape.cells.some(([i,j])=>i===x+dx&&j===y+dy);
   if(!has(0,-1)){path.moveTo(x,y);path.lineTo(x+1,y)}
   if(!has(1,0)){path.moveTo(x+1,y);path.lineTo(x+1,y+1)}
   if(!has(0,1)){path.moveTo(x+1,y+1);path.lineTo(x,y+1)}
   if(!has(-1,0)){path.moveTo(x,y+1);path.lineTo(x,y)}
  }
  return path;
 });
 function outline(c,u,s,ui,reduce){
  const primed=ui.dose>=0;
  if(!primed&&!s.fromHold)return;
  const color=tint[primed?ui.dose:s.piece.id];
  c.save();c.scale(u,u);c.strokeStyle=color;c.lineCap='round';c.lineWidth=(primed?5:3)/u;
  c.shadowColor=color;c.shadowBlur=primed?11:5;
  c.globalAlpha=reduce?.9:.84+.14*Math.sin(s.time*5);
  c.stroke(contours[s.piece.id]);c.restore();
 }
 function feedback(c,s,f,reduce){
  const {x,y,w,h,unit}=f;
  if(s.shield){
   c.save();text(c,'SHIELD',239,54,92,tint[6]);
   c.strokeStyle=tint[6];c.lineWidth=4;c.globalAlpha=reduce?.8:.75+.18*Math.cos(s.time*4);
   for(const edge of [x,x+w]){const dir=edge===x?1:-1;c.beginPath();c.moveTo(edge,y+h-59);c.lineTo(edge,y+h);c.lineTo(edge+dir*55,y+h);c.stroke()}
   c.restore();
  }
  if(!marker||s.status!=='playing')return;
  const age=s.time-marker.at;if(age>.82)return;
  const a=marker.anchor,cx=a?Math.min(x+w-105,Math.max(x+105,x+(a.x+1)*unit)):x+w/2;
  const cy=a?Math.max(y+108,y+(a.y-.5)*unit):y+h*.63;
  c.save();c.translate(cx,cy-(reduce?0:age*19));c.rotate(-.065);c.globalAlpha=Math.min(1,(.82-age)*4);
  c.font='39px "Seb Hand"';c.textAlign='center';c.lineJoin='round';c.lineWidth=7;c.strokeStyle='#061011';c.fillStyle=marker.color;
  c.strokeText(marker.label,0,0,208);c.fillText(marker.label,0,0,208);c.restore();
 }
 function shake(t){return settle(t-strike,68)*1.45+settle(t-land,83)*.45}
 return {reset,event,delivery,instruments,feedback,outline,mount,exchange,tissue,shake,jarKick};
}
