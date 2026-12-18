import {letters} from './content.js';
import {createScore} from './score.js';
import tracks from './tracks.json' with {type:'json'};

// Web Audio mix: title and chapter loops, 34 monster recordings and live cues.
// Monster ids are 0-based indexes into content.js `letters` (I T O S L J Z).
const BASE='./audio/';
// Per-character envelope: neutral cap (s), attack, release, gain
const ENV=[
  {cap:3.0,atk:.02,rel:.35,gain:1},   // I
  {cap:3.4,atk:.03,rel:.45,gain:.95}, // T
  {cap:3.0,atk:.04,rel:.40,gain:.95}, // O
  {cap:3.4,atk:.02,rel:.40,gain:.95}, // S
  {cap:3.2,atk:.03,rel:.50,gain:.90}, // L
  {cap:2.6,atk:.02,rel:.35,gain:1},   // J
  {cap:2.2,atk:.02,rel:.30,gain:1.05} // Z
];
const SCENES={ // music gain, music lowpass, ambience gain
  home:{m:.55,lp:2200,a:.7},hall:{m:.45,lp:3200,a:1},room:{m:1,lp:18000,a:.8},end:{m:.6,lp:1400,a:.5}
};
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const vol=v=>{v=clamp((+v||0)/100,0,1);return v*v};
const STATES=['dormant','observing','agitated','defensive','wounded','critical','dying'];

