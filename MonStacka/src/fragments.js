// Pure rules for the pile's awareness and for how a cut monster re-seats its
// face on the cells that survive. No canvas or DOM here: biology.js supplies
// the geometry (cells, rig groups, coarse skin occupancy) and paints the plan.

export const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
export const smoothstep = v => { const x = clamp(v); return x * x * (3 - 2 * x); };

export function hash(...v) {
  let h = 2166136261;
  for (const n of v) { h ^= (n + 0x9e3779b9) | 0; h = Math.imul(h, 16777619); h ^= h >>> 15; }
  return h >>> 0;
}

// options.reactions: 0 off (legacy pile), 1 normal, 2 heightened.
// options.impactScale: .5 / 1 / 1.5 multiplier for every reaction's amplitude.
export function reactionTuning(settings) {
  const raw = Number(settings?.reactions ?? 1);
  const mode = raw <= 0 ? 0 : raw >= 2 ? 2 : 1;
  const k = Number(settings?.impactScale ?? 1);
  return {
    mode,
    impact: Number.isFinite(k) ? clamp(k, .5, 1.5) : 1,
    gain: mode === 2 ? 1.35 : 1,
    reach: mode === 2 ? 10 : 7,
    regrow: mode === 2 ? .9 : .55,
    most: mode === 2 ? 3 : 2
  };
}

const STATES = { dormant: 0, observing: .15, agitated: .4, defensive: .55, wounded: .65, critical: .85, dying: 1 };

// How full the stack is, 0 (low) .. 1 (near the ceiling). Used only when the
// host supplies no organism.
export function stackDanger(s) {
  if (!s.cells.length) return 0;
  let top = s.rows;
  for (const c of s.cells) if (c.y < top) top = c.y;
  return smoothstep(((s.rows - top) / s.rows - .5) / .35);
}

export function readOrganism(org, s) {
  if (org && typeof org === 'object') {
    const n = v => clamp(Number(v) || 0);
    return {
      given: true, state: Object.hasOwn(STATES, org.state) ? org.state : 'observing',
      danger: n(org.danger), pressure: n(org.pressure), damage: n(org.damage),
      relief: n(org.relief), clear: n(org.clear), beat: n(org.beat), chain: Math.max(0, org.chain | 0)
    };
  }
  const danger = stackDanger(s);
  return { given: false, state: 'observing', danger, pressure: danger, damage: 0, relief: 0, clear: 0, beat: 0, chain: 0 };
}

// 0..1. A monster boxed in by other monsters feels the pressure more.
export function distressOf(org, surround) {
  if (org.state === 'dormant') return 0;
  const base = Math.max(org.danger, org.pressure * .8, org.damage * .55, STATES[org.state] * .35);
  return clamp(base * (.5 + .5 * clamp(surround)));
}

// Board-space offset to a target, as a unit-ish gaze in the rig's own frame
// (rig art is drawn before the piece's rotation). Farther targets pull less.
export function gazeVector(dx, dy, rot, reach) {
  const d = Math.hypot(dx, dy);
  if (d < .01 || d > reach) return [0, 0];
  const w = clamp(1.15 - d / reach), a = -rot * Math.PI / 2, c = Math.cos(a), s = Math.sin(a);
  return [(dx * c - dy * s) / d * w, (dx * s + dy * c) / d * w];
}
export const qHalf = v => Math.round(clamp(v, -1, 1) * 2);

// Cleared lines (original row indices) close up. The row that was above each
// one lands at band b, the row that was below it sits at b+1.
export function recoilBands(rows) {
  const r = [...new Set(rows)].sort((a, b) => a - b);
  const bands = r.map(v => { let n = 0; for (const o of r) if (o > v) n++; return v + n; });
  return [...new Set(bands)];
}
export function bandDistance(y0, y1, bands) {
  let best = Infinity;
  for (const b of bands) {
    const d = y1 < b ? b - y1 : y0 > b + 1 ? y0 - b - 1 : 0;
    if (d < best) best = d;
  }
  return best;
}
// 0 when out of reach, otherwise a hit power (roughly .2 .. 1.6).
export function recoilPower(count, dist, impact, gain, cut) {
  if (!(dist <= 2)) return 0;
  const p = (.45 + .14 * Math.min(count, 4)) * (1 - dist / 3) * impact * gain * (cut ? 1.3 : 1);
  return p < .12 ? 0 : clamp(p, .2, 1.6);
}

