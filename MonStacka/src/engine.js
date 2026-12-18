import { parts, missions, sizes } from './content.js';

// Deterministic fixed-step MonStacka engine. All state lives in a plain JSON object `s`.
// Board: x 0..cols-1, y 0..rows-1 (0 = top, rows-1 = floor). Four hidden rows lie above y=0;
// a piece may rotate/kick up into them but locking any cell there tops out.
export const HZ = 120;
export const DT = 1 / HZ;
export const HIDDEN_ROWS = 4;
export const MAX_LOCK_RESETS = 15;
export const DANGER = 14;
export const SPRINT_LINES = 40;
const INITIAL = [1, 2, 0, 0, 1, 3, 0];
const OFFSETS = [[0, 0], [1, 0], [0, 1], [0, 0]];
const BAR_OFFSETS = [[0, 1], [2, 0], [0, 2], [1, 0]];
const STILL = [[0, 0]];
const HALF_TURN = [[0,0],[-1,0],[1,0],[0,1]];
const KL = [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]];
const KR = [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]];
const rev = t => t.map(([x, y]) => [-x, -y]);
const NORMAL = [KL, rev(KL), KR, rev(KR)];
const KA = [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]];
const KB = [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]];
const BAR = [KA, KB, rev(KA), rev(KB)];
const TIMED = [true, true, true, false, true, false, false];
export const ABILITIES = ['ALERT', 'SEDATE', 'CALCULATION', 'DIGEST', 'ECHO GUIDE', 'STITCH', 'GUARD BREAK'];
const SCORE_TABLE = [0, 100, 300, 500, 800];
const OGBM_BANDS = [[140, 0.033], [120, 0.05], [100, 0.07], [80, 0.1], [60, 0.15], [40, 0.22], [30, 0.3], [20, 0.4], [10, 0.5], [0, 0.65]];
const ROTATE_TURN = { cw: 1, flip: 2, ccw: 3 };

