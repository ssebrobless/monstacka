// Lab audio: subtle bubbling / injection / valve cues layered under the normal sound.js mix.
//
// Sources (real recordings, Mixkit Sound Effects Free License: https://mixkit.co/license/#sfxFree);
// trimmed / mono / re-encoded to Ogg Vorbis into ../lab-media by ffmpeg, no other processing:
//   lab-bubble-bed.ogg     Deep water bubbles   https://mixkit.co/free-sound-effects/bubble/  (sfx 1321)
//   lab-bubble-liquid.ogg  Liquid bubble        https://mixkit.co/free-sound-effects/bubble/  (sfx 3000)
//   lab-bubble-small.ogg   Ocean game ... air tank bubble small  (sfx 3018, same category page)
//   lab-pop.ogg            Egg bubble pop       https://mixkit.co/free-sound-effects/bubble/  (sfx 3192), +8 dB
//   lab-valve.ogg          Plastic bubble click https://mixkit.co/free-sound-effects/bubble/  (sfx 1124), +6 dB, limited
//   lab-vent.ogg           Volcanic bubbles wind, 30.0-32.4 s slice (sfx 1155)
//   lab-dose-potion.ogg    Video game magic potion (sfx 2830)
// The "Deep water bubbles" track is the one already credited in MonStacka-Art/Pressure Seal Lab.html.
// Direct files: https://assets.mixkit.co/active_storage/sfx/<id>/<id>-preview.mp3
//
// Cue map (engine event -> sound):
//   Aggraso (6)  warning 'pressure'   buildup  : rising liquid swell
//                attack  id 6         discharge: valve clunk + low pop + bubble burst
//                relief  id 6         vent     : filtered hiss, fades out
//                s.guardElapsed       pressure bed: deep bubbles that thicken as the guard clock fills
//   Lysergicada (1) enemy spit: contamination; friendly Sedate: shimmer, bubbles and release.
//   General     charge                valve tick + wet synth bleep, pitch climbs with the charge count; full: "ready" two-note gloop
//                stored/preserved      low soft bubble + gulp; released: pop + squelch
//                hold (first)  falling gloop; swapIn (retrieve) rising slurp; denied: dry low buzz
//                alarm id / warning -1 imminent threat: per-enemy low pulse, throttled
//   Synth layers (oscillator + resonant lowpass + wobble + soft clip) are generated in code, no extra files.
import {active as assistId,guardInterval} from './engine.js';

const url = n => new URL(`../lab-media/${n}.ogg`, import.meta.url).href;
const FILES = {
  bed: url('lab-bubble-bed'),
  liquid: url('lab-bubble-liquid'),
  small: url('lab-bubble-small'),
  pop: url('lab-pop'),
  valve: url('lab-valve'),
  vent: url('lab-vent'),
  potion: url('lab-dose-potion'),
};
const MASTER = 0.5;
const COOLDOWN = 0.06;
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);

