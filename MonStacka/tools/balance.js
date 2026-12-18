// Campaign balance investigation: eight scripted player profiles play the shipped campaign rooms (12x22, circulation,
// lesson unlock mask) through step() and the aggregate evidence is printed and, with --out, saved as JSON.
//
// node tools/balance.js [--profiles a,b|all] [--rooms 1.1,2.3|all] [--seeds N] [--seed-base N] [--max-pieces N]
//                       [--size N] [--jobs N] [--out file.json] [--runs] [--sample] [--quiet]
//   --sample   scaled preset: rooms 1.1,3.1,5.3, 2 seeds, 150 pieces (unless overridden).
//   --runs     also store every individual run under `runs` in the JSON.
// Runs are deterministic: the run seed is seed-base + i and each profile's randomness derives from (seed, room, profile).
import os from 'node:os';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { DANGER, ABILITIES, HZ, step, filledRows, reserveSlots, knownAssist, roomRules, guardInterval } from '../src/engine.js';
import { missions, names, sizes } from '../src/content.js';
import { play, candidates, copy, stackHeight } from './playthrough.js';

const TIMED = [true, true, true, false, true, false, false];
const SCHEMA = 'monstacka-balance/1';

// ---------------------------------------------------------------- profiles
// hold: never | planner (planner may swap when it scores better) | rare (random swaps) | always | strategic (charge-aware doses)
// mistake: chance per piece to play a "slip": a random placement ranked 3rd..~30% down the planner's list (never the best two).
export const PROFILES = {
  beginner: { label: 'Beginner', pace: 0.95, hold: 'rare', holdChance: 0.1, mistake: 0.12, note: 'slow, occasionally misplays, rarely holds, never banks' },
  noAbilities: { label: 'No abilities', pace: 0.55, hold: 'never', note: 'never touches Hold or reserves, so no assist can charge' },
  frequentHold: { label: 'Frequent Hold', pace: 0.55, hold: 'always', note: 'swaps every piece it may, never banks' },
  strategicReserve: { label: 'Strategic reserve', pace: 0.55, hold: 'strategic', bankFirst: true, tolerance: 6, note: 'builds charge, banks every dose it can, withdraws when the dose has a target' },
  fast: { label: 'Fast', pace: 0.25, hold: 'planner', note: 'perfect planner at 0.25 s per piece' },
  slow: { label: 'Slow', pace: 1.6, hold: 'planner', note: 'perfect planner at 1.6 s per piece' },
  mistakes: { label: 'Mistakes', pace: 0.55, hold: 'planner', mistake: 0.25, note: 'planner that misplays one piece in four' },
  expert: { label: 'Expert', pace: 0.4, hold: 'strategic', bankFirst: false, tolerance: 3, lookahead: 5, note: 'two-piece lookahead, spends doses when needed, banks the rest' },
};

