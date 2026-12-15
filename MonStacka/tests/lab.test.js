import test from 'node:test';
import assert from 'node:assert/strict';
import { create, step, active, digest, fits, chargeNeed } from '../src/engine.js';
import { parts, sizes } from '../src/content.js';
import { populate, forceNext, prime, triggerAssist, triggerEnemy, BOARD_KINDS } from '../src/lab-sim.js';

const lab = (threshold = 3, policy = 'store', extra = {}) => create({ mode: 'campaign', room: 0, seed: 7, lab: { threshold, policy }, ...extra });
const setPiece = (s, id, x = 3, y = 0, rot = 0) => { s.piece = { id, x, y, rot }; };
const waste = s => s.repairs.filter(r => r.waste).length;
const types = (ev, type) => ev.filter(e => e.type === type);

function assertValidBoard(s,kind) {
  const seen = new Set();
  const byOwner = new Map();
  for (const c of s.cells) {
    assert.ok(c.x >= 0 && c.x < s.cols && c.y >= 0 && c.y < s.rows, 'cell in bounds');
    const k = c.y * s.cols + c.x;
    assert.ok(!seen.has(k), 'no overlapping cells');
    seen.add(k);
    assert.ok(s.owners[c.owner], 'owner exists');
    (byOwner.get(c.owner) || byOwner.set(c.owner, []).get(c.owner)).push(c);
  }
  for (const r of s.repairs) assert.ok(!seen.has(r.y * s.cols + r.x), 'repairs do not overlap cells');
  for (const [owner, cells] of byOwner) {
    const { id, rot } = s.owners[owner];
    const sh = parts[id][rot];
    assert.equal(cells.length, kind === 'broken' ? 3 : 4);
    const ox = cells[0].x - cells[0].i, oy = cells[0].y - cells[0].j;
    cells.forEach(c => {
      assert.deepEqual(sh.cells[c.source], [c.i, c.j]);
      assert.equal(c.x - c.i, ox); assert.equal(c.y - c.j, oy);
    });
  }
  assert.deepEqual(Object.keys(s.owners).map(Number).sort((a, b) => a - b), [...byOwner.keys()].sort((a, b) => a - b));
  const counts = new Array(s.rows).fill(0);
  for (const k of seen) counts[(k / s.cols) | 0]++;
  for (const r of s.repairs) counts[r.y]++;
  assert.ok(counts.every(n => n < s.cols), 'no pre-completed rows');
  assert.ok(fits(s, s.piece.id, s.piece.rot, s.piece.x, s.piece.y), 'falling piece fits');
}

test('presets build valid whole and torn boards on every field size and keep timers, charge and store', () => {
  for (let size = 0; size < sizes.length; size++) {
    const s = lab(3, 'store', { size });
    s.charge = 2; s.storedAssist = 5; s.boostAt = 99; s.spitAt = 98; s.activeId = 1; s.activeEnd = 50; s.time = 4;
    for (const kind of BOARD_KINDS) {
      s.storedAssist = 5; s.charge = 2;
      populate(s, kind);
      assertValidBoard(s,kind);
      assert.equal(s.charge, 2);
      assert.equal(s.boostAt, 99); assert.equal(s.spitAt, 98); assert.equal(s.activeEnd, 50);
      if (kind === 'empty' || kind === 'waste' || kind === 'low') { assert.equal(s.cells.length === 0, kind === 'empty'); }
      if (kind === 'waste') assert.equal(waste(s), 8);
    }
  }
  const s = lab();
  populate(s, 'high');
  assert.ok(s.cells.length > 0);
  assert.ok(Math.min(...s.cells.map(c => c.y)) <= s.rows - 14, 'danger height');
  populate(s, 'empty');
  assert.equal(s.cells.length + s.repairs.length + s.guard.length + s.claims.length, 0);
});

test('gap preset clears four rows with an upright bar', () => {
  const s = lab();
  populate(s, 'gap');
  triggerEnemy(s, 6);
  const ev = step(s, ['drop']);
  assert.equal(s.guard.length, 0);
  assert.deepEqual(types(ev,'relief').map(e=>[e.id,e.text]), [[6,'clear']]);
  assert.equal(types(ev, 'clear')[0].count, 4);
  assert.equal(s.cells.length, 0);
});

