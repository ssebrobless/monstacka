import {photos} from './photos.js';
import {drawHoldJar} from './injectors.js';
import {isolateBanks,retract} from './docking.js';
import {missions,names as monsters,parts} from './content.js';
import {active,bottom,guardInterval,claimMax,meal,holdEnabled,preview,roomRules,ABILITIES as abilityNames} from './engine.js';
const W=1600,H=900,img={},g=document.querySelector('#screen').getContext('2d',{alpha:false});
let cols=10,rows=20,unit=35.5,scene='entry',floor=0,room=0,clock=0,reduce=false,breach,done,paused=false;
const desk=()=>4;
const titles=[["A Yucky Building","Guard Dog","Lock the Door Behind You","A Shared Dream"],["Unlocking Intelligence","Trial and Error","Thinking Outside the Box","Weathering the Storm"],["Development of Senses","The Cost of Success","Preparing for the Worst","Nose to the Grindstone"],["Teamwork","Waste Management","Identifying a Problem","Vigilance is Key","Knowing When to Let Go"],["Tethered Minds","Destruction","Creation"]];
const attacks=['Adrenaline Rush','Sedating Spit','Calculated Prediction','Insatiable Hunger','Vision Loss','Resilient Cells','Guard Pressure'];
export {attacks,floors};
const floors=['Containment','Intelligence','Adaptation','Control','Integration'],rooms=[4,4,4,5,3],colors=['#ffc979','#97efaa','#91e6f3','#e2a1ff','#ff8869'],inks=[[132,161,183],[116,176,138],[122,173,189],[157,105,192],[189,92,75],[116,161,194],[154,94,188],[195,145,91]],settings={light:96,black:50,dither:98,color:65,wet:76,beat:78,echo:78};
const surface=(w=W,h=H)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c},base=surface(),bg=base.getContext('2d',{willReadFrequently:true});
function rect(c,x,y,w,h,fill,r=0,stroke='',lw=1){c.beginPath();c.roundRect(x,y,w,h,r);if(fill){c.fillStyle=fill;c.fill()}if(stroke){c.strokeStyle=stroke;c.lineWidth=lw;c.stroke()}}
function path(c,pts,fill,stroke='',lw=1){c.beginPath();for(let i=0;i<pts.length;i+=2)c.lineTo(pts[i],pts[i+1]);if(fill){c.closePath();c.fillStyle=fill;c.fill()}if(stroke){c.lineWidth=lw;c.strokeStyle=stroke;c.stroke()}}
function ellipse(c,x,y,w,h,color,stroke='',lw=1){c.beginPath();c.ellipse(x,y,w,h,0,0,Math.PI*2);c.fillStyle=color;c.fill();if(stroke){c.strokeStyle=stroke;c.lineWidth=lw;c.stroke()}}
function handText(c,label,x,y,size,color='#fff1dc',align='center',width=520){
  c.save();c.font=size+'px "Seb Hand",sans-serif';c.textAlign=align;c.fillStyle=color;c.shadowColor='#000';c.shadowBlur=6;c.fillText(label,x,y,width);c.restore()
 }
 function text(c,t,x,y,size=20,col='#efe4bd',align='center'){c.fillStyle=col;c.textAlign=align;c.font=`bold ${size}px Consolas, monospace`;c.fillText(t,x,y)}
function grad(c,y,h,...colors){let a=c.createLinearGradient(0,y,0,y+h);colors.forEach((v,i)=>a.addColorStop(i/(colors.length-1),v));return a}
function glow(c,x,y,r,col,power=.55){let a=c.createRadialGradient(x,y,0,x,y,r);a.addColorStop(0,col);a.addColorStop(1,col+'00');c.save();c.globalAlpha*=power;c.fillStyle=a;c.fillRect(x-r,y-r,r*2,r*2);c.restore()}
function lamp(c,x,y,col,r=7){glow(c,x,y,r*5,col,.48);ellipse(c,x,y,r,r,col,'#071113',2);ellipse(c,x-1,y-2,r*.48,r*.39,'#ffffff96')}
const noise=(x,y)=>{let n=Math.imul(x+71,374761393)+Math.imul(y+23,668265263);n=Math.imul(n^n>>>13,1274126177);return ((n^n>>>16)>>>0)/4294967295};
function cover(c,im,x,y,w,h,anchor=.5){const s=Math.max(w/im.width,h/im.height);c.save();c.beginPath();c.rect(x,y,w,h);c.clip();c.drawImage(im,x+(w-im.width*s)/2,y+(h-im.height*s)*anchor,im.width*s,im.height*s);c.restore()}
const bayer=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
function develop(c,opening=null){
 const {light,black,dither,color}=settings,choice=0;
 const ramp=inks[choice===0?floor:choice+4]||inks[0],room=scene==='room'&&!opening;
 const mix=choice===4?1:color*(room?.0055:opening?.0065:.01),amount=dither/100;
 const left=opening?Math.ceil(opening.x):0,top=opening?Math.ceil(opening.y):0;
 const right=opening?Math.floor(opening.x+opening.w):W,bottom=opening?Math.floor(opening.y+opening.h):H;
 const px=c.getImageData(left,top,right-left,bottom-top),p=px.data;
 const gain=.58+light*.015,half=room?field().w/2+20:0,baseInk=[3,5,10];
 const depth=scene==='entry'?0:floor/4;
 for(let y=top,k=0;y<bottom;y++){
  const v=(y-370)/530,row=(y>>1&3)*4;
  for(let x=left;x<right;x++,k+=4){
   const u=(x-800)/800,edge=u*u+v*v*.49;
   const l=(p[k]*.26+p[k+1]*.62+p[k+2]*.12)/255;
   const fall=Math.max(0,1-black*.012*edge-(scene==='hall'&&!opening?Math.max(0,Math.abs(u)-.73)*2.6:0));
   let a=Math.max(0,(l*gain-black*.0013)*fall);
   if(room){
    // Roll off the skylight before printing, with contact shadow beside the frame.
    const rail=1-feather((Math.abs(x-800)-half)/105);
    a=a/(1.12+1.19*a)*(.94-.39*rail);
   }else if(opening){
    a=(a+.035)/(1+.52*a);
   }
   // The last working lamps remain near the corridor's vanishing point.
   const distance=room?edge:Math.min(1,edge*2.1);
   const loss=depth*(room?.29+.15*distance:.27+.37*distance);
   a=Math.min(1,a)*(1-loss);
   const threshold=(bayer[row+(x>>1&3)]+.5)/16;
   const b=a+(Math.floor(a*7+threshold)/7-a)*amount,glint=Math.max(0,b-.74)*230;
   for(let ch=0;ch<3;ch++){
    const chroma=p[k+ch]-l*255;
    p[k+ch]=baseInk[ch]+(ramp[ch]*b+glint)*(1-mix)+(b*242+chroma*fall*(1-loss))*mix;
   }
  }
 }
 c.putImageData(px,left,top);
}
// Keep the physical apparatus separate from the living harness, including its attachments.
function shadowPhoto(c,asset,x,y,w,h,blur=14){
 c.save();c.shadowBlur=blur;c.shadowColor='#000e';c.shadowOffsetY=6;c.drawImage(asset,x,y,w,h);c.restore();
}
const chamberCenter=380;
let labBench=false,circuit=null;
const monitorLift=240;
const backdrop=surface();
const previews=[
 {x:306,w:267,center:424,glass:181},
 {x:1027,w:376,center:1196,glass:280}
];
// Use the same bottom anchor for the photographed plate, labels, glass and moving controls.
const deckScaleX=.87,deckScaleY=.78,deckLip=900-(900-733)*deckScaleY;
const socketOffset=310*deckScaleX,socketHeight=deckLip-6;
function deckSpace(c){c.save();c.translate(800,900);c.scale(deckScaleX,deckScaleY);c.translate(-800,-900)}