function seedRng(seed, room, profile) {
  let a = (seed * 2654435761 + room * 40503 + profile * 9973 + 0x9E3779B9) >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- board reading for the strategic profiles
function wasteCount(s) { let n = 0; for (const b of s.repairs) if (b.waste) n++; return n; }
function hasHole(s) {
  const top = new Int16Array(s.cols).fill(s.rows);
  for (const a of s.cells) if (a.y >= 0 && a.y < top[a.x]) top[a.x] = a.y;
  const filled = new Set();
  for (const a of s.cells) filled.add(a.y * s.cols + a.x);
  for (const a of s.repairs) filled.add(a.y * s.cols + a.x);
  for (let x = 0; x < s.cols; x++) for (let y = Math.max(1, top[x] + 1); y < s.rows - s.guard.length; y++) if (!filled.has(y * s.cols + x)) return true;
  return false;
}
// Whether spending ability `id` right now would do real work.
function need(s, id) {
  const rows = filledRows(s);
  switch (id) {
    case 0: return rows >= DANGER - 2;
    case 1: return rows >= 10;
    case 2: return rows >= 8;
    case 3: return wasteCount(s) > 0;
    case 4: return s.vision > s.time;
    case 5: return hasHole(s);
    case 6: return s.guard.length > 0 || (!s.shield && (s.incoming >= 0 || (roomRules(s.config).enemies.includes(6) && s.guardElapsed >= guardInterval(s) - 6)));
    default: return false;
  }
}
const canHold = s => !s.swapped && (s.config.mode !== 'campaign' || roomRules(s.config).hold);
const freeSlot = s => { if (!s.reserves) return -1; for (let n = 0; n < reserveSlots(s); n++) if (s.reserves[n] < 0) return n; return -1; };

const best = list => list.reduce((m, c) => (c.score > m ? c.score : m), -Infinity);

// One decision for a profile: returns the action list for the current piece.
function driver(profile, state, rng) {
  return s => {
    let pre = [], bankSlot = -1, cands;
    const note = { held: false, banked: false, withdrew: false };
    if (profile.hold === 'never') cands = candidates(s, 'never');
    else if (profile.hold === 'planner') cands = candidates(s, 'allow');
    else if (profile.hold === 'always') cands = canHold(s) ? candidates(s, 'only') : candidates(s, 'never');
    else if (profile.hold === 'rare') cands = canHold(s) && rng() < profile.holdChance ? candidates(s, 'only') : candidates(s, 'never');
    else {
      // strategic: withdraw a banked dose that has a target, otherwise build charge and decide what to do with the dose.
      let mode = 'never', tolerance = profile.tolerance;
      if (s.reserves && s.prepared < 0 && s.drops >= state.cooldown) {
        for (let n = 0; n < reserveSlots(s); n++) if (s.reserves[n] >= 0 && need(s, s.reserves[n])) { pre = ['reserve' + (n + 1)]; note.withdrew = true; break; }
      }
      if (!pre.length && canHold(s)) {
        if (s.charge >= 2 && s.hold !== null) {
          const id = s.hold, free = freeSlot(s);
          if (knownAssist(s, id) && s.spit <= s.time) {
            const fire = need(s, id);
            if (profile.bankFirst ? free >= 0 : false) { mode = 'only'; bankSlot = free; }
            else if (fire) mode = 'only';
            else if (free >= 0) { mode = 'only'; bankSlot = free; }
            tolerance = 10;
          }
        } else if (s.charge < 2 || s.hold === null) mode = 'only';
      }
      if (mode === 'only') {
        const held = candidates(s, 'only'), plain = candidates(s, 'never');
        if (held.length && best(held) >= best(plain) - tolerance) { cands = held; note.held = true; }
        else { cands = plain; bankSlot = -1; }
      } else cands = candidates(s, 'never');
    }
    if (!cands.length) cands = candidates(s, 'never');
    if (!cands.length) return ['drop'];
    cands.sort((a, b) => b.score - a.score);
    let pick = cands[0];
    if (profile.lookahead) {
      let top = -Infinity;
      for (const c of cands.slice(0, profile.lookahead)) {
        const t = copy(s);
        for (const a of c.actions) step(t, [a, '-' + a]);
        const next = t.status === 'playing' ? best(candidates(t, 'never')) : -1e9;
        const total = next > -1e8 ? c.score + next : -1e9;
        if (total > top) { top = total; pick = c; }
      }
    }
    if (profile.mistake && cands.length >= 6 && rng() < profile.mistake) {
      const lo = 2, hi = Math.min(cands.length - 1, Math.max(5, Math.round(cands.length * 0.3)));
      pick = cands[lo + Math.floor(rng() * (hi - lo + 1))];
      state.mistakes.push({ drops: s.drops, h0: stackHeight(s), done: false });
    }
    let actions = pick.actions;
    if (pick.hold && bankSlot >= 0) {
      actions = [actions[0], 'reserve' + (bankSlot + 1), ...actions.slice(1)];
      note.banked = true;
    }
    if (pick.hold) { state.holdPlans++; if (!note.held) note.held = true; }
    if (note.withdrew) state.withdrawPlans++;
    return [...pre, ...actions];
  };
}

// ---------------------------------------------------------------- one run
const MISTAKE_WINDOW = 12;
export function run(profileId, roomIndex, seed, { maxPieces = 800, size = 3 } = {}) {
  const profile = PROFILES[profileId], keys = Object.keys(PROFILES);
  const rng = seedRng(seed, roomIndex, keys.indexOf(profileId));
  const state = { mistakes: [], holdPlans: 0, withdrawPlans: 0, cooldown: 0 };
  const r = {
    assist: ABILITIES.map(() => ({ fired: 0, success: 0, noTarget: 0, viaReserve: 0 })),
    reserve: { stored: 0, swapped: 0, withdrawn: 0, kept: 0, released: 0, locked: 0, empty: 0, unspent: 0 },
    hold: { swaps: 0, retrievals: 0, chargeSaved: 0 },
    spikes: { dangerEntries: 0, dangerPieces: 0, jumps: 0, peakRise: 0 },
    heightSum: 0, pieces: 0, firstAssistSeconds: null,
  };
  let prepared = -1, prevHeight = 0;
  const onEvents = (ev, s) => {
    for (const e of ev) {
      switch (e.type) {
        case 'assist': {
          const a = r.assist[e.id], via = prepared === e.id && TIMED[e.id];
          a.fired++;
          if (TIMED[e.id] || e.count > 0) a.success++; else a.noTarget++;
          if (via) { a.viaReserve++; prepared = -1; }
          if (r.firstAssistSeconds === null) r.firstAssistSeconds = s.time;
          break;
        }
        case 'preserved': r.assist[e.id].noTarget++; break;
        case 'released': {
          const a = r.assist[e.id];
          a.fired++; a.viaReserve++; prepared = -1;
          if (e.count > 0) a.success++; else a.noTarget++;
          r.reserve.released++;
          if (r.firstAssistSeconds === null) r.firstAssistSeconds = s.time;
          break;
        }
        case 'reserve':
          if (e.text === 'stored') { r.reserve.stored++; prepared = -1; }
          else if (e.text === 'swapped') { r.reserve.swapped++; prepared = e.id; }
          else if (e.text === 'withdrawn') { r.reserve.withdrawn++; prepared = e.id; }
          else if (e.text === 'kept') { r.reserve.kept++; r.assist[e.id].noTarget++; prepared = s.prepared; state.cooldown = s.drops + 4; }
          break;
        case 'hold': r.hold.swaps++; if (e.retrieved) r.hold.retrievals++; break;
        case 'warning':
          if (e.text === 'danger') r.spikes.dangerEntries++;
          else if (e.text === 'Charge saved') r.hold.chargeSaved++;
          else if (e.text === 'Reserve locked') r.reserve.locked++;
          else if (e.text === 'Reserve empty') r.reserve.empty++;
          break;
        default: break;
      }
    }
  };
  const onPiece = (s, height) => {
    r.pieces++; r.heightSum += height;
    if (filledRows(s) >= DANGER) r.spikes.dangerPieces++;
    const rise = height - prevHeight;
    if (rise >= 3) r.spikes.jumps++;
    if (rise > r.spikes.peakRise) r.spikes.peakRise = rise;
    prevHeight = height;
    r.final = s;
    for (const m of state.mistakes) {
      if (m.done) continue;
      const age = s.drops - m.drops;
      if (age >= 1 && height <= m.h0) { m.done = true; m.recovered = true; m.age = age; }
      else if (age >= MISTAKE_WINDOW) { m.done = true; m.recovered = false; }
    }
  };
  const res = play('campaign', roomIndex, { seed, size, pace: profile.pace, maxPieces, decide: driver(profile, state, rng), onEvents, onPiece });
  const open = state.mistakes.filter(m => !m.done).length;
  r.reserve.unspent = (r.final.reserves ? r.final.reserves.filter(v => v >= 0).length : 0) + (r.final.prepared >= 0 ? 1 : 0);
  delete r.final;
  const mistakes = {
    count: state.mistakes.length, recovered: state.mistakes.filter(m => m.recovered).length,
    unrecovered: state.mistakes.filter(m => m.done && !m.recovered).length + (res.status === 'lost' ? open : 0),
    censored: res.status === 'lost' ? 0 : open,
    recoveryPieces: state.mistakes.filter(m => m.recovered).reduce((t, m) => t + m.age, 0),
  };
  return {
    profile: profileId, room: res.mode, roomIndex, seed, status: res.status, reason: res.reason, won: res.status === 'won',
    seconds: res.seconds, pieces: res.pieces, lines: res.lines, score: res.score, target: res.target,
    maxHeight: res.maxHeight, meanHeight: r.pieces ? r.heightSum / r.pieces : 0, attacks: res.attacks,
    ...r, mistakes, holdPlans: state.holdPlans, withdrawPlans: state.withdrawPlans,
  };
}

// ---------------------------------------------------------------- aggregation
const round = (v, d = 3) => (v === null || !Number.isFinite(v) ? null : Number(v.toFixed(d)));
const sum = (rs, f) => rs.reduce((t, r) => t + f(r), 0);
const avg = (rs, f, d = 3) => round(rs.length ? sum(rs, f) / rs.length : null, d);
const median = a => { if (!a.length) return null; const b = [...a].sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };

export function summarize(rs) {
  const won = rs.filter(r => r.won), pieces = sum(rs, r => r.pieces), seconds = sum(rs, r => r.seconds);
  const attacks = {};
  for (const r of rs) for (const [k, v] of Object.entries(r.attacks)) attacks[k] = (attacks[k] || 0) + v;
  for (const k of Object.keys(attacks)) attacks[k] = round(attacks[k] / rs.length);
  const status = {}, reasons = {};
  for (const r of rs) { status[r.status] = (status[r.status] || 0) + 1; if (r.status === 'lost') reasons[r.reason] = (reasons[r.reason] || 0) + 1; }
  const m = rs.reduce((t, r) => ({ count: t.count + r.mistakes.count, recovered: t.recovered + r.mistakes.recovered, unrecovered: t.unrecovered + r.mistakes.unrecovered, censored: t.censored + r.mistakes.censored, rp: t.rp + r.mistakes.recoveryPieces }), { count: 0, recovered: 0, unrecovered: 0, censored: 0, rp: 0 });
  const assists = ABILITIES.map((name, id) => {
    const f = k => sum(rs, r => r.assist[id][k]);
    const fired = f('fired'), success = f('success'), noTarget = f('noTarget');
    return {
      id, name, timed: TIMED[id], perRun: round(fired / rs.length), fired, success, noTarget, viaReserve: f('viaReserve'),
      successRate: round(success / Math.max(1, success + noTarget)),
    };
  });
  const firsts = rs.filter(r => r.firstAssistSeconds !== null).map(r => r.firstAssistSeconds);
  const rsum = k => sum(rs, r => r.reserve[k]);
  return {
    runs: rs.length, wins: won.length, clearRate: round(won.length / Math.max(1, rs.length)), status, lossReasons: reasons,
    time: { meanSeconds: avg(rs, r => r.seconds, 2), meanWonSeconds: avg(won, r => r.seconds, 2), medianWonSeconds: round(median(won.map(r => r.seconds)), 2), secondsPerPiece: round(pieces ? seconds / pieces : null) },
    pieces: { mean: avg(rs, r => r.pieces, 1), meanWon: avg(won, r => r.pieces, 1) },
    lines: avg(rs, r => r.lines, 2), scoreFraction: avg(rs, r => r.score / r.target),
    scoring: { pointsPerPiece: round(pieces ? sum(rs, r => r.score) / pieces : null, 1), linesPerPiece: round(pieces ? sum(rs, r => r.lines) / pieces : null) },
    height: { max: Math.max(0, ...rs.map(r => r.maxHeight)), meanMax: avg(rs, r => r.maxHeight, 2), meanLevel: avg(rs, r => r.meanHeight, 2) },
    spikes: {
      dangerEntries: avg(rs, r => r.spikes.dangerEntries, 2), dangerPieceShare: round(pieces ? sum(rs, r => r.spikes.dangerPieces) / pieces : null),
      jumps: avg(rs, r => r.spikes.jumps, 2), meanPeakRise: avg(rs, r => r.spikes.peakRise, 2),
    },
    attacks, attacksPerMinute: round(seconds ? Object.values(attacks).reduce((t, v) => t + v, 0) * rs.length / (seconds / 60) : null, 2),
    hold: { swapsPerPiece: round(pieces ? sum(rs, r => r.hold.swaps) / pieces : null), retrievalsPerPiece: round(pieces ? sum(rs, r => r.hold.retrievals) / pieces : null), chargeSavedPerRun: avg(rs, r => r.hold.chargeSaved, 2) },
    assists, assistsPerRun: avg(rs, r => r.assist.reduce((t, a) => t + a.fired, 0), 2),
    assistNoTargetPerRun: avg(rs, r => r.assist.reduce((t, a) => t + a.noTarget, 0), 2),
    firstAssistSeconds: round(median(firsts), 1), runsWithAssist: firsts.length,
    reserves: { stored: round(rsum('stored') / rs.length), swapped: round(rsum('swapped') / rs.length), withdrawn: round(rsum('withdrawn') / rs.length), kept: round(rsum('kept') / rs.length), released: round(rsum('released') / rs.length), unspent: round(rsum('unspent') / rs.length), locked: round(rsum('locked') / rs.length), empty: round(rsum('empty') / rs.length) },
    mistakes: {
      perRun: round(m.count / rs.length, 2), count: m.count, recovered: m.recovered, unrecovered: m.unrecovered, censored: m.censored,
      recoveryRate: round(m.recovered / Math.max(1, m.recovered + m.unrecovered)), meanRecoveryPieces: round(m.recovered ? m.rp / m.recovered : null, 2),
    },
  };
}

function aggregate(rows, config) {
  const profiles = [...new Set(rows.map(r => r.profile))], rooms = [...new Set(rows.map(r => r.room))];
  const byProfile = {}, byRoom = {}, byChapter = {}, cells = {};
  for (const p of profiles) byProfile[p] = summarize(rows.filter(r => r.profile === p));
  for (const m of rooms) {
    const rr = rows.filter(r => r.room === m);
    byRoom[m] = { all: summarize(rr) };
    for (const p of profiles) byRoom[m][p] = summarize(rr.filter(r => r.profile === p));
  }
  for (const c of [...new Set(rooms.map(m => m[0]))]) {
    const rr = rows.filter(r => r.room[0] === c);
    byChapter[c] = { all: summarize(rr) };
    for (const p of profiles) byChapter[c][p] = summarize(rr.filter(r => r.profile === p));
  }
  for (const p of profiles) cells[p] = Object.fromEntries(rooms.map(m => [m, byRoom[m][p].clearRate]));
  return { byProfile, byRoom, byChapter, clearRateMatrix: cells };
}

// ---------------------------------------------------------------- CLI
async function main() {
  const args = process.argv.slice(2);
  const flag = n => args.includes(n);
  const option = (n, d) => { const i = args.indexOf(n); return i < 0 ? d : args[i + 1]; };
  const sample = flag('--sample');
  const profileIds = option('--profiles', 'all') === 'all' ? Object.keys(PROFILES) : option('--profiles').split(',');
  for (const p of profileIds) if (!PROFILES[p]) throw new Error(`Unknown profile ${p}; known: ${Object.keys(PROFILES).join(', ')}`);
  const roomOption = option('--rooms', sample ? '1.1,3.1,5.3' : 'all');
  const roomIds = roomOption === 'all' ? missions.map(m => m.id) : roomOption.split(',');
  const roomIndex = roomIds.map(id => missions.findIndex(m => m.id === id));
  if (roomIndex.some(i => i < 0)) throw new Error(`Unknown room in ${roomOption}`);
  const seeds = Number(option('--seeds', sample ? 2 : 5)), seedBase = Number(option('--seed-base', 1));
  const maxPieces = Number(option('--max-pieces', sample ? 150 : 800));
  const size = Number(option('--size', 3));
  if (!sizes[size] || !(seeds >= 1) || !(maxPieces >= 1)) throw new Error('Invalid --size, --seeds or --max-pieces');
  const jobs = Math.max(1, Number(option('--jobs', Math.max(1, os.availableParallelism ? os.availableParallelism() - 1 : 2))));
  const tasks = [];
  for (const i of roomIndex) for (const p of profileIds) for (let k = 0; k < seeds; k++) tasks.push({ profile: p, room: i, seed: seedBase + k });
  const started = Date.now(), rows = new Array(tasks.length);
  let next = 0, done = 0;
  await Promise.all(Array.from({ length: Math.min(jobs, tasks.length) }, () => new Promise((resolve, reject) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { maxPieces, size } });
    const feed = () => {
      if (next >= tasks.length) { w.terminate(); resolve(); return; }
      const id = next++; w.postMessage({ id, task: tasks[id] });
    };
    w.on('message', ({ id, row }) => {
      rows[id] = row; done++;
      if (!flag('--quiet') && done % 20 === 0) console.error(`${done}/${tasks.length} runs, ${((Date.now() - started) / 1000).toFixed(0)}s`);
      feed();
    });
    w.on('error', reject);
    feed();
  })));
  const aggregates = aggregate(rows, null);
  const out = {
    schema: SCHEMA, generated: new Date().toISOString(),
    config: { profiles: profileIds, rooms: roomIds, seeds, seedBase, maxPieces, size, board: sizes[size], pace: 'per profile', hz: HZ, circulation: true, runs: rows.length, wallSeconds: round((Date.now() - started) / 1000, 1) },
    abilities: ABILITIES.map((name, id) => ({ id, name, monster: names[id], timed: TIMED[id], unlockedRoom: missions.findIndex(m => m.enemies.includes(id)) >= 0 ? missions[missions.findIndex(m => m.enemies.includes(id))].id : null })),
    profiles: Object.fromEntries(profileIds.map(p => [p, PROFILES[p]])),
    rooms: roomIndex.map(i => ({ id: missions[i].id, index: i, hp: missions[i].hp, tier: missions[i].tier, enemies: missions[i].enemies, preview: missions[i].preview, reserveSlots: Math.max(0, Math.min(2, Number(missions[i].id[0]) - 1)) })),
    ...aggregates,
    ...(flag('--runs') ? { runs: rows } : {}),
  };
  const file = option('--out', null);
  if (file) writeFileSync(file, JSON.stringify(out));
  report(out);
}