// ---------- helpers ----------
function rand(s) {
  s.rng = (s.rng + 0x6D2B79F5) >>> 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = (s, a) => a[Math.floor(rand(s) * a.length)];
// The mission in force for a config. Plain campaigns read the content table directly (the dev lab edits it live).
// config.circulation derives, once per source mission and never mutating content: no deadline, Hold always,
// and the room 19 finale (slower fall, longer lock, short preview, phased Pressure/Claim/Hunger instead of Rush).
const derived = new WeakMap();
const FINALE = Object.freeze({ gravity: 0.32, lock: 0.3, preview: 2, enemies: Object.freeze([6, 5, 3]) });
export function roomRules(config) {
  if (!config || (config.mode ?? 'campaign') !== 'campaign') return null;
  const base = missions[Math.max(0, Math.min(missions.length - 1, (config.room | 0)))];
  if (!config.circulation) return base;
  let m = derived.get(base);
  if (!m) {
    const room = missions.indexOf(base);
    m = Object.freeze({ ...base, time: 0, hold: true, ...(room === 19 ? FINALE : {}) });
    derived.set(base, m);
  }
  return m;
}
const spec = s => roomRules(s.config);
const campaign = s => s.config.mode === 'campaign';
const has = (s, id) => campaign(s) && spec(s).enemies.includes(id);
export const tier = s => (campaign(s) ? spec(s).tier : 0) + (s.boost > s.time ? 6 : 0);
export const guardInterval = s => Math.max(4, 18 - tier(s) * 1.4);
export const claimMax = s => Math.min(4, 1 + Math.floor(tier(s) / 3));
export const meal = s => Math.max(1, 3 - Math.floor(tier(s) / 5));
export const active = s => (s.time < s.activeEnd ? s.activeId : -1);
export const holdEnabled = s => (campaign(s) ? spec(s).hold : s.config.mode !== 'training' || !!s.config.assists);
export const assistsOn = s => holdEnabled(s) && (campaign(s) || !!s.config.assists);
// Lab-only opt-in: config.lab = { threshold: 2|3, policy: 'store'|'preserve' }. Absent for every real game.
export const chargeNeed = s => (s.config.lab && s.config.lab.threshold === 2 ? 2 : 3);
// Circulation (reserves, the Guard Break shield, the room 19 strike schedule) is on for config.circulation in a campaign,
// or for the lab prototype's config.lab.circulation. `fx` also reports charge/relief/hold events to those two.
export const circ = s => !!(s.config.lab && s.config.lab.circulation) || (!!s.config.circulation && campaign(s));
const fx = s => !!s.config.lab || circ(s);
export const finale = s => circ(s) && campaign(s) && s.config.room === 19 && (!s.config.lab || s.config.lab.finale !== false);
// Reserve slots: the lab always has 2; the campaign unlocks none before chapter 2, one from 2, two from 3.
export function reserveSlots(s) {
  if (!circ(s)) return 0;
  if (s.config.lab) return 2;
  return Math.max(0, Math.min(2, Number(spec(s).id[0]) - 1));
}
const STRIKES = [6, 5, 3];
const GUARD_ID = 6;
export const preview = s => (campaign(s) ? spec(s).preview : 5) + (active(s) === 2 ? 2 : 0);
export const blind = (s, reduce = false) => s.vision > s.time && (reduce || Math.floor((s.vision - s.time) * 2) % 2 === 0);
export const isSource = (s, x, y) => has(s, 5) && x === Math.floor(s.cols / 2) && y === s.rows - 2;
export function gravity(s) {
  const m = spec(s);
  let g;
  if (m) g = m.gravity;
  else if (s.config.mode === 'endless') g = (OGBM_BANDS.find(b => s.lines >= b[0]) || OGBM_BANDS[9])[1];
  else if (s.config.mode === 'training') g = 0.8;
  else g = 0.65;
  return g * (active(s) === 1 ? 1.6 : 1);
}
const lockDelay = s => (campaign(s) ? spec(s).lock : s.config.lock / 1000) + (active(s) === 1 ? 0.15 : 0);

function grid(s) {
  const g = new Uint8Array(s.cols * s.rows);
  for (const a of s.cells) if (a.y >= 0 && a.y < s.rows) g[a.y * s.cols + a.x] = 1;
  for (const a of s.repairs) if (a.y >= 0 && a.y < s.rows) g[a.y * s.cols + a.x] = 1;
  for (let y = s.rows - s.guard.length; y < s.rows; y++) if (y >= 0) g.fill(1, y * s.cols, (y + 1) * s.cols);
  return g;
}
function fitsG(g, cols, rows, id, rot, x, y) {
  const sh = parts[id][rot];
  if (x < 0 || x + sh.w > cols || y < -HIDDEN_ROWS || y + sh.h > rows) return false;
  for (const [dx, dy] of sh.cells) {
    const yy = y + dy;
    if (yy >= 0 && g[yy * cols + x + dx]) return false;
  }
  return true;
}
export const fits = (s, id, rot, x, y, g = grid(s)) => fitsG(g, s.cols, s.rows, id, rot, x, y);
export function bottom(s) {
  const p = s.piece, g = grid(s);
  let y = p.y - 1;
  while (fitsG(g, s.cols, s.rows, p.id, p.rot, p.x, y + 1)) y++;
  return y;
}
function rotatePiece(g, cols, rows, p, turn, forgiving = false) {
  const id = p.id, from = (INITIAL[id] + p.rot) % 4, to = (from + turn) % 4;
  const rot = (p.rot + turn) % 4, box = id === 0 ? BAR_OFFSETS : OFFSETS;
  const x = p.x + (id === 2 ? 0 : box[to][0] - box[from][0]);
  const y = Math.max(-HIDDEN_ROWS, p.y + (id === 2 ? 0 : box[to][1] - box[from][1]));
  const kicks = id === 2 ? STILL : turn === 2 ? (forgiving ? HALF_TURN : STILL) : id === 0 ? BAR[turn === 1 ? from : (to + 2) % 4] : NORMAL[from];
  for (const [dx, dy] of kicks) {
    if (!fitsG(g, cols, rows, id, rot, x + dx, y - dy)) continue;
    p.x = x + dx; p.y = y - dy; p.rot = rot;
    return true;
  }
  return false;
}
export function filledRows(s) {
  let top = s.rows - s.guard.length;
  for (const a of s.cells) if (a.y < top) top = a.y;
  for (const a of s.repairs) if (a.y < top) top = a.y;
  return s.rows - top;
}
const spawnPiece = (s, id) => ({ id, x: Math.floor((s.cols - parts[id][0].w) / 2), y: 0, rot: 0 });

function makeBag(s, first) {
  const bag = [0, 1, 2, 3, 4, 5, 6];
  const m = spec(s);
  if (first) { const o = pick(s, [0, 5, 4, 1]); bag[o] = 0; bag[0] = o; }
  else if (m) for (const id of m.bias) { bag.push(id); if (rand(s) < 0.5) bag.push(id); }
  for (let i = bag.length - 1; i > (first ? 1 : 0); i--) {
    const lo = first ? 1 : 0, j = lo + Math.floor(rand(s) * (i - lo + 1));
    [bag[i], bag[j]] = [bag[j], bag[i]];
  }
  return bag;
}
function refill(s) {
  while (s.queue.length < 16) { s.queue.push(...makeBag(s, s.bags === 0)); s.bags++; }
}

// ---------- creation ----------
export function create(config = {}) {
  const c = {
    mode: 'campaign', room: 0, size: 0, assists: false, feedback: 'show', seed: 1, das: 110, arr: 0, lock: 250, ...config,
  };
  c.room = Math.max(0, Math.min(missions.length - 1, c.room | 0));
  c.size = Math.max(0, Math.min(sizes.length - 1, c.size | 0));
  c.seed = c.seed >>> 0;
  const [cols, rows] = sizes[c.size];
  const s = {
    config: c, tick: 0, cols, rows, hiddenRows: HIDDEN_ROWS, rng: c.seed, bags: 0,
    piece: null, queue: [], hold: null, fromHold: false, swapped: false,
    cells: [], owners: {}, nextOwner: 1, repairs: [], guard: [], claims: [],
    score: 0, lines: 0, drops: 0, time: 0, status: 'playing', reason: '',
    charge: 0, combo: 0, lastAssist: -99, activeId: -1, activeEnd: 0, affected: 0, recent: '',
    ...(c.lab ? { storedAssist: -1 } : {}),
    ...(c.lab && c.lab.circulation || c.circulation && c.mode === 'campaign' ? {
      reserves: [-1, -1], prepared: -1, shield: false, surge: false, incoming: -1,
      untilStrike: c.mode === 'campaign' && c.room === 19 ? 6 : 0, sinceClear: 0, strikes: 0, strikeAt: 0,
      holdTurns: 0, holdPenalty: 1,
    } : {}),
    turns: 0, penalty: 1, hunger: 0, spit: 0, vision: 0, boost: 0,
    boostAt: 20, claimAt: 10, visionAt: 12, spitAt: 15, guardElapsed: 0,
    fall: 0, ground: 0, lockResets: 0, warned: false, danger: false,
    keys: { left: false, right: false, soft: false }, dir: 0, dasAt: 0, softAt: 0, inputs: 0,
    feedback: '', faults: 0, streak: 0,
  };
  refill(s);
  const m = spec(s);
  if ((m && m.hold) || (!m && c.assists)) {
    for (let i = 1; i <= 3; i++) s.repairs.push({ x: cols - 1, y: rows - i, waste: true });
  }
  s.piece = spawnPiece(s, s.queue.shift());
  refill(s);
  return s;
}

// ---------- internals ----------
function lose(s, ev, reason) {
  if (s.status !== 'playing') return;
  s.status = 'lost'; s.reason = reason;
  ev.push({ type: 'lose', text: reason });
}
function win(s, ev, reason) {
  if (s.status !== 'playing') return;
  s.status = 'won'; s.reason = reason;
  ev.push({ type: 'win', text: reason });
}
function checkBoss(s, ev) {
  const m = spec(s);
  if (m && s.status === 'playing' && s.score >= m.hp) win(s, ev, 'Boss defeated');
}
function shiftPile(s, d) {
  for (const a of s.cells) a.y += d;
  for (const a of s.repairs) a.y += d;
}
function removeGuard(s) { s.guard.shift(); shiftPile(s, 1); }
// The Guard Break shield absorbs the next real pressure, claim, hunger, Spit or Prediction before it changes anything.
function guarded(s, ev, id) {
  if (!s.shield) return false;
  s.shield = false;
  ev.push({ type: 'guarded', id });
  return true;
}
function pressureRow(s, ev, text) {
  if (guarded(s, ev, 6)) return true;
  if (filledRows(s) >= s.rows) { lose(s, ev, 'Pressure overflow'); return false; }
  shiftPile(s, -1);
  s.guard.push(s.time + 6);
  const p = s.piece, g = grid(s);
  while (!fitsG(g, s.cols, s.rows, p.id, p.rot, p.x, p.y) && p.y > -HIDDEN_ROWS) p.y--;
  if (!fitsG(g, s.cols, s.rows, p.id, p.rot, p.x, p.y)) { lose(s, ev, 'Pressure overflow'); return false; }
  s.warned = false;
  ev.push({ type: 'attack', id: text === 'rush' ? 0 : 6, count: s.guard.length, text: text === 'rush' ? 'rush pressure' : text });
  return true;
}
function claimCandidates(s) {
  if (s.claims.length >= claimMax(s)) return [];
  const cx = Math.floor(s.cols / 2);
  const territory = [{ x: cx, y: s.rows - 2 }, ...s.cells.filter(b => s.owners[b.owner].claimed)];
  return s.cells.filter(b => !s.owners[b.owner].claimed && territory.some(a => Math.abs(b.x - a.x) + Math.abs(b.y - a.y) === 1));
}
// True when the claim happened or the shield absorbed it.
function claimOne(s, ev) {
  const cand = claimCandidates(s);
  if (!cand.length) return false;
  if (guarded(s, ev, 5)) return true;
  const o = pick(s, cand).owner;
  s.owners[o].claimed = true; s.claims.push(o);
  ev.push({ type: 'attack', id: 5, count: s.claims.length, text: 'claim' });
  return true;
}
function relay(s) { return has(s, 0) && !has(s, 6); }
function pressureActive(s) { return has(s, 6) || (relay(s) && s.boost > s.time); }

function startRush(s, ev) {
  s.boost = s.time + 11;
  ev.push({ type: 'attack', id: 0, count: 11, text: 'rush' });
}
function startSpit(s, ev) {
  if (guarded(s, ev, 1)) return;
  s.spit = s.time + Math.min(8, 4 + tier(s) * 0.4);
  s.charge = 0; s.activeId = -1; s.activeEnd = 0;
  ev.push({ type: 'attack', id: 1, text: 'spit' });
}
function startVision(s, ev) {
  if (s.config.revision === 3 && active(s) === 4) {
    ev.push({ type: 'relief', id: 4, text: 'echo' });
    return;
  }
  s.vision = s.time + Math.min(7, 4 + tier(s) * 0.3);
  ev.push({ type: 'attack', id: 4, text: 'vision' });
}
function markPenalty(s, ev) {
  if (guarded(s, ev, 2)) return;
  s.penalty = Math.max(0.25, 0.7 - tier(s) * 0.05);
  ev.push({ type: 'attack', id: 2, text: 'prediction' });
}
function eatOne(s, ev) {
  if (!s.cells.length) return false;
  if (guarded(s, ev, 3)) return true;
  const top = Math.min(...s.cells.map(a => a.y));
  const victim = pick(s, s.cells.filter(a => a.y === top)).owner;
  s.cells = s.cells.filter(a => a.owner !== victim);
  s.claims = s.claims.filter(b => b !== victim);
  ev.push({ type: 'attack', id: 3, count: victim, text: 'hunger' });
  return true;
}

// Lab hook: fire one enemy's effect right now, whether or not the mission runs it. Enemy clocks are untouched.
export function fireEnemy(s, id, ev = []) {
  if (s.status !== 'playing') return ev;
  const warn = text => ev.push({ type: 'warning', id, text });
  switch (id) {
    case 0: startRush(s, ev); break;
    case 1: startSpit(s, ev); break;
    case 2:
      if (s.penalty === 1) markPenalty(s, ev); else warn('Prediction: the current piece is already marked');
      break;
    case 3:
      if (eatOne(s, ev)) prune(s); else warn('Hunger: no placed pieces to eat');
      break;
    case 4: startVision(s, ev); break;
    case 5:
      if (!claimOne(s, ev)) warn(s.claims.length >= claimMax(s) ? `Claim: limit of ${claimMax(s)} reached` : 'Claim: no unclaimed piece touches the source or a claimed piece');
      break;
    case 6: pressureRow(s, ev, 'pressure'); break;
    default: break;
  }
  return ev;
}

function expireGuards(s, ev) {
  while (s.guard.length && s.guard[0] <= s.time + 1e-9) {
    removeGuard(s);
    if (fx(s)) ev.push({ type: 'relief', id: 6, count: 0, text: 'expired' });
  }
}

// ---------- lab circulation: room 19 strike schedule ----------
// One strike per N placements (6 above 70% HP left, 5 above 30%, else 4); six placements without a clear tighten it by one until a clear.
function strikeInterval(s) {
  const hp = spec(s).hp, left = (hp - s.score) / hp;
  return (left > 0.7 ? 6 : left > 0.3 ? 5 : 4) - (s.surge ? 1 : 0);
}
function nextStrike(s) {
  const target = spec(s).hp;
  const phase = s.score >= .7 * target ? 3 : s.score >= .3 * target ? 2 : 1;
  const id = STRIKES[s.strikes % phase];
  if (id === 5 && !claimCandidates(s).length) return 6;
  if (id === 3 && !s.cells.length) return 6;
  return id;
}
function advanceStrikes(s, ev, cleared) {
  let tighten = false;
  if (cleared) { s.sinceClear = 0; s.surge = false; }
  else if (++s.sinceClear === 6) { s.surge = true; tighten = true; }
  if (s.incoming >= 0) {
    if (s.untilStrike > 0) s.untilStrike--;
    return;
  }
  // Unwarned strikes always keep at least one placement after the warning.
  s.untilStrike = Math.max(1, s.untilStrike - 1 - (tighten ? 1 : 0));
  if (s.untilStrike <= 2) {
    s.incoming = nextStrike(s); s.strikeAt = s.time + 1.5;
    ev.push({ type: 'warning', id: s.incoming, count: s.untilStrike, text: 'strike' });
  }
}
function strikeDue(s, ev) {
  if (s.incoming < 0 || s.untilStrike > 0 || s.time + 1e-9 < s.strikeAt) return;
  const id = s.incoming;
  s.incoming = -1; s.strikes++;
  ev.push({ type: 'strike', id, count: s.strikes });
  if (id === 6) { if (!pressureRow(s, ev, 'pressure')) return; }
  else if (id === 5) claimOne(s, ev);
  else if (eatOne(s, ev)) prune(s);
  s.untilStrike = strikeInterval(s);
}

function enemyClocks(s, ev) {
  const t = s.time;
  if (finale(s)) { expireGuards(s, ev); strikeDue(s, ev); return; }
  if (has(s, 0) && t >= s.boostAt) {
    startRush(s, ev); s.boostAt = s.boost + 20;
    if (relay(s)) s.guardElapsed = 0;
    // Rush in a room that also runs Guard Pressure brings an extra row immediately.
    if (has(s, 6) && !pressureRow(s, ev, 'rush')) return;
  }
  if (has(s, 1) && t >= s.spitAt) { startSpit(s, ev); s.spitAt = Math.max(s.spit, t) + 15; }
  if (has(s, 4) && t >= s.visionAt) { startVision(s, ev); s.visionAt = Math.max(t, s.vision) + 12; }
  if (has(s, 5) && t >= s.claimAt) { claimOne(s, ev); s.claimAt += 10; }
  expireGuards(s, ev);
  if (relay(s) && s.boost <= t) s.guardElapsed = 0;
  if (pressureActive(s)) {
    const iv = guardInterval(s);
    if (!s.warned && s.guardElapsed >= iv - 2) { s.warned = true; ev.push({ type: 'warning', id: 6, text: 'pressure' }); }
    if (s.guardElapsed >= iv - 1e-9) {
      s.guardElapsed -= iv;
      if (s.guardElapsed < 0) s.guardElapsed = 0;
      pressureRow(s, ev, 'pressure');
    }
  }
}

function fullRows(s) {
  const counts = new Uint8Array(s.rows);
  for (const a of s.cells) if (!s.owners[a.owner].claimed && !isSource(s, a.x, a.y) && a.y >= 0) counts[a.y]++;
  for (const a of s.repairs) if (!isSource(s, a.x, a.y)) counts[a.y]++;
  const lines = [];
  for (let j = 0; j < s.rows; j++) if (counts[j] === s.cols) lines.push(j);
  return lines;
}
function shiftCleared(s, lines) {
  const keep = a => {
    if (lines.includes(a.y)) return false;
    for (const r of lines) if (a.y < r) a.y++;
    return true;
  };
  s.cells = s.cells.filter(keep);
  s.repairs = s.repairs.filter(keep);
}
function prune(s) {
  const live = new Set(s.claims);
  for (const a of s.cells) live.add(a.owner);
  for (const k of Object.keys(s.owners)) if (!live.has(+k)) delete s.owners[k];
}
function resolveRows(s, ev) {
  const lines = fullRows(s);
  if (!lines.length) return 0;
  let mult = 1;
  for (const a of s.cells) if (lines.includes(a.y)) mult = Math.min(mult, s.owners[a.owner].penalty);
  const alert = active(s) === 0 && filledRows(s) >= DANGER;
  const relieved = s.spit > s.time;
  shiftCleared(s, lines);
  if (s.guard.length) {
    removeGuard(s);
    if (fx(s)) ev.push({ type: 'relief', id: 6, count: lines.length, text: 'clear' });
  }
  if (s.spit > s.time) { s.spit = 0; s.spitAt = s.time + 15; }
  let cleared = lines.length;
  const rows = lines.slice();
  if (s.claims.length) {
    s.owners[s.claims.shift()].claimed = false;
    const rel = fullRows(s);
    if (rel.length) { shiftCleared(s, rel); cleared += rel.length; rows.push(...rel); }
  }
  s.lines += cleared;
  const perLine = s.config.revision === 3 ? 60 : 200;
  s.score += Math.round(SCORE_TABLE[Math.min(4, cleared)] * mult * (alert ? 1.5 : 1)) + (active(s) >= 0 ? perLine * cleared : 0);
  ev.push({ type: 'clear', count: cleared, text: alert ? 'alert' : mult < 1 ? 'penalty' : '', rows });
  if (relieved && fx(s)) ev.push({ type: 'relief', id: 1, count: cleared, text: 'clear' });
  if (has(s, 3) && !finale(s)) {
    s.hunger += cleared;
    while (s.hunger >= meal(s)) {
      s.hunger -= meal(s);
      eatOne(s, ev);
    }
  }
  prune(s);
  return cleared;
}

function findHole(s) {
  const g = grid(s);
  for (let y = s.rows - 1; y >= 1; y--) {
    for (let x = 0; x < s.cols; x++) {
      if (!g[y * s.cols + x] && s.cells.some(a => a.x === x && a.y < y)) return { x, y };
    }
  }
  return null;
}
const hasTarget = (s, id) => (id === 5 ? findHole(s) !== null : circ(s) && id === GUARD_ID ? !s.shield || s.guard.length > 0 : s.repairs.some(b => b.waste));
function applyEffect(s, id, ev = []) {
  s.affected = 0;
  if (circ(s) && id === GUARD_ID) {
    if (!hasTarget(s, id)) { s.recent = 'ALREADY GUARDED'; return 0; }
    if (s.guard.length) {
      removeGuard(s);
      ev.push({ type: 'relief', id, count: 0, text: 'guard break' });
    }
    s.affected = 1; s.shield = true; s.recent = 'GUARD ARMED';
    ev.push({ type: 'shield', id, count: 1, text: 'armed' });
  } else if (id === 5) {
    const h = findHole(s);
    if (h) { s.repairs.push({ x: h.x, y: h.y, waste: false }); s.affected = 1; s.recent = 'HOLE SEALED'; }
    else s.recent = 'NO HOLES';
  } else {
    const limit = id === 3 ? 8 : 6;
    s.repairs = s.repairs.filter(b => {
      if (!b.waste || s.affected >= limit) return true;
      s.affected++; return false;
    });
    s.recent = (id === 3 ? 'DIGEST' : 'BREAK') + ' · ' + s.affected;
  }
  return s.affected;
}
const effectBonus = (id, n) => 150 + n * (id === 5 ? 120 : id === 3 ? 40 : 20);

// Lab hook: apply a stored effect as soon as it has a valid target.
export function releaseStored(s, ev = []) {
  const id = s.storedAssist;
  if (!(id >= 0) || TIMED[id] || s.status !== 'playing' || !assistsOn(s) || !hasTarget(s, id)) return ev;
  const n = applyEffect(s, id, ev);
  s.storedAssist = -1;
  s.score += effectBonus(id, n);
  ev.push({ type: 'released', id, count: n, text: s.recent });
  checkBoss(s, ev);
  return ev;
}

// Missing mask means an earlier replay, practice or a non-campaign mode.
export const knownAssist = (s,id) => s.config.unlocked == null || !!(s.config.unlocked & (1 << id));
function activateTimed(s, id) {
  s.activeId = id; s.activeEnd = s.time + 8;
  if (s.config.revision === 3 && id === 4) s.vision = 0;
}
function resolveHold(s, id, ev) {
  s.fromHold = false;
  const lab = fx(s), need = chargeNeed(s);
  if (!knownAssist(s,id) && s.charge >= need-1) {
    ev.push({type:'warning',id,text:'Charge saved'});
    return false;
  }
  if (s.charge < need) s.charge++;
  if (lab) ev.push({ type: 'charge', count: s.charge, id });
  if (s.charge < need) return false;
  s.affected = 0; s.recent = '';
  if (TIMED[id]) {
    s.charge = 0;
    activateTimed(s, id);
    ev.push({ type: 'assist', id, count: 0, text: ABILITIES[id] });
    return true;
  }
  const n = applyEffect(s, id, ev);
  if (lab && !n) {
    // Nothing to act on yet: bank one effect, or keep the full charge for a later placement.
    if (circ(s) || s.config.lab.policy === 'preserve' || s.storedAssist >= 0) {
      s.recent = 'CHARGE KEPT';
      ev.push({ type: 'preserved', id, count: s.charge, text: s.recent });
    } else {
      s.charge = 0; s.storedAssist = id;
      s.recent = 'STORED · ' + ABILITIES[id];
      ev.push({ type: 'stored', id, count: 1, text: s.recent });
    }
    return false;
  }
  s.charge = 0;
  ev.push({ type: 'assist', id, count: s.affected, text: s.recent });
  return true;
}

// ---------- lab circulation: reserves ----------
// The dose the current piece would deliver on landing: a withdrawn reserve, else an eligible held-piece dose; -1 when none.
function naturalDose(s) {
  const p = s.piece;
  return s.fromHold && p && assistsOn(s) && s.spit <= s.time && knownAssist(s, p.id) && s.charge >= chargeNeed(s) - 1 ? p.id : -1;
}
export function readyDose(s) {
  if (!circ(s)) return -1;
  return s.prepared >= 0 ? s.prepared : naturalDose(s);
}
function reserve(s, n, ev) {
  if (!circ(s) || !(campaign(s) || assistsOn(s))) return;
  if (n >= reserveSlots(s)) { ev.push({ type: 'warning', text: 'Reserve locked' }); return; }
  const dose = readyDose(s), held = s.reserves[n];
  if (dose >= 0) {
    if (s.prepared >= 0) s.prepared = -1;
    else { s.charge = 0; s.fromHold = false; }
    s.reserves[n] = dose;
    if (held < 0) ev.push({ type: 'reserve', id: dose, count: n, text: 'stored' });
    else { s.prepared = held; ev.push({ type: 'reserve', id: held, x: dose, count: n, text: 'swapped' }); }
  } else if (held >= 0) {
    s.prepared = held; s.reserves[n] = -1;
    ev.push({ type: 'reserve', id: held, count: n, text: 'withdrawn' });
  } else ev.push({ type: 'warning', text: 'Reserve empty' });
}
// Apply the withdrawn dose on landing. If it cannot act (Spit, or nothing to act on) it goes back to a free slot.
function landPrepared(s, ev) {
  const id = s.prepared;
  if (id < 0) return;
  s.prepared = -1;
  if (s.spit > s.time || (!TIMED[id] && !hasTarget(s, id))) {
    let k = -1;
    for (let i = 0; i < reserveSlots(s); i++) if (s.reserves[i] < 0) { k = i; break; }
    // After swapping a natural dose into a full bank, both slots can be
    // occupied. Keep the unspent dose on deck rather than overwriting a slot.
    if (k < 0) s.prepared = id;
    else s.reserves[k] = id;
    ev.push({ type: 'reserve', id, count: k, text: 'kept' });
    return;
  }
  if (s.config.revision === 3) s.score += 50;
  if (TIMED[id]) {
    activateTimed(s, id); s.score += 150;
    ev.push({ type: 'assist', id, count: 0, text: ABILITIES[id] });
  } else {
    const n = applyEffect(s, id, ev);
    s.score += effectBonus(id, n);
    ev.push({ type: 'released', id, count: n, text: s.recent });
  }
}

// ---------- training finesse ----------
const finesseCache = new Map();
function finesse(s, id) {
  const key = id + ':' + s.cols + ':' + s.rows;
  let table = finesseCache.get(key);
  if (table) return table;
  table = new Map();
  const g = new Uint8Array(s.cols * s.rows), c = s.cols, r = s.rows;
  const start = spawnPiece(s, id);
  const seen = new Map([[start.x + ',' + start.y + ',0', 0]]);
  const queue = [start];
  const slide = (p, d) => {
    const q = { ...p };
    while (fitsG(g, c, r, q.id, q.rot, q.x + d, q.y)) q.x += d;
    return q.x === p.x ? null : q;
  };
  for (let qi = 0; qi < queue.length; qi++) {
    const p = queue[qi], cost = seen.get(p.x + ',' + p.y + ',' + p.rot);
    const tk = p.x + ',' + p.rot;
    if (!table.has(tk) || table.get(tk) > cost) table.set(tk, cost);
    const next = [];
    for (const d of [-1, 1]) {
      if (fitsG(g, c, r, id, p.rot, p.x + d, p.y)) next.push({ ...p, x: p.x + d });
      const sl = slide(p, d); if (sl) next.push(sl);
    }
    for (const turn of [1, 2, 3]) { const q = { ...p }; if (rotatePiece(g, c, r, q, turn)) next.push(q); }
    for (const q of next) {
      const k = q.x + ',' + q.y + ',' + q.rot;
      if (seen.has(k)) continue;
      seen.set(k, cost + 1); queue.push(q);
    }
  }
  finesseCache.set(key, table);
  return table;
}
export function optimalInputs(s, id, x, rot) {
  const v = finesse(s, id).get(x + ',' + rot);
  return v === undefined ? null : v;
}

// ---------- piece lifecycle ----------
function deal(s, ev, forced) {
  const id = forced === undefined ? s.queue.shift() : forced;
  refill(s);
  s.piece = spawnPiece(s, id);
  s.fall = s.ground = 0; s.lockResets = 0; s.inputs = 0;
  ev.push({ type: 'spawn', id, x: s.piece.x });
  if (!fits(s, id, 0, s.piece.x, 0)) lose(s, ev, 'Stack full');
}

function lockPiece(s, ev) {
  const p = s.piece, sh = parts[p.id][p.rot];
  const training = s.config.mode === 'training';
  s.drops++;
  let top = false;
  for (const [i, j] of sh.cells) if (p.y + j < 0) top = true;
  ev.push({ type: 'lock', id: p.id, x: p.x, y: p.y, count: p.y });
  if (top) { lose(s, ev, 'Top out'); return; }
  // Finesse is judged before the placement is removed from the practice board.
  let redo = false;
  if (training) {
    const opt = optimalInputs(s, p.id, p.x, p.rot);
    const fault = opt !== null && s.inputs > opt;
    if (fault) { s.faults++; s.streak = 0; } else s.streak++;
    const off = s.config.feedback === 'off';
    s.feedback = off ? '' : opt === null ? 'No lookup data for this placement.' : `${s.inputs} inputs used / ${opt} optimal`;
    if (!off) ev.push({ type: 'training', id: p.id, count: s.inputs, x: opt === null ? -1 : opt, text: fault ? (s.config.feedback === 'redo' ? 'redo' : 'fault') : 'optimal' });
    redo = fault && s.config.feedback === 'redo';
  }
  if (redo) {
    s.drops--;
    s.turns = 0; s.penalty = 1; s.fromHold = false; s.swapped = false; s.hold = null;
    deal(s, ev, p.id);
    return;
  }
  const owner = s.nextOwner++;
  s.owners[owner] = { id: p.id, rot: p.rot, claimed: false, penalty: s.penalty };
  sh.cells.forEach(([i, j], source) => s.cells.push({ x: p.x + i, y: p.y + j, owner, source, i, j }));
  const reserved = circ(s) && s.prepared >= 0 && naturalDose(s) >= 0;
  if (s.fromHold && s.spit <= s.time && assistsOn(s) && !reserved) {
    const trigger = s.charge === chargeNeed(s) - 1 || (fx(s) && s.charge >= chargeNeed(s)), danger = filledRows(s) >= DANGER;
    if (resolveHold(s, p.id, ev) && trigger) {
      s.combo = s.drops - s.lastAssist <= 6 ? s.combo + 1 : 1;
      s.lastAssist = s.drops;
      s.score += s.config.revision === 3 ? 75 + 25 * Math.min(3, s.combo - 1) : 150 + 100 * (s.combo - 1);
      if (p.id === 5 && s.affected) s.score += 120;
      if (p.id === 3 || p.id === 6) s.score += s.affected * (p.id === 3 ? 40 : 20);
      if (danger && (p.id === 0 || ((p.id === 3 || p.id === 6) && s.affected))) s.score += 300;
    }
  }
  if (circ(s)) landPrepared(s, ev);
  s.fromHold = false;
  if (training) {
    s.cells = []; s.owners = {}; s.claims = []; s.penalty = 1; s.turns = 0; s.swapped = false;
    deal(s, ev);
    return;
  }
  const cleared = resolveRows(s, ev);
  if (s.config.lab) releaseStored(s, ev);
  checkBoss(s, ev);
  if (s.status !== 'playing') return;
  if (finale(s)) advanceStrikes(s, ev, cleared);
  if (s.config.mode === 'sprint' && s.lines >= SPRINT_LINES) { win(s, ev, 'Sprint complete'); return; }
  s.turns = 0; s.swapped = false; s.penalty = 1;
  deal(s, ev);
}

function afterMove(s) {
  const p = s.piece;
  if (fits(s, p.id, p.rot, p.x, p.y + 1)) s.ground = 0;
  else if (s.lockResets < MAX_LOCK_RESETS) { s.ground = 0; s.lockResets++; }
}
function tryMove(s, d, ev) {
  const p = s.piece;
  if (!fits(s, p.id, p.rot, p.x + d, p.y)) return false;
  p.x += d; afterMove(s);
  ev.push({ type: 'move', id: p.id, x: p.x });
  return true;
}
function softStep(s, ev) {
  const p = s.piece;
  if (!fits(s, p.id, p.rot, p.x, p.y + 1)) return;
  p.y++; s.ground = 0; s.score++;
  ev.push({ type: 'move', id: p.id, x: p.x, count: p.y, text: 'soft' });
  checkBoss(s, ev);
  if (s.status === 'won') return;
}
function hold(s, ev) {
  if (!holdEnabled(s)) { ev.push({ type: 'warning', text: 'Hold locked' }); return; }
  if (s.swapped) { ev.push({ type: 'warning', text: 'Place before swapping' }); return; }
  const stored = s.hold, id = s.piece.id, resets = s.lockResets;
  s.hold = id; s.fromHold = stored !== null; s.swapped = true;
  // Prediction marks follow the piece, not the Hold slot: turns and the penalty travel with it both ways.
  if (circ(s)) {
    [s.turns, s.holdTurns] = [s.holdTurns, s.turns];
    [s.penalty, s.holdPenalty] = [s.holdPenalty, s.penalty];
  }
  ev.push(fx(s) ? { type: 'hold', id, retrieved: stored !== null } : { type: 'hold', id });
  deal(s, ev, stored === null ? undefined : stored);
  if (stored !== null) s.lockResets = resets;
  s.fromHold = stored !== null;
}
function press(s, key, ev) {
  const p = s.piece;
  switch (key) {
    case 'left': case 'right': {
      const d = key === 'left' ? -1 : 1;
      s.keys[key] = true; s.dir = d; s.dasAt = s.time + s.config.das / 1000; s.inputs++;
      tryMove(s, d, ev);
      break;
    }
    case 'soft': s.keys.soft = true; s.softAt = s.time + 0.12; softStep(s, ev); break;
    case 'drop': {
      const y = bottom(s);
      const dist = y - p.y, previousDrops = s.drops;
      s.score += 2 * dist; p.y = y;
      ev.push({ type: 'drop', id: p.id, x: p.x, y: p.y, count: dist });
      lockPiece(s, ev);
      if (s.config.mode === 'training' && s.drops === previousDrops && s.status === 'playing') s.score -= 2 * dist;
      break;
    }
    case 'cw': case 'ccw': case 'flip': {
      s.inputs++;
      if (!rotatePiece(grid(s), s.cols, s.rows, p, ROTATE_TURN[key], s.config.revision === 3)) break;
      if (has(s, 2) && !(s.config.revision === 3 && active(s) === 2) && ++s.turns > 4 && s.penalty === 1) markPenalty(s, ev);
      afterMove(s);
      ev.push({ type: 'rotate', id: p.id, x: p.x, count: p.rot });
      break;
    }
    case 'hold': hold(s, ev); break;
    case 'reserve1': reserve(s, 0, ev); break;
    case 'reserve2': reserve(s, 1, ev); break;
    default: break;
  }
}
function release(s, key) {
  if (key === 'soft') { s.keys.soft = false; return; }
  if (key !== 'left' && key !== 'right') return;
  s.keys[key] = false;
  const d = key === 'left' ? -1 : 1;
  if (s.dir === d) {
    s.dir = s.keys.left ? -1 : s.keys.right ? 1 : 0;
    if (s.dir) s.dasAt = s.time + s.config.das / 1000;
  }
}
function repeats(s, ev) {
  const t = s.time;
  if (s.dir && t + 1e-9 >= s.dasAt) {
    const arr = s.config.arr / 1000;
    if (arr <= 0) { while (tryMove(s, s.dir, ev)); s.dasAt = t; }
    else while (t + 1e-9 >= s.dasAt) { tryMove(s, s.dir, ev); s.dasAt += arr; }
  }
  if (s.keys.soft && t + 1e-9 >= s.softAt && s.status === 'playing') {
    softStep(s, ev);
    s.softAt = t + (active(s) === 1 ? 0.104 : 0.065);
  }
}
function gravityStep(s, ev) {
  const p = s.piece, g = grid(s), gr = gravity(s), delay = lockDelay(s);
  let seconds = DT, locked = false;
  while (fitsG(g, s.cols, s.rows, p.id, p.rot, p.x, p.y + 1)) {
    s.ground = 0;
    const rem = Math.max(0, gr - s.fall);
    if (seconds + 1e-10 < rem) { s.fall += seconds; return; }
    seconds = Math.max(0, seconds - rem); s.fall = 0; p.y++;
  }
  s.fall = 0; s.ground += seconds;
  locked = s.ground + 1e-10 >= delay;
  if (locked) lockPiece(s, ev);
}

// ---------- public API ----------
export function step(s, inputs = []) {
  const ev = [];
  if (s.status !== 'playing') return ev;
  s.tick++; s.time = s.tick / HZ;
  if (fx(s) && s.spit > 0 && s.time >= s.spit && (s.tick - 1) / HZ < s.spit) ev.push({ type: 'relief', id: 1, count: 0, text: 'expired' });
  const m = spec(s);
  for (const inp of inputs) {
    if (s.status !== 'playing') return ev;
    if (inp.charCodeAt(0) === 45) release(s, inp.slice(1)); else press(s, inp, ev);
  }
  if (s.status !== 'playing') return ev;
  if (m && m.time && s.time >= m.time) { lose(s, ev, 'Time expired'); return ev; }
  if (!s.config.quiet && !finale(s) && pressureActive(s)) s.guardElapsed += DT;
  if (campaign(s) && !s.config.quiet) { enemyClocks(s, ev); if (s.status !== 'playing') return ev; }
  repeats(s, ev);
  if (s.status !== 'playing') return ev;
  gravityStep(s, ev);
  if (s.status === 'playing') {
    const d = filledRows(s) >= DANGER;
    if (d && !s.danger) ev.push({ type: 'warning', id: -1, text: 'danger' });
    s.danger = d;
  }
  return ev;
}

export function digest(s) {
  const str = JSON.stringify(s);
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}
