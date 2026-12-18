import test from 'node:test';
import assert from 'node:assert/strict';
import { create, step, fireEnemy, readyDose, chargeNeed, digest, roomRules, reserveSlots, HZ } from '../src/engine.js';
import { missions } from '../src/content.js';
import { prime } from '../src/lab-sim.js';

const lab = (extra = {}, room = 0) => create({ mode: 'campaign', room, seed: 5, lab: { threshold: 3, policy: 'store', circulation: true }, ...extra });
const finale = () => create({ mode: 'campaign', room: 19, seed: 11, lab: { threshold: 3, policy: 'store', circulation: true } });
const types = (ev, type) => ev.filter(e => e.type === type);
const own = (s, x, y) => {
  const owner = s.nextOwner++;
  s.owners[owner] = { id: 0, rot: 0, claimed: false, penalty: 1 };
  s.cells.push({ x, y, owner, source: 0, i: 0, j: 0 });
  return owner;
};
// Hand the player piece `id` from Hold one charge short of a trigger.
function heldPiece(s, id, charge = chargeNeed(s) - 1) {
  prime(s, id); s.charge = charge;
  const ev = step(s, ['hold']);
  assert.equal(s.piece.id, id);
  assert.ok(s.fromHold);
  return ev;
}
const wastes = s => s.repairs.filter(r => r.waste).length;

test('without the circulation flag nothing changes', () => {
  const s = create({ mode: 'campaign', room: 0, seed: 5, lab: { threshold: 3, policy: 'store' } });
  for (const k of ['reserves', 'prepared', 'shield', 'surge', 'incoming', 'untilStrike']) assert.ok(!(k in s), k);
  assert.equal(readyDose(s), -1);
  const unchanged = structuredClone(s);
  step(s, ['reserve1']);
  step(unchanged);
  assert.equal(digest(s), digest(unchanged));
  assert.ok(!('reserves' in s));
  const room19 = create({ mode: 'campaign', room: 19, seed: 11 });
  let attacked = false;
  for (let i = 0; i < 6 * HZ; i++) if (types(step(room19, []), 'attack').length) attacked = true;
  assert.ok(attacked, 'time-based enemies still run outside circulation');
});

test('Guard Break releases the oldest guard and arms one shield without stacking', () => {
  const s = lab();
  s.guard = [1e6, 2e6];
  heldPiece(s, 6);
  const ev = step(s, ['drop']);
  assert.equal(s.guard.length, 1);
  assert.equal(s.guard[0], 2e6);
  assert.equal(s.shield, true);
  assert.deepEqual(types(ev, 'shield')[0], { type: 'shield', id: 6, count: 1, text: 'armed' });
  assert.equal(s.charge, 0);
  heldPiece(s, 6);
  step(s, ['drop']);
  assert.equal(s.guard.length, 0);
  assert.equal(s.shield, true);
});

test('Guard Break arms before pressure; duplicate protection keeps the charge', () => {
  const s = lab();
  heldPiece(s, 6);
  step(s, ['drop']);
  assert.equal(s.shield, true);
  heldPiece(s, 6);
  const ev = step(s, ['drop']);
  assert.equal(s.shield, true);
  assert.equal(s.charge, chargeNeed(s));
  assert.equal(types(ev, 'preserved').length, 1);
  assert.equal(s.storedAssist, -1);
  // The preserved full charge is released by the next held landing once a guard exists.
  s.guard = [1e6];
  heldPiece(s, 6, chargeNeed(s));
  step(s, ['drop']);
  assert.equal(s.guard.length, 0);
  assert.equal(s.shield, true);
});