function pad(v, n) { return String(v).padEnd(n); }
function report(o) {
  const ids = o.config.profiles;
  console.log(`\n${o.config.runs} runs, ${o.config.seeds} seeds, max ${o.config.maxPieces} pieces, ${o.config.wallSeconds}s\n`);
  console.log(pad('profile', 18) + ['clear', 'secWon', 'pieces', 'maxH', 'danger/run', 'jumps', 'atk/min', 'assist', 'noTgt', 'bank', 'mist rec'].map(h => pad(h, 11)).join(''));
  for (const p of ids) {
    const a = o.byProfile[p];
    console.log(pad(p, 18) + [a.clearRate, a.time.meanWonSeconds, a.pieces.mean, a.height.meanMax, a.spikes.dangerEntries, a.spikes.jumps, a.attacksPerMinute, a.assistsPerRun, a.assistNoTargetPerRun, a.reserves.stored + a.reserves.swapped, a.mistakes.count ? a.mistakes.recoveryRate : '-'].map(v => pad(v ?? '-', 11)).join(''));
  }
  console.log('\nclear rate by room\n' + pad('room', 6) + ids.map(p => pad(p.slice(0, 11), 12)).join(''));
  for (const m of o.rooms) console.log(pad(m.id, 6) + ids.map(p => pad(o.byRoom[m.id][p].clearRate, 12)).join(''));
  console.log('\nassist usage per run (fired/noTarget) by profile');
  console.log(pad('profile', 18) + ABILITIES.map(n => pad(n.slice(0, 10), 12)).join(''));
  for (const p of ids) console.log(pad(p, 18) + o.byProfile[p].assists.map(a => pad(`${a.perRun}/${round(a.noTarget / o.byProfile[p].runs, 2)}`, 12)).join(''));
}

if (!isMainThread && workerData) {
  parentPort.on('message', ({ id, task }) => parentPort.postMessage({ id, row: run(task.profile, task.room, task.seed, workerData) }));
} else if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(e => { console.error(e); process.exitCode = 1; });
}