// Where each retained or lost face feature sits relative to the surviving cells.
// geo: {cells:[[x,y]..], w, h, size:[W,H], mask, groups, occ, seed, tuning}
//  groups: [{name, kind:'eye'|'mouth'|'nose'|'long'|'other', x0,y0,x1,y1}] in rig pixels
//  occ: {g, w, h, data} coarse grid, 0 empty 1 bare skin 2 feature
// Returns null, or {retract:[{name,ax,ay,sy,sx}], regrow:[{name,x,y,k}]}.
//   retract: long features (tongue, ears, nostrils) drawn shorter so they end
//            inside the survivors with their own natural tip, never cut off.
//   regrow:  features whose own cell was lost, re-seated small on bare skin
//            near the wound.
export function planFragment(geo) {
  const { cells, w, h, size, mask, groups, occ, seed, tuning } = geo;
  if (cells.every((_, i) => mask >> i & 1)) return null;
  const cw = (size[0] - 64) / w, ch = (size[1] - 64) / h;
  const lookup = new Int8Array(w * h).fill(-1);
  cells.forEach(([x, y], i) => { lookup[y * w + x] = i; });
  // 1 survivor, 0 lost, -1 not part of the piece at all.
  const at = (px, py) => {
    const ci = clamp(Math.floor((px - 32) / cw), 0, w - 1), cj = clamp(Math.floor((py - 32) / ch), 0, h - 1);
    const i = lookup[cj * w + ci];
    return i < 0 ? -1 : (mask >> i & 1);
  };
  const dead = [];
  cells.forEach(([x, y], i) => { if (!(mask >> i & 1)) dead.push([32 + x * cw, 32 + y * ch, 32 + (x + 1) * cw, 32 + (y + 1) * ch]); });
  const retract = [], lost = [];
  let retained = 0;
  for (const g of groups) {
    const cx = (g.x0 + g.x1) / 2, cy = (g.y0 + g.y1) / 2;
    if (g.kind === 'long') {
      if (at(cx, g.y0 + 1) === 0) {
        // Never leave a detached tongue tip on a cell that lost its root.
        retract.push({name:g.name,ax:cx,ay:cy,sx:0,sy:0});
        continue;
      }
      let cut = -1;
      for (let y = g.y0; y <= g.y1; y += 4) if (at(cx, y) === 0) { cut = y; break; }
      if (cut < 0) { retained++; continue; }
      const full = g.y1 - g.y0, sy = clamp((cut - g.y0) / full * .9, .3, 1);
      retract.push({ name: g.name, ax: cx, ay: g.y0, sy, sx: 1 + (1 - sy) * .1 });
      retained++;
    } else if (g.kind === 'other') continue;
    else if (dead.some(([x,y,right,bottom])=>g.x1>x&&g.x0<right&&g.y1>y&&g.y0<bottom)) {
      // A central eye may straddle all four cells. Re-seat its entire layered
      // group on the surviving cell with the greatest overlap, not just its pupil.
      let best=0,tx,ty;
      const gw=g.x1-g.x0,gh=g.y1-g.y0;
      const k=Math.min(1,cw*.76/gw,ch*.76/gh);
      cells.forEach(([x,y],i)=>{
        if(!(mask>>i&1))return;
        const l=32+x*cw,t=32+y*ch;
        const area=Math.max(0,Math.min(g.x1,l+cw)-Math.max(g.x0,l))*Math.max(0,Math.min(g.y1,t+ch)-Math.max(g.y0,t));
        if(area<=best)return;
        best=area;
        const dx=gw*k/2+.09*cw,dy=gh*k/2+.09*ch;
        tx=clamp(cx,l+dx,l+cw-dx);ty=clamp(cy,t+dy,t+ch-dy);
      });
      if(best>=gw*gh*.12){
        retract.push({name:g.name,ax:cx,ay:cy,sx:k,sy:k,dx:tx-cx,dy:ty-cy});
        retained++;
      }else{
        if(best)retract.push({name:g.name,ax:cx,ay:cy,sx:0,sy:0});
        lost.push(g);
      }
    }
    else if (at(cx, cy) === 1) retained++;
  }
  const regrow = [];
  const order = lost.filter(g => g.kind !== 'long')
    .map(g => ({ g, h: hash(seed, g.x0, g.y0) }))
    .sort((a, b) => (a.g.kind === 'eye' ? 0 : 1) - (b.g.kind === 'eye' ? 0 : 1) || a.h - b.h);
  const taken = [];
  const rect = (b, x0, y0, x1, y1) => Math.hypot(Math.max(b[0] - x1, 0, x0 - b[2]), Math.max(b[1] - y1, 0, y0 - b[3]));
  for (const { g, h: roll } of order) {
    if (regrow.length >= tuning.most) break;
    const p = (g.kind === 'eye' ? 85 : 45) * tuning.regrow / .55;
    if (roll % 100 >= Math.min(95, p) && !(retained + regrow.length === 0 && g.kind === 'eye')) continue;
    const sw = g.x1 - g.x0, sh = g.y1 - g.y0;
    if (sw < 4 || sh < 4) continue;
    const target = (g.kind === 'eye' ? .42 + .06 * (roll % 4) : .5) * Math.min(cw, ch);
    const k = Math.min(1, target / Math.max(sw, sh)), bw = sw * k, bh = sh * k, G = occ.g;
    const margin = .2 * Math.min(cw, ch);
    let best = null, bestScore = Infinity;
    for (let gy = 0; gy < occ.h; gy++) for (let gx = 0; gx < occ.w; gx++) {
      const px = (gx + .5) * G, py = (gy + .5) * G;
      const x0 = px - bw / 2, y0 = py - bh / 2, x1 = px + bw / 2, y1 = py + bh / 2;
      if (at(px, py) !== 1 || at(x0, y0) !== 1 || at(x1, y0) !== 1 || at(x0, y1) !== 1 || at(x1, y1) !== 1) continue;
      let free = true;
      for (let j = Math.floor((y0 - G) / G); j <= Math.floor((y1 + G) / G) && free; j++)
        for (let i = Math.floor((x0 - G) / G); i <= Math.floor((x1 + G) / G); i++)
          if (i < 0 || j < 0 || i >= occ.w || j >= occ.h || occ.data[j * occ.w + i] !== 1) { free = false; break; }
      if (!free) continue;
      let dd = Infinity;
      for (const b of dead) dd = Math.min(dd, rect(b, x0, y0, x1, y1));
      if (dd < margin) continue;
      if (taken.some(t => x0 < t[2] + G && x1 > t[0] - G && y0 < t[3] + G && y1 > t[1] - G)) continue;
      const score = dd + hash(seed, gx, gy) % 100 / 100 * Math.min(cw, ch) * .3;
      if (score < bestScore) { bestScore = score; best = [x0, y0, x1, y1]; }
    }
    if (!best) continue;
    taken.push(best);
    regrow.push({ name: g.name, x: best[0], y: best[1], k });
  }
  return retract.length || regrow.length ? { retract, regrow } : null;
}