test('shield absorbs the next real pressure, claim, hunger, Spit or Prediction and ignores Rush and Vision', () => {
  const s = lab();
  s.shield = true;
  assert.equal(types(fireEnemy(s, 0, []), 'guarded').length, 0);
  fireEnemy(s, 4, []);
  assert.equal(s.shield, true);

  let ev = fireEnemy(s, 6, []);
  assert.deepEqual(types(ev, 'guarded'), [{ type: 'guarded', id: 6 }]);
  assert.equal(s.guard.length, 0);
  assert.equal(s.shield, false);
  assert.equal(types(ev, 'attack').length, 0);

  s.shield = true; own(s, 6, s.rows - 2);
  ev = fireEnemy(s, 5, []);
  assert.deepEqual(types(ev, 'guarded'), [{ type: 'guarded', id: 5 }]);
  assert.equal(s.claims.length, 0);
  assert.equal(types(ev, 'warning').length, 0);

  s.shield = true;
  ev = fireEnemy(s, 3, []);
  assert.deepEqual(types(ev, 'guarded'), [{ type: 'guarded', id: 3 }]);
  assert.equal(s.cells.length, 1);

  s.shield = true;
  ev = fireEnemy(s, 1, []);
  assert.deepEqual(types(ev, 'guarded'), [{ type: 'guarded', id: 1 }]);
  assert.ok(s.spit <= s.time);

  s.shield = true;
  ev = fireEnemy(s, 2, []);
  assert.deepEqual(types(ev, 'guarded'), [{ type: 'guarded', id: 2 }]);
  assert.equal(s.penalty, 1);
  assert.equal(types(fireEnemy(s, 2, []), 'attack').length, 1, 'second Prediction lands');
});

test('shield is not spent by an attack that would do nothing', () => {
  const s = lab();
  s.shield = true;
  const ev = fireEnemy(s, 5, []);
  assert.equal(s.shield, true);
  assert.equal(types(ev, 'warning').length, 1);
  fireEnemy(s, 3, []);
  assert.equal(s.shield, true);
});

test('an intercepted Spit clock does not refire on every tick', () => {
  const s = lab({ room: 14 });
  s.shield = true;
  s.spitAt = 0;
  const ev = [];
  for (let i = 0; i < 30; i++) ev.push(...step(s, []));
  assert.equal(types(ev, 'guarded').length, 1);
  assert.equal(types(ev, 'attack').length, 0);
});

test('retrieval stays distinct from queue replacement even when stored in the same tick', () => {
  const s = lab();
  const first = step(s, ['hold','drop']);
  assert.equal(types(first,'hold')[0].retrieved, false);
  s.charge = 2;
  const next = s.queue[0];
  const swap = step(s, ['hold','reserve2']);
  assert.equal(types(swap,'hold')[0].retrieved, true);
  assert.equal(s.queue[0], next);
  assert.equal(s.fromHold, false);
  assert.equal(s.reserves[1], s.piece.id);
});
test('reserve stores an eligible held dose, suppresses its activation and resets the charge', () => {
  const s = lab();
  heldPiece(s, 3);
  assert.equal(readyDose(s), 3);
  const ev = step(s, ['reserve1']);
  assert.deepEqual(s.reserves, [3, -1]);
  assert.equal(s.charge, 0);
  assert.equal(readyDose(s), -1);
  assert.deepEqual(types(ev, 'reserve'), [{ type: 'reserve', id: 3, count: 0, text: 'stored' }]);
  const w = wastes(s);
  const land = step(s, ['drop']);
  assert.equal(wastes(s), w);
  assert.equal(s.charge, 0);
  assert.equal(types(land, 'assist').length + types(land, 'charge').length, 0);
});

test('only a known dose at need-1 charges can be stored', () => {
  const s = lab({ unlocked: 0 });
  heldPiece(s, 3);
  assert.equal(readyDose(s), -1);
  assert.ok(types(step(s, ['reserve1']), 'warning').length);
  const t = lab();
  heldPiece(t, 3, 0);
  assert.equal(readyDose(t), -1);
  step(t, ['reserve1']);
  assert.deepEqual(t.reserves, [-1, -1]);
  const u = lab();
  heldPiece(u, 3);
  u.spit = u.time + 5;
  assert.equal(readyDose(u), -1);
});

test('a withdrawn reserve applies on any piece and keeps partial charge', () => {
  const s = lab();
  s.reserves = [3, -1];
  s.charge = 2;
  const w = wastes(s);
  assert.ok(w > 0);
  const ev = step(s, ['reserve1']);
  assert.equal(s.prepared, 3);
  assert.deepEqual(s.reserves, [-1, -1]);
  assert.equal(readyDose(s), 3);
  assert.deepEqual(types(ev, 'reserve'), [{ type: 'reserve', id: 3, count: 0, text: 'withdrawn' }]);
  const land = step(s, ['drop']);
  assert.ok(wastes(s) < w);
  assert.equal(s.prepared, -1);
  assert.equal(s.charge, 2);
  assert.equal(types(land, 'released').length, 1);
});

