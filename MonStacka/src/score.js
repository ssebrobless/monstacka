import {gravity, active, circ} from './engine.js';
import {missions} from './content.js';
import tracks from './tracks.json' with {type:'json'};

// Adaptive gameplay score. Five original floor songs (music-box motif from the menu theme, pixel-art
// clockwork percussion, slimy glides) with seven friendly and seven hostile parts that join and leave
// on the beat as abilities and enemy effects start and end. Tempo follows gravity and the sim speed.
const LOOK=.105,TICK=25,IDLE=700,STEP=16;
const MAJ=[0,4,7],MIN=[0,3,7];
const clamp=(v,a,b)=>v<a?a:v>b?b:v;

// key: lead tonic midi (motif semitone 12 = one octave above); prog: [root semitone, triad] per bar, bars 0/2 are tonic.
// bass: [step, octave]; kick/snare: steps; hat: step spacing.
const SONGS=[
 {key:60,duty:.25,lp:900,prog:[[0,MIN],[8,MAJ],[0,MIN],[7,MAJ]],
  A:[[0,12],[2,11],[3,12],[6,10],[8,7],[10,5],[12,3]],C:[[0,7],[3,8],[4,7],[6,5],[8,3],[12,0]],
  bass:[[0,0],[3,7],[6,12],[10,0],[15,7]],kick:[0,6,10],snare:[4,12],hat:2},
 {key:62,duty:.5,lp:1100,prog:[[0,MIN],[5,MAJ],[0,MIN],[10,MAJ]],
  A:[[0,0],[2,12],[3,7],[6,3],[8,14],[11,12],[14,9]],C:[[0,14],[3,17],[4,10],[7,9],[8,7],[12,5],[15,7]],
  bass:[[0,0],[3,0],[6,12],[8,0],[11,7],[14,12]],kick:[0,3,8,11],snare:[4,12],hat:2},
 {key:54,duty:.125,lp:1000,prog:[[0,MIN],[1,MAJ],[0,MIN],[10,MAJ]],
  A:[[0,12],[2,13],[3,12],[6,8],[8,7],[10,3],[12,1]],C:[[0,7],[2,8],[4,7],[6,5],[8,3],[10,1],[12,0]],
  bass:[[0,0],[2,0],[4,12],[6,0],[8,0],[10,0],[12,12],[14,0]],kick:[0,4,8,10],snare:[4,12],hat:2},
 {key:57,duty:.25,lp:1400,prog:[[0,MIN],[5,MIN],[0,MIN],[7,MAJ]],
  A:[[0,15],[3,14],[6,12],[8,7],[11,15],[14,14]],C:[[0,12],[3,11],[6,8],[8,7],[11,0],[14,12]],
  bass:[[0,0],[3,0],[4,12],[7,0],[8,0],[11,12],[12,0],[14,0]],kick:[0,3,8,11],snare:[4,12],hat:2,arp:1},
 {key:64,duty:.125,lp:1800,prog:[[0,MIN],[8,MAJ],[0,MIN],[1,MAJ]],
  A:[[0,12],[1,13],[2,12],[4,8],[6,6],[8,5],[12,0]],C:[[0,6],[2,5],[4,3],[6,1],[8,0],[12,-2]],
  bass:[[0,0],[1,12],[2,0],[3,0],[4,12],[6,0],[7,12],[8,0],[9,12],[10,0],[11,0],[12,12],[14,0],[15,12]],
  kick:[0,2,4,8,10,12],snare:[4,12],hat:1,arp:1}
];