function field(){const w=cols*unit,h=rows*unit;return {unit,w,h,x:800-w/2,y:chamberCenter-h/2}}
function rackFoot(c){
 // The bottom drawers belong to the gauge rack, not the sloped desk.
 const x=bayCenter(-1)-167;
 rect(c,0,729,413,171,grad(c,729,171,'#131b22','#050b11'));
 c.save();c.filter='brightness(1.45)';c.drawImage(img.cabinet,306,475,103,54,x,735,334,165);c.restore();
 rect(c,x,735,334,165,grad(c,735,165,'#0008','#05091809','#02040a68'));
 for(const dx of [0,323]){c.drawImage(img.metal,x+dx,737,11,163);rect(c,x+dx,737,11,163,'#0507117d')}
 rect(c,x-2,736,338,12,grad(c,736,12,'#53616a','#090e13'),2);
 for(let i=0;i<3;i++)lamp(c,x+270+i*13,765,'#9fe9c3',2.4);
}
function boardHousing(c){
 const {x,y,w,h}=field();
 c.save();c.shadowBlur=24;c.shadowColor='#000';rect(c,x-18,y-18,w+36,h+36,'#070a0d',6);c.restore();
 c.save();c.beginPath();c.rect(x-5,y-6,w+10,h+12);c.clip();
 c.save();c.translate(800,y+h/2);c.rotate(Math.PI/2);c.drawImage(img.plate,120,26,605,490,-h/2-6,-w/2-5,h+12,w+10);c.restore();
 rect(c,x-5,y-6,w+10,h+12,grad(c,y,h,'#04080af5','#0a151fd6','#09131fd0','#07131fd9','#02060af8'));
 for(const s of [-1,1]){
  const side=800+w/2*s;
  path(c,[side,y,side-s*38,y+74,side-s*38,y+h-62,side,y+h],grad(c,y,h,'#0a0f17dc','#37464b66','#08090be3'));
  const a=c.createLinearGradient(side,0,side-s*49,0);a.addColorStop(0,'#010409f5');a.addColorStop(1,'#02080d00');rect(c,side,y,-s*49,h,a);
  for(let k=1;k<rows;k++)rect(c,side-s*5,y+unit*k,2,2,k%5?'#9bb4c8a1':'#f5cc83');
 }
 glow(c,800,y+31,171,colors[floor],.14);
 for(let i=1;i<cols;i++)for(let j=1;j<rows;j++)rect(c,x+i*unit-1,y+j*unit-1,2,2,'#b2d5de44');

 c.restore();
 // Nine-slice the previous photographed metal lip; keep square corners.
 const m=img.rim,sx=[0,56,552,608],sy=[0,56,1048,1104],dx=[x-20,x,x+w,x+w+20],dy=[y-20,y,y+h,y+h+20];
 for(let i=0;i<3;i++)for(let j=0;j<3;j++)if(i!==1||j!==1)c.drawImage(m,sx[i],sy[j],sx[i+1]-sx[i],sy[j+1]-sy[j],dx[i],dy[j],dx[i+1]-dx[i],dy[j+1]-dy[j]);
 for(let i=0;i<cols;i++)rect(c,x+i*unit+5,y+h+4,unit-10,6,'#060b0f',2);
 for(let i=0;i<4;i++)lamp(c,x+13+i*(w-26)/3,y-10,colors[floor],3);
}
function screenLine(c,label,x,y,size,col,width){
 c.font=`bold ${size}px Consolas, monospace`;
 const measured=c.measureText(label).width;
 if(measured>width)c.font=`bold ${Math.floor(size*width/measured)}px Consolas, monospace`;
 c.textAlign='center';c.fillStyle=col;
 if(circuit){
  c.save();c.shadowColor=col+'96';c.shadowBlur=8;
  c.strokeStyle=col+'ab';c.lineWidth=.9;c.lineJoin='round';
  c.strokeText(label,x,y);c.shadowBlur=2;c.fillText(label,x,y);c.restore();
 }else c.fillText(label,x,y);
}
function facePlate(c){
 c.save();c.beginPath();c.moveTo(437,733);c.lineTo(1163,733);c.lineTo(1260,912);c.lineTo(340,912);c.closePath();
 c.shadowColor='#000';c.shadowBlur=15;c.lineWidth=10;c.strokeStyle='#060a0d';c.stroke();c.shadowBlur=0;c.clip();
 c.drawImage(img.metal,340,733,920,180);
 rect(c,340,733,920,180,grad(c,733,180,'#0003','#0c141e55','#070d18bc'));
 rect(c,420,734,760,3,'#b5c9cf83');c.restore();
 for(const x of [397,1203,456,1144])c.drawImage(img.screw,x-7,x===397||x===1203?873:742,14,14);
 shadowPhoto(c,img.experiment,635,740,330,104,8);
 rect(c,675,757,250,70,'#04192152',4);

 shadowPhoto(c,img.mount,451,807,175,38,6);
 
 for(let i=0;i<3;i++){
  const x=capCenter(i);ellipse(c,x,812,34,23,'#06080b','#797e79',2);
 }
}
// Bake the fixed hardware once per scene/look change. Preserve the original
// photographed luminance, then quantize shadows in the same grid as the room.
const bench=surface(),benchCtx=bench.getContext('2d',{willReadFrequently:true});
function finishHardware(c){
 const h=benchCtx;
 h.clearRect(0,0,W,H);
 cableBank(h);boardHousing(h);
 for(const sign of [-1,1]){if(!circuit)crt(h,sign);equipmentWing(h,sign)}
 if(circuit)circuit.mount(h,img,settings.dither);
 deckSpace(h);facePlate(h);h.restore();
 const px=h.getImageData(0,0,W,H),p=px.data;
 const amount=settings.dither/100,shadow=settings.black/100,light=settings.light/100;
 for(let y=0,k=0;y<H;y++)for(let x=0;x<W;x++,k+=4){
  if(!p[k+3])continue;
  const ax=Math.abs(x-800),inside=ax<cols*unit/2&&Math.abs(y-chamberCenter)<rows*unit/2;
  const previewGlass=!circuit&&(labBench?y>117&&y<229&&(Math.abs(x-424)<91||Math.abs(x-1196)<140):Math.abs(ax-336)<88&&y>350&&y<465);
  const screen=inside||(!labBench&&Math.abs(ax-604)<107&&y>304&&y<459)||previewGlass||(ax<110&&y>787&&y<847);
  if(screen)continue;
  let shade=1-.20*shadow*ax/800;
  if(ax>405&&y>496&&y<545)shade-=.37*Math.max(0,1-Math.abs(y-512)/24);
  if(ax<191&&y<713)shade-=.23*sat((y-515)/185);
  if(y>735)shade-=.22*(y-735)/165;
  const l=(p[k]*.26+p[k+1]*.62+p[k+2]*.12)/255;
  const value=sat(l*(shade+.18*(light-.6))*(.86-.032*floor+.24*l));
  const dot=(bayer[((y>>1)&3)*4+((x>>1)&3)]+.5)/16;
  // More tonal steps on polished steel; coarser grain in the recesses.
  const steps=circuit?(value>.48?12:7):8;
  const printed=Math.floor(value*steps+dot)/steps;
  const delta=255*(value-l+amount*(printed-value)*.96);
  for(let n=0;n<3;n++)p[k+n]+=delta;
 }
 h.putImageData(px,0,0);c.drawImage(bench,0,0);
 deckSpace(c);
 const top=745;
 for(let i=0;i<6;i++)rect(c,679+i*41,top+53,35,13,'#243637',3);

 ['HOLD','ROTATE','DROP'].forEach((label,i)=>text(c,label,capCenter(i),861,19,'#f6efcf'));
 c.restore();
 for(const sign of [-1,1])lamp(c,890+sign*336,476,colors[floor],4);
}
function printSwitches(){
 // Keep dither attached to the part when a cap moves.
 for(const id of ['lever','cap0','cap1','cap2']){
  const im=img[id],layer=surface(im.width,im.height),c=layer.getContext('2d');
  c.drawImage(im,0,0);const px=c.getImageData(0,0,im.width,im.height),p=px.data;
  for(let y=0,k=0;y<im.height;y++)for(let x=0;x<im.width;x++,k+=4){
   if(p[k+3]===0)continue;
   const l=(p[k]+p[k+1]+p[k+2])/765;
   const a=(bayer[((y>>2)&3)*4+((x>>2)&3)]+.5)/16;
   const delta=settings.dither*1.45*(Math.floor(l*11+a)/11-l);
   for(let n=0;n<3;n++)p[k+n]+=delta;
  }
  c.putImageData(px,0,0);switches[id]=layer;
 }
}
const switches={};
function roomBase(c){
 rect(c,0,0,W,H,grad(c,0,H,'#0001','#05091b17','#010410cc'));
 glow(c,800,410,625,colors[floor],.12);
 finishHardware(c);printSwitches();
}
const bayCenter=sign=>800+sign*604;
const capCenter=i=>1018+74*i;
function rackPose(c,sign){
 c.translate(bayCenter(sign),510);
 c.scale(.89,.89);
 c.translate(-(800+sign*618),-524);
}
function bayCase(c,sign){
 const cx=bayCenter(sign);
 c.save();c.translate(cx,0);
 // Full width steel case returns behind the monitor. Its recessed shelf carries
 // the tube's weight; the gauge face below can slope independently.
 c.save();c.shadowColor='#020408df';c.shadowBlur=19;c.shadowOffsetY=9;
 rect(c,-168,506,336,251,'#101518',8,'#07090b',4);c.restore();
 c.save();c.scale(sign,1);
 path(c,[-168,507,-185,526,-185,742,-168,756],grad(c,510,246,'#4d5552','#151a1d','#0b1012'),'#11151a',2);c.restore();
 c.drawImage(img.metal,-166,508,332,236);
 rect(c,-166,509,332,235,grad(c,509,235,'#0810127a','#0c10152e','#070b11a6'));
 const d=desk(),gauges=sign<0&&(d===4||d===0),tube=sign>0&&(d===1||d===4);
 if(gauges||tube){
  // Continuous top rail and recessed edges enclose the complete instrument plate.
  rect(c,-159,543,318,186,'#080c0e',6,'#768083',2);
  if(gauges)c.drawImage(img.gaugeBank,-153,549,306,173);
  else c.drawImage(img.scopeBay,-153,549,306,173);
  rect(c,-153,549,306,173,grad(c,549,173,'#01050b77','#06080903','#050a1117'));
 }else{
  c.drawImage(img.pedestal,-158,541,316,200);
 }
 c.restore();
}
function equipmentWing(c,sign){
 const x=bayCenter(sign);
 // Top and underside of the same shelf, flush to the rack below.
 path(c,[x-153,502,x+153,502,x+170,513,x-170,513],'#5b615c','#141a1c',2);
 rect(c,x-171,513,342,23,grad(c,513,23,'#95a29d','#515e60','#2b363b','#151d24'),3,'#0a1012',2);
 for(const offset of [-155,155])c.drawImage(img.screw,x+offset-6,519,12,12);
 rect(c,x-167,537,334,8,grad(c,537,8,'#000a','#0000'));
 if(labBench){
  if(sign>0){
   // Optical opening on the original 612 × 346 scope spans 80..528, 44..312.
   c.drawImage(img.scopeBay,1240,543,324,180);
   rect(c,1240,543,324,180,'#07101868');
   rect(c,1283,566,238,138,'#021013',34);
  }
  shadowPhoto(c,img.rack,x-166,252,332,254,10);
  c.drawImage(img.slide,x-167,506,334,29);
  if(floor>=2&&!circuit){
   c.save();c.translate(x+sign*163,252);c.scale(-sign,1);
   c.drawImage(img.growth,0,0,76+floor*27,9+floor*10);c.restore();
  }
  return;
 }
 c.save();rackPose(c,sign);
 const axis=800+sign*618;
 shadowPhoto(c,img.monitor,axis-161,265,322,259,12);
 c.restore();
}
function deckPhoto(c){
 c.drawImage(img.deck0,0,192,800,178,0,727,800,173);
 c.drawImage(img.deck1,800,192,800,178,800,727,800,173);
 for(const sign of [-1,1])bayCase(c,sign);
 rackFoot(c);
}

function cableBoot(c,x,y,width){
 c.save();c.translate(x,y);
 // A dark socket surrounds only the threaded part; the connector disappears
 // inside the chassis rather than lying over the front of the screen.
 c.beginPath();c.roundRect(-width*.529,-width*.52,width*1.058,width*.94,width*.24);c.clip();
 c.translate(0,width*.03);c.rotate(Math.PI/2);c.drawImage(img.socket,-width*.68,-width*.52,width*1.15,width*1.04);c.rotate(-Math.PI/2);
 rect(c,-width*.53,-width*.55,width*1.06,width,grad(c,-width*.55,width,'#050a0d00','#07090a50','#05080bd0'));
 c.restore();
}
function strainRelief(c,sign,upper){
 const x=800+sign*(upper?340:socketOffset),y=upper?498:socketHeight;
 c.save();c.translate(x,y);
 if(upper)c.scale(1,-1);
 rect(c,-47,-6,94,24,'#05090b',5,'#313b3d',2);
 for(let k=0;k<3;k++){
  const p=conduit(sign,k,false),at=upper?4:44;
  cableBoot(c,p[at][0]-x,-9,k===1?26:20);
 }
 rect(c,-48,-5,96,18,grad(c,-5,18,'#15191d','#485050','#171f23','#080c10'),4,'#080c10',2);
 c.restore();
}