test('a withdrawn reserve with no target returns to a slot instead of being lost', () => {
  const s = lab();
  s.repairs = [];
  s.reserves = [-1, 3];
  step(s, ['reserve2']);
  assert.equal(s.prepared, 3);
  const land = step(s, ['drop']);
  assert.equal(s.prepared, -1);
  assert.deepEqual(s.reserves.filter(x => x >= 0), [3]);
  assert.equal(types(land, 'reserve')[0].text, 'kept');
});

test('a swapped dose with no target survives when both slots are full', () => {
  const s = lab();
  s.repairs = [];
  s.reserves = [3, 4];
  heldPiece(s, 6);
  step(s, ['reserve1', 'drop']);
  assert.deepEqual(s.reserves, [6, 4]);
  assert.equal(readyDose(s), 3);
  s.repairs.push({ x: 0, y: s.rows - 1, waste: true });
  assert.equal(types(step(s, ['drop']), 'released')[0].id, 3);
  assert.equal(readyDose(s), -1);
});
test('a withdrawn reserve does not slip past Spit', () => {
  const s = lab();
  s.reserves = [3, -1];
  s.spit = s.time + 5;
  step(s, ['reserve1']);
  const w = wastes(s);
  step(s, ['drop']);
  assert.equal(wastes(s), w);
  assert.deepEqual(s.reserves, [3, -1]);
});

test('swapping exchanges the slot with the prepared or ready dose without losing either', () => {
  const s = lab();
  s.reserves = [3, -1];
  heldPiece(s, 5);
  assert.equal(readyDose(s), 5);
  const ev = step(s, ['reserve1']);
  assert.equal(s.prepared, 3);
  assert.deepEqual(s.reserves, [5, -1]);
  assert.equal(s.charge, 0);
  assert.deepEqual(types(ev, 'reserve'), [{ type: 'reserve', id: 3, x: 5, count: 0, text: 'swapped' }]);
  // Swapping a prepared dose back and forth keeps exactly two doses in play.
  step(s, ['reserve1']);
  assert.equal(s.prepared, 5);
  assert.deepEqual(s.reserves, [3, -1]);
  step(s, ['reserve2']);
  assert.equal(s.prepared, -1);
  assert.deepEqual(s.reserves, [3, 5]);
  // The natural 5 was banked, so landing must not trigger anything twice.
  const land = step(s, ['drop']);
  assert.equal(types(land, 'assist').length, 0);
  assert.deepEqual(s.reserves, [3, 5]);
});

test('a prepared dose and an eligible held dose never both fire', () => {
  const s = lab();
  s.reserves = [3, -1];
  s.spit = s.time + 0.5;
  heldPiece(s, 3);
  s.spit = s.time + 0.5;
  step(s, ['reserve1']);
  assert.equal(s.prepared, 3);
  s.spit = 0;
  const w = wastes(s);
  step(s, ['drop']);
  assert.equal(s.prepared, -1);
  assert.equal(wastes(s), 0);
  assert.equal(s.score >= 150 + w * 40, true);
  assert.equal(s.charge, chargeNeed(s) - 1, 'held charge kept for the next landing');
});

test('reserve does nothing when empty', () => {
  const s = lab();
  const ev = step(s, ['reserve1']);
  assert.ok(types(ev, 'warning').length);
  assert.deepEqual(s.reserves, [-1, -1]);
  assert.equal(s.prepared, -1);
});

// ---------- room 19 schedule ----------
const hp = missions[19].hp;
// Keep the stack low so placements never top out; a cell beside the source keeps Claim valid.
function tidy(s) {
  s.cells = []; s.owners = {}; s.claims = []; s.guard = []; s.repairs = [];
  own(s, 6, s.rows - 2);
}
function place(s, out = []) {
  tidy(s);
  const ev = step(s, ['drop']);
  out.push(...ev);
  assert.equal(s.status, 'playing');
  return ev;
}
function idle(s, seconds, out = []) {
  for (let i = 0; i < seconds * HZ; i++) {
    out.push(...step(s, []));
    if (s.piece.y > 3) { s.piece.y = 0; s.fall = s.ground = 0; }
  }
}