for(const song of SONGS) song.prog=song.prog.map(([r,q])=>({r,tones:q.map(i=>r+i)}));
export function createScore(ctx,dest,opts={}){
 const reduced=opts.reduce||(()=>false);
 const hz=m=>440*Math.pow(2,(m-69)/12)*(session&&circ(session)&&deck?.rate?deck.rate:1);
  // 1 s of white noise for percussion and splats
 const nb=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate),nd=nb.getChannelData(0);
 for(let i=0;i<nd.length;i++)nd[i]=Math.random()*2-1;
 const waves={};
 const pulse=d=>waves[d]||(waves[d]=(()=>{
  const re=new Float32Array(48),im=new Float32Array(48);
  for(let n=1;n<48;n++)re[n]=2*Math.sin(n*Math.PI*d)/(n*Math.PI);
  return ctx.createPeriodicWave(re,im);
 })());

 let bus=null,timer=0,running=false,floor=-1,song=SONGS[0],session=null;
 let step=0,next=0,beat=0,row=0,lastTick=-1,lastUpdate=0,live=0;
 let nextRow=0,lastRow=-Infinity;
 let F,H,pressure=1;
 // Shared organism (null when unavailable): drives distortion, phase layers, danger pulse and one-shot cues.
 let O=null,busFx=null,crv=null,cueQ=null,driveAt=0;
 const pv={on:false,phase:1,chain:0,relief:0};
 const status={floor:-1,bpm:0,friendly:0,hostile:0,bass:0,heart:0,turn:0,splash:0,break:false};
 // Schedule ahead for audio, but only show a stroke when it reaches the speakers.
 const strokes=Array.from({length:32},()=>({}));
  let queued=0,heard=0,breakSteps=0,lastBass=-Infinity,lastBeat=-Infinity,lastSplash=-Infinity;
  let secondBeat=Infinity;
 function follow(){
  const t=now()-(ctx.outputLatency||0);
  while(heard<queued){
   const hit=strokes[heard%strokes.length];
   if(hit.at>t)break;
   heard++;
   status.bpm=hit.bpm;status.friendly=hit.friendly;status.hostile=hit.hostile;
   status.break=hit.break;
   if(hit.bass)lastBass=hit.at;
   if(hit.beat)lastBeat=hit.at;
   if(hit.second)secondBeat=hit.second;
   if(hit.splash)lastSplash=hit.at;
  }
  const hit=strokes[(heard+strokes.length-1)%strokes.length];
  if(!heard)return;
  const phase=clamp((t-hit.at)/hit.span,0,1);
  status.turn=(hit.index+phase)*Math.PI/8;
  status.bass=Math.exp((lastBass-t)*12);
  status.splash=Math.exp((lastSplash-t)*16);
  const age=t-lastBeat;
  status.heart=Math.exp(-age*10);
  if(t>=secondBeat)status.heart+=.55*Math.exp((secondBeat-t)*14);
 }
 const mk=()=>({want:false,from:Infinity,until:-1});
 function fresh(){F=Array.from({length:7},mk);H=Array.from({length:7},mk)}

 // Blend the exported tail into the first attack once per decoded buffer.
 const prepared=new WeakSet();
 let deck=null,position=0;
 function startRecord(t){
  const buffer=opts.records?.[floor];
  if(!buffer)return;
  const record=tracks[floor],length=60*record.beats/record.bpm;
  if(!prepared.has(buffer)){
   const end=Math.round(length*buffer.sampleRate);
   const fade=Math.min(buffer.length-end,Math.floor(.025*buffer.sampleRate));
   for(let ch=0;ch<buffer.numberOfChannels;ch++){
    const data=buffer.getChannelData(ch);
    for(let j=0;j<fade;j++)data[j]+=(data[end+j]-data[j])*(1-j/fade);
   }
   prepared.add(buffer);
  }
  const src=ctx.createBufferSource(),gain=ctx.createGain();
  src.buffer=buffer;src.loop=true;src.loopEnd=length;
  src.connect(gain);gain.connect(bus);gain.gain.value=0;
  src.start(t,position%length);
  deck={src,gain,rate:0,level:0,sourceBeat:60/record.bpm};
  status.track=record.name;
 }
 function playRecord(t,span,rest){
  if(!deck)startRecord(t);
  if(!deck)return;
  // Fold extreme tempos by octaves so Sedate and fast gravity don't turn
  // the entire record into a drone or a chipmunk voice. Keep the same grid.
  let rate=deck.sourceBeat/beat;
  // Fold the dry clock only. Otherwise a slow spell can jump up an octave.
  const stretch=circ(session)&&active(session)===1?1.6:1;
  rate*=stretch;
  while(rate<.68)rate*=2;
  while(rate>1.36)rate/=2;
  rate/=stretch;
  if(rate!==deck.rate){
   deck.src.playbackRate.setValueAtTime(rate,t);
   deck.rate=rate;
  }
  const level=rest ? 0 : (status.friendly||status.hostile) ? .48 : .66;
  if(level!==deck.level){
   deck.gain.gain.setTargetAtTime(level,t,.014);
   deck.level=level;
  }
  position+=span*rate;
 }
 const soft=()=>reduced()?.55:1;
 const now=()=>ctx.currentTime;

 // ---------- voices ----------
 function out(){return bus}
 // generic oscillator voice with exponential decay, optional vibrato (hz,cents) and lowpass
 function osc(o){
  if(live>48)return;
  const {t,dur,v}=o,g=ctx.createGain(),x=ctx.createOscillator(),d=o.dest||out();
  if(o.wave)x.setPeriodicWave(pulse(o.wave));else x.type=o.type||'triangle';
  x.frequency.setValueAtTime(o.f0,t);
  if(o.f1&&o.f1!==o.f0)x.frequency.exponentialRampToValueAtTime(o.f1,t+(o.glide||dur));
  const atk=o.atk??.004;
  g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(Math.max(.0002,v),t+atk);
  if(o.hold)g.gain.setValueAtTime(Math.max(.0002,v),t+o.hold);
  g.gain.exponentialRampToValueAtTime(.0001,t+dur);
  let tail=x;
  if(o.lp){
   const f=ctx.createBiquadFilter();f.type='lowpass';f.Q.value=o.q||1;
   f.frequency.setValueAtTime(o.lp[0],t);f.frequency.exponentialRampToValueAtTime(Math.max(40,o.lp[1]),t+dur);
   x.connect(f);tail=f;
  }
  if(o.vib){
   const l=ctx.createOscillator(),lg=ctx.createGain();l.frequency.value=o.vib[0];lg.gain.value=o.vib[1];
   l.connect(lg);lg.connect(x.detune);l.start(t);l.stop(t+dur+.05);
  }
  tail.connect(g);g.connect(d);live++;
  x.onended=()=>{live--;g.disconnect()};
  x.start(t);x.stop(t+dur+.05);
 }
 function noise(o){
  if(live>48)return;
  const {t,dur,v}=o,s=ctx.createBufferSource(),f=ctx.createBiquadFilter(),g=ctx.createGain();
  s.buffer=nb;f.type=o.type||'bandpass';f.Q.value=o.q||1;
  f.frequency.setValueAtTime(o.f0,t);if(o.f1)f.frequency.exponentialRampToValueAtTime(o.f1,t+dur);
  g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(Math.max(.0002,v),t+Math.min(.006,dur*.3));
  g.gain.exponentialRampToValueAtTime(.0001,t+dur);
  s.connect(f);f.connect(g);g.connect(out());live++;
  s.onended=()=>{live--;g.disconnect()};
  s.start(t,Math.random()*.5,dur+.02);
 }
 // Two short register writes give the assist chime its octave echo.
 const bell=(m,t,dur,v,oct=0)=>{
  chip(m+oct,t,dur*.8,v*.78,.25);
  chip(m+oct+12,t+.048,dur*.4,v*.3,.125);
 };
 const chip=(m,t,dur,v,duty=.25,lp)=>osc({wave:duty,f0:hz(m),t,dur,v,lp});
 // Triangle portamento preserves the wet wobble between pitches.
 const slime=(f0,f1,t,dur,v,wob=26)=>osc({f0,f1,t,dur,v,atk:.01,vib:[wob,55],lp:[f0*3,f1*2],q:5});
 const bloop=(f,t,v,up=1,dur=.12)=>osc({wave:.25,f0:f*(up?.6:1.5),f1:f*(up?1.5:.55),t,dur,v:v*.72,atk:.006,vib:[34,40]});
 const tick=(t,v,hi)=>{noise({type:'highpass',f0:hi?6500:4200,t,dur:.018,v:v*soft()});osc({type:'square',f0:hi?2400:1500,t,dur:.012,v:v*.35})};
 const kick=(t,v)=>osc({f0:150,f1:42,t,dur:.11,v,atk:.002});
 const snare=(t,v)=>{noise({f0:2200,f1:1400,t,dur:.08,v:v*soft(),q:.7});osc({type:'triangle',f0:230,f1:150,t,dur:.06,v:v*.6})};

 // ---------- layers ----------
 function chordAt(bar){
  return song.prog[bar%4];
 }
 const bassRoot=()=>36+(song.key%12);
 const leadAt=(bar,sb)=>{
  const m=bar%4===0?song.A:bar%4===2?song.C:null;
  if(!m)return null;
  for(const [s,n] of m)if(s===sb)return n;
  return null;
 };

 function base(i,t,sd,hit){
  const bar=i/STEP|0,sb=i%STEP,c=chordAt(bar),K=song.key,B=bassRoot();
  // Trade metal ticks for a paired, muffled heartbeat on the descent.
  const flesh=clamp((floor-1)/3,0,1);
  const tf=O?Math.max(flesh,O.damage*.6):flesh;
  if(!deck&&sb%song.hat===0)tick(t,(sb%4===0?.027:.017)*(1-.8*tf),sb%4!==0);
  if(song.kick.includes(sb))kick(t,deck ? .055 : .21-.16*flesh);
  if(!deck&&song.snare.includes(sb)){
   snare(t+.012,.105-.055*flesh);
   noise({f0:1250,f1:480,t:t+.028,dur:.095,v:.047*soft(),q:2});
  }
  if(flesh&&sb%8===0){
   osc({f0:112,f1:46,glide:.09,t,dur:.24,v:.24*flesh,atk:.012});
   hit.second=t+sd*1.55;
   osc({f0:148,f1:64,glide:.06,t:hit.second,dur:.17,v:.15*flesh,atk:.009});
  }
  // Keep the row pulse, late-floor heartbeat and ability instruments, but
  // don't play a competing lead and bass line over a complete recording.
  if(deck){hit.bass=hit.beat;return}
  // bass
  for(const [s,o] of song.bass)if(s===sb){
   hit.bass=true;
   const f=hz(B+c.r+o);
   osc({type:'triangle',f0:f*1.08,f1:f,glide:.024,t,dur:sd*2.7,v:.23,hold:sd*.72});
   osc({wave:song.duty,f0:f*2,t,dur:sd*1.4,v:.06,lp:[song.lp,210],q:1.6});
  }
  // Short hollow answers in the gaps between the four-bar lead phrases.
  const busy=O&&O.danger>.7; // under heavy danger the decorative layers step aside
  if(!busy&&bar%2&&(sb===3||sb===7||sb===10||sb===15)){
   const f=hz(K+c.tones[sb===7?2:sb===10?1:0]+(bar%4===1?12:0));
   osc({f0:f*.81,f1:f,glide:.025,t,dur:sd*1.65,v:.095,type:'triangle',lp:[f*3,f]});
   if(sb===7||sb===15)bloop(f*.68,t+sd*.48,.042,sb===7,.084);
  }
  // Pulse lead and a quieter interlocking response, with room for the
  // assist voices instead of a sustained pad under every note.
  const l=leadAt(bar,sb);
  if(l!=null)chip(K+l,t,sd*2.7,.105,song.duty);
  if(floor===1&&bar%2&&sb%4===2)chip(K+c.tones[(sb>>2)%3],t,sd*1.6,.07,.125);
  if(floor===2&&sb%4===1)chip(K+c.tones[(sb>>2)%3]+12,t,sd*.95,.052,.5);
  // arpeggio sparkle on later floors
  if(!busy&&song.arp&&sb%2===1&&bar%4!==0&&bar%4!==2)bell(K+12+c.tones[(sb>>1)%3],t,sd*2,.045);
  // pulses of slime between bars
  if(sb===14)bloop(hz(K+c.tones[2]-12),t,.03,bar%2===0);
 }

 const toneAt=(bar,k,o=12)=>song.key+chordAt(bar).tones[k%3]+o;

 const FRIEND=[
  // ALERT: bright climbing pings
  (i,t,sd,sb,bar)=>{if(sb%2===0){const k=sb>>1;chip(toneAt(bar,k,12+12*((k/3|0)%2)),t,sd*1.6,.05,.125)}},
  // SEDATE: slow settling slime glides
  (i,t,sd,sb,bar)=>{if(sb%8===0){const a=hz(toneAt(bar,2,12)),b=hz(toneAt(bar,1,12));slime(a,b,t,sd*8,.07,5);osc({f0:hz(toneAt(bar,0,0)),t,dur:sd*8,v:.04,atk:sd*2})}},
  // CALCULATION: stepped logic sequence
  (i,t,sd,sb,bar)=>{
   if(sb%2===0){chip(toneAt(bar,[0,2,1,2,0,1,2,1][sb>>1],12),t,sd*1.4,.045,.5)}
   else noise({type:'highpass',f0:7000,t,dur:.012,v:.02*soft()});
  },
  // DIGEST: gulping bloops
  (i,t,sd,sb,bar)=>{if([0,3,6,8,11,14].includes(sb))bloop(hz(toneAt(bar,sb%3,0)),t,.09,sb%3===0?0:1,.13)},
  // ECHO GUIDE: sonar echoes of the motif
  (i,t,sd,sb,bar)=>{
   for(const [lag,v] of [[3,.06],[6,.03]]){
    const p=sb-lag,pb=p<0?bar-1:bar,ps=(p+STEP)%STEP,l=pb<0?null:leadAt(pb,ps);
    if(l!=null)osc({f0:hz(song.key+l+12),t,dur:sd*3,v,atk:.01,vib:[6,10]});
   }
  },
  // STITCH: sewing-machine woodblock with rising thread
  (i,t,sd,sb,bar)=>{
   osc({type:'square',f0:sb%2?1800:2300,t,dur:.014,v:.035});
   if(sb%4===0)osc({f0:hz(toneAt(bar,sb>>2,12)),f1:hz(toneAt(bar,sb>>2,24)),t,dur:sd*3,v:.04,atk:.01});
  },
  // GUARD BREAK: stomps and cracks
  (i,t,sd,sb,bar)=>{
   if(sb%4===0){kick(t,.22);noise({f0:3200,f1:900,t,dur:.09,v:.1*soft(),q:.9});osc({wave:.5,f0:hz(toneAt(bar,0,0)),f1:hz(toneAt(bar,0,-12)),t,dur:.1,v:.05})}
   else if(sb%4===2)noise({type:'highpass',f0:5000,t,dur:.03,v:.06*soft()});
   if(sb===15)osc({wave:.125,f0:hz(toneAt(bar,2,24)),f1:hz(toneAt(bar,0,0)),t,dur:sd*2,v:.05});
  }
 ];
 const HOST=[
  // RUSH: sawtooth sixteenths with climbing hats
  (i,t,sd,sb,bar)=>{
   osc({type:'sawtooth',f0:hz(bassRoot()+chordAt(bar).r+(sb%4===3?1:0)),t,dur:sd*.9,v:.05,lp:[900+sb*60,300]});
   if(sb%2===1)noise({type:'highpass',f0:7000,t,dur:.02,v:.04*soft()});
  },
  // SPIT: wet splats
  (i,t,sd,sb,bar)=>{
   if([2,6,10,14].includes(sb)){
    noise({f0:1500,f1:260,t,dur:.16,v:.12*soft(),q:7});
    bloop(hz(song.key+chordAt(bar).r+(sb===14?-5:-12)),t,.08,0,.16);
   }else if(sb===11)bloop(hz(song.key+chordAt(bar).r-7),t,.05,1,.1);
  },
  // PREDICTION: tolling tritone and marking ticks
  (i,t,sd,sb,bar)=>{
   if(sb%4===0){const r=song.key+chordAt(bar).r+(sb%8===4?6:0)-12;bell(r,t,sd*6,.1);}
   if(sb%2===1)osc({type:'square',f0:sb%4===1?3100:2300,t,dur:.01,v:.03});
  },
  // HUNGER: chomps and gulps
  (i,t,sd,sb,bar)=>{
   if(sb%4===0){osc({type:'sawtooth',f0:hz(bassRoot()+chordAt(bar).r+12),f1:hz(bassRoot()+chordAt(bar).r-12),t,dur:sd*2.5,v:.08,lp:[1200,150],q:4});noise({type:'lowpass',f0:1200,f1:200,t,dur:.1,v:.1*soft()})}
   else if(sb%4===2)slime(hz(bassRoot()+chordAt(bar).r+7),hz(bassRoot()+chordAt(bar).r+19),t,sd*2,.07,18);
  },
  // VISION: blurred detuned shimmer
  (i,t,sd,sb,bar)=>{
   if(sb%8===0){
    const r=song.key+chordAt(bar).r;
    for(const dc of [-38,0,41])osc({f0:hz(r),t,dur:sd*8,v:.025,atk:sd*3,vib:[5.5,dc+30],type:'sine'});
    osc({f0:hz(r+25),f1:hz(r+24.5),t,dur:sd*8,v:.012,atk:sd*4,vib:[7,40]});
   }
  },
  // CLAIM: creeping chromatic crawl with a sticky squelch
  (i,t,sd,sb,bar)=>{
   if(sb%4===0){
    const k=(sb>>2)+bar*4,m=bassRoot()+chordAt(bar).r+[0,1,0,-1][k%4];
    osc({type:'sawtooth',f0:hz(m),f1:hz(m+(k%2?2:-1)),t,dur:sd*3.5,v:.07,lp:[1800,180],q:9,glide:sd*3});
   }
  },
  // PRESSURE: hammer quarters and a rising shove
  (i,t,sd,sb,bar,pw)=>{
   const w=pw||1;
   if(sb%4===0){osc({wave:.5,f0:hz(bassRoot()+chordAt(bar).r-12),f1:hz(bassRoot()+chordAt(bar).r-24),t,dur:sd*3,v:.09*w,atk:.002});noise({type:'lowpass',f0:600,f1:120,t,dur:.12,v:.1*soft()})}
   if(sb===0)noise({f0:180,f1:2600,t,dur:sd*15,v:.05*soft()*w,q:4});
  }
 ];

 function organic(i,t,sd,sb,bar){
  const c=chordAt(bar),R=bassRoot()+c.r;
  if(O.phase>=2&&sb%8===0)osc({f0:hz(R-12),t,dur:sd*8,v:.04*(O.phase-1),atk:sd*2});
  if(O.phase>=3&&sb%8===0)osc({type:'sawtooth',f0:hz(R+1),t,dur:sd*8,v:.02,atk:sd*3,lp:[500,200],q:2});
  if(O.danger>.25&&sb%4===0)osc({type:'square',f0:hz(R+6),f1:hz(R+5.5),t,dur:sd*2,v:.028*O.danger,lp:[700,200]});
  if(O.danger>.6&&sb%2===1)tick(t,.03*O.danger,true);
  if(O.danger>.85&&sb%8===4)for(const d of [12,18])osc({type:'sawtooth',f0:hz(R+d),t,dur:sd*2,v:.028,lp:[1400,300],q:3});
  if(O.relief>.4&&O.danger<.5&&sb%8===6)bell(song.key+c.tones[2]+12,t,sd*3,.035*O.relief);
 }
 function playCue(c,t,sd,bar){
  const K=song.key;
  if(c.k==='phase'){
   bell(K+7+12*(c.v-2),t,sd*4,.07);
   noise({f0:300,f1:4000,t,dur:sd*8,v:.04*soft(),q:2});
   if(c.v>=3)osc({type:'sawtooth',f0:hz(bassRoot()+6),f1:hz(bassRoot()),t,dur:sd*6,v:.07,lp:[1500,150],q:4});
  }else if(c.k==='chain'){
   bell(toneAt(bar,c.v-1,12+12*(((c.v-1)/3)|0)),t,sd*2,.07);
  }else{
   [0,4,7,12].forEach((n,j)=>bell(K+n+12,t+j*sd*.7,sd*3,.055));
   noise({type:'bandpass',f0:1800,f1:300,t,dur:sd*5,v:.025*soft(),q:1.5});
  }
 }

 const upTo=(i,n)=>Math.ceil(i/n)*n;
 // is part p sounding at absolute step i
 const on=(p,i)=>i>=p.from&&(p.until<0||i<p.until);

 function sting(kind,t,sd){
  const K=song.key;
  if(!kind){
   [0,7,12].forEach((n,k)=>bell(K+n,t+k*sd*.7,sd*3,.07,12));
  }else{
   osc({type:'sawtooth',f0:hz(bassRoot()+6),f1:hz(bassRoot()),t,dur:sd*3,v:.08,lp:[1500,150],q:4});
   noise({f0:400,f1:90,t,dur:.16,v:.07*soft(),q:3});
  }
 }

 function schedule(i,t,sd,span){
  const bar=i/STEP|0,sb=i%STEP;
  const hit=strokes[queued++%strokes.length];
  hit.at=t;hit.span=span;hit.index=i%STEP;hit.bpm=Math.round(60/beat);
  hit.break=breakSteps>0;
  playRecord(t,span,hit.break);
  hit.friendly=hit.hostile=0;
  hit.bass=false;hit.second=0;
  hit.beat=!hit.break&&(song.kick.includes(sb)||(floor>=2&&sb%8===0));
  hit.splash=!hit.break&&song.snare.includes(sb);
  if(hit.break)breakSteps--;
  else{
   base(i,t,sd,hit);
   if(O){
    organic(i,t,sd,sb,bar);
    if(cueQ&&sb%2===0){playCue(cueQ,t,sd,bar);cueQ=null}
   }
  }
  for(let id=0;id<7;id++){
   const f=F[id],h=H[id];
   if(on(f,i)){hit.friendly|=1<<id;if(i===f.from)sting(0,t,sd);FRIEND[id](i,t,sd,sb,bar)}
   if(on(h,i)){hit.hostile|=1<<id;if(i===h.from)sting(1,t,sd);HOST[id](i,t,sd,sb,bar,pressure)}
  }
 }

 function pump(){
  if(!running)return;
  const n=now();
  if(next<n-.1)next=n+.04;
  if(nextRow<n-.05)nextRow+=Math.ceil((n-nextRow)/row)*row;
  // This quiet tick is the physical row clock, even in half-time. Avoid
  // accumulating a burst if a background tab or suspended device catches up.
  while(nextRow<n+LOOK){
   if(!breakSteps&&nextRow-lastRow>=Math.min(.055,row*.75)){
    tick(Math.max(n,nextRow),.036,false);
    lastRow=nextRow;
   }
   nextRow+=row;
  }
  while(next<n+LOOK){
   const sd=beat/4;
   const span=sd*(step%2?.84:1.16);
   schedule(step,next,sd,span);step++;next+=span;
  }
  if(performance.now()-lastUpdate>IDLE)hold();
 }

 function newBus(){
  bus=ctx.createGain();bus.gain.setValueAtTime(0,now());bus.gain.linearRampToValueAtTime(1.55,now()+.35);bus.connect(dest);
  // parallel clipped send: escalating distortion without touching the dry mix
  if(!crv){crv=new Float32Array(512);for(let i=0;i<512;i++)crv[i]=Math.tanh((i/255.5-1)*7)}
  const hp=ctx.createBiquadFilter(),sh=ctx.createWaveShaper(),dg=ctx.createGain();
  hp.type='highpass';hp.frequency.value=400;sh.curve=crv;dg.gain.value=0;driveAt=0;
  bus.connect(hp);hp.connect(sh);sh.connect(dg);dg.connect(dest);
  busFx=[hp,sh,dg];busFx.dg=dg;
 }
 function drop(b,fade,fx){
  if(!b)return;
  const n=now();b.gain.cancelScheduledValues(n);b.gain.setTargetAtTime(0,n,fade/4);
  setTimeout(()=>{try{b.disconnect();if(fx)for(const x of fx)x.disconnect()}catch{}},fade*1000+120);
 }
 // Loss: stop scheduling, let the notes already queued and the record sag in pitch and fade out.
 function wind(){
  if(!running)return;
  const n=now(),b=bus,fx=busFx;
  if(deck){
   const p=deck.src.playbackRate,r=deck.rate||1;
   p.cancelScheduledValues(n);p.setValueAtTime(r,n);p.exponentialRampToValueAtTime(Math.max(.3,r*.55),n+1.4);
   deck.src.stop(n+1.6);deck=null;status.track=null;
  }
  running=false;clearInterval(timer);timer=0;breakSteps=0;cueQ=null;
  b.gain.cancelScheduledValues(n);b.gain.setValueAtTime(b.gain.value,n);b.gain.setTargetAtTime(0,n,.5);
  if(fx)fx.dg.gain.setTargetAtTime(0,n,.2);
  bus=null;busFx=null;
  setTimeout(()=>{try{b.disconnect();if(fx)for(const x of fx)x.disconnect()}catch{}},2800);
 }
 function begin(){
  if(running)return;
  newBus();running=true;next=now()+.06;
  queued=heard=0;
  lastBass=lastBeat=lastSplash=-Infinity;
  secondBeat=Infinity;
  status.bpm=status.friendly=status.hostile=status.bass=status.heart=status.splash=status.turn=0;
  status.floor=floor;status.break=false;status.track=null;
  timer=setInterval(pump,TICK);
 }
 function hold(){
  if(!running)return;
  if(deck){
   deck.src.stop(now()+.09);
   deck=null;status.track=null;
  }
  running=false;clearInterval(timer);timer=0;breakSteps=0;drop(bus,.08,busFx);bus=null;busFx=null;
 }
 function restart(nextFloor){
  hold();fresh();step=0;lastTick=-1;pv.on=false;cueQ=null;
  position=0;
  floor=nextFloor;song=SONGS[clamp(nextFloor,0,SONGS.length-1)];
 }

 // ---------- engine bridge ----------
 function fireInstant(p){
  p.from=upTo(step,2);
  p.until=p.from+STEP;
 }
 function timed(arr,id,want){
  const p=arr[id];
  if(want&&!p.want){p.want=true;p.from=upTo(step,2);p.until=-1}
  else if(!want&&p.want){p.want=false;p.until=Math.max(p.from+1,upTo(step,2))}
 }

 function update(s,r,fb,accents,cleared=0,org=null){
  const n=performance.now();
  if(!s||s.status!=='playing'){if(s&&s.status==='lost')wind();else hold();lastUpdate=n;return null}
  const rm=s.config?.mode==='campaign'?missions[s.config.room]:null;
  const fl=clamp(rm?+rm.id[0]-1:fb|0,0,SONGS.length-1);
  if(s!==session||s.tick<lastTick||fl!==floor){session=s;restart(fl)}
  lastTick=s.tick;lastUpdate=n;
  O=org;
  if(O){
   if(pv.on){
    if(O.phase>pv.phase)cueQ={k:'phase',v:O.phase};
    else if(O.chain>pv.chain)cueQ={k:'chain',v:O.chain};
    else if(O.phase<pv.phase||(O.relief>.55&&pv.relief<=.55))cueQ={k:'relief'};
   }
   pv.on=true;pv.phase=O.phase;pv.chain=O.chain;pv.relief=O.relief;
  }else pv.on=false;
  const speed=clamp(r||1,.25,4),fall=gravity(s),interval=fall/speed;
  const t=now(),latency=ctx.outputLatency||0;
  const deadline=t+Math.max(0,fall-s.fall)/speed-latency;
  if(!running||interval!==row){
   const start=!running;
   if(start)begin();
   row=interval;
   // Keep the groove playable, using exact octave subdivisions of gravity.
   // A speed change rescales only unscheduled time, not the phrase index.
   const oldBeat=beat;
   const stretch=circ(s)&&active(s)===1?1.6:1;
   beat=row/stretch;
   while(beat<.30)beat*=2;
   while(beat>1.5)beat/=2;
   beat*=stretch;
   if(!start&&!deck)next=t+Math.max(0,next-t)*beat/oldBeat;
   nextRow=deadline;
   if(start){
    lastRow=-Infinity;
    // Phase the opening beat to the next audible row, compensating for the
    // device buffer rather than playing a downbeat one buffer late.
    next=deadline-Math.floor((deadline-t)/beat)*beat;
    if(next-t>beat*.75)next=t;
   }
  }else if(s.fall>0&&deadline>lastRow+row*.5&&Math.abs(nextRow-deadline)>.018){
   // A Hold or a hard drop resets gravity, not the musical phrase. Re-anchor
   // only the row percussion; never replay ticks already in the output buffer.
   nextRow=deadline;
  }
  status.rowsPerMinute=Math.round(60/row);
  status.rowPulse=Math.exp(-13*s.fall/speed);
  const a=active(s);
  for(let id=0;id<7;id++)timed(F,id,a===id&&(id===0||id===1||id===2||id===4));
  timed(H,0,s.boost>s.time);timed(H,1,s.spit>s.time);timed(H,2,s.penalty<1);
  timed(H,4,s.vision>s.time);timed(H,5,s.claims.length>0);
  timed(H,6,s.guard.length>0||s.warned);pressure=1+Math.min(3,s.guard.length)*.2;
  if(accents){
   for(let i=0;i<7;i++)if(accents&(1<<i))fireInstant(F[i]);
   if(accents&128)fireInstant(H[3]);
  }
  // Leave space for the line-clear sample, never silence an ability warning.
  if(cleared>=2)breakSteps=Math.min(4,cleared);
  if(!queued||nextRow<=t+LOOK)pump();
  follow();
  if(busFx){
   const d=O?clamp(.55*O.damage+.4*O.danger-.5*O.relief,0,.6)*.45:0;
   if(Math.abs(d-driveAt)>.01){driveAt=d;busFx.dg.gain.setTargetAtTime(d,t,.3)}
  }
  return status;
 }
 function stop(){hold();session=null}
 return {update,hold,wind,stop};
}
