import { ABILITIES, chargeNeed, finale, preview, reserveSlots, roomRules } from './engine.js';
import { missions, parts } from './content.js';
import { tint } from './injectors.js';

// Simulation time keeps the photographic plates in sync across pauses and replays.
export async function loadCirculation(){
 const [dial,driver,feed,tray,socket,membrane,roller]=await Promise.all(['dial','driver','feed','tray','socket','membrane','return'].map(async name=>{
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
 let metal,barrel,needlePlate,hide,printLevel;
 function grade(dither){
  if(printLevel===dither)return;
  printLevel=dither;
  const amount=dither/100;
  metal=print(roller,136,99,[.85,.94,.9],amount);
  barrel=print(driver,300,84,neutral,amount);
  needlePlate=print(dial,dial.width,dial.height,neutral,amount*.65,12);
  hide=[[1.06,.94,.84],[.94,.79,1.08],[1.05,1.04,.79]].map(tone=>print(membrane,768,624,tone,amount*.85,10));
 }
 let advance,marker,landing,needle,needleTime,outgoing,retrieval,clear;
 const strokes=[-1,-1];
 // Short damped responses, sampled from the game clock (pause freezes them).
 let strike=-1,land=-1;
 function settle(age,frequency){
  return age<0||age>.48?0:Math.sin(age*frequency)*Math.exp(-age*9);
 }
 function jarKick(t){return settle(t-exchange.at,57)*1.7+settle(t-land,82)*.65}
 const exchange={at:-1,old:null,port:-1,into:-1,from:-1,flowAt:-1};
 function reset(){
  advance=exchange.at=exchange.flowAt=land=strike=-1;marker=landing=clear=null;needle=needleTime=0;
  outgoing=exchange.port=-1;retrieval=false;strokes.fill(-1);
 }
 reset();
 function event(e,s){
  if(e.type==='lock'){landing=e;land=s.time}
  if(e.type==='clear')clear={rows:e.rows,at:s.time};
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
  c.drawImage(img.slide,1069,206,535,46);
  c.drawImage(img.metal,1100,196,504,23);
  c.fillStyle='#03101975';c.fillRect(1100,196,504,23);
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
 // Side plate, bearings and belt return are one rectified machine photograph.
 const belt=new Path2D();
 belt.moveTo(17,150);belt.lineTo(590,150);belt.lineTo(590,217);
 belt.lineTo(98,217);belt.lineTo(46,196);belt.closePath();
 function drive(c,frame){
  c.save();c.clip(belt);
  c.drawImage(feed,(frame%5)*320,Math.floor(frame/5)*64,320,64,0,149,578,71);
  c.drawImage(rim,0,147);c.restore();
  c.drawImage(metal,0,144);
  c.drawImage(tray,109,206,474,15);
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
 function tissue(c,s,reduce,beat,steam){
  const floor=+missions[s.config.room].id[0];
  if(floor<3)return;
  const size=(floor-2)/3,t=reduce?0:s.time;
  c.save();
  // Occlude the LED bezels, but leave the inset glass and LCDs unobstructed.
  c.beginPath();
  c.rect(26,212,538,498);c.rect(1027,212,548,516);
  c.roundRect(109,288,192,169,9);c.roundRect(1317,288,192,169,9);
  c.roundRect(1283,566,238,138,34);
  c.clip('evenodd');
  function colony(x,y,width,angle,phase,mirror=1){
   const frame=35-Math.abs((Math.floor(t*10)+phase)%70-35);
   const recoil=reduce?0:settle(t-strike-(.025*phase%0.09),38);
   c.save();c.translate(x,y);c.scale(mirror,1+.05*recoil);c.rotate(angle);
   const w=width*(.42+size*.58)*(1+(reduce?0:beat*.04));
   const sx=(frame%6)*128,sy=Math.floor(frame/6)*104,skin=hide[phase%3];
   c.shadowColor='#120205ee';c.shadowBlur=7;c.shadowOffsetY=5;
   c.drawImage(skin,sx,sy,128,104,-w/2,-w*.4,w,w*.81);
   c.shadowBlur=c.shadowOffsetY=0;
   c.globalCompositeOperation='screen';c.globalAlpha=.24;
   c.drawImage(skin,sx,sy,128,104,-w/2,-w*.4,w,w*.81);
   c.restore();
  }
  // Grow along the rack's outside return, never across glass or the controls.
  colony(83,274,123,.65,0);
  colony(47,321,108,-.98,28);
  colony(1517,268,134,.54,18,-1);
  colony(1552,315,106,-.83,44,-1);
  colony(329,518,93,-.71,37);
  if(floor>=4){
   colony(1269,529,105,-.81,25,-1);
   colony(524,249,91,-.36,32);
   colony(1482,256,85,.08,12);
   colony(339,549,78,-.86,59,-1);
  }
  if(floor===5){
   colony(362,254,74,.25,41);
   colony(1148,250,74,.54,8,-1);
   colony(1526,535,96,.4,50,-1);
  }
  c.restore();
  if(!reduce){
   const i=Math.floor(t*8)%24;
   c.save();c.globalCompositeOperation='screen';c.globalAlpha=.28*size;
   c.drawImage(steam,(i%6)*192,Math.floor(i/6)*192,192,192,224,405,134,147);
   c.restore();
  }
 }
 function instruments(c,s,ui,reduce,controls){
  const mission=roomRules(s.config),final=finale(s),ports=reserveSlots(s);
  const damage=Math.min(1,s.score/mission.hp);
  const pressure=final?damage*.63+(s.surge?.16:0)+(s.incoming>=0?.21:0):Math.min(1,damage*.45+(ui.priority?.amount||0)*.4+s.guard.length*.15);
  const target=Math.min(1,pressure);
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
   const y=547+i*90,id=s.reserves[i],ink=tint[id]||'#b2c2bd';
   const pumpKick=reduce?0:settle(s.time-strokes[i],83)*2.2+settle(s.time-strike,57+i*9)*.85;
   c.save();c.translate(pumpKick,0);
   c.drawImage(barrel,40,y);
   c.drawImage(socket,29,y+62,23,18);
   c.drawImage(tray,37,y+80,313,9);
   // Use the pump's own LCD. Keep the graduations and clamp in front of dye.
   c.fillStyle='#071214';c.fillRect(72,y+6,159,33);
   c.fillStyle=ink+'34';c.fillRect(72,y+6,30,33);
   c.shadowColor=ink+'88';c.shadowBlur=4;
   const key=controls?.['reserve'+(i+1)]?.replace(/^(Key|Digit|Arrow)/,'')||String(i+1);
   text(c,key,87,y+31,24,ink,27);
   text(c,i>=ports?`FLOOR 0${i+2}`:id<0?'EMPTY':ABILITIES[id],166,y+30,119,id<0?'#82948e':ink,23);
   c.shadowBlur=0;
   if(id>=0){
    c.save();c.globalCompositeOperation='screen';c.globalAlpha=.62;c.fillStyle=ink;
    const fill=reduce?1:Math.min(1,(s.time-strokes[i])/.28);
    c.beginPath();c.roundRect(115,y+50,68*fill,22,5);c.clip();
    const glass=c.createLinearGradient(0,y+50,0,y+72);
    glass.addColorStop(0,ink+'50');glass.addColorStop(.42,ink);glass.addColorStop(1,ink+'65');
    c.fillStyle=glass;c.fillRect(115,y+50,68,22);c.restore();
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
  if(clear&&s.time-clear.at<.34){
   const t=(s.time-clear.at)/.34;
   c.save();c.beginPath();c.rect(x,y,w,h);c.clip();
   c.globalAlpha=(1-t)*.65;c.fillStyle=clear.rows.length>=4?'#ffcf82':'#aefae1';
   for(const row of clear.rows){
    const py=y+(row+.5)*unit;
    const span=reduce?w/2:(1-t)*w/2;
    c.fillRect(x,py-2,span,4);c.fillRect(x+w-span,py-2,span,4);
   }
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