test('finale starts with strikes expressed in placements, not time', () => {
  const s = finale();
  assert.equal(s.untilStrike, 6);
  assert.equal(s.incoming, -1);
  assert.equal(s.surge, false);
  const ev = [];
  idle(s, 6, ev);
  assert.equal(types(ev, 'attack').length, 0);
  assert.equal(types(ev, 'warning').filter(e => e.id === 6).length, 0);
});

test('a strike warns two placements and 1.5 seconds ahead then rotates pressure, claim, hunger', () => {
  const s = finale();
  const order = [];
  for (let round = 0; round < 3; round++) {
    s.score = Math.floor(hp * [0, .35, .72][round]);
    const ev = [];
    let warnedAt = -1, struck = null;
    for (let n = 0; n < 6 && !struck; n++) {
      s.sinceClear = 0;
      place(s, ev);
      const w = types(ev, 'warning').find(e => e.text === 'strike');
      if (w && warnedAt < 0) { warnedAt = s.time; assert.ok(s.untilStrike >= 1); }
      if (s.untilStrike === 0) break;
    }
    assert.ok(warnedAt >= 0, 'warned');
    assert.equal(s.untilStrike, 0);
    assert.ok(s.incoming >= 0);
    const warnId = s.incoming;
    const startedAt = s.time;
    tidy(s);
    s.piece.y = 0;
    for (let i = 0; i < 4 * HZ && !types(ev, 'strike').length; i++) {
      ev.push(...step(s, []));
      if (s.piece.y > 3) { s.piece.y = 0; s.fall = s.ground = 0; }
    }
    struck = types(ev, 'strike')[0];
    assert.ok(struck, 'strike fired');
    assert.equal(struck.id, warnId);
    assert.ok(s.time >= warnedAt + 1.5 - 1e-6);
    assert.ok(startedAt >= warnedAt);
    assert.equal(s.incoming, -1);
    assert.equal(s.untilStrike, 6 - round);
    order.push(struck.id);
    // recovery: no warning on the placement right after a strike
    const next = place(s);
    assert.equal(types(next, 'warning').filter(e => e.text === 'strike').length, 0);
  }
  assert.deepEqual(order, [6, 5, 3]);
});

test('six placements without a clear tighten the next strike by one until a clear', () => {
  const s = finale();
  s.untilStrike = 3; s.sinceClear = 5;
  const ev = place(s);
  assert.equal(s.surge, true);
  assert.equal(s.untilStrike, 1);
  assert.equal(types(ev, 'warning').length >= 1, true);
  assert.equal(s.incoming >= 0, true);
  // Tightening never leaves zero placements after the warning.
  const t = finale();
  t.untilStrike = 2; t.sinceClear = 5;
  place(t);
  assert.equal(t.untilStrike, 1);
  assert.ok(t.incoming >= 0);
  // Interval of the following strike shrinks while surging, and a clear lifts it.
  s.incoming = -1; s.untilStrike = 0; s.strikes = 0;
  s.incoming = 6; s.strikeAt = 0;
  step(s, []);
  assert.equal(s.untilStrike, 5);
  s.repairs = []; s.cells = []; s.owners = {}; s.guard = [];
  for (let x = 0; x < s.cols - 1; x++) s.repairs.push({ x, y: s.rows - 1, waste: false });
  s.piece = { id: 0, rot: 0, x: s.cols - 1, y: 0 };
  s.fall = s.ground = 0;
  const clear = step(s, ['drop']);
  assert.equal(types(clear, 'clear').length, 1);
  assert.equal(s.surge, false);
  assert.equal(s.sinceClear, 0);
});

test('strike spacing follows the HP remaining thresholds', () => {
  for (const [left, expected] of [[0.9, 6], [0.69, 5], [0.29, 4]]) {
    const s = finale();
    s.score = Math.floor(hp * (1 - left));
    s.incoming = 6; s.untilStrike = 0; s.strikeAt = 0;
    step(s, []);
    assert.equal(s.untilStrike, expected, `left ${left}`);
  }
});