const veins=[];
// Hardware swaps are discrete. Progress changes which leads are installed,
// never how much of one lead has been painted.
const swapOrder=[[[3,0,4],[8,6,10]],[[2,5,1],[7,9,11]]];
function livingLead(sign,k,top){
 const count=[0,1,4,6,6][floor]+(floor===1?Math.min(room,2):floor===2?Math.min(room,1):0);
 if(!circuit)return swapOrder[sign===-1?0:1][top?0:1][k]<[0,2,6,9,12][floor];
 return swapOrder[sign===1?1:0][top?0:1][k]<count;
}
function livingJacket(sign,k,top){
 const canvas=surface(768,64),ctx=canvas.getContext('2d'),sheet=ctx.createImageData(768,64);
 const skin=material(4),capillaries=material(1),tint=tissueInks[floor];
 const seed=(top?146:12)+k*67+sign*21;
 for(let x=0;x<768;x++){
  const u=x/768,branch=6*Math.sin(17*u+seed)+4*Math.cos(39*u+seed);
  const root=31+10*Math.sin(u*13+seed)+branch;
  for(let y=0;y<64;y++){
   const a=4*(Math.floor(x*.54+seed*.5+34)+640*Math.floor(y+seed+30));
   const local=skin[a]*.004+skin[a+1]*.002;
   const network=capillaries[a+1]/255;
   const round=Math.sqrt(Math.max(0,1-((y-31.5)/32)**2));
   const vein=1-.42*Math.exp(-.15*(y-root)**2)-.21*Math.exp(-.33*(y-root-12*Math.sin(11*u))**2);
   const shade=vein*(.12+.57*local+.18*network)*(.13+.78*round);
   const shine=settings.wet*.67*Math.exp(-.044*(y-15-branch*.43)**2)*local;
   const idx=4*(y*768+x);for(let ch=0;ch<3;ch++)sheet.data[idx+ch]=tint[ch]*shade+shine;
   sheet.data[idx+3]=255;
  }
 }
  ctx.putImageData(sheet,0,0);return canvas;
}
function cableBank(c){
 veins.length=0;
 for(const sign of [-1,1]){
  if(circuit){
   c.save();c.beginPath();c.rect(sign<0?0:1030,0,570,285);c.clip();
  }
  for(const top of labBench?[true]:[true,false]) for(let k=0;k<3;k++){
   const pts=conduit(sign,k,top),w=top?14:k===1?26:18;
   const living=livingLead(sign,k,top);
   cable(c,pts,w,living?livingJacket(sign,k,top):img.coax);
   if(!living)continue;
   const rows=[],lo=top?0:517,hi=circuit?pts.at(-1)[1]:top?284:socketHeight-24;
   for(let n=1;n<pts.length;n++){
    const [x,y]=pts[n-1],[u,v]=pts[n];
    for(let j=Math.max(Math.ceil(y),lo);j<Math.min(v,hi);j++){
     const xc=x+(u-x)*(j-y)/(v-y),r=w*.5;
     const fade=feather((j-lo)/34)*feather((hi-j)/34);
     rows.push({x:xc-r,y:j,w:r*2,fade});
    }
   }
   veins.push({sign,rows,offset:k*.5});
  }
  if(circuit)c.restore();
  if(!labBench){strainRelief(c,sign,true);strainRelief(c,sign,false)}
 }
}
function cableTintMask(){
 maskReady=false;if(floor<3)return;
 maskCtx.clearRect(0,0,400,225);maskCtx.fillStyle='#fff';
 for(const {rows} of veins)for(const p of rows){
  if(p.y%4||(labBench&&!circuit&&p.y>=330-monitorLift-4))continue;
   if(circuit&&p.x<1036&&p.x+p.w>564)continue;
  maskCtx.globalAlpha=.85*p.fade;maskCtx.fillRect(p.x/4,p.y/4,p.w/4,1);
 }
 maskCtx.globalAlpha=1;maskReady=true;
}

function pulseHarness(c,rhythm){
 const t=growth();if(!t||reduce||!settings.beat)return;
 // Resample the same photographed leads that received the tissue treatment.
 // Only the jacket swells. Both ends stay firmly under the metal ferrules.
 const power=t*t*settings.beat*.01;
 for(const v of veins){
  for(let j=0;j<v.rows.length;j+=3){
   const height=Math.min(3,v.rows.length-j),row=v.rows[j];
   if(labBench&&!circuit&&row.y>=330-monitorLift-3)break;
   if(circuit&&row.x<1034&&row.x+row.w>566)continue;
   const cycle=clock*(.65+.28*t)-row.y/400+v.sign*.09+v.offset*.06;
   const beat=rhythm?rhythm.heart:Math.max(0,Math.cos(2*Math.PI*cycle))**6;
   const expansion=power*row.fade*(.4+3.6*beat);
   c.drawImage(base,row.x,row.y,row.w,height,row.x-expansion,row.y,row.w+expansion*2,height);
  }
 }
}

// All hoses share a centerline with their vascular sheaths and optical highlights.
function conduit(sign,k,top){
 const pts=[];
 for(let j=0;j<=48;j++){
  const t=j/48,u=1-t;
  if(circuit&&top){
   const end=sign<0?415+24*k:1085+19*k;
   const start=sign<0?[400,482,516][k]:[1156,1220,1249][k];
   const sag=sign<0?[37,-15,17][k]:[9,-32,24][k];
   const x=start+(end-start)*t*t*(3-2*t)+sag*Math.sin(t*Math.PI)*u;
   const bottom=sign<0?88:184;
   pts.push([x,-65+(bottom+65)*t]);continue;
  }
  const x=top?217+16*k+122*t*u*u+267*t*t*u+105*t*t*t:
    336+(k-1)*24+(socketOffset-336)*t*t*(3-2*t)+(10+10*k)*16*t*t*u*u;
  const y=top?-95*u*u*u+165*t*u*u+549*t*t*u+350*t*t*t-(labBench?monitorLift*t:0):485+t*(deckLip+8-485);
  pts.push([800+sign*x,y]);
 }
 return pts;
}
function arc(c,pts,col,w){
 c.beginPath();c.moveTo(...pts[0]);for(const p of pts.slice(1))c.lineTo(...p);
 c.lineJoin='round';c.strokeStyle=col;c.lineWidth=w;c.stroke();
}
function cable(c,pts,width,texture){
 arc(c,pts,'#07090c',width+3);
 // Cross-sections of real coax, mapped along the lead with subpixel overlap.
 for(let k=1;k<pts.length;k++){
  const a=pts[k-1],b=pts[k],dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy);
  c.save();c.translate(...a);c.rotate(Math.atan2(dy,dx));
  c.drawImage(texture,(k-1)*16,0,16,64,-.75,-width/2,length+1.5,width);c.restore();
 }
}
function crt(c,sign){
 const x=800+sign*336;
 c.save();c.shadowColor='#000c';c.shadowBlur=13;c.shadowOffsetY=7;
 if(labBench){
  // Keep both photographed endcaps and the control knob undistorted.
  const {x:left,w}=previews[sign<0?0:1],m=img.monitor;
  const y=330-monitorLift,h=178;
  c.drawImage(m,0,0,100,m.height,left,y,50,h);
  c.shadowColor='transparent';
  c.drawImage(m,100,0,205,m.height,left+49,y,w-119,h);
  c.drawImage(m,305,0,m.width-305,m.height,left+w-71,y,71,h);
 }else c.drawImage(img.monitor,x-97,330,194,156);
 c.restore();
 
}
const feeds=[];
function prepareFeeds(){
 for(const side of [-1,1]){
  for(const k of [0,1,2]){
   const pts=conduit(side,k,false),strips=[];
   for(let i=0;i<36;i++){
    const a=pts[i+6],b=pts[i+7],dy=b[1]-a[1],dx=b[0]-a[0];
    strips.push({x:a[0],y:a[1],angle:Math.atan2(-dx,dy),w:k===1?26:16,len:Math.hypot(dx,dy),v:i*2});
   }
   feeds.push({side,k,strips});
  }
 }
}
function wetLive(c){
 const amount=feather((growth()-.23)/.6)*settings.wet/100;
 if(!amount||reduce)return;
 const now=reduce?0:clock;
 c.save();c.globalCompositeOperation='screen';
 for(const {side,k,strips} of feeds){
  if(!livingLead(side,k,false))continue;
  const f=15.5-15.5*Math.cos(now*1.24+side+k*1.38),frame=Math.floor(f);
  const brightness=amount*(k===1?.89:.57);
  for(const p of strips){
   c.globalAlpha=brightness*feather((p.y-519)/40)*feather((694-p.y)/40);
   const w=p.w*(1+.06*Math.sin(now*2-p.v*.04));
   c.save();c.translate(p.x,p.y);c.rotate(p.angle);
   c.drawImage(img.specular,(frame%8)*96,Math.floor(frame/8)*72+p.v,96,2,-w/2,0,w,p.len+.28);
   c.restore();
  }
 }
 c.restore();
}

