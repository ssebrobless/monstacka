import { parts } from './content.js';
import { step, fits, assistsOn, chargeNeed, fireEnemy, releaseStored, DANGER } from './engine.js';

// Dev-lab helpers that mutate a real engine state `s` through the same rules the game uses.
// Boards are built from whole tetromino owners so claims, hunger and stitch behave as in play.

export const BOARD_KINDS = ['empty', 'low', 'half', 'high', 'broken', 'waste', 'gap'];

const WASTE_TARGETS = 8;
const GAP_HEIGHT = 4;

const checkId = id => {
  if (!Number.isInteger(id) || id < 0 || id > 6) throw new RangeError(`piece/enemy id must be 0..6, got ${id}`);
  return id;
};

function makeRng(s) {
  let t = (s.config.seed ^ Math.imul(s.nextOwner + 1, 0x9e3779b1) ^ Math.imul(s.tick + 1, 0x85ebca6b)) >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), t | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}
const shuffle = (a, rnd) => {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

// Every piece/rotation with its row-major first cell as anchor.
const OPTIONS = parts.flatMap((rots, id) => rots.map((sh, rot) => {
  const cells = [...sh.cells].sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  return { id, rot, ax: cells[0][0], ay: cells[0][1], cells: sh.cells };
}));

function packer(s, mask, rnd) {
  const { cols, rows } = s;
  const occ = new Uint8Array(cols * rows);
  const placed = [];
  const fitsAt = (o, px, py) => o.cells.every(([i, j]) => {
    const x = px + i, y = py + j;
    return x >= 0 && x < cols && y >= 0 && y < rows && mask[y * cols + x] && !occ[y * cols + x];
  });
  const mark = (o, px, py, v) => { for (const [i, j] of o.cells) occ[(py + j) * cols + px + i] = v; };
  const next = pos => { while (pos < occ.length && (!mask[pos] || occ[pos])) pos++; return pos; };
  return {
    placed,
    greedy() {
      for (let pos = next(0); pos < occ.length; pos = next(pos + 1)) {
        const tx = pos % cols, ty = (pos / cols) | 0;
        for (const o of shuffle([...OPTIONS], rnd)) {
          const px = tx - o.ax, py = ty - o.ay;
          if (!fitsAt(o, px, py)) continue;
          mark(o, px, py, 1); placed.push({ o, px, py });
          break;
        }
      }
    },
    // Exact cover by backtracking; false when the node budget runs out.
    exact() {
      let nodes = 0;
      const solve = start => {
        const pos = next(start);
        if (pos >= occ.length) return true;
        if (++nodes > 20000) return false;
        const tx = pos % cols, ty = (pos / cols) | 0;
        for (const o of shuffle([...OPTIONS], rnd)) {
          const px = tx - o.ax, py = ty - o.ay;
          if (!fitsAt(o, px, py)) continue;
          mark(o, px, py, 1); placed.push({ o, px, py });
          if (solve(pos + 1)) return true;
          placed.pop(); mark(o, px, py, 0);
        }
        return false;
      };
      return solve(0);
    },
  };
}

function addPiece(s, id, rot, px, py) {
  const owner = s.nextOwner++;
  s.owners[owner] = { id, rot, claimed: false, penalty: 1 };
  parts[id][rot].cells.forEach(([i, j], source) => s.cells.push({ x: px + i, y: py + j, owner, source, i, j }));
}

const heightMask = (s, heights, holes = []) => {
  const mask = new Uint8Array(s.cols * s.rows);
  heights.forEach((h, x) => { for (let y = s.rows - h; y < s.rows; y++) mask[y * s.cols + x] = 1; });
  for (const [x, y] of holes) mask[y * s.cols + x] = 0;
  return mask;
};

function layout(s, kind, rnd) {
  const { cols, rows } = s;
  const between = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
  const well = Math.floor(rnd() * cols);
  const heights = Array.from({ length: cols }, () => 0);
  const fill = (lo, hi, skip) => { for (let x = 0; x < cols; x++) heights[x] = x === skip ? 0 : between(lo, hi); };
  switch (kind) {
    case 'low': fill(2, 3, well); return { mask: heightMask(s, heights) };
    case 'half': { const mid = rows >> 1; fill(mid - 1, mid + 1, well); return { mask: heightMask(s, heights) }; }
    case 'high': {
      // Danger-height shoulders around a lower centre so every piece still spawns.
      const cx = cols >> 1;
      for (let x = 1; x < cols; x++) heights[x] = x >= cx - 2 && x <= cx + 1 ? 9 : DANGER;
      return { mask: heightMask(s, heights) };
    }
    case 'broken': {
      fill(3, 7, well);
      const holes = [];
      for (let n = 0; n < cols + 2; n++) {
        const x = between(0, cols - 1);
        if (heights[x] < 2) continue;
        holes.push([x, between(rows - heights[x] + 1, rows - 1)]);
      }
      return { mask: heightMask(s, heights, holes) };
    }
    case 'gap': {
      heights.fill(GAP_HEIGHT, 0, cols - 1);
      return { mask: heightMask(s, heights), exact: true, gap: true };
    }
    case 'waste': {
      heights.fill(3, 0, cols - 2);
      const waste = Array.from({ length: WASTE_TARGETS }, (_, k) => ({ x: cols - 1, y: rows - 1 - k, waste: true }));
      return { mask: heightMask(s, heights), waste };
    }
    default: return { mask: heightMask(s, heights) };
  }
}

// Reset the board to a preset. Timers, charge, Hold and any stored effect are kept; a stored
// effect that now has a valid target (waste, a hole) is released and its events returned.
export function populate(s, kind) {
  if (!BOARD_KINDS.includes(kind)) throw new RangeError(`unknown board kind "${kind}"`);
  const rnd = makeRng(s);
  s.cells = []; s.owners = {}; s.repairs = []; s.claims = []; s.guard = [];
  s.warned = false;
  const plan = layout(s, kind, rnd);
  const pk = packer(s, plan.mask, rnd);
  if (plan.exact) {
    if (!pk.exact()) {
      // Guaranteed fallback: one upright bar per column of the rectangle.
      pk.placed.length = 0;
      for (let x = 0; x < s.cols - 1; x++) pk.placed.push({ o: OPTIONS.find(o => o.id === 0 && o.rot === 0), px: x, py: s.rows - GAP_HEIGHT });
    }
  } else pk.greedy();
  for (const { o, px, py } of pk.placed) addPiece(s, o.id, o.rot, px, py);
  if (kind === 'broken') {
    // Keep original source indices so the renderer has real severed edges.
    s.cells = s.cells.filter(cell => cell.source !== 1);
  }
  if (plan.waste) s.repairs.push(...plan.waste);
  if (kind === 'gap') {
    s.piece = {id:0,rot:0,x:s.cols-1,y:0};
    s.fromHold = s.swapped = false;
    s.turns = s.fall = s.ground = s.lockResets = 0;
    s.penalty = 1;
  }
  const p = s.piece;
  if (!fits(s, p.id, p.rot, p.x, p.y)) {
    p.x = Math.floor((s.cols - parts[p.id][0].w) / 2); p.y = 0; p.rot = 0;
    s.fall = s.ground = 0; s.lockResets = 0;
  }
  return s.config.lab ? releaseStored(s, []) : [];
}

// Queue a piece as the next one dealt.
export function forceNext(s, id) {
  s.queue.unshift(checkId(id));
  return id;
}

// Hold `id`, one placement short of a trigger, swap available, spit cleared.
export function prime(s, id) {
  s.hold = checkId(id);
  s.charge = chargeNeed(s) - 1;
  s.swapped = false; s.fromHold = false;
  s.spit = 0;
  return id;
}

// Fire a real assist: prime, swap `id` in from Hold, hard-drop it. Returns every event produced.
export function triggerAssist(s, id) {
  checkId(id);
  const ev = [];
  const warn = text => { ev.push({ type: 'warning', id, text }); return ev; };
  if (s.status !== 'playing') return warn('The game is over');
  if (!assistsOn(s)) return warn('Hold assists are off in this room');
  prime(s, id);
  ev.push(...step(s, ['hold']));
  if (s.status !== 'playing') return ev;
  if (s.piece.id !== id || !s.fromHold) return warn('Hold swap was refused');
  ev.push(...step(s, ['drop']));
  return ev;
}

// Activate one enemy now through the engine's own effect code, whether or not the mission runs it.
// Enemy clocks are left alone. Claim/Hunger without a valid target return a warning instead.
export function triggerEnemy(s, id) {
  return fireEnemy(s, checkId(id), []);
}