test('shield absorbs a finale strike and the schedule still advances', () => {
  const s = finale();
  s.shield = true;
  s.incoming = 6; s.untilStrike = 0; s.strikeAt = 0;
  const ev = step(s, []);
  assert.deepEqual(types(ev, 'guarded'), [{ type: 'guarded', id: 6 }]);
  assert.equal(types(ev, 'attack').length, 0);
  assert.equal(s.guard.length, 0);
  assert.equal(s.shield, false);
  assert.equal(s.incoming, -1);
  assert.equal(s.untilStrike, 6);
});

test('a strike waits for the 1.5 second warning even after the placements are spent', () => {
  const s = finale();
  s.incoming = 6; s.untilStrike = 0; s.strikeAt = s.time + 1.5;
  const ev = [];
  for (let i = 0; i < 1.4 * HZ; i++) ev.push(...step(s, []));
  assert.equal(types(ev, 'strike').length, 0);
  for (let i = 0; i < 0.2 * HZ; i++) ev.push(...step(s, []));
  assert.equal(types(ev, 'strike').length, 1);
});

test('rotation falls back to pressure when claim or hunger would have no target', () => {
  const s = finale();
  s.score = Math.floor(hp * .4);
  s.strikes = 1;
  s.untilStrike = 2;
  s.piece = {id:0,rot:0,x:0,y:0};
  step(s, ['drop']);
  assert.equal(s.incoming, 6);
});

// ---------- production campaign: config.circulation ----------
const prod = (room = 0, extra = {}) => create({ mode: 'campaign', room, size: 3, seed: 5, assists: true, circulation: true, ...extra });

test('roomRules derives the circulation mission without touching content', () => {
  assert.equal(roomRules({ mode: 'sprint' }), null);
  assert.equal(roomRules({ mode: 'campaign', room: 2 }), missions[2], 'plain campaigns read content directly');
  const before = JSON.stringify(missions);
  const r2 = roomRules({ mode: 'campaign', room: 2, circulation: true });
  assert.equal(r2.time, 0);
  assert.equal(r2.hold, true);
  assert.equal(r2.gravity, missions[2].gravity);
  assert.equal(roomRules({ mode: 'campaign', room: 2, circulation: true }), r2, 'derived once, not per call');
  const f = roomRules({ mode: 'campaign', room: 19, circulation: true });
  assert.deepEqual([f.gravity, f.lock, f.preview, f.hold, f.time, [...f.enemies]], [.32, .3, 2, true, 0, [6, 5, 3]]);
  assert.equal(JSON.stringify(missions), before);
  assert.equal(roomRules(prod(19).config), f);
});

test('circulation rooms have no deadline and always allow Hold', () => {
  const s = prod(2);
  s.tick = 216 * HZ;
  step(s, []);
  assert.equal(s.status, 'playing');
  const old = create({ mode: 'campaign', room: 2, seed: 5 });
  old.tick = 216 * HZ;
  step(old, []);
  assert.equal(old.reason, 'Time expired');
  const last = prod(19);
  assert.ok(types(step(last, ['hold']), 'hold').length, 'room 19 holds');
  assert.equal(prod(19).repairs.filter(r => r.waste).length, 3);
});

test('reserve slots unlock by chapter and a locked slot never fills', () => {
  const slots = room => reserveSlots(prod(room));
  assert.deepEqual([0, 3, 4, 7, 8, 19].map(slots), [0, 0, 1, 1, 2, 2]);
  assert.equal(reserveSlots(lab()), 2);
  assert.equal(reserveSlots(create({ mode: 'campaign', room: 8, seed: 5 })), 0);
  const first = prod(0);
  heldPiece(first, 3);
  const locked = types(step(first, ['reserve1']), 'warning');
  assert.equal(locked[0].text, 'Reserve locked');
  assert.deepEqual(first.reserves, [-1, -1]);
  assert.equal(readyDose(first), 3);
  const second = prod(4);
  heldPiece(second, 3);
  step(second, ['reserve2']);
  assert.deepEqual(second.reserves, [-1, -1]);
  step(second, ['reserve1']);
  assert.deepEqual(second.reserves, [3, -1]);
  step(second, ['reserve2']);
  assert.deepEqual(second.reserves, [3, -1], 'one dose never fills two slots');
});

test('an unusable dose returns only to an unlocked slot', () => {
  const s = prod(4);
  s.reserves = [5, -1];
  s.prepared = 6; s.shield = true; s.guard = [];
  step(s, ['drop']);
  assert.equal(s.prepared, 6);
  assert.deepEqual(s.reserves, [5, -1]);
});