const jambs=[
 [153,180,193,221,191,472,165,581,147,581],
 [330,232,363,195,385,198,383,556,361,556,330,459],
 [194,221,211,241,210,426,199,469,193,470],
 [308,252,330,231,329,460,321,461,307,430],
 [212,243,222,254,221,395,214,421,211,421]
];
const lens=2.4,photoX=x=>800+(x-254)*lens,photoY=y=>450+(y-364)*lens;
function region(points,i){
 const polygon=points.map((n,k)=>(k%2?photoY:photoX)(n));
 const xs=polygon.filter((_,k)=>k%2===0),ys=polygon.filter((_,k)=>k%2===1),x=Math.min(...xs),y=Math.min(...ys);
 return {x,y,w:Math.max(...xs)-x,h:Math.max(...ys)-y,i,polygon};
}
const faces=jambs.map(region),far=region([234,277,276,277,276,359,234,359],-1);
function doors(){return faces.slice(0,rooms[floor])}
const unlocked=i=>i===0||done[floor].has(i-1),cleared=()=>done[floor].size===rooms[floor];
let focusFace=null;
function hallPhoto(c){
 const left=photoX(0),width=508*lens;
 rect(c,0,0,W,H,'#030407');
 c.drawImage(img[3],left,photoY(0),width,816*lens);
 for(const s of [-1,1]){
  const a=c.createLinearGradient(800+s*319,0,800+s*608,0);
  a.addColorStop(0,'#00000000');a.addColorStop(.48,'#00000094');a.addColorStop(1,'#000000');
  rect(c,s===1?1119:0,0,481,H,a);
 }
}
function rotPhoto(c,d){
 c.save();path(c,d.polygon,'#200f1255');c.clip();
 c.globalCompositeOperation='multiply';c.globalAlpha=.65;
 cover(c,img[44],d.x,d.y,d.w,d.h);c.globalCompositeOperation='source-over';c.globalAlpha=1;
 for(let x=0;x<d.w;x+=3)for(let y=0;y<d.h;y+=3){
  const edge=.36+.25*Math.sin(x*.09+Math.sin(y*.038)+d.i)+.22*Math.cos(y*.049+x*.045);
  if(noise(x,y)<edge)rect(c,d.x+x,d.y+y,3,3,noise(y,x)<.22?'#c55a3190':'#09070ac4');
 }
 c.restore();
}
function hallBase(c){
 for(const d of doors())if(done[floor].has(d.i))rotPhoto(c,d);
}
function lightFace(c,d,strong){
 if(d===far){glow(c,800,335,100,cleared()?'#9affc5':'#ffd293',strong?.32:.1);return}
 const liftFace=d===far,spent=done[floor].has(d.i),ready=liftFace?cleared():unlocked(d.i);
 const tint=spent?'#ffa474':ready?'#97ffce':'#f3d3ac';
 const wave=reduce?1:.86+.14*Math.sin(clock*2);
 c.save();c.globalCompositeOperation='screen';c.globalAlpha=strong?.95:.5*wave;
 c.shadowColor=tint;c.shadowBlur=strong?17:8;
 path(c,d.polygon,tint+(strong?'33':'14'),tint,strong?3:1.6);c.shadowBlur=0;
 glow(c,d.x+d.w/2,d.y+d.h*.3,Math.max(18,d.w*.8),tint,strong?.31:.18);c.restore();
}
function hallLive(c){
 liftLight(c);
 const nextDoor=doors().find(d=>!done[floor].has(d.i))||far;
 if(focusFace!==nextDoor)lightFace(c,nextDoor,false);
 const d=focusFace||nextDoor;
 if(focusFace)lightFace(c,d,true);
 const exit=d===far,ready=exit?cleared():unlocked(d.i),spent=done[floor].has(d.i);
 const label=exit?(floor===4?'Final exit':'Elevator'):`${floor+1}.${d.i+1}   ${titles[floor][d.i]}`;
 const state=spent?'RUINED / REPLAY':ready?(exit?'UNLOCKED':'ENTER'):'LOCKED';
 const side=d.x+d.w/2<800?1:-1,x=side===1?54:1546,align=side===1?'left':'right';
 handText(c,state,x,425,32,spent?'#ffa474':ready?'#97ffce':'#dfc3a1',align);
 const words=label.split(' ');let line='',y=468;
 for(const word of words){if((line+word).length>22){handText(c,line.trim(),x,y,38,'#f6eedc',align,370);line='';y+=42}line+=word+' '}
 handText(c,line.trim(),x,y,38,'#f6eedc',align,370);
 if(!exit){const spec=missions.find(m=>m.id===`${floor+1}.${d.i+1}`);for(const id of spec.enemies){y+=36;handText(c,monsters[id]+' / '+attacks[id],x,y,24,'#efa991',align,372)}}
}
const drainDuration=1.65;
function melt(c,t){
 const {source,lanes,liquid,lc,count,depth}=breach,{x,y,w,h,unit:u}=field();
 const p=sat(t/drainDuration),pull=p*(.62+.38*p);
 if(!count)return;
 const flow=1-(1-p)**4,span=Math.min(w*.88,count*u*1.1),pitch=span/count;
 lc.clearRect(0,0,liquid.width,liquid.height);
 let index=0;
 for(let i=0;i<lanes.length;i++){
  const lane=lanes[i];if(!lane.length)continue;
  const start=(w-span)/2+pitch*index++,width=u+(pitch-u)*flow;
  for(let k=0;k<12;k++){
   const f=k/12,sx=(i+f)*u,dx=sx+(start+pitch*f-sx)*flow;
   // Fixed differences in viscosity, not an independent side-to-side oscillation.
   const grain=Math.sin(sx*.084)+.55*Math.cos(sx*.153);
   const height=Math.min(118,(lane.length*.48+depth*.19)*u)*(1+.072*grain);
   const blend=flow+grain*.12*flow*(1-flow);
   for(let j=0;j<lane.length;j++){
    const sy=lane[j]*u,top=sy+(h-height*(j+1)/lane.length-sy)*blend;
    lc.drawImage(source,sx,sy,u/12,u,dx,top,width/12+.58,u+(height/lane.length-u)*blend+.6);
   }
  }
 }
 // Lower bands reach the outlet first. All bands move down from the first frame.
 c.save();c.beginPath();c.rect(x,y,w,h);c.clip();
 const travel=(Math.min(118,depth*.67*u)*1.12+2)*pull,stretch=1+.34*p*(1-p);
 for(let j=0;j<h;j+=2){
  const above=(h-j)*stretch-travel;
  if(above<=0)break;
  const scale=1-pull*(.48+.48*feather(1-above/95));
  c.drawImage(liquid,0,j,w,2,800-w*scale/2,y+h-above,w*scale,2*stretch+.45);
 }
 c.restore();
}
// Half-gap in the 320 px crop, sampled every second source frame. Exclude the garage.
const gaps=[0,0,0,0,15,20,28,34,39,43,47,52,58,66,75,85,99,115,133,151,160,160,160,160,160,160,160,159,145,133,123,113,103,95,88,82,76,71,67,63,59,55,51,47,43,39,36,34,30,27,25,21,17,0,0];
function filmedDoor(index,alpha=1){
 const {x,y,w,h}=field(),gap=gaps[index],sw=160-gap,dw=w*sw/320;
 if(!sw)return;
 g.save();g.globalAlpha=alpha;
 for(const right of [false,true]){
  const dx=right?x+w-dw:x;
  g.drawImage(img.travel,index%8*320+(right?320-sw:0),Math.floor(index/8)*580,sw,580,dx,y,dw,h);
  rect(g,dx,y,dw,h,grad(g,y,h,'#040812d9','#0c1e2ba8','#07142292','#01040ad9'));
  if(gap){const edge=right?dx:dx+dw;rect(g,edge-(right?0:4),y,4,h,'#030407');rect(g,edge+(right?4:-5),y,1,h,'#aebabb')}
 }
 g.restore();
}
const finalRoom=()=>floor===rooms.length-1&&room===rooms[floor]-1;
function daylight(c){
 const {x,y,w,h}=field();
 rect(c,x,y,w,h,grad(c,y,h,'#d0ebee','#fffdf3','#fffbe0','#c5aa84'));
 glow(c,800,y+h*.52,w*.68,'#fffefa',.92);
 for(const side of [-1,1]){
  const edge=800+side*w/2,shade=c.createLinearGradient(edge,0,edge-side*41,0);
  shade.addColorStop(0,'#68594d90');shade.addColorStop(1,'#fffddc00');
  rect(c,edge,y,-side*41,h,shade);
 }
}
function spill(c,amount){
 const {w,h,y}=field();
 for(const s of [-1,1])glow(c,800+s*w*.44,y+h*.55,310,'#fff1bc',amount*.34);
 glow(c,800,y+h,225,'#ffeec6',amount*.28);
}
function liftLight(c){
 const x=photoX(254),y=photoY(289),ready=cleared(),col=ready?'#a4ffcc':'#ffc884';
 glow(c,x,y,ready?63:29,col,ready?.4:.13);
 rect(c,x-14,y-1,28,2.6,col,1.3);
 c.save();c.scale(1,.28);glow(c,x,photoY(367)/.28,54,col,ready?.24:.08);c.restore();
}

const sat=v=>Math.max(0,Math.min(1,v));
function growth(){return (floor+room/rooms[floor]*.85)/4.45}

