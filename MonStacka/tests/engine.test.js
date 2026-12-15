import test from 'node:test';
import assert from 'node:assert/strict';
import { create, step, bottom, digest, active, guardInterval, meal, claimMax, fits, MAX_LOCK_RESETS } from '../src/engine.js';

const advance = (s, n) => { let events = []; for (let i = 0; i < n; i++) events.push(...step(s)); return events; };
const setPiece = (s, id, x = 3, y = 0, rot = 0) => { s.piece = { id, x, y, rot }; };

test('seeded games reproduce their entire state and opening is a seven bag', () => {
  const a = create({ mode: 'endless', seed: 17 });
  const b = create({ mode: 'endless', seed: 17 });
  assert.equal(new Set([a.piece.id, ...a.queue.slice(0, 6)]).size, 7);
  const input = [['left'], [], ['-left', 'cw'], ['drop'], ['hold'], ['drop'], ['hold'], ['drop']];
  for (const keys of input) assert.deepEqual(step(a, keys), step(b, keys));
  assert.equal(digest(a), digest(b));
  assert.deepEqual(JSON.parse(JSON.stringify(a)), a);
  assert.notEqual(digest(a), digest(create({ mode: 'endless', seed: 18 })));
});

test('hard drop uses the landing row and locks source-indexed cells', () => {
  const s = create({ mode: 'endless', seed: 2 });
  const id = s.piece.id, y = bottom(s);
  const events = step(s, ['drop']);
  assert.equal(events.find(e => e.type === 'drop').y, y);
  assert.equal(events.find(e => e.type === 'lock').y, y);
  assert.equal(s.cells.length, 4);
  assert.deepEqual(s.cells.map(c => c.source), [0, 1, 2, 3]);
  assert.equal(s.owners[s.cells[0].owner].id, id);
});

test('holding is limited to once per lock and disabled in the finale', () => {
  const s = create({ mode: 'campaign', room: 0 });
  const first = s.piece.id;
  step(s, ['hold']);
  assert.equal(s.hold, first);
  const next = s.piece.id;
  step(s, ['hold']);
  assert.equal(s.piece.id, next);
  step(s, ['drop']);
  step(s, ['hold']);
  assert.equal(s.piece.id, first);
  assert.equal(s.fromHold, true);
  const final = create({ mode: 'campaign', room: 19 });
  const id = final.piece.id;
  step(final, ['hold']);
  assert.equal(final.piece.id, id);
  assert.equal(final.hold, null);
});

test('DAS and instant ARR move to the wall only after the delay', () => {
  const s = create({ mode: 'training', das: 100, arr: 0 });
  const x = s.piece.x;
  step(s, ['left']);
  assert.equal(s.piece.x, x - 1);
  advance(s, 10);
  assert.equal(s.piece.x, x - 1);
  advance(s, 2);
  assert.equal(s.piece.x, 0);
  step(s, ['-left']);
});

test('clearing a row scores, lowers the pile, and wins sprint at 40', () => {
  const s = create({ mode: 'sprint' });
  s.lines = 39;
  s.owners[1] = { id: 2, rot: 0, claimed: false, penalty: 1 };
  s.cells = Array.from({ length: s.cols - 2 }, (_, x) => ({ x, y: s.rows - 1, owner: 1, source: 0 }));
  setPiece(s, 2, s.cols - 2, s.rows - 2);
  const ev = step(s, ['drop']);
  assert.ok(ev.some(e => e.type === 'clear' && e.count === 1));
  assert.equal(s.lines, 40);
  assert.equal(s.status, 'won');
  assert.ok(s.score >= 100);
});

test('held deployments charge and trigger digest against seeded waste', () => {
  const s = create({ mode: 'endless', assists: true });
  assert.equal(s.repairs.filter(r => r.waste).length, 3);
  s.charge = 2; s.fromHold = true;
  setPiece(s, 3, 0);
  const ev = step(s, ['drop']);
  assert.equal(s.charge, 0);
  assert.equal(s.repairs.filter(r => r.waste).length, 0);
  assert.ok(ev.some(e => e.type === 'assist' && e.id === 3 && e.count === 3));
  assert.ok(s.score >= 270);
});

test('timed assists expire and enemy formulas track Rush', () => {
  const s = create({ mode: 'campaign', room: 15 });
  assert.equal(guardInterval(s), 6.800000000000001);
  assert.equal(meal(s), 2);
  assert.equal(claimMax(s), 3);
  s.charge = 2; s.fromHold = true;
  setPiece(s, 1, 0);
  step(s, ['drop']);
  assert.equal(active(s), 1);
  s.boost = s.time + 11;
  assert.equal(guardInterval(s), 4);
  assert.equal(meal(s), 1);
  assert.equal(claimMax(s), 4);
  advance(s, 960);
  assert.equal(active(s), -1);
});