export function createSound(initial={}){
  let cfg={master:80,music:70,effects:80,voices:80,ambient:60,reduce:false,...initial};
  let ctx=null,master,comp,musicBus,musicLP,musicDuck,fxBus,alertBus,voiceBus,ambBus,analyser,anaBuf;
  // Routing target for urgent cues (bypasses the busy-effects compressor) and recent-event density.
  let outBus=null;const recent=[];let lastNeutralAt=-1e9,lastImpactAt=-1e9;
  let loading=null,loaded=false;
  const buf={neutral:[],impact:[]};let bgm=null,noiseBuf=null;
  const records=[];
  let scene='home',floor=0,paused=false,stopped=false;
  let music=null,musicOffset=0;
  let amb=null,score=null,scoreOn=false;
  // Shared organism (see normOrg), biological layer and failure state. `ox` is reused in place.
  let bioDuck,bioBus,distHP,distSend,bio=null,bioLast=-1,heartAt=0,heartN=0,po=null,failed=false,orgOn=false,lpAt=0,lastSend=-1;
  const ox={si:0,pressure:0,damage:0,relief:0,clear:0,chain:0,lines:0,phase:1,beat:0,danger:0,k:1};
  const im=()=>clamp(+cfg.impactScale||1,.5,1.5);
  // Instant effects can arrive before the first audio frame. Keep them until
  // the transport takes the next frame, independent of one-shot sound effects.
  let accents=0,cleared=0;
  let neutral=null,impact=null,pendingSpawn=null,pendingImpact=null;
  const last={};let nowActive=0,lastLevel=0,lvT=0;
  const rr={neutral:[0,0,0,0,0,0,0],impact:[0,0,0,0,0,0,0]};

  const t=()=>ctx.currentTime;
  const ready=()=>ctx&&ctx.state!=='closed'&&scene!=='film'&&!stopped;
  const gate=(k,ms)=>{const n=performance.now();if(n-(last[k]||-1e9)<ms)return false;last[k]=n;return true};

  function build(){
    if(ctx)return;
    ctx=new (window.AudioContext||window.webkitAudioContext)({latencyHint:'interactive'});
    master=ctx.createGain();comp=ctx.createDynamicsCompressor();
    comp.threshold.value=-18;comp.knee.value=20;comp.ratio.value=5;comp.attack.value=.006;comp.release.value=.25;
    master.connect(comp);comp.connect(ctx.destination);
    musicLP=ctx.createBiquadFilter();musicLP.type='lowpass';musicLP.frequency.value=18000;
    musicBus=ctx.createGain();musicDuck=ctx.createGain();musicBus.connect(musicLP);musicLP.connect(musicDuck);musicDuck.connect(master);
    // Effects get their own fast compressor so rapid stacking glues together instead of piling up.
    // Escalating distortion: a parallel clipped send of the effects and alert buses (never the recorded voices).
    distHP=ctx.createBiquadFilter();distHP.type='highpass';distHP.frequency.value=320;
    const sh=ctx.createWaveShaper(),cv=new Float32Array(512);
    for(let i=0;i<512;i++)cv[i]=Math.tanh((i/255.5-1)*6);
    sh.curve=cv;distSend=ctx.createGain();distSend.gain.value=0;
    distHP.connect(sh);sh.connect(distSend);distSend.connect(master);
    const fxComp=ctx.createDynamicsCompressor();
    fxComp.threshold.value=-24;fxComp.knee.value=10;fxComp.ratio.value=6;fxComp.attack.value=.003;fxComp.release.value=.14;
    fxBus=ctx.createGain();fxBus.connect(fxComp);fxComp.connect(master);fxComp.connect(distHP);
    alertBus=ctx.createGain();alertBus.connect(master);alertBus.connect(distHP);
    bioDuck=ctx.createGain();bioBus=ctx.createGain();bioDuck.connect(bioBus);bioBus.connect(master);
    const vComp=ctx.createDynamicsCompressor();
    vComp.threshold.value=-22;vComp.knee.value=8;vComp.ratio.value=8;vComp.attack.value=.004;vComp.release.value=.18;
    voiceBus=ctx.createGain();analyser=ctx.createAnalyser();analyser.fftSize=512;anaBuf=new Float32Array(512);
    voiceBus.connect(analyser);voiceBus.connect(vComp);vComp.connect(master);
    ambBus=ctx.createGain();ambBus.connect(master);
    // shared 2 s brown-ish noise
    noiseBuf=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate);
    const d=noiseBuf.getChannelData(0);let l=0;
    for(let i=0;i<d.length;i++){const w=Math.random()*2-1;l=(l+.02*w)/1.02;d[i]=l*3.5}
    // crossfade the loop seam
    const f=2048;for(let i=0;i<f;i++){const k=i/f;d[i]=d[i]*k+d[d.length-f+i]*(1-k)}
    applyMix(true);
  }

  function applyMix(imm){
    if(!ctx)return;
    const s=SCENES[scene]||SCENES.home,at=t(),tc=imm?.001:.15;
    const duck=paused?.3:1,film=scene==='film'||stopped?0:1,fl=failed;
    if(!film){master.gain.cancelScheduledValues(at);master.gain.setValueAtTime(0,at)}
    else master.gain.setTargetAtTime(vol(cfg.master),at,tc);
    musicBus.gain.setTargetAtTime(vol(cfg.music)*.7*(s?s.m:0)*duck*(fl?.35:1),at,fl?.7:tc*2);
    musicLP.frequency.setTargetAtTime(paused?700:fl?300:Math.min(20000,(s?s.lp:18000)*lpOrg()),at,fl?.8:.25);
    bioBus.gain.setTargetAtTime(scene==='room'&&!paused&&!fl?vol(cfg.ambient)*.9:0,at,.2);
    fxBus.gain.setTargetAtTime(vol(cfg.effects)*(cfg.reduce?.7:1)*.8,at,tc);
    alertBus.gain.setTargetAtTime(vol(cfg.effects)*(cfg.reduce?.7:1),at,tc);
    voiceBus.gain.setTargetAtTime(vol(cfg.voices)*.85,at,tc);
    ambBus.gain.setTargetAtTime(vol(cfg.ambient)*.5*(s?s.a:0)*(paused?.3:1)*(fl?.4:1),at,fl?.7:tc*2);
  }
  // A wounded organism muffles the music a little; relief opens it back up.
  const lpOrg=()=>orgOn&&scene==='room'&&!failed?clamp(1-.45*ox.damage+.2*ox.relief,.5,1.15):1;
  // Copy the caller's organism into the shared scratch object, scaled by the lab reaction setting (0 off, 1, 2 strong).
  function normOrg(o){
    const r=cfg.reactions==null?1:+cfg.reactions,mx=o&&o.mix!=null?+o.mix:cfg.organism&&cfg.organism.mix!=null?+cfg.organism.mix:1;
    const k=(r<=0?0:r>=2?1.45:1)*clamp(mx,0,1);
    if(!o||!k){orgOn=false;return false}
    const c=v=>clamp(+v||0,0,1),sc=v=>clamp((+v||0)*k,0,1),si=STATES.indexOf(o.state);
    ox.si=si<0?0:si;ox.pressure=sc(o.pressure);ox.damage=sc(o.damage);ox.relief=sc(o.relief);
    ox.clear=c(o.clear);ox.chain=Math.max(0,o.chain|0);ox.lines=Math.max(0,o.lines|0);
    ox.phase=clamp(o.phase|0||1,1,3);ox.beat=c(o.beat);ox.danger=sc(o.danger);ox.k=k;
    return orgOn=true;
  }

  async function load(){
    if(loading)return loading;
    loading=(async()=>{
      const dec=async u=>{try{const r=await fetch(u);if(!r.ok)return null;return await ctx.decodeAudioData(await r.arrayBuffer())}catch{return null}};
      const jobs=[];
      letters.forEach((L,id)=>{
        buf.neutral[id]=[];buf.impact[id]=[];
        for(const kind of ['neutral','impact']){
          const n=kind==='neutral'?2:(L==='L'?2:3);
          for(let i=0;i<n;i++)jobs.push(dec(`${BASE}monstos/${L.toLowerCase()}-${kind}-${i+1}.mp3`).then(b=>{if(b){b._n=norm(b);buf[kind][id][i]=b}}));
        }
      });
      jobs.push(dec(BASE+'monstacka-bgm.ogg').then(b=>{bgm=b}));
      for(const [i,{file}] of tracks.entries()){
        jobs.push(dec(BASE+file+'.ogg').then(b=>{
          if(b)records[i]=b;
        }));
      }
      await Promise.all(jobs);
      loaded=true;
      if(pendingImpact!==null)playVoice(pendingImpact,'impact');
      if(pendingSpawn!==null)playVoice(pendingSpawn,'neutral');
      pendingImpact=pendingSpawn=null;
      syncMusic();syncAmbience();
    })();
    return loading;
  }
  function norm(b){
    const d=b.getChannelData(0);let pk=1e-6,sq=0;
    for(let i=0;i<d.length;i++){const a=Math.abs(d[i]);if(a>pk)pk=a;sq+=d[i]*d[i]}
    const rms=Math.sqrt(sq/d.length)||1e-6;
    return clamp(Math.min(.8/pk,.11/rms),.4,3);
  }

  // ---------- music ----------
  function syncMusic(){
    if(!ctx||!bgm)return;
    const want=scene!=='film'&&scene!=='end'&&!stopped;
    if(want&&!music){
      const src=ctx.createBufferSource(),g=ctx.createGain();
      src.buffer=bgm;src.loop=true;src.connect(g);g.connect(musicBus);
      g.gain.setValueAtTime(0,t());g.gain.linearRampToValueAtTime(scoreOn?0:1,t()+1.2);
      src.start(0,musicOffset%bgm.duration);
      music={src,g,t0:t(),off:musicOffset%bgm.duration};
    }else if(!want&&music){
      const m=music;music=null;
      musicOffset=(m.off+(t()-m.t0))%bgm.duration;
      m.g.gain.cancelScheduledValues(t());m.g.gain.setTargetAtTime(0,t(),.04);
      try{m.src.stop(t()+.3)}catch{}
    }
  }

  function duck(on){
    if(on===scoreOn)return;scoreOn=on;
    if(!music)return;
    const p=music.g.gain,n=t();
    if(p.cancelAndHoldAtTime)p.cancelAndHoldAtTime(n);else p.cancelScheduledValues(n);
    p.setTargetAtTime(on?0:1,n,on?.35:.7);
  }
  // Brief dip of the music under foreground hits so they stay readable without pumping.
  function dip(depth,hold){
    if(!ctx||!musicDuck)return;
    const n=t();
    // Mix priority: the foreground cue takes music first, the biological layer a step behind it.
    for(const [p,d] of [[musicDuck.gain,depth],[bioDuck.gain,Math.min(1,depth+.2)]]){
      if(p.cancelAndHoldAtTime)p.cancelAndHoldAtTime(n);else p.cancelScheduledValues(n);
      p.setTargetAtTime(d,n,.02);p.setTargetAtTime(1,n+hold,.3);
    }
  }
  function endScore(off){if(score)score.hold();if(off)duck(false);bioLevel(0);po=null}

  // ---------- biological layer ----------
  // Wet murmur, heartbeat and the odd gurgle. Level and rate follow the organism; silent when it is dormant.
  function bioLevel(v){
    if(!bio||Math.abs(v-bioLast)<.001)return;
    bioLast=v;bio.g.gain.setTargetAtTime(v,t(),.4);
  }
  function bioStart(){
    if(bio||!noiseBuf)return;
    const s=ctx.createBufferSource(),f=ctx.createBiquadFilter(),g=ctx.createGain(),l=ctx.createOscillator(),lg=ctx.createGain();
    s.buffer=noiseBuf;s.loop=true;f.type='bandpass';f.frequency.value=260;f.Q.value=2.2;g.gain.value=0;
    l.frequency.value=.21;lg.gain.value=110;l.connect(lg);lg.connect(f.frequency);
    s.connect(f);f.connect(g);g.connect(bioDuck);s.start(0,Math.random()*1.5);l.start();
    bio={s,l,g,f};bioLast=0;
  }
  const thump=(when,v)=>{
    tone('sine',78,46,.13,v,when,bioDuck);
    tone('sine',96,52,.1,v*.7,when+.17,bioDuck);
  };
  const cue=fn=>{outBus=alertBus;try{fn()}finally{outBus=null}};
  function orgTick(){
    if(!ctx)return;
    const o=orgOn&&!failed?ox:null;
    if(!o){bioLevel(0);po=null;if(distSend&&lastSend){lastSend=0;distSend.gain.setTargetAtTime(0,t(),.3)}return}
    bioStart();
    const n=t(),si=o.si,flesh=clamp((floor-1)/3,0,1);
    bioLevel(si<1?0:.006+.022*o.pressure+.02*o.damage);
    if(bio&&gate('bioF',300))bio.f.frequency.setTargetAtTime(300-120*o.damage,n,.5);
    if(si>=2||o.danger>.5){
      const iv=clamp(1.3-.15*si-.4*o.danger,.38,1.3);
      if(heartAt<n-.4)heartAt=n+.05;
      if(n>=heartAt-.1){
        heartN++;
        // dying: the heart stumbles and drops beats; the descent floors already carry their own heartbeat
        if(!(si>=6&&heartN%4===0))thump(Math.max(0,heartAt-n),(.035+.02*si/6+.03*o.danger)*(1-.7*flesh));
        heartAt+=iv*(si>=4?1+.16*Math.sin(heartN*2.3):1)*(si>=6?1.25:1);
      }
    }
    if(si>=3&&gate('gurgle',1400)&&Math.random()<.5){
      const f=170+Math.random()*130;
      tone('sine',f,f*2,.08,.014,0,bioDuck);noise('bandpass',f*3,f,.1,.01,.02,4);
    }
    if(po){
      if(o.phase>po.phase){ // phase transition: riser, sub boom, music dips
        cue(()=>{noise('bandpass',200,3200,.9,.045*o.phase,0,2);tone('sine',55*(1+(o.phase-2)*.2),32,.9,.1+.04*o.phase)});
        dip(.55,.8);
      }else if(o.phase<po.phase||(o.relief>.55&&po.relief<=.55)){ // recovery: exhale and a soft rising chime
        cue(()=>{noise('bandpass',1800,300,.55,.035,0,1.5);tone('sine',523,784,.3,.05,.05);tone('sine',784,1047,.35,.035,.2)});
      }
      if(o.danger>=.6&&po.danger<.6){cue(()=>{tone('sine',58,40,.5,.12);tone('triangle',116,80,.3,.04,.02)});dip(.7,.4)}
      if(si>=5&&po.si<5)cue(()=>{noise('lowpass',700,90,.8,.05);tone('sine',70,36,.8,.1)});
    }else po={};
    po.phase=o.phase;po.relief=o.relief;po.danger=o.danger;po.si=si;
    // Distortion grows with damage and danger and eases off with relief.
    const d=clamp(.55*o.damage+.4*o.danger-.5*o.relief,0,.6)*.5;
    if(Math.abs(d-lastSend)>.01){lastSend=d;distSend.gain.setTargetAtTime(d,n,.25)}
    if(gate('lpOrg',250))musicLP.frequency.setTargetAtTime(Math.min(20000,(SCENES.room.lp)*lpOrg()),n,.4);
  }
  // Failure: the heart slows and stops, the music closes down and falls away, nothing loud.
  function shutdown(){
    if(failed||!ctx)return;
    failed=true;
    if(score)score.wind();
    cue(()=>{
      tone('sine',78,40,.2,.1,.05);tone('sine',96,44,.16,.07,.22);
      tone('sine',70,34,.26,.07,.85);
      tone('sine',130,34,1.5,.1,.05);noise('lowpass',900,90,1.2,.045,.05,.6);
    });
    bioLevel(0);po=null;lastSend=0;
    if(distSend)distSend.gain.setTargetAtTime(0,t(),.3);
    applyMix();
  }

  // ---------- ambience ----------
  function syncAmbience(){
    if(!ctx||!noiseBuf)return;
    const want=scene!=='film'&&!stopped;
    if(amb){
      const a=amb;amb=null;
      a.g.gain.cancelScheduledValues(t());a.g.gain.setTargetAtTime(0,t(),.35);
      setTimeout(()=>{try{a.stop()}catch{}},2200);
    }
    if(!want)return;
    const g=ctx.createGain();g.gain.setValueAtTime(0,t());g.gain.linearRampToValueAtTime(1,t()+1.5);g.connect(ambBus);
    const nodes=[];
    const f=Math.max(0,floor|0),root=55*Math.pow(2,((f*5)%12)/12);
    // air/wind
    const ns=ctx.createBufferSource();ns.buffer=noiseBuf;ns.loop=true;
    const lp=ctx.createBiquadFilter();lp.type='lowpass';
    const base=scene==='hall'?500:scene==='room'?260+Math.min(f,20)*12:scene==='end'?180:380;
    lp.frequency.value=base;lp.Q.value=.7;
    const lfo=ctx.createOscillator(),lg=ctx.createGain();lfo.frequency.value=.07+(f%5)*.02;lg.gain.value=base*.45;
    lfo.connect(lg);lg.connect(lp.frequency);
    const ng=ctx.createGain();ng.gain.value=scene==='home'?.5:.8;
    ns.connect(lp);lp.connect(ng);ng.connect(g);
    ns.start(0,Math.random()*1.5);lfo.start();nodes.push(ns,lfo);
    // drone (room: dissonant fifth-ish tension that grows with floor; hall: soft hum)
    const tone=(fr,gain,detune)=>{
      const o=ctx.createOscillator(),og=ctx.createGain();o.type='sine';o.frequency.value=fr;o.detune.value=detune||0;
      og.gain.value=gain;o.connect(og);og.connect(g);o.start();nodes.push(o);return og;
    };
    if(scene==='room'){
      tone(root,.05,0);tone(root*1.5,.025,-8+f%7);
      const tr=tone(root*2.01,.018+Math.min(f,24)*.0007,5);
      const tl=ctx.createOscillator(),tlg=ctx.createGain();tl.frequency.value=.3+(f%4)*.1;tlg.gain.value=.012;
      tl.connect(tlg);tlg.connect(tr.gain);tl.start();nodes.push(tl);
    }else if(scene==='hall'){tone(root*.5,.05,0);tone(root*.75,.02,6)}
    else if(scene==='home'){tone(root,.03,0);tone(root*2,.012,4)}
    else if(scene==='end'){tone(root*.5,.05,0);tone(root*.75,.03,-5)}
    amb={g,stop(){for(const n of nodes)try{n.stop()}catch{};g.disconnect()}};
  }

  // ---------- generated SFX ----------
  function tone(type,f0,f1,dur,v,when=0,dest,det=0){
    if(nowActive>(outBus?20:14))return;
    const at=t()+when,o=ctx.createOscillator(),g=ctx.createGain();
    o.type=type;o.frequency.setValueAtTime(f0,at);if(det)o.detune.value=det;
    if(f1&&f1!==f0)o.frequency.exponentialRampToValueAtTime(f1,at+dur);
    g.gain.setValueAtTime(.0001,at);g.gain.exponentialRampToValueAtTime(Math.max(.0002,v),at+Math.min(.008,dur*.3));
    g.gain.exponentialRampToValueAtTime(.0001,at+dur);
    o.connect(g);g.connect(dest||outBus||fxBus);nowActive++;
    o.onended=()=>{nowActive--;g.disconnect()};
    o.start(at);o.stop(at+dur+.03);
  }
  function noise(type,f0,f1,dur,v,when=0,q=.8){
    if(nowActive>(outBus?20:14))return;
    const at=t()+when,s=ctx.createBufferSource(),flt=ctx.createBiquadFilter(),g=ctx.createGain();
    s.buffer=noiseBuf;flt.type=type;flt.Q.value=q;
    flt.frequency.setValueAtTime(f0,at);if(f1&&f1!==f0)flt.frequency.exponentialRampToValueAtTime(f1,at+dur);
    g.gain.setValueAtTime(.0001,at);g.gain.exponentialRampToValueAtTime(Math.max(.0002,v),at+Math.min(.01,dur*.3));
    g.gain.exponentialRampToValueAtTime(.0001,at+dur);
    s.connect(flt);flt.connect(g);g.connect(outBus||fxBus);nowActive++;
    s.onended=()=>{nowActive--;g.disconnect()};
    s.start(at,Math.random()*1.5,dur+.03);
  }
  const NOTES=[0,4,7,12,16,19,24];
  const hz=(base,semi)=>base*Math.pow(2,semi/12);

  const URGENT=new Set(['warning','attack','lose','win','charge','relief','released','assist','clear']);
  // Each ability has its own musical signature (alert pings, sedate settle, logic steps, gulps, echoes, stitching, stomp).
  function assistSig(id){
    const b=330;
    switch(id){
      case 0:[0,7,12,19].forEach((s,i)=>tone('square',hz(b,s),0,.07,.03,i*.05));break;
      case 1:tone('sine',620,220,.48,.14);tone('triangle',390,165,.6,.07,.08);break;
      case 2:[5,9,7,12,10,14].forEach((s,i)=>tone('square',hz(b,s),0,.045,.03,i*.04));break;
      case 3:tone('sine',160,320,.11,.11);tone('sine',120,260,.11,.09,.12);noise('bandpass',500,1200,.14,.03,.02,5);break;
      case 4:for(let i=0;i<3;i++)tone('sine',hz(b,12),hz(b,12),.14,.08/(1+i*1.6),i*.16);break;
      case 5:for(let i=0;i<5;i++)tone('square',i%2?1800:2300,0,.014,.03,i*.045);tone('sine',hz(b,0),hz(b,12),.28,.05,.02);break;
      case 6:tone('sine',150,45,.15,.2);noise('highpass',3200,1000,.09,.07);tone('square',hz(b,-12),hz(b,-24),.12,.04,.03);break;
      default:tone('sine',880,1100,.09,.04);
    }
  }
  // Hostile attack colours added to the shared hit: rush, spit, prediction, hunger, vision, claim, pressure.
  function attackSig(id,m){
    switch(id){
      case 0:[0,-2,-4].forEach((s,i)=>tone('sawtooth',hz(300,s),0,.05,.04*m,i*.04));break;
      case 1:noise('bandpass',1600,260,.14,.06*m,0,7);break;
      case 2:tone('triangle',hz(300,0),0,.09,.05*m);tone('triangle',hz(300,6),0,.09,.05*m,.09);break;
      case 3:tone('sawtooth',hz(160,12),hz(160,-12),.18,.06*m);break;
      case 4:for(const c of [-30,0,35])tone('sine',520,500,.3,.03*m,0,undefined,c);break;
      case 5:[0,1,0,-1].forEach((s,i)=>tone('sawtooth',hz(110,s),0,.07,.04*m,i*.06));break;
      case 6:tone('square',hz(90,0),hz(90,-12),.12,.05*m);break;
    }
  }
  function sfx(e){
    const urgent=URGENT.has(e.type);
    outBus=urgent?alertBus:null;
    try{sfxInner(e)}finally{outBus=null}
  }
  // Dense stacking: routine cues thin out as recent event density rises; urgent cues always pass.
  function busy(){
    const n=performance.now();
    while(recent.length&&n-recent[0]>500)recent.shift();
    return recent.length;
  }
  function sfxInner(e){
    const id=Number.isFinite(e.id)?e.id:0;
    const routine=e.type==='move'||e.type==='rotate'||e.type==='hold'||e.type==='spawn'||e.type==='lock'||e.type==='training';
    const dens=busy();
    if(routine&&dens>=7&&e.type!=='lock')return;
    if(routine||e.type==='drop')recent.push(performance.now());
    switch(e.type){
      case 'move':
        if(!gate('move',45)||nowActive>6||dens>=4)return;
        tone('triangle',240,200,.035,.045);break;
      case 'rotate':
        if(!gate('rot',55))return;
        tone('triangle',360,520,.05,dens>=4?.04:.055);break;
      case 'hold':
        if(!gate('hold',80))return;
        tone('sine',300,450,.09,.08);tone('triangle',450,300,.09,.05,.05);break;
      case 'drop':
        if(!gate('drop',90))return;last.dropAt=performance.now();
        {const k=dens>=4?.6:1;
        tone('sine',150,45,.16,.2*k*im());noise('lowpass',1800,200,.12,.12*k*im());
        if(k===1)tone('square',700,300,.025,.025);}
        break;
      case 'lock':
        if(performance.now()-(last.dropAt||0)<120||!gate('lock',90)||dens>=5)return;
        tone('square',170,110,.06,.045*im());noise('bandpass',900,500,.04,.025*im());break;
      case 'spawn':
        if(!gate('spawn',120)||nowActive>5||dens>=4)return;
        tone('sine',hz(300,id*2),hz(300,id*2)*1.4,.07,.025);break;
      case 'clear':{
        // 1 bell, 2 rising pair, 3 arpeggio with a swelling sub, 4 full fanfare with boom. Chains climb a tone per link;
        // a wounded organism sours the chord, relief brightens it.
        const n=clamp(e.count|0||1,1,4),o=orgOn?ox:null,b=262*Math.pow(2,(id%7)/12);
        const ch=clamp(e.chain!=null?e.chain|0:(o?o.chain:0),0,8),lift=Math.min(ch,5)*2;
        const bad=o?clamp(o.damage-o.relief*.6,0,1):0,det=bad*35,f=m=>hz(b,m+lift);
        if(n===1){
          tone('triangle',f(7),0,.3,.1,0,undefined,det);tone('sine',f(19),0,.18,.03,.04);tone('sine',f(-12),0,.16,.08);
        }else if(n===2){
          [0,7,12].forEach((m,i)=>tone('triangle',f(m),0,.22,.1,i*.07,undefined,det));
          tone('sine',f(-12),0,.26,.1);noise('bandpass',1400,500,.08,.04,.02,2);
        }else if(n===3){
          [0,4,7,12].forEach((m,i)=>tone('triangle',f(m),0,.24,.1,i*.06,undefined,det));
          tone('sine',f(-12),f(-5),.5,.13);noise('highpass',2000,7000,.35,.04,0);dip(.6,.5);
        }else{
          [0,4,7,12,16,19].forEach((m,i)=>tone('triangle',f(m),0,.28,.1,i*.05,undefined,det));
          tone('sawtooth',f(24),0,.4,.04,.28,undefined,det);tone('sine',90,30,.6,.22);
          noise('highpass',3000,9000,.5,.06,.08);tone('sine',f(31),0,.4,.04,.36);dip(.45,.9);
        }
        for(let i=0;i<Math.min(ch,4)&&ch>=2;i++)tone('sine',f(24+i*4),0,.12,.04,.25+i*.05);
        if(o&&o.relief>.5)noise('bandpass',1600,300,.5,.03,.1,1.5);
        if(bad>.3)tone('sawtooth',f(-24),f(-26),.3,.04*bad);
        break;}
       case 'charge':tone('triangle',300+120*e.count,455+120*e.count,.12,.12);break;
       case 'relief':noise('bandpass',1500,220,.3,.075);tone('sine',230,440,.18,.09);break;
       case 'released':tone('triangle',470,940,.24,.12);break;
       case 'stored':case 'preserved':tone('sine',440,330,.2,.1);break;
      case 'assist':
        if(!gate('assist',150))return;
        assistSig(e.id);
        break;
      case 'attack':{
        if(!gate('attack',160))return;
        const m=im(),dg=orgOn?1+.3*ox.danger:1;
        noise('bandpass',300,3000,.25,.1*m);tone('sawtooth',120+id*8,50,.3,.09*m*dg);tone('sine',70,40,.35,.16*m);
        attackSig(e.id,m);dip(.7/m>1?.9:.7/m,.3);break;}
      case 'warning':{
        if(!gate('warn',500))return;
        dip(.75,.5);
        if(e.id===6&&e.text==='pressure'){
          noise('bandpass',100,380,.65,.12);
          tone('triangle',72,145,.45,.18);
          break;
        }
        const hi=orgOn?ox.danger:0,f=hz(330,id*1.5)*(1+.1*hi),rd=cfg.reduce;
        tone('triangle',f,f,.11,.1);tone('triangle',f*1.5,f*1.5,.11,.1,.14);
        if(!rd){tone('triangle',f,f,.11,.08,.32);tone('triangle',f*1.5,f*1.5,.14,.08,.46);noise('bandpass',f,f*2,.4,.025,0,3)}
        if(!rd&&hi>.6)tone('triangle',f*1.5,f*1.5,.14,.07,.6);
        break;}
      case 'win':
        [0,4,7,12,16,19,24].forEach((s,i)=>tone('triangle',hz(392,s),0,.35,.1,i*.09));
        tone('sine',hz(196,0),0,1,.12);break;
      case 'lose': // restrained power-down; the heart-stop tail is in shutdown()
        tone('sine',120,30,1.1,.14);tone('sawtooth',170,45,.9,.04,.05);noise('lowpass',1100,100,.8,.05);break;
      case 'training':
        if(!gate('train',200))return;
        tone('sine',660,0,.06,.05);tone('sine',880,0,.08,.05,.07);break;
    }
  }

  // ---------- voices ----------
  function stopVoice(fade=.04){
    pendingSpawn=pendingImpact=null;
    for(const v of [neutral,impact]){
      if(!v)continue;
      const now=t();
      v.gain.gain.cancelScheduledValues(now);
      v.gain.gain.setTargetAtTime(0,now,fade/4);
      v.src.stop(now+fade);
    }
    neutral=impact=null;
  }
  function playVoice(id,kind,index){
    if(!ctx||id<0||id>=letters.length)return false;
    const list=buf[kind][id];
    if(!list?.length)return false;
    const i=index??rr[kind][id]++%list.length;
    const b=list[i],env=ENV[id];
    if(!b)return false;
    // Let the landing ring out while the newly dealt monster starts talking.
    const nowMs=performance.now();
    // Rapid stacking: recorded voices are the most intrusive layer, so thin them.
    const prev=kind==='neutral'?lastNeutralAt:lastImpactAt;
    if(index==null&&nowMs-prev<(kind==='neutral'?450:160))return false;
    const crowd=index==null&&nowMs-prev<900?.7:1;
    if(kind==='neutral')lastNeutralAt=nowMs;else lastImpactAt=nowMs;
    const now=kind==='neutral'&&impact?Math.max(t(),impact.t0+.22):t();
    const src=ctx.createBufferSource(),g=ctx.createGain();
    src.buffer=b;src.connect(g);g.connect(voiceBus);
    const base=b._n*env.gain*(kind==='impact'?.65*im():.55)*crowd;
    const dur=kind==='neutral'?Math.min(b.duration,env.cap):Math.min(b.duration,.7);
    const atk=kind==='neutral'?env.atk:.004,rel=kind==='neutral'?env.rel:Math.min(.08,dur*.4);
    g.gain.setValueAtTime(0,now);g.gain.linearRampToValueAtTime(base,now+atk);
    g.gain.setValueAtTime(base,now+Math.max(atk,dur-rel));g.gain.linearRampToValueAtTime(0,now+dur);
    src.start(now,0,dur+.02);
    const v={src,gain:g,id,t0:now};
    src.onended=()=>{g.disconnect();if(neutral===v)neutral=null;if(impact===v)impact=null};
    if(kind==='neutral')neutral=v;else impact=v;
    lastLevel=0;lvT=0;
    return true;
  }

  function event(e,playEffect=true,organism){
    if(!e||paused)return;
    if(organism!==undefined)normOrg(organism);
    if(e.type==='lose'&&orgOn&&ctx&&scene==='room'&&!stopped)shutdown();
    if(scene==='room'){
      if((e.type==='assist'||e.type==='released')&&[3,5,6].includes(e.id))accents|=1<<e.id;
      if(e.type==='attack'&&e.id===3)accents|=128;
      if(e.type==='clear')cleared=Math.max(cleared,e.count);
      if(playEffect&&ready()&&ctx.state==='running'&&(e.type==='attack'||e.type==='assist'||e.type==='released')&&gate('beacon',850)){
        const attack=e.type==='attack';
        tone('triangle',attack?760:465,attack?480:700,.115,.058,.11);
        tone('sine',attack?570:700,attack?420:930,.095,.045,.235);
      }
    }
    if(!playEffect||!ready())return;
    if(ctx.state==='running')sfx(e);
    // Hard drop also generates a lock. Only lock owns the recorded impact.
    if(e.type==='lock'){
      if(performance.now()-lastImpactAt>=160)stopVoice();
      if(loaded)playVoice(e.id,'impact');
      else pendingImpact=e.id;
    }else if(e.type==='spawn'){
      if(neutral)stopVoice();
      if(loaded)playVoice(e.id,'neutral');
      else pendingSpawn=e.id;
    }else if(e.type==='lose'||e.type==='win'){
      pendingSpawn=null;
      if(neutral)stopVoice();
    }
  }

  const api={
    unlock(){
      if(stopped)return Promise.resolve();
      build();
      const p=ctx.state==='suspended'?ctx.resume().catch(()=>{}):Promise.resolve();
      return Promise.all([p,load()]).then(()=>{applyMix();syncMusic();if(!amb)syncAmbience()});
    },
    set(s){
      cfg={...cfg,...s};applyMix();
    },
    scene(name,fl=0){
      if(!SCENES[name]&&name!=='film')name='home';
      const same=name===scene&&(fl|0)===floor;
      const wasFilm=scene==='film'||scene==='end';
      scene=name;floor=fl|0;
      accents=cleared=0;
      if(failed){failed=false;if(ctx)applyMix()}
      if(name!=='room'||!same){
        stopVoice(.03);recent.length=0;
        lastNeutralAt=lastImpactAt=-Infinity;
      }
      if(name!=='room')endScore(true);
      if(!ctx||same)return;
      applyMix();
      if(wasFilm||name==='film')syncMusic();
      syncAmbience();
    },
    pause(p){
      p=!!p;if(p===paused)return;paused=p;
      if(p){stopVoice(.1);endScore()}
      applyMix();
    },
    event,
    score(s,rate=1,organism){
      if(!ctx||stopped||paused||scene!=='room'||ctx.state!=='running'){endScore();return null}
      normOrg(organism);
      if(failed&&s&&s.status==='playing'){failed=false;applyMix()}
      orgTick();
      if(!score)score=createScore(ctx,musicBus,{reduce:()=>cfg.reduce,records});
      const r=failed?null:score.update(s,rate,floor,accents,cleared,orgOn?ox:null);
      accents=cleared=0;
      if(r)duck(true);
      return r;
    },
    audition(id,kind,index=0){
      if(stopped||scene==='film')return Promise.resolve(false);
      return api.unlock().then(()=>{
        if(stopped||scene==='film')return false;
        stopVoice();
        return playVoice(id|0,kind==='impact'?'impact':'neutral',index|0);
      });
    },
    get voice(){
      const voice=neutral&&neutral.t0<=t()?neutral:impact;
      if(!ctx||!voice||ctx.state!=='running')return {id:-1,level:0};
      const n=performance.now();
      if(n-lvT>8){
        analyser.getFloatTimeDomainData(anaBuf);let s=0;
        for(let i=0;i<anaBuf.length;i++)s+=anaBuf[i]*anaBuf[i];
        const r=clamp(Math.sqrt(s/anaBuf.length)*5,0,1);
        lastLevel=r>lastLevel?r:lastLevel*.8+r*.2;lvT=n;
      }
      return {id:voice.id,level:lastLevel};
    },
    stop(){
      stopped=true;
      if(!ctx)return;
      stopVoice(.03);if(score)score.stop();bio=null;
      try{master.gain.setTargetAtTime(0,t(),.03)}catch{}
      const c=ctx;setTimeout(()=>{if(amb)amb.stop();amb=null;c.close().catch(()=>{})},150);
      music=null;
    }
  };
  return api;
}
