const rigFocus={LYS01:'Tongue / Tip',S01:'Lower jaw / Tooth row',G01:'Middle ear / Fold',M01:'Eye and teeth / Gaze',D01:'Sewn mouth / Stitches',A01:'Teeth / Bite',B01:'Eye 03 / Gaze'};
// Warp in drawing coordinates, not around each trimmed PNG. Two neighboring
// bands sample the same boundary, including when the tip reverses direction.
function jointLayer(c,p,image,phase,time,manual){
 const [part,feature]=p.keys;
 const k=phase(),wave=manual===null?Math.sin(time*2*Math.PI):0;
 const x=p.x,y=p.y,w=image.width,h=image.height;
 function pivot(cx,cy,dx,dy,sx=1,sy=1){
  c.drawImage(image,cx+(x-cx)*sx+dx,cy+(y-cy)*sy+dy,w*sx,h*sy);
 }
 if(part==='Tongue'||part==='Tongue drip'||part.endsWith('ear')){
  const ear=part.endsWith('ear'),free=feature==='Free saliva';
  const start=ear?p.start:114,length=ear?p.length:201;
  // Sweep from root to tip. The free liquid follows the attachment, not the curl.
  const {d:zoom,f:origin}=c.getTransform();
  let prevY;
  for(let i=0;i<=h;i++){
   const a=Math.max(0,(y+i-start)/length),u=free?Math.min((y-start)/length,a):a;
   const bend=ear?phase(p.delay):k;
   const dx=ear?((part==='Upper ear'?9:-15)*bend+3*wave)*u*u:
     15*bend*Math.sin(Math.PI*u)*u+u*u*(32*bend+wave*12)+
     (free?(a-u)*(wave*13+4*bend):0);
   const dstY=Math.round(y+i-length*(ear?.26:.19)*bend*u*u+(free?(a-u)*8*wave:0));
   if(i&&dstY>prevY){
    // Shared device-pixel boundaries keep neighboring strips from leaving hairlines.
    const top=(Math.round(prevY*zoom+origin)-origin)/zoom,end=(Math.round(dstY*zoom+origin)-origin)/zoom;
    if(end>top)c.drawImage(image,0,i-1,w,1,x+dx,top,w,end-top);
   }
   prevY=dstY;
  }
 }else if(part.endsWith('jaw')){
  // The middle opens furthest; the corners remain pinned.
  for(let i=0;i<w;i++){
   const u=(x+i-32)/430,open=Math.sin(Math.PI*u)**2;
   const dy=Math.round((part==='Upper jaw'?-7:13)*open*k);
   c.drawImage(image,i,0,1,h,x+i,y+dy,1,h);
  }
 }else if(feature==='Gaze'){
  const g=phase(p.delay);
  pivot(0,0,p.dir*g*Math.min(5,w*.14),wave*Math.min(2,h*.06));
 }else if(part==='Eye and teeth'&&feature==='Reflections'){
  pivot(184,172,0,4*k,1,1-.12*k);
 }else if(part==='Eye and teeth'){
  const upper=feature.startsWith('Upper'),lower=feature.startsWith('Lower');
  pivot(184,172,0,upper?13*k:lower?-13*k:0,1,1-(upper||lower?.12:.04)*k);
 }else if(part==='Sewn mouth')pivot(253,86,0,-2*k,1+.08*k,1-.26*k);
 else if(part==='Teeth')pivot(104,125,0,0,1,1-.18*k);
 else if(part.toLowerCase().includes('nose'))pivot(p.anchorX,p.start,0,-3*phase(p.delay),1+.05*k,1);
 else if(part==='Saliva')pivot(x,y,3*wave,0,1,1-.015*k);
 else c.drawImage(image,x,y);
}
function prepareJoints(parts,images){
 const ears=new Map();
 parts.forEach((p,i)=>{
  p.keys=p.name.split(' / ');const name=p.keys[0];
  p.delay=(i*.13)%.49;p.dir=i%2?1:-1;
  if(name.endsWith('ear')||name.toLowerCase().includes('nose')){
   if(!ears.has(name))ears.set(name,{start:p.y,end:p.y,delay:p.delay,anchorX:p.x+images[i].width/2});
   const ear=ears.get(name);ear.end=Math.max(ear.end,p.y+images[i].height);
  }
 });
 parts.forEach((p,i)=>{
  const ear=ears.get(p.keys[0]);if(ear){p.start=ear.start;p.length=ear.end-ear.start;p.delay=ear.delay;p.anchorX=ear.anchorX}
  const margin=p.keys[0].startsWith('Tongue')?45:ear?30:15;
  p.bounds=[p.x-margin,p.y-margin,images[i].width+margin*2,images[i].height+margin*2];
 });
}
