import {letters} from './content.js';

// Web Audio mix: original BGM + 34 monster recordings + generated SFX/ambience.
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

export function createSound(initial={}){
  let cfg={master:80,music:70,effects:80,voices:80,ambient:60,reduce:false,...initial};
  let ctx=null,master,comp,musicBus,musicLP,fxBus,voiceBus,ambBus,analyser,anaBuf;
  let loading=null,loaded=false;
  const buf={neutral:[],impact:[]};let bgm=null,noiseBuf=null;
  let scene='home',floor=0,paused=false,stopped=false;
  let music=null,musicOffset=null;
  let amb=null;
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
    comp.threshold.value=-14;comp.knee.value=18;comp.ratio.value=4;comp.attack.value=.004;comp.release.value=.2;
    master.connect(comp);comp.connect(ctx.destination);
    musicLP=ctx.createBiquadFilter();musicLP.type='lowpass';musicLP.frequency.value=18000;
    musicBus=ctx.createGain();musicBus.connect(musicLP);musicLP.connect(master);
    fxBus=ctx.createGain();fxBus.connect(master);
    voiceBus=ctx.createGain();analyser=ctx.createAnalyser();analyser.fftSize=512;anaBuf=new Float32Array(512);
    voiceBus.connect(analyser);voiceBus.connect(master);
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
    const duck=paused?.3:1,film=scene==='film'||stopped?0:1;
    if(!film){master.gain.cancelScheduledValues(at);master.gain.setValueAtTime(0,at)}
    else master.gain.setTargetAtTime(vol(cfg.master),at,tc);
    musicBus.gain.setTargetAtTime(vol(cfg.music)*.7*(s?s.m:0)*duck,at,tc*2);
    musicLP.frequency.setTargetAtTime(paused?700:(s?s.lp:18000),at,.25);
    fxBus.gain.setTargetAtTime(vol(cfg.effects)*(cfg.reduce?.7:1),at,tc);
    voiceBus.gain.setTargetAtTime(vol(cfg.voices)*1.2,at,tc);
    ambBus.gain.setTargetAtTime(vol(cfg.ambient)*.5*(s?s.a:0)*(paused?.3:1),at,tc*2);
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
    const want=scene!=='film'&&!stopped;
    if(want&&!music){
      if(musicOffset==null)musicOffset=(Math.random()*bgm.duration*.5)||0;
      const src=ctx.createBufferSource(),g=ctx.createGain();
      src.buffer=bgm;src.loop=true;src.connect(g);g.connect(musicBus);
      g.gain.setValueAtTime(0,t());g.gain.linearRampToValueAtTime(1,t()+1.2);
      src.start(0,musicOffset%bgm.duration);
      music={src,g,t0:t(),off:musicOffset%bgm.duration};
    }else if(!want&&music){
      const m=music;music=null;
      musicOffset=(m.off+(t()-m.t0))%bgm.duration;
      m.g.gain.cancelScheduledValues(t());m.g.gain.setTargetAtTime(0,t(),.04);
      try{m.src.stop(t()+.3)}catch{}
    }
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
  function tone(type,f0,f1,dur,v,when=0,dest){
    if(nowActive>16)return;
    const at=t()+when,o=ctx.createOscillator(),g=ctx.createGain();
    o.type=type;o.frequency.setValueAtTime(f0,at);
    if(f1&&f1!==f0)o.frequency.exponentialRampToValueAtTime(f1,at+dur);
    g.gain.setValueAtTime(.0001,at);g.gain.exponentialRampToValueAtTime(Math.max(.0002,v),at+Math.min(.008,dur*.3));
    g.gain.exponentialRampToValueAtTime(.0001,at+dur);
    o.connect(g);g.connect(dest||fxBus);nowActive++;
    o.onended=()=>{nowActive--;g.disconnect()};
    o.start(at);o.stop(at+dur+.03);
  }
  function noise(type,f0,f1,dur,v,when=0,q=.8){
    if(nowActive>16)return;
    const at=t()+when,s=ctx.createBufferSource(),flt=ctx.createBiquadFilter(),g=ctx.createGain();
    s.buffer=noiseBuf;flt.type=type;flt.Q.value=q;
    flt.frequency.setValueAtTime(f0,at);if(f1&&f1!==f0)flt.frequency.exponentialRampToValueAtTime(f1,at+dur);
    g.gain.setValueAtTime(.0001,at);g.gain.exponentialRampToValueAtTime(Math.max(.0002,v),at+Math.min(.01,dur*.3));
    g.gain.exponentialRampToValueAtTime(.0001,at+dur);
    s.connect(flt);flt.connect(g);g.connect(fxBus);nowActive++;
    s.onended=()=>{nowActive--;g.disconnect()};
    s.start(at,Math.random()*1.5,dur+.03);
  }
  const NOTES=[0,4,7,12,16,19,24];
  const hz=(base,semi)=>base*Math.pow(2,semi/12);

  function sfx(e){
    const id=Number.isFinite(e.id)?e.id:0;
    switch(e.type){
      case 'move':
        if(!gate('move',32)||nowActive>8)return;
        tone('triangle',240,200,.035,.06);noise('bandpass',1800,900,.02,.02);break;
      case 'rotate':
        if(!gate('rot',40))return;
        tone('triangle',360,520,.05,.07);break;
      case 'hold':
        if(!gate('hold',80))return;
        tone('sine',300,450,.09,.08);tone('triangle',450,300,.09,.05,.05);break;
      case 'drop':
        if(!gate('drop',70))return;last.dropAt=performance.now();
        tone('sine',150,45,.18,.28);noise('lowpass',1800,200,.14,.2);
        tone('square',700,300,.025,.04);break;
      case 'lock':
        if(performance.now()-(last.dropAt||0)<90||!gate('lock',60))return;
        tone('square',170,110,.06,.07);noise('bandpass',900,500,.04,.04);break;
      case 'spawn':
        if(!gate('spawn',90)||nowActive>6)return;
        tone('sine',hz(300,id*2),hz(300,id*2)*1.4,.07,.035);break;
      case 'clear':{
        const n=clamp(e.count|0||1,1,4),b=262*Math.pow(2,(id%7)/12);
        for(let i=0;i<n;i++)tone('triangle',hz(b,NOTES[i]),0,.2+.04*i,.1,i*.055);
        tone('sine',hz(b,-12),0,.3,.12);
        if(n>=4){tone('sawtooth',hz(b,24),0,.35,.04,.2);noise('highpass',3000,9000,.4,.05,.1)}
        break;}
       case 'charge':tone('triangle',300+120*e.count,455+120*e.count,.12,.12);break;
       case 'relief':noise('bandpass',1500,220,.3,.075);tone('sine',230,440,.18,.09);break;
       case 'released':tone('triangle',470,940,.24,.12);break;
       case 'stored':case 'preserved':tone('sine',440,330,.2,.1);break;
      case 'assist':
        if(!gate('assist',150))return;
        if(e.id===1){tone('sine',620,220,.48,.14);tone('triangle',390,165,.6,.07,.08)}
        else tone('sine',880,1100,.09,.04);
        break;
      case 'attack':
        if(!gate('attack',160))return;
        noise('bandpass',300,3000,.25,.12);tone('sawtooth',120+id*8,50,.3,.11);tone('sine',70,40,.35,.2);break;
      case 'warning':{
        if(!gate('warn',500))return;
        if(e.id===6&&e.text==='pressure'){
          noise('bandpass',100,380,.65,.12);
          tone('triangle',72,145,.45,.18);
          break;
        }
        const f=hz(330,id*1.5),rd=cfg.reduce;
        tone('triangle',f,f,.11,.1);tone('triangle',f*1.5,f*1.5,.11,.1,.14);
        if(!rd){tone('triangle',f,f,.11,.08,.32);tone('triangle',f*1.5,f*1.5,.14,.08,.46);noise('bandpass',f,f*2,.4,.025,0,3)}
        break;}
      case 'win':
        [0,4,7,12,16,19,24].forEach((s,i)=>tone('triangle',hz(392,s),0,.35,.1,i*.09));
        tone('sine',hz(196,0),0,1,.12);break;
      case 'lose':
        tone('sawtooth',200,40,.9,.12);tone('sine',120,30,1,.2);noise('lowpass',1500,100,.8,.12);break;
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
    const now=kind==='neutral'&&impact?Math.max(t(),impact.t0+.22):t();
    const src=ctx.createBufferSource(),g=ctx.createGain();
    src.buffer=b;src.connect(g);g.connect(voiceBus);
    const base=b._n*env.gain*(kind==='impact'?.9:.75);
    const dur=kind==='neutral'?Math.min(b.duration,env.cap):b.duration;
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

  function event(e){
    if(!e||!ready()||paused)return;
    if(ctx.state==='running')sfx(e);
    // Hard drop also generates a lock. Only lock owns the recorded impact.
    if(e.type==='lock'){
      stopVoice();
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
      const wasFilm=scene==='film';
      scene=name;floor=fl|0;
      if(name!=='room'||!same)stopVoice(.03);
      if(!ctx||same)return;
      applyMix();
      if(wasFilm||name==='film')syncMusic();
      syncAmbience();
    },
    pause(p){
      p=!!p;if(p===paused)return;paused=p;
      if(p)stopVoice(.1);
      applyMix();
    },
    event,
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
      stopVoice(.03);
      try{master.gain.setTargetAtTime(0,t(),.03)}catch{}
      const c=ctx;setTimeout(()=>{if(amb)amb.stop();amb=null;c.close().catch(()=>{})},150);
      music=null;
    }
  };
  return api;
}
