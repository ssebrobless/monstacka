// Shared hardware kit for the charge lamps and the syringe drives: brushed
// steel (public/assets/plate.jpg, see credits.html), real LED lenses cropped
// from the photographed strip, screws and wiring. Every plate is printed once
// per dither grade at its on-screen size so the ordered dot pattern stays 1px.
const bayer=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
let metal,strip,loading;
export function loadMounting(){
 loading??=Promise.all(['./assets/plate.jpg','./assets/equipment/strip.webp'].map(async src=>{
  const im=new Image();im.src=src;await im.decode();return im;
 })).then(([a,b])=>{metal=a;strip=b});
 return loading;
}
function layer(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c}
// Same ordered dither as the rest of the cabinet, applied on the finished plate.
function print(ctx,w,h,amount){
 const px=ctx.getImageData(0,0,w,h),p=px.data;
 for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i+=4){
  if(!p[i+3])continue;
  const lum=p[i]*.29+p[i+1]*.59+p[i+2]*.12;
  const dot=(bayer[(x&3)+4*(y&3)]+.5)/16;
  const ink=lum+amount*(Math.floor(lum*9/255+dot)*255/9-lum);
  const d=ink-lum;
  p[i]+=d;p[i+1]+=d;p[i+2]+=d;
 }
 ctx.putImageData(px,0,0);
}
const plates=new Map();
// Brushed steel slab with a bevel: light on the upper edge, shade underneath.
export function plate(w,h,amount,radius=4,tone='#aeb9b6'){
 const key=`${w}|${h}|${radius}|${amount}|${tone}`;
 let out=plates.get(key);
 if(out)return out;
 out=layer(w,h);
 const g=out.getContext('2d');
 g.beginPath();g.roundRect(0,0,w,h,radius);g.clip();
 const sw=Math.min(400,260*w/h),sh=sw*h/w;
 g.drawImage(metal,60,40,sw,sh,0,0,w,h);
 g.globalCompositeOperation='multiply';g.fillStyle=tone;g.fillRect(0,0,w,h);
 g.globalCompositeOperation='source-over';
 const shade=g.createLinearGradient(0,0,0,h);
 shade.addColorStop(0,'#ffffff40');shade.addColorStop(.18,'#ffffff00');shade.addColorStop(.7,'#00000000');shade.addColorStop(1,'#00000070');
 g.fillStyle=shade;g.fillRect(0,0,w,h);
 g.lineWidth=1;g.strokeStyle='#ffffff55';g.beginPath();g.moveTo(radius,.5);g.lineTo(w-radius,.5);g.stroke();
 g.strokeStyle='#000000a0';g.beginPath();g.moveTo(radius,h-.5);g.lineTo(w-radius,h-.5);g.stroke();
 print(g,w,h,amount);
 plates.set(key,out);return out;
}
// Cast shadow of a mounted plate onto whatever it is bolted to.
export function mountPlate(c,x,y,w,h,amount,radius=4,tone){
 c.save();c.shadowColor='#000d';c.shadowBlur=5;c.shadowOffsetX=1;c.shadowOffsetY=3;
 c.fillStyle='#000';c.beginPath();c.roundRect(x,y,w,h,radius);c.fill();c.restore();
 c.drawImage(plate(w,h,amount,radius,tone),x,y);
 c.save();c.strokeStyle='#04080a';c.globalAlpha=.8;c.lineWidth=1;c.beginPath();c.roundRect(x+.5,y+.5,w-1,h-1,radius);c.stroke();c.restore();
}
export function screw(c,x,y,r,turn=0){
 c.save();c.translate(x,y);
 c.fillStyle='#0008';c.beginPath();c.arc(.6,.9,r+.8,0,7);c.fill();
 const g=c.createRadialGradient(-r*.35,-r*.4,0,0,0,r);
 g.addColorStop(0,'#e1e8e5');g.addColorStop(.55,'#8d9894');g.addColorStop(1,'#3a4340');
 c.fillStyle=g;c.beginPath();c.arc(0,0,r,0,7);c.fill();
 c.rotate(turn);c.lineCap='butt';
 c.strokeStyle='#0a1012';c.lineWidth=Math.max(1,r*.38);c.beginPath();c.moveTo(-r*.8,0);c.lineTo(r*.8,0);c.stroke();
 c.strokeStyle='#ffffff55';c.lineWidth=.8;c.beginPath();c.moveTo(-r*.7,r*.32);c.lineTo(r*.7,r*.32);c.stroke();
 c.restore();
}
// Insulated lead with a shadow on the surface under it and a specular line.
export function wire(c,x0,y0,x1,y1,sag,color,width=2){
 c.save();c.lineCap='round';
 const mx=(x0+x1)/2,my=Math.max(y0,y1)+sag;
 const path=new Path2D();path.moveTo(x0,y0);path.quadraticCurveTo(mx,my,x1,y1);
 c.translate(1,2.2);c.globalAlpha=.45;c.strokeStyle='#000';c.lineWidth=width+1.5;c.stroke(path);
 c.translate(-1,-2.2);c.globalAlpha=1;c.strokeStyle=color;c.lineWidth=width;c.stroke(path);
 c.translate(0,-width*.28);c.globalAlpha=.3;c.strokeStyle='#fff';c.lineWidth=Math.max(.6,width*.3);c.stroke(path);
 c.restore();
}
const lenses=new Map();
// One physical diode of the photographed strip, tinted to the lamp's colour.
const lensX=[554,787,903,317];
function lens(color,k){
 const key=color+k;
 let out=lenses.get(key);
 if(!out){
  out=layer(56,44);const g=out.getContext('2d');
  g.drawImage(strip,lensX[k%4]-28,7,56,44,0,0,56,44);
  g.globalCompositeOperation='multiply';g.fillStyle=color;g.fillRect(0,0,56,44);
  lenses.set(key,out);
 }
 return out;
}
// Round indicator: steel bezel boss, recessed domed lens, then state.
//  power  0..1 lamp lit            capped  steel blank screwed over the lens
//  ring   0..1 pulsing ring (next/denied)
export function lamp(c,x,y,r,amount,{color='#74eaff',power=0,capped=false,ring=0,k=0,ringColor=color}={}){
 const R=r+4.5;
 c.save();c.translate(x,y);
 // Boss and its shadow
 c.save();c.shadowColor='#000d';c.shadowBlur=4;c.shadowOffsetY=2.5;c.fillStyle='#000';c.beginPath();c.arc(0,0,R,0,7);c.fill();c.restore();
 c.save();c.beginPath();c.arc(0,0,R,0,7);c.clip();c.drawImage(plate(Math.ceil(2*R),Math.ceil(2*R),amount,R,'#b8c3c0'),-R,-R);c.restore();
 c.strokeStyle='#04080a';c.lineWidth=1;c.beginPath();c.arc(0,0,R-.5,0,7);c.stroke();
 // Chamfer into the well: dark rim above, steel catching light below
 c.fillStyle='#05090b';c.beginPath();c.arc(0,0,r+1.2,0,7);c.fill();
 c.strokeStyle='#ffffff40';c.lineWidth=1;c.beginPath();c.arc(0,0,r+1.7,.15,Math.PI-.15);c.stroke();
 if(capped){
  c.save();c.shadowColor='#000c';c.shadowBlur=3;c.shadowOffsetY=1.5;c.fillStyle='#000';c.beginPath();c.arc(0,0,r,0,7);c.fill();c.restore();
  c.save();c.beginPath();c.arc(0,0,r,0,7);c.clip();c.drawImage(plate(2*r,2*r,amount,r,'#9aa7a3'),-r,-r);c.restore();
  screw(c,0,0,r*.52,.65+k*1.3);
  c.restore();return;
 }
 c.save();c.beginPath();c.arc(0,0,r,0,7);c.clip();
 const w=2*r*1.28;
 c.drawImage(lens(power>0?color:'#27312f',k),-w/2,-r,w,2*r);
 if(power>0){
  c.globalCompositeOperation='screen';c.globalAlpha=power*.6;c.drawImage(lens(color,k),-w/2,-r,w,2*r);
  const g=c.createRadialGradient(0,0,0,0,0,r);g.addColorStop(0,color+'cc');g.addColorStop(1,color+'00');
  c.globalAlpha=power*.55;c.fillStyle=g;c.fillRect(-r,-r,2*r,2*r);
  c.globalCompositeOperation='source-over';
 }
 // Dome: shadow toward the rim, reflection of the window in the glass
 const dome=c.createRadialGradient(0,0,r*.45,0,0,r);dome.addColorStop(0,'#00000000');dome.addColorStop(1,'#000000a8');
 c.globalAlpha=1;c.fillStyle=dome;c.fillRect(-r,-r,2*r,2*r);
 c.globalAlpha=power>0?.3:.45;c.strokeStyle='#fff';c.lineWidth=1.3;c.lineCap='round';
 c.beginPath();c.arc(0,0,r*.68,Math.PI*1.12,Math.PI*1.62);c.stroke();
 c.restore();
 if(power>0){
  // Lit diode warms the steel around it
  c.save();c.beginPath();c.arc(0,0,R-1,0,7);c.arc(0,0,r+1.2,0,7,true);c.clip();
  const h=c.createRadialGradient(0,0,r,0,0,R);h.addColorStop(0,color+'88');h.addColorStop(1,color+'00');
  c.globalCompositeOperation='screen';c.globalAlpha=power*.5;c.fillStyle=h;c.fillRect(-R,-R,2*R,2*R);c.restore();
 }
 if(ring>0){
  c.save();c.globalCompositeOperation='screen';c.globalAlpha=ring;c.strokeStyle=ringColor;c.lineWidth=2;
  c.beginPath();c.arc(0,0,r+.2,0,7);c.stroke();c.restore();
 }
 c.restore();
}
const shields=new Map();
// Lock-out cover for a syringe: steel plate, two screws, padlock at the left.
export function shield(w,h,amount){
 const key=`${w}|${h}|${amount}`;
 let out=shields.get(key);
 if(out)return out;
 out=layer(w,h);
 const g=out.getContext('2d');
 g.drawImage(plate(w,h,0,3,'#a5b1ae'),0,0);
 // Padlock
 const bx=7,by=h*.44,bw=17,bh=h*.46;
 g.strokeStyle='#d5dcd9';g.lineWidth=3;g.beginPath();g.arc(bx+bw/2,by,4.6,Math.PI,0);g.lineTo(bx+bw/2+4.6,by+2);g.moveTo(bx+bw/2-4.6,by);g.lineTo(bx+bw/2-4.6,by+2);g.stroke();
 g.strokeStyle='#2a3230';g.lineWidth=1;g.beginPath();g.arc(bx+bw/2,by,6.1,Math.PI,0);g.stroke();
 const body=g.createLinearGradient(0,by,0,by+bh);body.addColorStop(0,'#5e6a66');body.addColorStop(1,'#1d2523');
 g.fillStyle='#000a';g.beginPath();g.roundRect(bx+.8,by+1.5,bw,bh,2);g.fill();
 g.fillStyle=body;g.beginPath();g.roundRect(bx,by,bw,bh,2);g.fill();
 g.strokeStyle='#ffffff50';g.lineWidth=1;g.beginPath();g.moveTo(bx+2,by+.6);g.lineTo(bx+bw-2,by+.6);g.stroke();
 g.fillStyle='#04080a';g.beginPath();g.arc(bx+bw/2,by+bh*.45,1.8,0,7);g.fill();g.fillRect(bx+bw/2-.7,by+bh*.45,1.4,3.4);
 print(g,w,h,amount);
 shields.set(key,out);return out;
}
