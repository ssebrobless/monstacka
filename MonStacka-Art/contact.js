(async function contactStudy(){
 const pane=$('#test'),ctx=pane.querySelector('canvas').getContext('2d');
 const [yellow,pink,cyan,rim]=await Promise.all(['Muwerde','Dousema','Blyndoolie','MAT02'].map(async name=>{
  const image=new Image();image.src='Previews/'+name+'.png';await image.decode();return image;
 }));
 const unit=78,base=335,scale=3,gap=11,duration=2.1;
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
 let fused=true,cut=false,paused=reduced,time=reduced?duration:0,last=0,frame=0;
 const smooth=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)};
 function body(c,image,x,y,w,h){c.drawImage(image,32,32,image.width-64,image.height-64,x,y,w*unit,h*unit)}
 // Preserve the untouched drawings. Only resample the one cell edge shared by both.
 const pair=document.createElement('canvas');pair.width=4*unit*scale;pair.height=3*unit*scale;
 const skin=pair.getContext('2d');skin.scale(scale,scale);
 body(skin,yellow,0,unit,2,2);body(skin,pink,2*unit,0,2,3);
 const radius=36*scale,width=2*radius,height=unit*scale,origin=(2*unit-36)*scale;
 const original=skin.getImageData(origin,2*unit*scale,width,height),pixels=original.data;
 const edge=skin.createImageData(width,height);
 let rendered=-1;
 function melt(t){
  if(t===rendered)return;rendered=t;
  const reach=smooth(t/.65),blend=smooth((t-.36)/.64),out=edge.data;
  out.set(pixels);
  for(let y=0;y<height;y++){
   const v=y/height,row=y*width;
   // Complementary rounded fingers: the leading side alternates down the seam.
   const wave=Math.sin(v*17-.8)*.78+Math.sin(v*31+.4)*.22;
   const join=wave*reach*(11-5*blend),open=3*(1-reach);
   const fade=(2+blend*27)*(.42+.58*smooth((v-.2)/.3));
   const lip=1-smooth((Math.min(y,height-1-y)/scale-1)/5);
   for(let i=0;i<width;i++){
    const x=(i-radius)/scale,d=x-join;
    if(Math.abs(d)<open){out[4*(row+i)+3]=0;continue}
    const k=4*(row+i),right=smooth((d+fade)/(2*fade));
    // Pull undisturbed interior pigment to the meeting line, retiring both outlines.
    const pull=smooth((36-Math.abs(x))/26)*smooth(t/.22);
    const inset=7*blend+3*reach*(1-blend);
    const l=Math.max(0,Math.round(radius+scale*(Math.min(0,x)*(1-pull)+(-inset-Math.abs(d)*.33)*pull)));
    const r=Math.min(width-1,Math.round(radius+scale*(Math.max(0,x)*(1-pull)+(inset+Math.abs(d)*.33)*pull)));
    const a=4*(row+Math.min(radius-1,l)),b=4*(row+Math.max(radius,r));
    const shade=1-.24*lip*pull*blend;
    for(let ch=0;ch<3;ch++)out[k+ch]=(pixels[a+ch]*(1-right)+pixels[b+ch]*right)*shade;
    out[k+3]=Math.max(pixels[a+3]*(1-right)+pixels[b+3]*right,255*reach*pull);
   }
  }
  skin.putImageData(edge,origin,2*unit*scale);
 }
 function draw(){
  ctx.clearRect(0,0,720,360);
  if(cut){
   ctx.save();ctx.beginPath();ctx.rect(0,0,720,base-8);ctx.clip();
   body(ctx,yellow,64,base-unit,2,2);body(ctx,pink,220,base-unit*2,2,3);body(ctx,cyan,565,base-unit*3,1,4);ctx.restore();
   for(const [x,w] of [[64,156],[298,78],[565,78]])ctx.drawImage(rim,x-w*.045,base-26,w*1.09,37);
   return;
  }
  body(ctx,cyan,565,base-unit*4,1,4);
  if(!fused){body(ctx,yellow,64-gap,base-unit*2,2,2);body(ctx,pink,220+gap,base-unit*3,2,3);return}
  // Bring the whole bodies in first, then extend their facing surfaces.
  const approach=smooth(time/.45);
  if(approach<1){
   const offset=gap*(1-approach);
   body(ctx,yellow,64-offset,base-unit*2,2,2);
   body(ctx,pink,220+offset,base-unit*3,2,3);
   return;
  }
  const t=Math.min(1,(time-.45)/(duration-.45));
  melt(t);
  const beat=smooth((t-.65)/.35)*Math.pow((1+Math.sin((time-duration)*3-1.57))/2,3);
  ctx.save();ctx.translate(220,base);ctx.scale(1+.032*beat,1-.058*beat);
  ctx.drawImage(pair,-unit*2,-unit*3,unit*4,unit*3);ctx.restore();
 }
 function tick(now){time+=Math.min(60,now-last)/1000;last=now;draw();frame=requestAnimationFrame(tick)}
 function update(){
  cancelAnimationFrame(frame);
  $('#join').textContent=fused?'Separate':'Fuse';$('#join').disabled=cut;
  $('#sever').textContent=cut?'Restore row':'Clear bottom row';
  $('#pause').textContent=paused?'Play':'Pause';$('#pause').disabled=cut||!fused;
  if(pane.hidden)return;
  draw();if(!paused&&fused&&!cut&&!document.hidden){last=performance.now();frame=requestAnimationFrame(tick)}
 }
 $('#join').onclick=()=>{fused=!fused;time=paused?duration:0;update()};
 $('#replay').onclick=()=>{cut=false;paused=false;fused=true;time=0;update()};
 $('#sever').onclick=()=>{cut=!cut;update()};$('#pause').onclick=()=>{paused=!paused;update()};
 new MutationObserver(update).observe(pane,{attributes:true,attributeFilter:['hidden']});document.addEventListener('visibilitychange',update);update();
})();