test('production emits hold, charge and relief events like the lab', () => {
  const s = prod(0);
  const ev = heldPiece(s, 3, 0);
  assert.equal(types(ev, 'hold')[0].retrieved, true);
  const land = step(s, ['drop']);
  assert.deepEqual(types(land, 'charge').map(e => e.count), [1]);
  const g = prod(0);
  g.guard.push(g.time + 6);
  g.cells = []; g.repairs = [];
  g.piece = { id: 0, rot: 0, x: 0, y: 0 };
  for (let x = 4; x < 12; x++) g.repairs.push({ x, y: 21 - 1, waste: false });
  const out = [];
  g.guard = [g.time + 6];
  fireEnemy(g, 6, out);
  assert.equal(g.shield, false);
  const exp = prod(0);
  exp.guard.push(0.01);
  const r = [];
  for (let i = 0; i < 3; i++) r.push(...step(exp, []));
  assert.deepEqual(types(r, 'relief').map(e => e.text), ['expired']);
});

test('a full charge with nothing to act on is kept and pays nothing', () => {
  const s = prod(0);
  s.repairs = [];
  heldPiece(s, 3);
  const before = s.score, dist = s.piece.y;
  const ev = step(s, ['drop']);
  assert.ok(types(ev, 'preserved').length);
  assert.equal(types(ev, 'assist').length + types(ev, 'released').length, 0);
  assert.equal(s.charge, chargeNeed(s));
  assert.equal(s.score - before, 2 * (types(ev, 'drop')[0].count));
  void dist;
});

test('Prediction marks and turn counts follow the piece through Hold', () => {
  const s = prod(4);
  s.turns = 4; s.penalty = 0.5;
  step(s, ['hold']);
  assert.deepEqual([s.turns, s.penalty, s.holdTurns, s.holdPenalty], [0, 1, 4, 0.5]);
  step(s, ['drop']);
  step(s, ['hold']);
  assert.deepEqual([s.turns, s.penalty], [4, 0.5]);
  step(s, ['drop']);
  assert.equal(s.owners[s.nextOwner - 1].penalty, 0.5);
  assert.equal(s.owners[s.nextOwner - 2].penalty, 1);
  const old = create({ mode: 'campaign', room: 4, seed: 5, assists: true });
  old.turns = 4; old.penalty = 0.5;
  step(old, ['hold']);
  assert.deepEqual([old.turns, old.penalty], [4, 0.5], 'legacy carry is unchanged');
});

test('movement and rotation act on the tick they are pressed, including on a fresh piece', () => {
  for (const room of [0, 19]) {
    const s = prod(room);
    const x = s.piece.x;
    step(s, ['left', '-left']);
    assert.equal(s.piece.x, x - 1);
    step(s, ['drop']);
    const y = s.piece.x;
    step(s, ['right', '-right']);
    assert.equal(s.piece.x, y + 1);
    const rot = s.piece.rot;
    step(s, ['cw']);
    assert.equal(s.piece.id === 1 ? 0 : (s.piece.rot - rot + 4) % 4, s.piece.id === 1 ? 0 : 1);
  }
});

test('production room 19 runs the placement schedule, not time clocks', () => {
  const s = prod(19);
  const attacks = [];
  for (let i = 0; i < 8 * HZ; i++) attacks.push(...types(step(s, []), 'attack'));
  assert.equal(attacks.length, 0);
  assert.equal(s.strikes, 0);
});

test('clear events list the cleared board rows; quiet practice runs no enemy clocks', () => {
  const s = prod(0);
  s.cells = []; s.repairs = [];
  for (let x = 4; x < 12; x++) s.repairs.push({ x, y: 21, waste: false });
  s.piece = { id: 0, rot: 1, x: 0, y: 0 };
  const clear = types(step(s, ['drop']), 'clear')[0];
  assert.deepEqual(clear.rows, [21]);
  const q = create({ mode: 'campaign', room: 19, seed: 5, quiet: true });
  const ev = [];
  for (let i = 0; i < 12 * HZ; i++) ev.push(...step(q, []));
  assert.equal(types(ev, 'attack').length + q.guard.length, 0);
});
