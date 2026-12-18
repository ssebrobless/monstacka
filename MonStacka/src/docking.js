// Each bank carries the captured instruments, never the room behind them.
const duration=1.62;
function carriage(t,delay){
 const p=Math.min(1,Math.max(0,(t-.36-delay)/.98));
 return 1-p*p*(3-2*p)-.016*Math.sin(p*Math.PI)**4;
}
function slideBanks(ctx,frame,field,t){
 const {width:w,height:h}=frame,edge=Math.round(field.x)-20;
 const sill=Math.ceil(field.y+field.h)+20;
 for(const side of [-1,1]){
  const x=side<0?0:w-edge,dx=side*Math.round(edge*carriage(t,side<0?0:.09));
  ctx.save();ctx.beginPath();ctx.rect(x,0,edge,sill);ctx.clip();
  ctx.drawImage(frame,x,0,edge,sill,x+dx,0,edge,sill);ctx.restore();
 }
 ctx.drawImage(frame,0,sill,w,h-sill,0,sill+Math.round((h-sill)*carriage(t,.26)),w,h-sill);
}
export function createDock(ctx){
 const frame=document.createElement('canvas');
 let start=null,field;
 function begin(f,reduce){
  if(reduce){start=null;return}
  if(frame.width!==ctx.canvas.width){frame.width=ctx.canvas.width;frame.height=ctx.canvas.height}
  field=f;
  const fc=frame.getContext('2d');
  fc.clearRect(0,0,frame.width,frame.height);fc.drawImage(ctx.canvas,0,0);
  isolateBanks(fc,f);
  start=performance.now();paint(start);
 }
 function paint(now){
  if(start===null)return;
  const t=(now-start)/1000;
  if(t>=duration){finish();return}
  ctx.drawImage(field.backdrop,0,0);
  // Leave the centre chamber and first falling piece in registration.
  const x=Math.round(field.x)-20;
  ctx.drawImage(frame,x,0,frame.width-2*x,field.y+field.h+20,x,0,frame.width-2*x,field.y+field.h+20);
  slideBanks(ctx,frame,field,t);
 }
 function finish(){if(start!==null){ctx.drawImage(frame,0,0);start=null}}
 return {begin,paint,finish,get moving(){return start!==null}};
}
export function isolateBanks(c,field){
 // Mask sky between cables with the actual hardware alpha. Leave room for
 // hand lettering just above the two side screens.
 c.save();c.globalCompositeOperation='destination-in';
 c.beginPath();c.rect(0,0,c.canvas.width,field.circuit?60:185);c.clip();
 c.drawImage(field.hardware,0,0);c.restore();
}
export function retract(ctx,frame,field,t){slideBanks(ctx,frame,field,duration-t)}