export function createLabAudio() {
  let ctx = null, master = null, active = false, rate = 1, lastTime = 0;
  const buffers = {}, loading = {}, voices = new Set(), lastAt = {};
  const beds = {};
  let generation=0,sedated=false,decoded=false,noiseBuf=null;

  function ensureCtx() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC({latencyHint: 'interactive'});
      master = ctx.createGain();
      master.gain.value = MASTER;
      // Gentle bus compressor: busy stacks of cues glue together instead of summing into clipping.
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -20; comp.knee.value = 16; comp.ratio.value = 5;
      comp.attack.value = 0.005; comp.release.value = 0.22;
      master.connect(comp); comp.connect(ctx.destination);
    }
    return true;
  }

  function load(name) {
    if (!loading[name]) {
      loading[name] = fetch(FILES[name])
        .then(r => r.arrayBuffer())
        .then(b => ctx.decodeAudioData(b))
        .then(b => (buffers[name] = b))
        .catch(e => { console.warn(`lab audio: ${name} failed to load`, e); return null; });
    }
    return loading[name];
  }

  const ready = () => {
    const all = Promise.all(Object.keys(FILES).map(load));
    return all.then(() => { decoded=true; if (active) startBeds(); });
  };

  // A one-shot voice: buffer -> [highpass] -> [lowpass] -> gain -> master. Optional playbackRate glide.
  function play(name, {gain = 1, rate: r = 1, rateTo, glide = 0.5, lp, hp, offset = 0, dur, fade = 0.05, delay = 0, swell = 0} = {}) {
    const buf = buffers[name];
    if (!active || !ctx || !buf) return;
    const now = ctx.currentTime;
    const key = name + (rateTo ? '>' : '');
    if (now - (lastAt[key] ?? -1) < COOLDOWN && !delay) return;
    // Recorded cues are the loudest layer: when many are already sounding, drop the repeats and thin the rest.
    if (!delay && voices.size > 8) return;
    lastAt[key] = now;
    gain *= 1 / (1 + Math.max(0, voices.size - 2) * 0.12);
    const t0 = now + delay;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.setValueAtTime(r, t0);
    if (rateTo) src.playbackRate.linearRampToValueAtTime(rateTo, t0 + glide);
    let node = src;
    if (hp) { const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp; node.connect(f); node = f; }
    if (lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; node.connect(f); node = f; }
    const g = ctx.createGain();
    const len = Math.min(dur ?? buf.duration - offset, (buf.duration - offset) / Math.max(r, rateTo || r));
    if (swell) { g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(gain, t0 + swell); }
    else g.gain.setValueAtTime(gain, t0);
    const endAt = t0 + len;
    g.gain.setValueAtTime(gain, Math.max(t0 + swell, endAt - fade));
    g.gain.linearRampToValueAtTime(0.0001, endAt);
    node.connect(g); g.connect(master);
    const v = {src, g};
    voices.add(v);
    src.onended = () => { voices.delete(v); try { g.disconnect(); } catch { /* already gone */ } };
    src.start(t0, offset, (len + 0.02) * Math.max(r, rateTo || r));
  }

  // Wet low synth bleep: osc (or noise) -> resonant lowpass sweep -> soft clip -> gain. LFO wobbles pitch for slime.
  // `gap` is the per-cue minimum spacing; `optional` layers are dropped when many voices are already sounding.
  function synth(key, {f = 120, to, dur = 0.25, type = 'sawtooth', gain = 0.2, delay = 0, lp = 900, lpTo, q = 7, wob = 0, depth = 0, grit = 0, gap = 0.08, optional = false} = {}) {
    if (!active || !ctx) return;
    const now = ctx.currentTime;
    if (now - (lastAt['s' + key] ?? -1) < gap) return;
    if (optional && (voices.size > 4 || rate > 2)) return;
    if (voices.size > 10) return;
    lastAt['s' + key] = now;
    gain *= 1 / (1 + Math.max(0, voices.size - 3) * 0.1);
    const t0 = now + delay, d = dur / Math.min(rate, 2), end = t0 + d;
    let src;
    if (type === 'noise') {
      if (!noiseBuf) {
        noiseBuf = ctx.createBuffer(1, ctx.sampleRate >> 1, ctx.sampleRate);
        const a = noiseBuf.getChannelData(0);
        for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1;
      }
      src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    } else {
      src = ctx.createOscillator(); src.type = type;
      src.frequency.setValueAtTime(f, t0);
      if (to) src.frequency.exponentialRampToValueAtTime(to, end);
    }
    const flt = ctx.createBiquadFilter(); flt.type = 'lowpass'; flt.Q.value = q;
    flt.frequency.setValueAtTime(lp, t0);
    flt.frequency.exponentialRampToValueAtTime(Math.max(40, lpTo || lp), end);
    src.connect(flt);
    let node = flt;
    if (grit) {
      const sh = ctx.createWaveShaper(), c = new Float32Array(256);
      for (let i = 0; i < 256; i++) c[i] = Math.tanh(((i / 127.5) - 1) * (1 + grit));
      sh.curve = c; node.connect(sh); node = sh;
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    node.connect(g); g.connect(master);
    let lfo = null;
    if (wob && depth && src.detune) {
      lfo = ctx.createOscillator(); lfo.frequency.value = wob;
      const lg = ctx.createGain(); lg.gain.value = depth;
      lfo.connect(lg); lg.connect(src.detune);
      lfo.start(t0); lfo.stop(end + 0.05);
    }
    const v = {src, g};
    voices.add(v);
    src.onended = () => { voices.delete(v); try { g.disconnect(); } catch { /* already gone */ } };
    src.start(t0); src.stop(end + 0.05);
  }

  function stopVoices() {
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const v of voices) {
      v.src.onended = null;
      try {
        v.g.gain.cancelScheduledValues(now);
        v.g.gain.setValueAtTime(v.g.gain.value, now);
        v.g.gain.linearRampToValueAtTime(0.0001, now + 0.03);
        v.src.stop(now + 0.04);
      } catch { /* not started */ }
    }
    voices.clear();
  }

  // ---- looping beds: pressure (Aggraso) and dose (Lysergicada). Gain follows the sim, silent otherwise.
  function makeBed(name, {lp, hp}) {
    const buf = buffers[name];
    if (!ctx || !buf) return null;
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    let node = src, lpf = null;
    if (hp) { const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp; node.connect(f); node = f; }
    if (lp) { lpf = ctx.createBiquadFilter(); lpf.type = 'lowpass'; lpf.frequency.value = lp; node.connect(lpf); node = lpf; }
    const g = ctx.createGain();
    g.gain.value = 0;
    node.connect(g); g.connect(master);
    src.start();
    return {src, g, lpf, level: 0, target: 0};
  }
  function startBeds() {
    if (!beds.pressure) beds.pressure = makeBed('bed', {lp: 500});
    if (!beds.dose) beds.dose = makeBed('small', {hp: 500, lp: 4200});
  }
  function setBed(bed, level, r, cutoff) {
    if (!bed || !ctx) return;
    const now = ctx.currentTime;
    bed.g.gain.setTargetAtTime(level, now, 0.25);
    if (r) bed.src.playbackRate.setTargetAtTime(r, now, 0.3);
    if (cutoff && bed.lpf) bed.lpf.frequency.setTargetAtTime(cutoff, now, 0.3);
  }
  function silenceBeds() {
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const k in beds) if (beds[k]) { beds[k].g.gain.cancelScheduledValues(now); beds[k].g.gain.setTargetAtTime(0, now, 0.04); }
  }

  // ---- public API
  function sync(playing, muted, r = 1) {
    rate = clamp(Number(r) || 1, 0.25, 4);
    const on = !!playing && !muted;
    if (!on) {
      active = false;
      generation++;
      stopVoices();
      silenceBeds();
      if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {});
      return;
    }
    if (!ensureCtx()) return;
    active = true;
    // Called inside the user's play/unmute click, so resume() is allowed to unlock the context.
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    if (beds.pressure) beds.pressure.src.playbackRate.setTargetAtTime(0.9 + 0.1 * Math.min(rate, 2), ctx.currentTime, 0.2);
    ready();
  }

  function event(e, s) {
    if (!active || !ctx || !e) return;
    if(!decoded){
      const token=generation;
      ready().then(()=>{if(token===generation)event(e,s)});
      return;
    }
    const t = e.type;
    if (t === 'warning' && e.id === 6 && e.text === 'pressure') { // Aggraso: buildup
      play('liquid', {gain: 0.5, rate: 0.7, rateTo: 1.35, glide: 1.6/rate, lp: 2400, swell: .25/rate, dur: 1.9/rate, fade: 0.25});
      synth('pressW', {f: 55, to: 110, dur: 1.6, gain: 0.2, lp: 200, lpTo: 900, q: 10, wob: 6, depth: 80, grit: 2, gap: 1});
    } else if (t === 'attack' && e.id === 6) { // Aggraso: discharge
      synth('press', {f: 90, to: 38, dur: 0.6, type: 'sawtooth', gain: 0.32, lp: 700, lpTo: 90, q: 9, wob: 9, depth: 120, grit: 3, gap: 0.3});
      play('valve', {gain: 0.7, rate: 0.55});
      play('pop', {gain: 0.55, rate: 0.55, delay: 0.03});
      play('bed', {gain: 0.5, rate: 1.2, lp: 1600, dur: 1.2, fade: 0.5, delay: 0.05});
    } else if (t === 'relief' && e.id === 6) { // Aggraso: vent
      play('vent', {gain: 0.32, rate: 1.1, hp: 700, lp: 6000, fade: 0.8});
    } else if (t === 'attack' && e.id === 0) { // Rush: three falling squelches
      for (let i = 0; i < 3; i++) synth('rush' + i, {f: 170 - i * 20, to: 60, dur: 0.18, gain: 0.2, lp: 1200, lpTo: 150, q: 12, wob: 14, depth: 150, grit: 2, delay: i * 0.1, gap: 0.5});
      play('valve', {gain: 0.4, rate: 0.7});
    } else if (t === 'attack' && e.id === 2) { // Prediction: uneasy two-tone warble
      synth('pred1', {f: 160, to: 150, dur: 0.35, type: 'triangle', gain: 0.22, lp: 700, q: 5, wob: 5, depth: 90, gap: 0.5});
      synth('pred2', {f: 119, to: 112, dur: 0.4, type: 'triangle', gain: 0.22, lp: 600, q: 5, wob: 5, depth: 90, delay: 0.2, gap: 0.5});
    } else if (t === 'attack' && e.id === 3) { // Hunger: wet gulps
      for (let i = 0; i < 2; i++) synth('hung' + i, {f: 140, to: 55, dur: 0.22, type: 'square', gain: 0.17, lp: 600, lpTo: 120, q: 11, wob: 11, depth: 100, grit: 2, delay: i * 0.17, gap: 0.5});
      play('small', {gain: 0.25, rate: 0.6, lp: 1500, dur: 0.5, fade: 0.2});
    } else if (t === 'attack' && e.id === 4) { // Vision: hazy rising warble
      synth('vis', {f: 90, to: 200, dur: 0.7, type: 'sine', gain: 0.24, lp: 900, lpTo: 400, q: 4, wob: 8, depth: 220, gap: 0.8});
      play('liquid', {gain: 0.25, rate: 0.6, rateTo: 0.9, glide: 0.7, lp: 1500, dur: 0.8, fade: 0.3});
    } else if (t === 'attack' && e.id === 5) { // Claim: sticky slap and drag
      synth('claim', {f: 0, dur: 0.16, type: 'noise', gain: 0.35, lp: 1800, lpTo: 200, q: 8, gap: 0.5});
      synth('claimT', {f: 110, to: 50, dur: 0.3, type: 'sawtooth', gain: 0.2, lp: 500, lpTo: 100, q: 9, wob: 7, depth: 120, grit: 2, delay: 0.05, gap: 0.5});
      play('pop', {gain: 0.3, rate: 0.7, delay: 0.1});
    } else if (t === 'attack' && e.id === 1) { // Enemy spit
      synth('spit', {f: 0, dur: 0.35, type: 'noise', gain: 0.3, lp: 2500, lpTo: 300, q: 10, gap: 0.5, optional: true});
      play('liquid', {gain: 0.42, rate: 1.1, rateTo: 1.25, glide: 0.8, lp: 3600, hp: 200, dur: 1, fade: 0.3});
    } else if (t === 'assist' && e.id === 1) { // Lysergicada: activation
      play('potion', {gain: 0.45, rate: 1.05, dur: 1.8, fade: 0.5});
    } else if (t === 'waveEnd') {
      synth('ebb',{f:315,to:93,dur:.31,type:'triangle',gain:.13,lp:1500,lpTo:290,q:5,wob:8,depth:42,grit:.9,gap:.5});
      play('small',{gain:.16,rate:.78,delay:.07,dur:.38,fade:.16});
    } else if (t === 'sedateEnd' || (t === 'relief' && e.id === 1)) {
      play('small', {gain: 0.4, rate: 1.0, rateTo: 0.7, glide: 0.8, lp: 3000, dur: 0.9, fade: 0.3});
      play('pop', {gain: 0.28, rate: 1.4, delay: 0.7});
    } else if (t === 'charge') { // general Hold charge
      const need = s && s.config && s.config.lab ? s.config.lab.threshold : 3;
      const p = clamp((e.count || 0) / Math.max(1, need));
      if (p >= 1) { // ready: two rising wet notes, a gulp above the usual charge tick
        synth('ready1', {f: 98, to: 110, dur: 0.16, type: 'square', gain: 0.17, lp: 700, lpTo: 400, q: 10, wob: 12, depth: 60, grit: 2, gap: 0.3});
        synth('ready2', {f: 147, to: 196, dur: 0.3, type: 'square', gain: 0.17, lp: 500, lpTo: 1400, q: 10, wob: 10, depth: 60, grit: 2, delay: 0.14, gap: 0.3});
        play('valve', {gain: 0.45, rate: 1.4});
        play('pop', {gain: 0.3, rate: 1.1, delay: 0.3});
      } else {
        synth('charge', {f: 80 * (1 + 0.5 * p), to: 70 * (1 + 0.5 * p), dur: 0.14, type: 'sawtooth', gain: 0.15, lp: 500 + 500 * p, lpTo: 200, q: 9, wob: 15, depth: 70, grit: 1, gap: 0.12});
        play('valve', {gain: 0.4, rate: 0.9 + 0.5 * p});
        play('liquid', {gain: 0.18, rate: 1 + 0.4 * p, lp: 2800, dur: 0.4, fade: 0.15, delay: 0.02});
      }
    } else if (t === 'stored' || t === 'preserved') {
      synth('store', {f: 130, to: 62, dur: 0.3, type: 'triangle', gain: 0.2, lp: 500, lpTo: 150, q: 8, wob: 8, depth: 80, delay: 0.12, gap: 0.3});
      play('liquid', {gain: 0.28, rate: 0.75, lp: 1800, dur: 0.7, fade: 0.25});
    } else if (t === 'released') {
      synth('rel', {f: 70, to: 210, dur: 0.22, type: 'sawtooth', gain: 0.2, lp: 400, lpTo: 1600, q: 9, wob: 13, depth: 100, grit: 2, gap: 0.2});
      play('pop', {gain: 0.35, rate: 0.9, delay: 0.1});
    } else if (t === 'hold') { // first hold: heavy falling gloop (piece sinks into storage)
      synth('hold', {f: 150, to: 62, dur: 0.28, type: 'sawtooth', gain: 0.2, lp: 900, lpTo: 180, q: 10, wob: 10, depth: 100, grit: 2, gap: 0.15});
      play('valve', {gain: 0.22, rate: 1.2});
    } else if (t === 'swapIn') { // retrieve: rising slurp (piece pulled back out)
      synth('swap', {f: 65, to: 190, dur: 0.26, type: 'square', gain: 0.17, lp: 350, lpTo: 1500, q: 11, wob: 14, depth: 90, grit: 2, gap: 0.15});
      play('small', {gain: 0.22, rate: 1.5, lp: 3000, dur: 0.25, fade: 0.1});
      play('valve', {gain: 0.18, rate: 1.6, delay: 0.1});
    } else if (t === 'denied') { // blocked hold: dry, low double buzz, no bubbles
      for (let i = 0; i < 2; i++) synth('deny' + i, {f: 62, to: 55, dur: 0.07, type: 'square', gain: 0.2, lp: 260, q: 2, grit: 3, delay: i * 0.1, gap: 0.35});
    } else if (t === 'alarm' || (t === 'warning' && e.id === -1)) { // imminent threat: low pulse pitched per enemy
      const id = t === 'alarm' ? e.id : 6, k = 'alarm';
      const base = [74, 82, 92, 65, 110, 87, 70][id] || 80;
      synth(k, {f: base, to: base * 0.9, dur: 0.22, type: 'sawtooth', gain: 0.17, lp: 500, lpTo: 220, q: 8, wob: 9, depth: 60, grit: 1, gap: 1.2});
      synth(k + '2', {f: base * 1.5, to: base * 1.35, dur: 0.2, type: 'sawtooth', gain: 0.13, lp: 500, lpTo: 220, q: 8, wob: 9, depth: 60, grit: 1, delay: 0.2, gap: 1.2});
    }
  }

  function update(s) {
    if (!ctx || !active || !s) return;
    if (s.time < lastTime - 0.5) { stopVoices(); silenceBeds(); }
    lastTime = s.time;
    if (!beds.pressure) { if (buffers.bed) startBeds(); return; }
    const p = s.guardElapsed > 0 ? clamp(s.guardElapsed / guardInterval(s)) : 0;
    const k = 0.9 + 0.1 * Math.min(rate, 2);
    setBed(beds.pressure, p > 0.02 ? 0.04 + 0.2 * p * p : 0, (0.78 + 0.4 * p) * k, 420 + 1500 * p);
    const nowSedated=assistId(s)===1;
    if(sedated&&!nowSedated)event({type:'sedateEnd'},s);
    sedated=nowSedated;
    setBed(beds.dose, sedated ? .11 : s.spit > s.time ? .07 : 0, sedated ? .7 : 1);
  }

  function reset() {
    generation++;sedated=false;
    stopVoices();
    silenceBeds();
    for (const k in lastAt) delete lastAt[k];
    lastTime = 0;
  }

  return {sync, event, update, reset};
}