test('lab threshold 2 triggers a timed assist on the second held placement; 3 needs a third', () => {
  const two = lab(2);
  assert.equal(chargeNeed(two), 2);
  const ev = triggerAssist(two, 1);
  assert.deepEqual(types(ev, 'charge').map(e => [e.id, e.count]), [[1, 2]]);
  assert.equal(types(ev, 'assist')[0].id, 1);
  assert.equal(active(two), 1);
  const three = lab(3);
  const ev3 = triggerAssist(three, 1);
  assert.deepEqual(types(ev3, 'charge').map(e => e.count), [3]);
  assert.equal(active(three), 1);
  const slow = lab(3);
  prime(slow, 1); slow.charge = 0;
  slow.fromHold = true; setPiece(slow, 1, 0);
  const evSlow = step(slow, ['drop']);
  assert.deepEqual(types(evSlow, 'charge').map(e => e.count), [1]);
  assert.equal(types(evSlow, 'assist').length, 0);
});

test('store policy banks one effect without a target and releases it when waste arrives via the lab', () => {
  const s = lab(2);
  populate(s, 'low');
  assert.equal(waste(s), 0);
  const ev = triggerAssist(s, 3);
  assert.equal(types(ev, 'assist').length, 0);
  assert.deepEqual(types(ev, 'stored').map(e => [e.id, e.count]), [[3, 1]]);
  assert.equal(s.storedAssist, 3);
  assert.equal(s.charge, 0);
  const score = s.score;
  const rel = populate(s, 'waste');
  assert.deepEqual(types(rel, 'released').map(e => [e.id, e.count]), [[3, 8]]);
  assert.equal(waste(s), 0);
  assert.equal(s.storedAssist, -1);
  assert.ok(s.score > score);
});

test('a second target-less effect keeps the charge and never overwrites the stored one', () => {
  const s = lab(2);
  populate(s, 'low');
  triggerAssist(s, 3);
  const ev = triggerAssist(s, 6);
  assert.equal(types(ev, 'stored').length, 0);
  assert.deepEqual(types(ev, 'preserved').map(e => e.id), [6]);
  assert.equal(s.storedAssist, 3);
  assert.equal(s.charge, 2);
  const rel = populate(s, 'waste');
  assert.equal(types(rel, 'released')[0].id, 3);
});

test('preserve policy retains the full charge and the next held placement uses it', () => {
  const s = lab(2, 'preserve');
  populate(s, 'low');
  const ev = triggerAssist(s, 3);
  assert.equal(types(ev, 'preserved').length, 1);
  assert.equal(s.storedAssist, -1);
  assert.equal(s.charge, 2);
  populate(s, 'waste');
  assert.equal(waste(s), 8);
  s.fromHold = true; setPiece(s, 3, 0);
  const next = step(s, ['drop']);
  const assist = types(next, 'assist')[0];
  assert.equal(assist.id, 3); assert.equal(assist.count, 8);
  assert.equal(s.charge, 0);
  assert.equal(waste(s), 0);
});

test('stored stitch waits for a hole and is released by the broken preset', () => {
  const s = lab(2);
  populate(s, 'empty');
  const ev = triggerAssist(s, 5);
  assert.equal(types(ev, 'stored')[0].id, 5);
  const rel = populate(s, 'broken');
  const released = types(rel, 'released')[0];
  assert.equal(released.id, 5); assert.equal(released.count, 1);
  assert.equal(s.repairs.filter(r => !r.waste).length, 1);
  assert.equal(s.storedAssist, -1);
});

test('stored effects also release after an ordinary lock that exposes a valid target', () => {
  const s = lab(2);
  populate(s, 'low');
  triggerAssist(s, 3);
  assert.equal(s.storedAssist, 3);
  s.repairs.push({ x: s.cols - 1, y: s.rows - 1, waste: true });
  setPiece(s, 2, 0);
  const ev = step(s, ['drop']);
  assert.equal(types(ev, 'released')[0].count, 1);
  assert.equal(s.storedAssist, -1);
});

