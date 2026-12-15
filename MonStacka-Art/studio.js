(() => {
 const prompts={
  LYS01:['Tongue curl','Does the tongue stay attached as it curls? Inspect the drip separately, then hide the tongue to check the dark gap.','Only if a gap shows: touch up Still → Edit - cavity backing.','The tongue and drip follow the same bend. Keep the top of the tongue fixed.'],
  S01:['Open grin','Watch where the long teeth meet the lips. Do both rows look connected when the grin opens?','If red skin shows between the teeth, edit Still → Edit - cavity backing.','Upper jaw and Lower jaw keep separate enamel, outline and lip layers. Move a whole row rather than repainting teeth.'],
  G01:['Folded ear','Does the tip fold without pulling the root away?','Optional: round the tip on Middle ear → Outer ear.','Leave the attachment at the top alone. Try one fold, not a frame sequence.'],
  D01:['Stitch tension','Check the sewn mouth and both nose movements separately.','Only touch up a thread if it breaks when the seam tightens.','Start with Sewn mouth → Thread and dark ink. The noses have separate groups.'],
  M01:['Eye clench','Does the socket compress without losing the teeth or iris?','If the squeeze looks too flat, ask for a motion change first.','The lids, socket, teeth and eye are in Eye and teeth. Keep the two fluid trails in Still.'],
  A01:['Defensive clench','Watch the teeth, then inspect the nose and narrowing eye.','Only fill visible gaps beneath the teeth.','Edit the cavity in Still, or adjust the enamel inside Teeth.'],
  B01:['Wandering gaze','Follow one pupil. Does the pink beneath it stay clean when it moves?','Only correct a visible hole under one eye.','Choose Gaze 03 to check the large central eye. Its backing is in Still → Eye 03.']
 };
 const cards=Object.keys(prompts).map(id=>shelf.cards.find(c=>c.id===id)).filter(c=>c?.motion);
 if(!cards.length){launch.hidden=true;return}
 const studio=$('#studio'),scrub=$('#scrub'),pick=$('#pick'),full=$('#motion').getContext('2d'),part=$('#part').getContext('2d');
 const key='monstacka.pose-review.v1';let notes={};
 try{notes=JSON.parse(localStorage.getItem(key))||{}}catch{$('#saved').textContent='Use Save feedback before closing.'}
 let card,images,time=0,last,frame,slow=false,hide=false,paused=matchMedia('(prefers-reduced-motion: reduce)').matches,manual=null;
 let jointed=true,loadId=0;
 $('#jointed').onclick=()=>{jointed=true;open(card)};
 $('#single').onclick=()=>{jointed=false;open(card)};
 const votes=[...$('#votes').children];
 let light=false;
 $('#matte').onclick=()=>{
  light=!light;part.canvas.style.background=light?'#d3dbd6':'';
  $('#matte').textContent=light?'Dark backdrop':'Light backdrop';draw();
 };
 function mark(){
  const vote=notes[card.id]?.choice;
  votes.forEach(b=>b.setAttribute('aria-pressed',b.textContent===vote));
  cards.forEach((c,i)=>{const b=$('#cast').children[i];b.setAttribute('aria-pressed',c.id===card.id);b.textContent=c.title+(notes[c.id]?.choice?' ✓':'')});
  $('#progress').textContent=`${cards.filter(c=>notes[c.id]?.choice).length} / ${cards.length} reviewed · ${cards.filter(c=>notes[c.id]?.choice==='I’ll draw').length} to draw`;
 }
 function save(change){notes[card.id]={...notes[card.id],...change,preview:card.motion.version,mode:card.motion.rig?'Rig':'Motion'};mark();try{localStorage.setItem(key,JSON.stringify(notes));$('#saved').textContent='Saved here'}catch{$('#saved').textContent='Download feedback to keep your notes.'}}
 votes.forEach(b=>b.onclick=()=>save({choice:notes[card.id]?.choice===b.textContent?null:b.textContent}));
 $('#thought').oninput=e=>save({note:e.target.value});
 $('#send').onclick=()=>{
  const rows=cards.map(c=>({id:c.id,name:c.title,preview:c.motion.version,...notes[c.id]}));
  const data={review:rows,draw:rows.filter(r=>r.choice==='I’ll draw'),adjust:rows.filter(r=>r.choice==='Adjust motion')};
  const link=make('a');link.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));link.download='MonStacka-motion-feedback.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),15000);
 };
 function phase(offset=0){
  if(manual!==null)return manual;
  const wave=.5-.5*Math.cos((time-offset)*Math.PI*2);
  if(card.id==='A01')return wave**4;
  if(card.id==='M01'||card.id==='G01')return wave**2;
  return wave;
 }
 // Invert the authored pose at rest. At 100% the canvas is the PSD itself.
 function layer(c,p,i){
  if(card.motion.rig)return jointLayer(c,p,images[i],phase,time,manual);
  c.save();
  if(p.transform){
   const [x,y,sx,sy,shear,cx,cy,offset]=p.transform,k=1-phase(offset);
   c.translate(cx+(1-k)*x,cy+(1-k)*y);c.transform(1+k*(1/sx-1),0,-k*shear/(sx*sy),1+k*(1/sy-1),0,0);c.translate(-cx-x,-cy-y);
  }
  c.drawImage(images[i],p.x,p.y);c.restore();
 }
 function view(c,label,x,y,w,h){
  const {width,height}=c.canvas;c.clearRect(0,0,width,height);c.fillStyle=c===part&&light?'#15242a':'#b0e8d6';c.font='24px Segoe UI';c.textAlign='center';c.fillText(label,width/2,37,width-16);
  const z=Math.min((width-44)/w,(height-76)/h);c.save();c.translate(width/2,height/2+20);c.scale(z,z);c.translate(-x-w/2,-y-h/2);
 }
 function draw(){
  if(!images)return;
  const {parts,size}=card.motion,i=+pick.value,p=parts[i],tongue=pick.value==='tongue';
  const whole=pick.value.startsWith('whole:')?pick.value.slice(6):null;
  view(full,hide?'Without selection':'Assembled',0,0,...size);
  parts.forEach((item,j)=>{
   const selected=tongue?item.name.startsWith('Tongue'):whole?item.keys[0]===whole:j===i;
   if(!hide||!selected)layer(full,item,j);
  });full.restore();
  if(tongue){
   view(part,'Tongue · no saliva',140,100,228,226);
   parts.forEach((item,j)=>{if(item.name.startsWith('Tongue /'))layer(part,item,j)});
  }else if(whole){
   view(part,whole,...card.motion.groups.get(whole));
   parts.forEach((item,j)=>{if(item.keys[0]===whole)layer(part,item,j)});
  }else{
   view(part,p.name,...p.bounds);layer(part,p,i);
  }
  part.restore();
  scrub.value=Math.round(phase()*1000);
 }
 function tick(now){time+=Math.min(64,now-last)/(slow?5200:2600);last=now;draw();frame=requestAnimationFrame(tick)}
 function update(){
  cancelAnimationFrame(frame);$('#play').textContent=paused?'Play':'Pause';$('#slow').setAttribute('aria-pressed',slow);$('#solo').textContent=hide?'Show selection':'Hide selection';
  if(!images||studio.hidden||document.hidden)return;draw();last=performance.now();if(!paused)frame=requestAnimationFrame(tick);
 }
 function seek(value){manual=value;paused=true;time=Math.acos(1-2*value)/(2*Math.PI);update()}
 scrub.oninput=()=>seek(scrub.value/1000);$('#rest').onclick=()=>seek(0);$('#pose').onclick=()=>seek(1);
 $('#play').onclick=()=>{paused=!paused;manual=null;update()};$('#slow').onclick=()=>{slow=!slow;update()};$('#solo').onclick=()=>{hide=!hide;draw()};pick.onchange=()=>{hide=false;update()};
 document.addEventListener('visibilitychange',update);
 // Fit both endpoints so the loupe stays fixed when a long tongue or ear extends.
 function bounds(p,image){
  const [dx,dy,sx,sy,h,cx,cy]=p.transform||[0,0,1,1,0,0,0];
  const left=p.x,top=p.y,right=left+image.width,bottom=top+image.height;
  const y0=(top-cy-dy)/sy,y1=(bottom-cy-dy)/sy;
  const x0=Math.min(left,cx+(left-cx-dx-Math.max(h*y0,h*y1))/sx);
  const x1=Math.max(right,cx+(right-cx-dx-Math.min(h*y0,h*y1))/sx);
  const y=Math.min(top,cy+y0);
  return [x0,y,x1-x0,Math.max(bottom,cy+y1)-y];
 }
 async function open(c){
  const ticket=++loadId;
  c=cards.find(item=>item.id===c.id);
  const rig=jointed&&c.rig;
  card=rig?{...c,motion:rig}:c;images=null;cancelAnimationFrame(frame);studio.hidden=false;$('#test').hidden=true;time=0;manual=null;hide=false;
  $('#jointed').disabled=!c.rig;$('#jointed').setAttribute('aria-pressed',!!rig);$('#single').setAttribute('aria-pressed',!rig);
  c=card;
  const [title,look,paint,instructions]=prompts[c.id];
  $('#source').textContent=c.id+' · '+(c.motion.version==='revision'?'Filed PSD':c.file?'Starter · revision is still only':'Starter');
  $('#focus').textContent=title;$('#look').textContent=look;$('#paint').textContent=paint;$('#instructions').textContent=instructions;
  $('#folder').textContent='Finished/'+c.id+'/';$('#thought').value=notes[c.id]?.note||'';mark();
  const type=rig?'Rig':'Motion';
  const dl=$('#getPose');dl.textContent='Get '+type+' PSD';dl.download=rig?.filename||c.id+' - '+type+'.psd';dl.href='Starters/'+dl.download;
  pick.replaceChildren();c.motion.parts.forEach((p,i)=>{const o=make('option',p.name);o.value=i;pick.append(o)});pick.selectedIndex=c.id==='B01'?c.motion.parts.findIndex(p=>p.name==='Gaze 03'):1;
  if(rig){
   pick.selectedIndex=Math.max(0,rig.parts.findIndex(p=>p.name===rigFocus[c.id]));
   $('#paint').textContent='Hide a group to check the skin underneath. If the movement feels off, choose Adjust motion instead of redrawing.';
   $('#instructions').textContent='Edit the resting drawing inside the named Rig groups. The preview bends them automatically. Keep their order and visibility.';
   dl.textContent='Get Clean Rig PSD';
   if(rig.edited){
    $('#source').textContent=c.id+' · Playing '+rig.edited;
    dl.textContent='Get edited PSD';dl.download=rig.edited;dl.href='Finished/'+c.id+'/'+encodeURIComponent(rig.edited);
   }
   if(c.id==='LYS01'){
    const o=make('option','Whole tongue · no saliva');o.value='tongue';pick.prepend(o);pick.value='tongue';
    $('#look').textContent='Check the clean outline at right. Hide selection to inspect the mouth without the tongue or saliva. Choose a bend or drip below to inspect it separately.';
   }
   if(c.id==='S01')$('#look').textContent='The lips and tooth rows follow the same curve. Check the open center and pinned corners. The dark backing is in Skin → Mouth interior.';
  }
  studio.scrollIntoView({block:'start'});
  try{
   const loaded=await Promise.all(c.motion.parts.map(async p=>{const im=new Image();im.src=p.url;await im.decode();return im}));
   if(ticket!==loadId)return;images=loaded;
   if(rig){
    prepareJoints(rig.parts,images);
    rig.groups=new Map();
    for(const item of rig.parts){
     const name=item.keys[0],prior=rig.groups.get(name);
     if(!prior){rig.groups.set(name,item.bounds);continue}
     if(!pick.querySelector(`option[value="whole:${CSS.escape(name)}"]`)){
      const option=make('option','Whole · '+name);option.value='whole:'+name;pick.append(option);
     }
     const [x,y,w,h]=item.bounds,l=Math.min(x,prior[0]),t=Math.min(y,prior[1]);
     rig.groups.set(name,[l,t,Math.max(x+w,prior[0]+prior[2])-l,Math.max(y+h,prior[1]+prior[3])-t]);
    }
   }
   else c.motion.parts.forEach((p,i)=>p.bounds=bounds(p,images[i]));
   update();
  }catch{if(card===c)$('#source').textContent='Missing motion images. Run Refresh catalog.cmd.'}
 }
 cards.forEach(c=>{const b=make('button',c.title);b.onclick=()=>open(c);$('#cast').append(b)});
 $('#advance').onclick=()=>open(cards[(cards.findIndex(item=>item.id===card.id)+1)%cards.length]);
 $('#leave').onclick=()=>{studio.hidden=true;update();render();$('nav').scrollIntoView()};
 $('#cards').addEventListener('click',e=>{if(e.target.dataset.pose)open(cards.find(c=>c.id===e.target.dataset.pose))});
 launch.onclick=()=>open(card||cards[0]);if(location.hash==='#motion')launch.click();
})();