test('Rush relays pressure in 4.4 and adds danger in 5.3', () => {
  for (const room of [15, 16, 19]) {
    const s = create({ mode: 'campaign', room });
    s.tick = 2399; s.time = s.tick / 120;
    const first = step(s);
    assert.ok(first.some(e => e.type === 'attack' && e.id === 0));
    if (room === 19) assert.ok(first.some(e => e.type === 'attack' && e.text === 'rush pressure' && e.count === 1));
    else {
      const events = advance(s, 500);
      assert.ok(events.some(e => e.type === 'attack' && e.text === 'pressure'));
    }
  }
});

test('training redo rejects a finesse fault without consuming the piece', () => {
  const s = create({ mode: 'training', feedback: 'redo' });
  const id = s.piece.id;
  step(s, ['left']); step(s, ['-left', 'right']); step(s, ['-right']);
  const ev = step(s, ['drop']);
  assert.ok(ev.some(e => e.type === 'training' && e.text === 'redo'));
  assert.equal(s.faults, 1);
  assert.equal(s.drops, 0);
  assert.equal(s.score, 0);
  assert.equal(s.piece.id, id);
  assert.equal(s.cells.length, 0);
});

test('claims spread between whole adjacent locked pieces', () => {
  const s = create({ mode: 'campaign', room: 10 });
  s.owners[1] = { id: 0, rot: 0, claimed: false, penalty: 1 };
  s.owners[2] = { id: 1, rot: 0, claimed: false, penalty: 1 };
  const x = Math.floor(s.cols / 2);
  s.cells = [{ x: x - 1, y: s.rows - 2, owner: 1, source: 0 }, { x: x - 2, y: s.rows - 2, owner: 2, source: 0 }];
  s.tick = 1199; s.time = s.tick / 120;
  step(s);
  assert.deepEqual(s.claims, [1]);
  s.tick = 2399; s.time = s.tick / 120;
  step(s);
  assert.deepEqual(s.claims, [1, 2]);
  assert.equal(s.owners[2].claimed, true);
});

test('sedating spit cancels active abilities and blocks held charge', () => {
  const s = create({ mode: 'campaign', room: 14 });
  s.charge = 2; s.activeId = 2; s.activeEnd = 30;
  s.tick = 1799; s.time = s.tick / 120;
  const events = step(s);
  assert.ok(events.some(e => e.type === 'attack' && e.id === 1));
  assert.equal(s.charge, 0);
  assert.equal(active(s), -1);
  s.fromHold = true;
  step(s, ['drop']);
  assert.equal(s.charge, 0);
});

test('locking above the visible field tops out rather than trapping the piece', () => {
  const s = create({ mode: 'endless' });
  s.owners[1] = { id: 0, rot: 0, claimed: false, penalty: 1 };
  s.cells = Array.from({ length: s.cols }, (_, x) => ({ x, y: 0, owner: 1, source: 0 }));
  setPiece(s, 2, 3, -2);
  const events = step(s, ['drop']);
  assert.equal(s.status, 'lost');
  assert.ok(events.some(e => e.type === 'lose' && e.text === 'Top out'));
});

test('hidden buffer has four rows and grounded lock resets stop at fifteen', () => {
  const s = create({ mode: 'endless', lock: 1000 });
  s.repairs = [];
  assert.equal(s.hiddenRows, 4);
  assert.equal(fits(s, 2, 0, 3, -4), true);
  assert.equal(fits(s, 2, 0, 3, -5), false);
  setPiece(s, 2, 3, s.rows - 2);
  for (let i = 0; i < MAX_LOCK_RESETS; i++) {
    s.ground = 0.2;
    const action = i % 2 ? 'right' : 'left';
    step(s, [action, '-' + action]);
    assert.ok(s.ground < 0.02);
  }
  assert.equal(s.lockResets, 15);
  s.ground = 0.2;
  step(s, ['right', '-right']);
  assert.ok(s.ground > 0.2);
});

test('campaign deadline ends the encounter', () => {
  const s = create({ mode: 'campaign', room: 2 });
  s.tick = 216 * 120 - 1;
  s.time = s.tick / 120;
  const ev = step(s);
  assert.equal(s.status, 'lost');
  assert.equal(ev.at(-1).text, 'Time expired');
});
