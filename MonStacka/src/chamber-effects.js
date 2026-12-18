import {organism} from './organism.js';

const sat=x=>Math.max(0,Math.min(1,x));
const canvas=()=>document.createElement('canvas');
export async function chamberEffects(ctx){
 const vent=new Image();vent.src=new URL('../lab-media/vent.webp',import.meta.url).href;await vent.decode();
 const life=organism(),v=life.view;
 const strip=canvas(),source=strip.getContext('2d');
 let rows=null,at=0,power=0,frozen,afterglow;
 function reset(){life.reset();rows=frozen=afterglow=null}
 function event(e,s,f){
  life.event(e,s);
  if(e.type!=='clear')return;
  // Keep the painted survivors from the previous frame, not a generic particle texture.
  rows=e.rows;at=s.time;power=Math.min(1,.16*rows.length+.1*v.chain);
  const {x,y,w,unit}=f;
  strip.width=Math.ceil(w);strip.height=Math.ceil(unit*rows.length);
  rows.forEach((row,i)=>source.drawImage(ctx.canvas,x,y+row*unit,w,unit,0,i*unit,w,unit));
 }
 function draw(s,f,opts){
  const {x,y,w,h,unit:u}=f,reduce=opts.reduce;
  const scale=opts.impactScale??1,light=reduce?0:v.beat;
  const age=s.time-at,amount=opts.clearStyle==='quiet'?.25:1;
  const pulse=rows?sat(1-age/.52)*power*amount:0;
  ctx.save();
  // The board stays registered and readable; only the cabinet loses power.
  ctx.beginPath();ctx.rect(0,0,1600,900);ctx.rect(x,y,w,h);ctx.clip('evenodd');
  const outage=reduce?0:pulse*sat((power-.36)*2)*Math.exp(-age*8);
  if(outage){ctx.fillStyle='#00050b';ctx.globalAlpha=outage*.52;ctx.fillRect(0,0,1600,900)}
  ctx.globalCompositeOperation='screen';
  ctx.globalAlpha=Math.min(.23,v.pressure*(.07+.06*light)+pulse*.13*scale+v.relief*.05);
  ctx.fillStyle=pulse||v.relief>.15?'#70ffe0':v.state==='defensive'||v.state==='critical'?'#ff5428':v.damage>.6?'#b2446b':'#1f7580';
  for(const edge of [x-15,x+w])ctx.fillRect(edge,y,15,h);
  ctx.restore();
  if(!rows||!pulse)return;
  const t=sat(age/(.23+power*.24));
  ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();
  for(let i=0;i<rows.length;i++){
   const cy=y+(rows[i]+.5)*u;
   if(!reduce&&opts.clearStyle!=='quiet'&&t<1){
    const height=u*(1-t)*.86;
    ctx.globalAlpha=.82*(1-t);ctx.globalCompositeOperation='source-over';
    for(const side of [-1,1]){
     const span=w*.5*(1-t*t);
     const edge=x+(side<0?0:w-span);
     ctx.drawImage(strip,side<0?0:w/2,i*u,w/2,u,edge,cy-height/2,span,height);
     ctx.save();ctx.translate(x+(side<0?0:w),cy);ctx.rotate(side<0?Math.PI/2:-Math.PI/2);
     ctx.globalCompositeOperation='screen';ctx.globalAlpha=(1-t)*(.56+.4*power);
     const k=Math.floor(t*23);
     ctx.drawImage(vent,k%6*96,Math.floor(k/6)*144,96,144,-u*.65,-w*.38,u*1.3,w*.38);
     ctx.restore();
    }
   }
   ctx.globalAlpha=amount*(1-t)*.82;ctx.fillStyle=rows.length>=4?'#ffdf89':'#aefae1';
   const span=(reduce?1:1-t)*w/2;
   ctx.fillRect(x,cy-2,span,4);ctx.fillRect(x+w-span,cy-2,span,4);
  }
  ctx.restore();
 }
 function shutdown(f){
  // Capture once on defeat. Preserve the brightest ink (eyes and teeth) after blackout.
  frozen=canvas();frozen.width=1600;frozen.height=900;frozen.getContext('2d').drawImage(ctx.canvas,0,0);
  afterglow=canvas();afterglow.width=Math.ceil(f.w);afterglow.height=Math.ceil(f.h);
  const c=afterglow.getContext('2d');c.drawImage(frozen,-f.x,-f.y);
  const bits=c.getImageData(0,0,afterglow.width,afterglow.height),p=bits.data;
  for(let i=0;i<p.length;i+=4)p[i+3]=sat((Math.min(p[i],p[i+1],p[i+2])-145)/88)*255;
  c.putImageData(bits,0,0);
 }
 function failFrame(t,f){
  ctx.save();ctx.drawImage(frozen,0,0);
  ctx.globalCompositeOperation='screen';ctx.fillStyle='#f7441c';ctx.globalAlpha=.32*Math.sin(Math.PI*sat(t/.64));
  for(const x of [109,1317])ctx.fillRect(x,288,192,169);
  ctx.globalCompositeOperation='source-over';ctx.fillStyle='#010408';ctx.globalAlpha=sat((t-.21)/.72)*.96;ctx.fillRect(0,0,1600,900);
  ctx.globalAlpha=sat((t-.4)*2)*sat((1.5-t)*2);ctx.drawImage(afterglow,f.x,f.y);
  ctx.globalAlpha=sat((t-.82)*3);ctx.fillStyle='#ffa588';ctx.textAlign='center';ctx.font='72px Seb Hand';ctx.fillText('CONTAINMENT FAILURE',800,470);ctx.restore();
 }
 return {reset,event,draw,shutdown,failFrame,view:v,sample:life.sample};
}