const materialCache=[];
function material(k){
 if(!materialCache[k]){
  const c=surface(640,512).getContext('2d');cover(c,img['tex'+k],0,0,640,512);
  materialCache[k]=c.getImageData(0,0,640,512).data;
 }
 return materialCache[k];
}
const tissueInks=[[157,190,220],[102,207,147],[114,201,219],[198,115,221],[223,80,94]];
const echoMask=surface(400,225),maskCtx=echoMask.getContext('2d'),echoLayer=surface(400,225),echoCtx=echoLayer.getContext('2d');
let echoPhase=0,previousTick=0,maskReady=false;
function feather(v){
 const f=sat(v);return f*f*(3-2*f);
}
function edgeNoise(x,y,scale){
 const u=x/scale,v=y/scale,a=Math.floor(u),b=Math.floor(v),f=feather(u-a),s=feather(v-b);
 return ((1-f)*noise(a,b)+f*noise(a+1,b))*(1-s)+((1-f)*noise(a,b+1)+f*noise(a+1,b+1))*s-.5;
}
// Each surface follows a centerline on the actual installation. Sample the
// photograph along arc length, not in screen space, so bends carry their grain.
let swollenHall=null;
function tissue(c,opening=null,swollen=false){
 if(!opening&&!swollen){
  maskReady=false;
  if(floor===4){
   if(!swollenHall)swollenHall=surface();
   const peak=swollenHall.getContext('2d');
   peak.drawImage(c.canvas,0,0);
   tissue(peak,null,true);
  }
 }
 const t=growth();if(!t)return;
 const sheet=c.getImageData(0,0,W,H),pixels=sheet.data;
 const mask=!opening&&!swollen&&floor>=3?maskCtx.createImageData(400,225):null;
 const scale=opening?opening.scale/lens:1;
 const swell=swollen?1.26:1;
 const projectX=opening?x=>800+(x-266)*opening.scale:photoX;
 const projectY=opening?y=>opening.y+(y-118)*opening.scale:photoY;
 const tint=tissueInks[floor];
 const mirror=(v,n)=>Math.abs((v|0)%(2*n-2)-n+1);
 function strip(points,radius,kind,delay,seed,scale=1.5){
  radius*=swell*(opening?opening.scale/lens:1);
  const age=sat((t-delay)/(1-delay));if(!age)return;
  const texture=material(kind),isFold=kind===2;
  let length=0;const rows=[];
  for(let k=1;k<points.length;k++){
   const [x,y]=points[k-1],[u,v]=points[k],dx=u-x,dy=v-y,len=Math.hypot(dx,dy);
   if(len<.1)continue;
   rows.push({x,y,dx,dy,len,start:length});length+=len;
  }
  const reach=floor===4?length:length*sat(age*1.37),fadeDist=Math.min(40,length*.19);
  for(const {x,y,dx,dy,len,start} of rows){
   if(start>reach+radius)break;
   const r=radius*1.35,xa=Math.max(0,Math.floor(Math.min(x,x+dx)-r)),xb=Math.min(W-1,Math.ceil(Math.max(x,x+dx)+r)),ya=Math.max(0,Math.floor(Math.min(y,y+dy)-r)),yb=Math.min(H-1,Math.ceil(Math.max(y,y+dy)+r));
   for(let j=ya;j<=yb;j++)for(let i=xa;i<=xb;i++){
    const u=((i-x)*dx+(j-y)*dy)/len;
    if(u<0||u>=len)continue;
    const cross=((j-y)*dx-(i-x)*dy)/len;
    if(Math.abs(cross)>r)continue;
    const pos=u+start,n=edgeNoise(pos,seed*41,14),fine=edgeNoise(pos,cross+seed*57,4);
    const width=radius*(.32+.68*Math.sqrt(age))*(1+.47*n+.21*fine);
    const side=cross/width;
    if(Math.abs(side)>=1)continue;
    const ends=feather(pos/fadeDist)*feather((reach-pos+width*fine)/fadeDist);
    const rim=feather((1-Math.abs(side))/.36)*ends;
    if(!rim)continue;
    const a=mirror(pos*scale+seed*137+fine*3,640),b=mirror(247+seed*33+side*36+n*7,512);
    const offset=4*(isFold?mirror(b,640)+640*mirror(a,512):a+b*640);
    const light=(texture[offset]*.38+texture[offset+1]*.46+texture[offset+2]*.16)/255;
    const grain=kind===0?light:.08+1.12*light;
    const opacity=rim*sat(.32+age*1.9)*(kind===0?light:.91);
    const index=(j*W+i)*4,lum=(pixels[index]+pixels[index+1]+pixels[index+2])/765;
    const bevel=.22+.78*Math.sqrt(1-side*side);
    const gloss=Math.max(0,1-Math.abs(side+.32+n*.3)*6)*(.18+grain*.5)*settings.wet*.94;
    const relief=(.12+grain*1.17)*bevel*(.65+.55*lum);
    const dot=(bayer[(j>>1&3)*4+(i>>1&3)]-7.5)*settings.dither*.015;
    for(let ch=0;ch<3;ch++){
     const target=relief*tint[ch]*(swollen?1.22:1)+gloss*swell+dot;
     pixels[index+ch]+=(target-pixels[index+ch])*opacity;
    }
    if(mask){const at=(j>>2)*1600+(i>>2)*4+3;mask.data[at]=Math.max(mask.data[at],opacity*255)}
   }
  }
 }
 // Around a joint the threads gather into a soft collar, fading back to the
 // underlying metal. Keep individual specimens' natural folds and highlights.
 function collar(cx,cy,rx,ry,kind,delay,seed){
  const a=feather((t-delay)/.32);if(!a)return;
  const photo=material(kind);
  for(let j=Math.max(0,cy-ry);j<Math.min(H,cy+ry);j++)for(let i=cx-rx;i<cx+rx;i++){
   const u=(i-cx)/rx,v=(j-cy)/ry;
   const n=edgeNoise(i,j,11)+edgeNoise(i,j,3)*.35;
   const f=feather((.99-Math.hypot(u,v)+n*.31)/.38)*a;
   if(!f)continue;
   const sample=(mirror(316+u*rx*2.3+seed*31,640)+640*mirror(198+v*ry*2.3+seed*59,512))*4;
   const l=(photo[sample]*.46+photo[sample+1]*.39+photo[sample+2]*.15)/255;
   const relief=sat(l*1.8-.46+n*.13),highlight=Math.max(0,l-.72)*settings.wet*3;
   const at=4*(j*W+i);
   for(let ch=0;ch<3;ch++){
    const value=tint[ch]*(.11+relief*.85)+highlight+photo[sample+ch]*.11;
    pixels[at+ch]+=(value-pixels[at+ch])*f;
   }
   if(mask){const k=(j>>2)*1600+(i>>2)*4+3;mask.data[k]=Math.max(mask.data[k],f*210)}
  }
 }
 
{
  const route=pts=>pts.map(([x,y])=>[projectX(x),projectY(y)]);
  if(floor===4){
   // The feed runs above the lamps, down the outer jambs and into the skirting.
   for(const [i,run] of [
    [[112,125],[146,173],[151,241],[150,366],[146,581],[113,758]],
    [[433,125],[390,182],[386,277],[387,410],[384,556],[444,760]],
    [[153,172],[187,207],[219,244],[236,270]],
    [[394,171],[352,204],[309,239],[274,271]],
    [[142,582],[196,469],[212,423],[234,364]],
    [[389,563],[329,463],[307,428],[275,363]]
   ].entries()){
    strip(route(run),i<2?34:20,3,.66,40+i,1.1);
    strip(route(run),i<2?16:9,2,.73,60+i,1.8);
   }
   strip(route([[246,127],[248,179],[241,215],[250,252],[254,266]]),26,2,.65,31);
   strip(route([[149,347],[130,317],[120,275],[125,238],[145,219]]),12,1,.72,32);
   strip(route([[386,416],[411,383],[414,332],[403,296],[385,280]]),14,1,.72,33);
  }
  // Further lamps branch from the original right-hand conduit.
  strip(route([[365,104],[320,187],[295,232],[272,268]]),12,1,.05,1);
  strip(route([[177,151],[207,205],[224,243],[238,275]]),9,0,.02,2);
  strip(route([[269,155],[261,202],[249,234],[244,258]]),18,2,.29,3);
  for(const d of doors()){
   const p=opening?jambs[d.i].map((n,k)=>k%2?projectY(n):projectX(n)):d.polygon;
   const side=d.i%2,farDoor=d.i>1;
   const rail=side?[[p[2],p[3]],farDoor?[p[4],p[5]]:[p[8],p[9]]]:[[p[0],p[1]],[p[p.length-2],p[p.length-1]]];
   strip(rail,farDoor?6:10,3,.16+d.i*.06,7+d.i);
   collar(Math.round(rail[0][0]),Math.round(rail[0][1]),Math.round((farDoor?14:29)*scale*swell),Math.round((farDoor?24:48)*scale*swell),4,.45,7+d.i);
   strip([[p[0],p[1]],[p[2],p[3]]],farDoor?6:10,4,.42,d.i+20);
  }
  for(const s of [-1,1]){
   strip(route([[254,274],[254+22*s,274],[254+22*s,358]]),5,3,.64,8+s);
   strip(route([[254+87*s,553],[254+49*s,449],[254+22*s,360]]),9,0,.42,16+s);
  }
 }
 if(opening)c.putImageData(sheet,0,0,Math.ceil(opening.x),Math.ceil(opening.y),Math.floor(opening.x+opening.w)-Math.ceil(opening.x),Math.floor(opening.y+opening.h)-Math.ceil(opening.y));
 else c.putImageData(sheet,0,0);
 if(mask){maskCtx.putImageData(mask,0,0);maskReady=true}
}
function memoryColor(phase){
 const p=phase%5,a=Math.floor(p),blend=.5-.5*Math.cos((p-a)*Math.PI);
 return 'rgb('+tissueInks[a].map((v,k)=>Math.round(v+(tissueInks[(a+1)%5][k]-v)*blend)).join(',')+')';
}
function colorMemory(c){
 const now=performance.now(),dt=Math.min(100,now-previousTick);
 previousTick=now;
 if(!maskReady||!settings.echo)return;
 if(!reduce&&!paused)echoPhase=(echoPhase+dt/6000)%5;
 const sweep=echoCtx.createLinearGradient(0,0,400,180);
 for(let n=0;n<=12;n++)sweep.addColorStop(n/12,memoryColor(echoPhase+n*.29));
 echoCtx.globalCompositeOperation='source-over';echoCtx.fillStyle=sweep;echoCtx.fillRect(0,0,400,225);
 echoCtx.globalCompositeOperation='destination-in';echoCtx.drawImage(echoMask,0,0);
 c.save();c.globalAlpha=(floor===3?.13+room*.06:scene==='hall'?.36:.78+room*.1)*settings.echo/100;
 c.globalCompositeOperation='color';c.drawImage(echoLayer,0,0,W,H);
 c.globalCompositeOperation='screen';c.globalAlpha*=.18;c.drawImage(echoLayer,0,0,W,H);c.restore();
}
function breathe(c){
 if(scene==='hall'&&floor===4&&!reduce&&settings.beat&&swollenHall){
  const phase=(clock*.82)%1;
  const pulse=Math.exp(-((phase-.23)**2)/.008)+.42*Math.exp(-((phase-.46)**2)/.009);
  c.save();c.globalAlpha=pulse*settings.beat/100;
  c.drawImage(swollenHall,0,0);c.restore();
 }
 colorMemory(c);
}
const palette=['#77ffff','#cc90ff','#ffdf52','#ff775f','#ffad68','#ff96c5','#b2e565'];
const stackNames={endless:'O.G.B.M.',sprint:'X(4)-LINES',training:'Training'};
let biology,impact=-1,hint='',hintUntil=0,tint=-1,flashUntil=0,warningId=-1;
const timeText=t=>`${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,'0')}`;
const seconds=t=>Math.max(0,Math.ceil(t))+'s';
export async function loadGallery(renderer){
 biology=renderer;
 await Promise.all(Object.entries(photos).map(async ([key,url])=>{const photo=new Image();photo.src=url;await photo.decode();img[key]=photo}));
 await document.fonts.load('32px "Seb Hand"');prepareFeeds();
}
export function prepare(which,index,options,progress,size){
 scene=which;floor=+missions[index].id[0]-1;room=+missions[index].id[2]-1;
 done=rooms.map(()=>new Set());
 for(const id of progress.completed){const m=missions[id];done[+m.id[0]-1].add(+m.id[2]-1)}
 reduce=options.reduce;settings.dither=options.dither;focusFace=null;maskReady=false;paused=false;
 labBench=!!options.labBench;
 circuit=options.circuit??null;
 if(size){[cols,rows]=size;unit=Math.min(710/rows,420/cols)}
 hintUntil=flashUntil=0;impact=-1;breach=null;
 const c=bg;c.fillStyle='#030407';c.fillRect(0,0,W,H);
 if(scene==='hall')hallPhoto(c);else cover(c,img[scene==='entry'?1:0],0,0,W,H,scene==='room'?.15:.5);
 if(scene==='room'){
  if(labBench){
   const still=backdrop.getContext('2d',{willReadFrequently:true});
   still.drawImage(base,0,0);develop(still);
   rect(still,0,0,W,H,grad(still,0,H,'#0001','#05091b17','#010410cc'));
  }
  deckPhoto(c);
 }
 develop(c);
 if(scene==='room'){roomBase(c);cableTintMask()}
 if(scene==='hall'){hallBase(c);tissue(c)}
 if(scene==='entry'){rect(c,0,0,W,H,grad(c,0,H,'#080e1b63','#10181c00','#000712aa'));glow(c,795,406,178,'#ffd999',.29)}
 g.drawImage(base,0,0);
}
export function targets(){return [...doors(),far].map(d=>({polygon:d.polygon,locked:d===far?!cleared():!unlocked(d.i),label:d===far?(floor===4?'Daylight':'Elevator'):titles[floor][d.i],index:d===far?-1:missions.findIndex(m=>m.id===`${floor+1}.${d.i+1}`)}))}
export function hallFrame(t,focus){clock=t;focusFace=focus===rooms[floor]?far:faces[focus];g.drawImage(base,0,0);breathe(g);hallLive(g);handText(g,`0${floor+1} / ${floors[floor]}`,36,62,46,'#f3e4cd','left');handText(g,`${done[floor].size} of ${rooms[floor]} rooms cleared`,36,106,33,'#9acfbf','left')}
export function event(e,s){
 biology.event(e,s);
 if(e.type==='lock')impact=s.time;
 if(['attack','assist','warning','training','clear'].includes(e.type)){
  const label=e.text||(e.type==='assist'?abilityNames[e.id]:e.type==='clear'?`${e.count} cleared`:attacks[e.id]);
  if(label){hint=label;hintUntil=s.time+1.6}
  if(e.id>=0&&e.type!=='clear'){tint=e.id;flashUntil=s.time+1;warningId=e.type==='warning'?e.id:-1}
 }
}
function livingRack(c,rhythm){
 if(floor<2)return;
 const frame=reduce?0:39-Math.abs(Math.floor(clock*10)%78-39);
 const reach=(floor-1)/3;
 c.save();c.globalAlpha=.33+.46*reach;
 for(const sign of [-1,1]){
  c.save();c.translate(bayCenter(sign)+sign*143,245);c.scale(-sign,1);
  const i=sign<0?frame:39-frame;
  const h=50+reach*84+(rhythm?.heart??0)*6;
  c.drawImage(img.fronds,(i%8)*160,(i>>3)*160,160,160,-41,-5,94,h);
  c.globalCompositeOperation='screen';c.globalAlpha=.28*reach;
  const wet=i%32;
  c.drawImage(img.specular,(wet%8)*96,(wet>>3)*72,96,72,5,8,80,22);
  if(!reduce){
   const steam=(Math.floor(clock*7)+(sign>0?12:0))%24;
   c.globalAlpha=.24*reach;
   c.drawImage(img.steam,steam%6*192,Math.floor(steam/6)*192,192,192,-46,-145,172,193);
  }
  c.restore();
 }
 c.restore();
}
// Fixed noise stock sampled at video cadence, inside the glass only.
let phosphor;
function staticGlass(c,x,y,w,h,r){
 if(!phosphor){
  phosphor=surface(384,288);
  const p=phosphor.getContext('2d'),frame=p.createImageData(384,288);
  for(let i=0;i<frame.data.length;i+=4){
   const v=noise(i>>2,7)*255;
   frame.data[i]=frame.data[i+1]=frame.data[i+2]=v;
   frame.data[i+3]=(i/1536|0)%3?255:72;
  }
  p.putImageData(frame,0,0);
 }
 const f=reduce?0:Math.floor(clock*15);
 c.save();c.beginPath();c.roundRect(x,y,w,h,r);c.clip();
 c.globalAlpha=reduce?.04:.085;c.globalCompositeOperation='screen';c.imageSmoothingEnabled=false;
 c.drawImage(phosphor,(f*31+x)%90,(f*73+y)%108,w,h,x,y,w,h);
 c.restore();
}
function responseStamp(c,id,x,y,color,urgent){
 c.save();c.translate(x,y);c.strokeStyle=color;c.lineWidth=3;c.lineCap='round';
 if(circuit){c.scale(1.22,1.22);c.shadowColor=color+'ac';c.shadowBlur=6;c.lineWidth=3.5}
 if(id===2){
  c.beginPath();c.arc(0,0,17,-.4,4.5);c.stroke();
  path(c,[-10,-22,-3,-16,-12,-10],null,color,3);
  screenLine(c,'4',0,7,19,color,14);
 }else if(id===4){
  path(c,[-23,0,-12,-10,0,-14,12,-10,23,0,12,10,0,14,-12,10,-23,0],null,color,3);
  ellipse(c,0,0,7,7,color);
 }else if(id===3){
  path(c,[-20,-15,0,-21,20,-15,16,6,0,21,-16,6,-20,-15],null,color,3);
  rect(c,-7,-7,14,14,color,2);
 }else{
  // A row with its missing cell and the direction of placement.
  for(let i=0;i<5;i++)rect(c,i*10-24,9,8,8,i===2?'transparent':color,1,color,1);
  path(c,[0,-21,0,3,-7,-5,0,3,7,-5],null,color,3);
 }
 if(urgent)for(let j=-1;j<=1;j++)path(c,[19+j*6,-21+j*4,24+j*10,-31+j*6],null,'#ffe398',3);
 c.restore();
}
function instruments(c,s,spec,down,opts){
 const {readout,actionFirst}=opts;
 const smallPiece=(ctx,id,x,y,w,h)=>biology.portrait(ctx,id,x,y,w,h,clock,opts);
 const gold='#ffcf83',mint='#a0ffda',pale='#ebf8f1',mode=s.config.mode;
 const timer=spec?.time?timeText(Math.ceil(Math.max(0,spec.time-s.time))):timeText(s.time);
 const high=s.danger,id=active(s),locked=!holdEnabled(s);
 const label=(t,x,y,w)=>handText(c,t,x,y,40,'#fff3d9','center',w);
 c.save();
 const n=spec?spec.preview:5,total=readout?preview(s):n;
 const held=labBench?previews[0].center:452,next=labBench?previews[1].center:1124;
 const cy=labBench?173:403;
 if(opts.circuit){
  label('Hold',356,58,79);label('Next',1310,58,125);
  // The physical specimens are above the room, not holes in a CRT.
  opts.circuit.delivery(c,s,smallPiece,opts.reduce);
  opts.circuit.instruments(c,s,readout,opts.reduce,opts.controls,opts.organism);
  for(const y of [553,643])staticGlass(c,72,y,159,33,2);
 }else{
 label('Hold',held,labBench?69:310,145);label('Next',next,labBench?69:310,145);
 if(locked||s.hold===null)screenLine(c,locked?'LOCKED':'EMPTY',held,cy+8,25,locked?gold:pale,122);
 else smallPiece(c,s.hold,held,cy,labBench?163:125,labBench?99:90);
 if(readout?.denied||readout?.swapPulse){
  const hue=readout.denied?'#ff9573':mint;
  c.strokeStyle=hue+'b0';c.lineWidth=2;c.beginPath();c.roundRect(held-88,cy-52,176,104,10);c.stroke();
 }
 }
 const queued=i=>s.queue[i];
 function bonusPair(c,x,start){
  for(let k=0;k<2;k++){
   const cx=x+(k?47:-47);
   screenLine(c,String(start+k+1),cx-31,400,19,'#ffca89',20);
   smallPiece(c,queued(start+k),cx+10,393,56,43);
  }
 }
 if(!opts.circuit){
 const width=labBench?previews[1].glass:130,height=labBench?100:88;
 const first=total===1?width:width*(total<=3?.55:.41);
 const columns=Math.ceil((total-1)/2);
 const slot=columns?(width-first)/columns:0;
 c.save();c.beginPath();c.roundRect(next-width/2,cy-height/2,width,height,8);c.clip();
 smallPiece(c,queued(0),next-(width-first)/2,cy,first-6,height-3);
 for(let i=1;i<total;i++){
  const column=(i-1)%columns,row=Math.floor((i-1)/columns);
  const cx=next-width/2+first+(column+.5)*slot;
  const sy=cy+(total===2?0:(row-.5)*height/2);
  const sh=total===2?height:height/2;
  if(i>=n)rect(c,cx-slot/2+2,sy-sh/2+1,slot-4,sh-2,'#ffdc7a20',4,'#ffdc7a88',1);
  smallPiece(c,queued(i),cx,sy,slot-7,sh-6);
 }
  c.restore();
  if(labBench){
   staticGlass(c,held-89,cy-52,178,104,10);
   staticGlass(c,next-140,cy-52,280,104,10);
  }
 }
 function bank(sign,title,lines){
  if(readout){
   const x=bayCenter(sign)+9;
   const inset=sign<0&&opts.circuit;
   const fascia=opts.circuit&&sign>0;
   if(fascia)rect(c,1290,218,176,32,'#0a1012ed',4);
   handText(c,title,fascia?1378:inset?103:sign<0?167:1491,fascia?244:233,fascia?27:30,sign<0?mint:gold,'center',inset?151:sign<0?239:151);
   const hue=sign<0?readout.ink:readout.threatInk;
   c.save();c.beginPath();c.roundRect(x-96,288,192,169,9);c.clip();
   rect(c,x-96,288,192,169,'#031013');
   glow(c,x,369,132,hue,opts.circuit?.16:.115);
   if(opts.circuit){
    rect(c,x-95,288,190,169,grad(c,288,169,'#ffffff13','#cceee500','#0000','#0007'),9);
    rect(c,x-78,297,156,1,'#e8ffff42');
   }
   const isAction=sign>0&&actionFirst;
   if(isAction&&readout.owner>=0)responseStamp(c,readout.owner,x,332,hue,readout.urgent);
   for(let i=0;i<lines.length;i++)screenLine(c,lines[i],x,(isAction?409:382)+(i-(lines.length-1)/2)*38,opts.circuit?(i?29:34):(i?25:27),i?(isAction?mint:pale):hue,183);
   c.restore();staticGlass(c,x-96,288,192,169,9);return;
  }
  label(title,bayCenter(sign),264,282);c.save();rackPose(c,sign);const x=sign<0?166:1402;
  rect(c,x-104,313,208,146,'#04191c',12);
  lines.forEach((v,i)=>screenLine(c,v,x,393+(i-(lines.length-1)/2)*42,26,i?mint:gold,185));
  if(!readout&&sign===1&&id===2&&s.spit<=s.time&&!spec?.mute){screenLine(c,'CALC +2',x,349,26,pale,182);bonusPair(c,x,n);screenLine(c,seconds(s.activeEnd-s.time),x,448,22,mint,155)}
  c.restore();
 }
 if(readout){
  bank(-1,readout.leftTitle,readout.left);
  bank(1,actionFirst?'Response':'Enemy',actionFirst?readout.response:readout.right);
  handText(c,actionFirst?'Enemy':'Response',1402,541,24,actionFirst?gold:mint,'center',215);
  const lower=actionFirst?readout.right:readout.response;
  const diagram=!actionFirst&&readout.owner>=0;
  if(diagram)responseStamp(c,readout.owner,1324,636,readout.threatInk,readout.urgent);
  c.save();c.beginPath();c.roundRect(1283,566,238,138,34);c.clip();
  if(opts.circuit){
   glow(c,1402,636,133,readout.threatInk,.1);
   if(lower.length>1)rect(c,diagram?1360:1325,650-(lower.length-1)*16,diagram?143:154,1,readout.threatInk+'70');
  }
  lower.forEach((line,i)=>screenLine(c,line,diagram?1431:1402,644+(i-(lower.length-1)/2)*34,opts.circuit?(i?28:31):25,i?(actionFirst?pale:mint):readout.threatInk,diagram?152:204));
  c.restore();
  staticGlass(c,1283,566,238,138,34);
 }else{
 const holdId=s.fromHold?s.piece.id:s.hold;
 const warn=seconds(guardInterval(s)-s.guardElapsed);
 if(locked&&!spec)bank(-1,'Placement',['PRACTICE',`${s.drops} PLACED`,'HOLD OFF']);
 else if(locked&&spec.enemies.includes(6))bank(-1,'Pressure',['ROW IN '+warn,s.guard.length?'LIFT '+seconds(s.guard[0]-s.time):'HOLD LOCKED','CLEAR A ROW']);
 else if(locked)bank(-1,'Placement',['HOLD LOCKED',`${s.drops} PLACED`]);
 else if(s.spit>s.time)bank(-1,'Held assist',['BLOCKED',seconds(s.spit-s.time),'CLEAR A ROW']);
 else if(spec?.mute)bank(-1,'Held assist',['HINTS OFF']);
 else if(!s.config.assists)bank(-1,'Placement',[mode==='training'?'PRACTICE':'CLASSIC',`${s.drops} PLACED`,'ASSISTS OFF']);
 else {
  const goal=3;
  bank(-1,'Held assist',[holdId==null?'EMPTY':abilityNames[holdId],`${s.charge} / ${goal}`,s.fromHold?(s.charge>=goal-1?'DROP TO FIRE':'PLACE NOW'):s.swapped?'PLACE FIRST':s.hold==null?'STORE':'RETRIEVE']);
 }
 if(mode==='training'&&id===-1)bank(1,'Finesse',[`${s.streak} STREAK`,`${s.faults} FAULTS`]);
 else if(spec?.mute)bank(1,'Territory',[`${s.claims.length}/${claimMax(s)} CLAIMS`]);
 else if(locked||s.spit>s.time)bank(1,'Effect',spec?.enemies.includes(3)?['HUNGER',`${s.hunger}/${meal(s)} LINES`,'TOP AT RISK']:['SUPPRESSED']);
 else if(id===2)bank(1,'Effect',[]);
 else if(id>=0)bank(1,'Effect',[abilityNames[id],['DANGER ×1.5','SLOW + LOCK','','','LANDING'][id],seconds(s.activeEnd-s.time)]);
 else bank(1,'Effect',[high?'DANGER':'STANDBY',`${s.lines} LINES`]);
 const alarms=[];
 for(const enemy of spec?.enemies??[]){
  if(enemy===0)alarms.push(s.boost>s.time?'RUSH '+seconds(s.boost-s.time):'RUSH IN '+seconds(s.boostAt-s.time));
  if(enemy===0&&s.boost>s.time&&!spec.enemies.includes(6))alarms.push('ROW IN '+warn);
  if(enemy===1)alarms.push(s.spit>s.time?'BLOCK '+seconds(s.spit-s.time):'SPIT IN '+seconds(s.spitAt-s.time));
  if(enemy===2)alarms.push(`TURNS ${s.turns}/4`,s.penalty<1?'MARKED':'SAFE');
  if(enemy===3&&!locked&&s.spit<=s.time)alarms.push(`HUNGER ${s.hunger}/${meal(s)}`);
  if(enemy===4)alarms.push(s.vision>s.time?'DIM '+seconds(s.vision-s.time):'DIM IN '+seconds(s.visionAt-s.time));
  if(enemy===5)alarms.push('CLAIM '+seconds(s.claimAt-s.time));
  if(enemy===6&&!locked)alarms.push('ROW IN '+warn,s.guard.length?'LIFT '+seconds(s.guard[0]-s.time):'CLEAR A ROW');
 }
 if(alarms.length)label(spec.enemies.includes(2)?'Rotations':'Threats',1404,537,235);
 if(alarms.length<2)alarms.push(high?'DANGER':`${rows-Math.max(s.guard.length,...s.cells.map(v=>rows-v.y),...s.repairs.map(v=>rows-v.y))} ROWS FREE`);
 if(alarms.length<2)alarms.push(mode==='training'?s.feedback||'PRACTICE':`${s.lines} LINES`);
 rect(c,1295,578,218,120,'#061b1c',26);
 alarms.forEach((v,i)=>screenLine(c,v,1404,647+(i-(alarms.length-1)/2)*34,25,i?pale:gold,196));
 }
 const kick=reduce?0:Math.exp((impact-s.time)*3),level=Math.min(1,s.lines/40);
  const signal=down('drop')||down('hold')||down('cw')||down('ccw')||down('flip')||down('left')||down('right')||down('soft');
 const energy=signal?.8:kick;
  const meters=[[117,595],[171,595],[224,595],[278,595],[331,595],[115,681],[168,681],[224,681],[276,681]];
  if(!opts.circuit)meters.forEach(([x,y],i)=>{
   const stroke=readout?.rhythm?.bass??0;
   x-=22;const v=i===0?s.piece.x/(cols-1):i===1?level:Math.min(1,.29+.16*Math.sin(clock*1.8+i)+.39*energy+stroke*(i%2?.18:.33));
   const angle=(v-.5)*1.7,l=22;
   path(c,[x,y,x+l*Math.sin(angle),y-l*Math.cos(angle)],null,'#601a12',2.8);
   if(signal&&i===0)glow(c,x,y-8,25,gold,.4);
  });
 deckSpace(c);label(spec?s.config.circulation?'Building':'Level':mode==='sprint'?'Sprint':'Score',800,747,235);
 rect(c,677,759,246,69,'#05181a',4);
 const top=spec?s.config.circulation?`INTEGRITY ${Math.max(0,Math.ceil(100*(1-s.score/spec.hp)))}%`:`HP ${Math.max(0,spec.hp-s.score)} / ${spec.hp}`:mode==='sprint'?`${s.lines}/40 LINES`:mode==='training'?`${s.streak} STREAK`:String(s.score);
 screenLine(c,top,800,786,25,gold,228);
 const lower=s.config.circulation?`${s.score} / ${spec.hp} PTS`:`${spec?.id??''}  ${timer}`;
 screenLine(c,lower,800,815,25,mint,225);
 if(labBench)staticGlass(c,677,759,246,69,4);
  const pull=down('soft'),dir=Number(down('right'))-Number(down('left'));
 c.save();c.translate(538,826);c.rotate(dir*.34);c.scale(1,pull?.76:1);shadowPhoto(c,switches.lever,-28,-104,56,104,7);c.restore();
 text(c,pull?'SOFT DROP':'◀  MOVE  ▶',538,868,17,pull?'#91ffcd':'#efe4bd');
 const turn=down('ccw')?'CCW':down('flip')?'180°':down('cw')?'CW':'';
 ['hold','rotate','drop'].forEach((k,i)=>{
  const x=capCenter(i),on=k==='rotate'?!!turn:down(k);
  if(on)glow(c,x,813,58,['#68cbaf','#ecb34e','#de5e55'][i],.83);
  c.drawImage(switches['cap'+i],x-32,on?794:782,64,on?38:48);
  if(on)text(c,i===1?turn:'●',x,772,18,'#fff6c4');
 });
 c.restore();
}
function cues(c,s,opts){
 const {x,y,w,h,unit:u}=field(),ghost=bottom(s),echo=active(s)===4;
 if(opts.circuit)opts.landingY=ghost;
 if(ghost>s.piece.y)for(const [i,j] of parts[s.piece.id][s.piece.rot].cells){
  if(ghost+j<0)continue;
  rect(c,x+(s.piece.x+i)*u+1,y+(ghost+j)*u+1,u-2,u-2,echo?'#ffc67850':'#b2fcff12',3,echo?'#ffc36d':opts.contrast?'#fff':'#c2f5edab',opts.contrast||echo?3:1.4);
 }
 const spec=roomRules(s.config);
 if(spec?.enemies.includes(5)||s.claims.length){
  const sx=x+Math.floor(cols/2)*u,sy=y+h-u*2;
  rect(c,sx+2,sy+2,u-4,u-4,'#f5529440',6,'#f792b6',2);
  for(const cell of s.cells)if(s.owners[cell.owner]?.claimed){const a=x+cell.x*u,b=y+cell.y*u;rect(c,a+2,b+2,u-4,u-4,'#84214d52',4,'#ffadc9',2);path(c,[a+3,b+u-3,a+u-3,b+3],null,'#fff5ef',2)}
 }
 if(s.penalty<1)for(const [i,j] of parts[s.piece.id][s.piece.rot].cells){const a=x+(s.piece.x+i)*u,b=y+(s.piece.y+j)*u;path(c,[a+4,b+4,a+u-4,b+u-4],null,'#ffd994',3)}
 if(!opts.readout&&(spec?.enemies.includes(6)&&guardInterval(s)-s.guardElapsed<2||clock<flashUntil&&warningId===6))for(let i=0;i<cols;i++)path(c,[x+(i+.2)*u,y+h-5,x+(i+.5)*u,y+h-13,x+(i+.8)*u,y+h-5],null,'#c9ff80',3);
 if(active(s)===0||s.cells.some(a=>a.y<=rows-14)){
  const line=y+h-14*u;c.save();c.setLineDash([6,7]);path(c,[x,line,x+w,line],null,'#ffcd7a',2);c.restore();
 }
}
// Sweep only existing grid intersections, under the pile and all falling pieces.
// Keep peak brightness bounded even when several waves cross the same dot.
function rippleDots(c,s,x,y,u,waves){
 c.save();c.globalCompositeOperation='lighten';
 function sweep(phase,reverse,color,opacity){
  if(phase>1)return;
  const front=phase*(s.cols+s.rows*.39+4)-2;
  c.fillStyle=color;
  for(let row=1;row<s.rows;row++){
   const center=front-(reverse?s.rows-row:row)*.39;
   const start=Math.max(1,Math.ceil(center-2.5)),end=Math.min(s.cols-1,Math.floor(center+2.5));
   for(let i=start;i<=end;i++){
    const k=1-Math.abs(i-center)/2.5;
    c.globalAlpha=opacity*k*k;
    c.fillRect(x+(reverse?s.cols-i:i)*u-1.7,y+row*u-1.7,3.4,3.4);
   }
  }
 }
 if(!waves.length)sweep((s.time%5)/3,false,'#9ddcd3',.4);
 else for(const wave of waves)sweep(wave.phase,wave.reverse,wave.color,.68);
 c.restore();
}
export function matchFrame(s,opts,down,voice,frozen=false){
 clock=s.time;paused=frozen;const spec=roomRules(s.config);
 g.drawImage(base,0,0);pulseHarness(g,opts.readout?.rhythm);if(!labBench)wetLive(g);breathe(g);
 if(!labBench&&!reduce&&clock<flashUntil){for(const sx of [464,1136])glow(g,sx,484,145,palette[tint],.32*(flashUntil-clock))}
 const pulse=opts.organism;
 const shake=opts.circuit&&!reduce?opts.circuit.shake(clock)*(opts.impactScale??1)*(1+(pulse?.clear??0)*Math.min(2,(pulse?.lines??0)*.35)):0;
 if(shake){
  // Displace only the steel banks, not the well, reticles or CRT typography.
  for(const x of [26,1244])g.drawImage(base,x,252,330,476,x,252+shake,330,476);
 }
 instruments(g,s,spec,down,opts);
 if(labBench){
  if(opts.circuit)drawHoldJar(g,s,opts,biology);
  else livingRack(g,opts.readout?.rhythm);
  // Small exhaust fan recessed in the blank end of each instrument shelf.
  for(const side of [-1,1]){
   const rpm=reduce?0:Math.min(7,Math.floor(clock*6));
   g.save();g.translate(bayCenter(side)+side*127,478);
   ellipse(g,0,0,21,21,'#080d10','#444d49',2);
   g.rotate(side*clock*(reduce?0:5));g.globalAlpha=.73;
   g.drawImage(img.fan,(rpm%4)*256,(rpm>>2)*256,256,256,-19,-19,38,38);g.restore();
  }
 }
 const {x,y,w,h,unit}=field();g.save();g.beginPath();g.rect(x,y,w,h);g.clip();
 if(opts.contrast)rect(g,x,y,w,h,'#0009');
 if(opts.ripples&&!reduce&&s.status==='playing')rippleDots(g,s,x,y,unit,opts.readout.waves);
 if(opts.circuit&&opts.readout.dose>=0&&!reduce&&s.status==='playing'){
  const p=s.piece,k=Math.floor(clock*16)%24;
  g.save();g.globalCompositeOperation='screen';g.globalAlpha=.46;
  g.drawImage(img.steam,k%6*192,Math.floor(k/6)*192,192,192,x+(p.x+parts[p.id][p.rot].w/2-1.6)*unit,y+(p.y-2.8)*unit,3.2*unit,3.3*unit);
  g.restore();
 }
 biology.draw(g,s,x,y,unit,clock,opts,voice);
 if(s.status==='playing')cues(g,s,opts);
 g.restore();
 const reveal=reduce?1:sat(clock*3);g.save();g.globalAlpha=reveal;
 if(spec)screenLine(g,`C0${floor+1} / L0${room+1}`,117,54,26,'#b6c8bc',185);
 else{
  handText(g,stackNames[s.config.mode],36,58,38,'#a2e9cb','left',470);
  handText(g,s.config.assists?'Zany':'Classic',36,109,44,'#fff1d5','left',480);
 }
 g.restore();
 if(!opts.readout&&clock<hintUntil)handText(g,hint,1550,96,37,'#ffda92','right',470);
}
export function foreground(s,opts,ctx=g,coverage){
 if(!opts.circuit)return;
 opts.circuit.tissue(ctx,s,reduce,opts.readout?.rhythm?.heart??0,img,opts.organism,coverage,opts.impactScale??1);
}
export function beginExit(s){
 const {x,y,w,h,unit:u}=field(),bodies=[];
 for(const a of [...s.cells,...s.repairs])if(a.y>=0)bodies.push([a.x,a.y]);
 for(let i=0;i<cols;i++)for(let j=0;j<s.guard.length;j++)bodies.push([i,rows-1-j]);
 const source=surface(Math.ceil(w),Math.ceil(h));source.getContext('2d').drawImage(g.canvas,x,y,w,h,0,0,w,h);
 const wall=surface(),wc=wall.getContext('2d'),banks=labBench&&!reduce?surface():null;
 if(banks){
  const bc=banks.getContext('2d');bc.drawImage(g.canvas,0,0);isolateBanks(bc,threshold());
 }
 if(labBench){
  wc.drawImage(backdrop,0,0);
  wc.drawImage(base,x-20,y-20,w+40,h+40,x-20,y-20,w+40,h+40);
 }else{
  wc.drawImage(g.canvas,0,0);wc.drawImage(base,x,y,w,h,x,y,w,h);
 }
  const entry=surface(),ec=entry.getContext('2d');ec.drawImage(wall,0,0);
 if(finalRoom())daylight(ec);else{
 ec.save();ec.beginPath();ec.rect(x,y,w,h);ec.clip();
 // Keep the real tile lines down to the sill. The near floor spans x=105..458 at y=790.
 const viewHeight=h,viewWidth=w;
 ec.drawImage(img[3],266-viewWidth/2,790-viewHeight,viewWidth,viewHeight,x,y,w,h);
 rect(ec,x,y,w,h,grad(ec,y,h,'#03081066','#06111b08','#06111b14','#04091170'));
 for(const s of [-1,1]){
  const edge=800+s*w/2;
  const shadow=ec.createLinearGradient(edge,0,edge-s*48,0);shadow.addColorStop(0,'#010307ee');shadow.addColorStop(1,'#04080700');
  rect(ec,s<0?edge:edge-48,y,48,h,shadow);

 }
 glow(ec,800,y+h*.60,130,colors[floor],.08);
 ec.restore();
 develop(ec,{x,y,w,h});
 if(floor>=3)tissue(ec,{x,y,w,h,scale:h/viewHeight});
 }
 // Keep each occupied cell's painted pixels, in their original column order.
 const lanes=Array.from({length:cols},()=>[]);
 for(const [i,j] of bodies)lanes[i].push(j);
 const occupied=lanes.filter(a=>a.length);
 for(const lane of occupied)lane.sort((a,b)=>b-a);
 const liquid=surface(Math.ceil(w),Math.ceil(h)),lc=liquid.getContext('2d');
 breach={wall,entry,banks,source,lanes,liquid,lc,count:occupied.length,depth:Math.max(0,...occupied.map(a=>a.length))};
}
export function exitFrame(t){
 const {wall,entry}=breach;
 if(reduce){g.drawImage(entry,0,0);return true}
 const age=t-drainDuration;g.drawImage(age>.4?entry:wall,0,0);
 if(age<0){
  if(breach.banks)retract(g,breach.banks,field(),t);
  melt(g,t);
 }else filmedDoor(Math.min(20,Math.max(0,Math.floor((age-.36)*15))),feather(age/.38));
 if(finalRoom())spill(g,feather((age-.55)/1.1));return age>=1.8;
}
export function threshold(){return {...field(),backdrop,hardware:bench,circuit:!!circuit}}

