// Headless player: decisions inspect the board, but every real action goes through step().
// Campaign rooms play as the shipped game does: size index 3 (12x22), config.circulation, the lesson unlock mask.
// node tools/playthrough.js [--seed N] [--pace seconds] [--room 1.1|sprint|all] [--max-pieces N] [--size N]
// Exits 1 when any campaign room is not won.
// The planner (candidates/choose) and the simulation loop (play) are exported so tools/balance.js can drive them with
// player profiles; with no options they behave exactly like the original single-player CLI.
import { pathToFileURL } from 'node:url';
import { create, step, bottom, fits, isSource, roomRules, HZ } from '../src/engine.js';
import { missions, parts, sizes } from '../src/content.js';
import { unlocks } from '../src/lessons.js';

export const copy = s => JSON.parse(JSON.stringify(s));
const rotation = [[], ['cw'], ['flip'], ['ccw']];

// Features are evaluated after a hypothetical lock and clear, without touching the real state.
export function value(s, p, y) {
  const { cols: w, rows: h } = s;
  const occupied = new Uint8Array(w * h), eligible = new Uint8Array(w * h);
  for (const a of s.cells) if (a.y >= 0 && a.y < h) {
    occupied[a.y * w + a.x] = 1;
    if (!s.owners[a.owner].claimed && !isSource(s, a.x, a.y)) eligible[a.y * w + a.x] = 1;
  }
  for (const a of s.repairs) if (a.y >= 0 && a.y < h) {
    occupied[a.y * w + a.x] = 1;
    if (!isSource(s, a.x, a.y)) eligible[a.y * w + a.x] = 1;
  }
  for (let j = h - s.guard.length; j < h; j++) for (let x = 0; x < w; x++) occupied[j * w + x] = 1;
  for (const [dx, dy] of parts[p.id][p.rot].cells) {
    const yy = y + dy, xx = p.x + dx;
    if (yy < 0) return -1e9;
    occupied[yy * w + xx] = 1;
    if (!isSource(s, xx, yy)) eligible[yy * w + xx] = 1;
  }
  const cleared = new Uint8Array(h);
  let lines = 0;
  for (let j = 0; j < h - s.guard.length; j++) {
    let n = 0; for (let x = 0; x < w; x++) n += eligible[j * w + x];
    if (n === w) { cleared[j] = 1; lines++; }
  }
  const heights = new Int16Array(w);
  let holes = 0, aggregate = 0, maximum = 0, bump = 0;
  for (let x = 0; x < w; x++) {
    let seen = false, height = 0, dst = h - 1;
    for (let j = h - 1; j >= 0; j--) {
      if (cleared[j]) continue;
      if (occupied[j * w + x]) height = h - dst;
      dst--;
    }
    heights[x] = height; aggregate += height; maximum = Math.max(maximum, height);
    for (let j = 0; j < h; j++) {
      if (cleared[j]) continue;
      if (occupied[j * w + x]) seen = true; else if (seen) holes++;
    }
    if (x) bump += Math.abs(heights[x] - heights[x - 1]);
  }
  return lines * 8 - holes * 9 - aggregate * 0.48 - bump * 0.7 - maximum * 0.3 - Math.max(0, maximum - 12) ** 2 * 1.5;
}

// Every reachable placement of the current piece (and, when allowed, of the Hold swap), each with its action list.
// hold: 'allow' considers both, 'never' only the current piece, 'only' only the swapped-in piece.
export function candidates(s, hold = 'allow') {
  const list = [];
  for (const useHold of [false, true]) {
    if (useHold ? hold === 'never' : hold === 'only') continue;
    if (useHold && (s.swapped || (s.config.mode === 'campaign' && !roomRules(s.config).hold))) continue;
    const base = copy(s);
    const prefix = useHold ? ['hold'] : [];
    if (useHold) { step(base, ['hold']); if (base.status !== 'playing') continue; }
    for (const turns of rotation) {
      const rotated = copy(base);
      let valid = true;
      for (const turn of turns) if (!step(rotated, [turn]).some(e => e.type === 'rotate')) valid = false;
      if (!valid || rotated.status !== 'playing') continue;
      const p = rotated.piece;
      for (let x = 0; x <= rotated.cols - parts[p.id][p.rot].w; x++) {
        const direction = Math.sign(x - p.x);
        let clear = true;
        for (let xx = p.x + direction; direction && (direction > 0 ? xx <= x : xx >= x); xx += direction) {
          if (!fits(rotated, p.id, p.rot, xx, p.y)) { clear = false; break; }
        }
        if (!clear) continue;
        const q = { ...p, x };
        const y = bottom({ ...rotated, piece: q });
        const score = value(rotated, q, y);
        const moves = Array(Math.abs(x - p.x)).fill(direction < 0 ? 'left' : 'right');
        const actions = [...prefix, ...turns, ...moves, 'drop'];
        list.push({ score: score - 0.015 * actions.length, actions, hold: useHold });
      }
    }
  }
  return list;
}