test('spit relief reports a clear or its expiry exactly once', () => {
  const a = lab();
  triggerEnemy(a, 1);
  assert.ok(a.spit > a.time);
  populate(a, 'gap');
  setPiece(a, 0, a.cols - 1, 0, 0);
  const ev = step(a, ['drop']);
  assert.deepEqual(types(ev, 'relief').map(e => [e.text, e.count]), [['clear', 4]]);
  assert.equal(a.spit, 0);
  const b = lab();
  triggerEnemy(b, 1);
  const events = [];
  for (let i = 0; i < 700; i++) events.push(...step(b));
  assert.deepEqual(types(events, 'relief').map(e => e.text), ['expired']);
});

test('prime and forceNext set up the next held placement', () => {
  const s = lab(2);
  s.swapped = true; s.spit = s.time + 5;
  assert.equal(prime(s, 4), 4);
  assert.equal(s.hold, 4); assert.equal(s.charge, 1); assert.equal(s.swapped, false); assert.equal(s.spit, 0);
  forceNext(s, 2);
  assert.equal(s.queue[0], 2);
  assert.throws(() => forceNext(s, 7), RangeError);
  step(s, ['drop']);
  assert.equal(s.piece.id, 2);
});

test('every enemy can be fired through engine code without touching enemy clocks', () => {
  const clocks = s => [s.boostAt, s.claimAt, s.visionAt, s.spitAt, s.guardElapsed, s.hunger, s.activeEnd];
  for (let id = 0; id < 7; id++) {
    const s = lab();
    populate(s, 'half');
    const before = clocks(s);
    const ev = triggerEnemy(s, id);
    assert.deepEqual(clocks(s), before, `enemy ${id} leaves clocks`);
    assert.ok(types(ev, 'attack').some(e => e.id === id), `enemy ${id} attack event`);
    assert.equal(types(ev, 'warning').length, 0);
    if (id === 0) assert.ok(s.boost > s.time);
    if (id === 1) assert.ok(s.spit > s.time);
    if (id === 2) assert.ok(s.penalty < 1);
    if (id === 4) assert.ok(s.vision > s.time);
    if (id === 5) assert.equal(s.claims.length, 1);
    if (id === 6) assert.equal(s.guard.length, 1);
  }
  const eaten = lab();
  populate(eaten, 'half');
  const n = new Set(eaten.cells.map(c => c.owner)).size;
  triggerEnemy(eaten, 3);
  assert.equal(new Set(eaten.cells.map(c => c.owner)).size, n - 1);
  assert.equal(Object.keys(eaten.owners).length, n - 1);
});

test('hunger and claim explain themselves when there is nothing to act on; prediction marks once', () => {
  const s = lab();
  populate(s, 'empty');
  for (const id of [3, 5]) {
    const ev = triggerEnemy(s, id);
    assert.equal(types(ev, 'attack').length, 0);
    assert.equal(types(ev, 'warning').length, 1);
    assert.ok(types(ev, 'warning')[0].text.length > 10);
  }
  assert.equal(types(triggerEnemy(s, 2), 'attack').length, 1);
  assert.equal(types(triggerEnemy(s, 2), 'warning').length, 1);
});

test('real games stay lab-free: no stored field, no lab events, old threshold', () => {
  const s = create({ mode: 'campaign', room: 0, seed: 7 });
  assert.equal('storedAssist' in s, false);
  assert.equal(chargeNeed(s), 3);
  s.charge = 2; s.fromHold = true;
  setPiece(s, 3, 0);
  const ev = step(s, ['drop']);
  assert.equal(types(ev, 'charge').length + types(ev, 'stored').length + types(ev, 'relief').length, 0);
  assert.equal(types(ev, 'assist')[0].count, 3);
  assert.equal(digest(s), digest(JSON.parse(JSON.stringify(s))));
  const e = create({ mode: 'campaign', room: 0, seed: 7 });
  e.charge = 2; e.fromHold = true; e.repairs = [];
  setPiece(e, 3, 0);
  const none = step(e, ['drop']);
  assert.equal(types(none, 'assist')[0].count, 0);
  assert.equal(e.charge, 0);
});