// Keep the recorded audio as the clock, including after pause/resume.
let filmSurface,filmContext,filmFrame=-1;
export function cinema(reel){
 if(reel.readyState<2)return;
 const t=reel.currentTime,frame=Math.floor(t*25);
 if(frame===filmFrame)return;
 filmFrame=frame;
 if(t<.74){
  const z=reduce?1:1+feather(t/.74)*2;
  g.drawImage(breach?.entry??base,800-800*z,450-360*z-90*(1-feather(t/.74)),W*z,H*z);
  g.globalAlpha=feather(t/.7);rect(g,0,0,W,H,'#fff');g.globalAlpha=1;return;
 }
 if(!filmSurface){filmSurface=surface(800,450);filmContext=filmSurface.getContext('2d',{willReadFrequently:true})}
 const c=filmContext;
 c.drawImage(reel,0,0,800,450);
 const bitmap=c.getImageData(0,0,800,450),p=bitmap.data;
 const strength=settings.dither/100,color=settings.color/100,exposure=.75+.26*settings.light/100;
 const flicker=reduce?0:(noise(frame,1)-.5)*.028;
 let grain=reduce?17:frame+17;
 for(let y=0,k=0;y<450;y++){
  const v=(y-225)/225,row=(y&3)*4;
  for(let x=0;x<800;x++,k+=4){
   const u=(x-400)/400,l=p[k]*.27+p[k+1]*.61+p[k+2]*.12;
   const shade=exposure+flicker-settings.black*.0024*(v*v+u*u);
   grain=Math.imul(grain,1664525)+1013904223|0;
   const a=Math.max(0,l*shade+(grain>>>24)*.044-5.6);
   const value=a+strength*(Math.floor(a/29+(bayer[row+(x&3)]+.5)/16)*29-a);
   for(let n=0;n<3;n++){
    const pigment=1.025-n*.04;
    p[k+n]=7+value*(.87*color+.87*(1-color)*pigment)+(p[k+n]-l)*color*shade;
   }
  }
 }
 c.putImageData(bitmap,0,0);
 if(!reduce&&noise(frame,6)>.9)rect(c,Math.round(noise(frame,4)*800),0,1,450,'#f8edf329');
 const jitter=reduce?0:Math.round((noise(frame,9)-.5)*2);
 g.save();g.imageSmoothingEnabled=false;g.drawImage(filmSurface,-2+jitter,-2,W+4,H+4);g.restore();
 if(t<2){g.globalAlpha=1-feather((t-.74)/1.26);rect(g,0,0,W,H,'#fff');g.globalAlpha=1}
}