export function choose(s, hold = 'allow') {
  let best = null;
  for (const c of candidates(s, hold)) if (!best || c.score > best.score) best = c;
  return best?.actions || ['drop'];
}

export const stackHeight = s => {
  let top = s.rows - s.guard.length;
  for (const a of s.cells) top = Math.min(top, a.y);
  for (const a of s.repairs) top = Math.min(top, a.y);
  return s.rows - top;
};

// options: seed, size, pace, maxPieces, plus hooks for profile drivers:
//   decide(s) -> action list (default: the planner), onEvents(events, s) after every step, onPiece(s, height) after every placement.
export function play(mode, index, options = {}) {
  const { seed = 1, size = 3, pace = 0.55, maxPieces = 800, decide = choose, onEvents, onPiece } = options;
  const campaign = mode === 'campaign';
  const config = { mode, room: index, size: campaign ? size : 0, seed, assists: campaign, ...(campaign ? { circulation: true, revision: 3, unlocked: unlocks(index) } : {}) };
  const s = create(config), attacks = {}, stats = { warnings: 0, assists: 0, maxHeight: 0 };
  const receive = ev => {
    for (const e of ev) {
      if (e.type === 'attack') attacks[e.text] = (attacks[e.text] || 0) + 1;
      if (e.type === 'warning') stats.warnings++;
      if (e.type === 'assist') stats.assists++;
    }
    if (onEvents && ev.length) onEvents(ev, s);
  };
  while (s.status === 'playing' && s.drops < maxPieces) {
    const start = s.tick, placed = s.drops, plan = decide(s), ticks = Math.round(pace * HZ);
    for (let i = 0; i < plan.length; i++) {
      const at = Math.round((i + 1) * ticks / plan.length);
      while (s.status === 'playing' && s.drops === placed && s.tick - start < at - 1) receive(step(s));
      if (s.status !== 'playing' || s.drops !== placed) break;
      const action = plan[i];
      receive(step(s, [action, '-' + action]));
    }
    while (s.status === 'playing' && s.drops === placed && s.tick - start < ticks) receive(step(s));
    const height = stackHeight(s);
    stats.maxHeight = Math.max(stats.maxHeight, height);
    if (onPiece) onPiece(s, height);
  }
  return { mode: mode === 'campaign' ? missions[index].id : mode, seed, status: s.status, reason: s.reason || (s.status === 'playing' ? 'piece limit' : ''), score: s.score, target: mode === 'campaign' ? missions[index].hp : 40, lines: s.lines, pieces: s.drops, seconds: Number(s.time.toFixed(3)), secondsPerPiece: s.drops ? Number((s.time / s.drops).toFixed(3)) : null, attacks, ...stats };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const option = (name, fallback) => { const i = args.indexOf(name); return i < 0 ? fallback : args[i + 1]; };
  const seed = Number(option('--seed', 1)) >>> 0;
  const pace = Number(option('--pace', 0.55));
  const maxPieces = Number(option('--max-pieces', 800));
  const room = option('--room', 'all');
  const sizeOption = option('--size', null);
  const size = sizeOption === null ? 3 : Number(sizeOption);
  if (!sizes[size] || !Number.isInteger(size) || !Number.isFinite(pace) || pace < 1/HZ) throw new Error('Invalid size or pace');
  const selected = room === 'all' ? [...missions.map((_, i) => ['campaign', i]), ['sprint', 0]] : room === 'sprint' ? [['sprint', 0]] : [['campaign', missions.findIndex(m => m.id === room)]];
  if (selected.some(([mode, index]) => mode === 'campaign' && index < 0)) throw new Error(`Unknown room ${room}`);
  let failed = 0;
  for (const [mode, index] of selected) {
    const result = play(mode, index, { seed, size, pace, maxPieces });
    if (result.status !== 'won') failed++;
    console.log(JSON.stringify(result));
  }
  if (failed) process.exitCode = 1;
}
