import test from 'node:test';
import assert from 'node:assert/strict';
import { planFragment, reactionTuning, readOrganism, distressOf, gazeVector, qHalf, recoilBands, bandDistance, recoilPower } from '../src/fragments.js';
import { awareFrame } from '../src/rig-joints.js';

// A 2x2 piece, 100px cells, bare skin everywhere except the original face.
const cells = [[0, 0], [1, 0], [0, 1], [1, 1]];
const geo = (mask, groups, extra = {}) => {
  const w = 33, h = 33, data = new Uint8Array(w * h).fill(1);
  for (const g of groups) for (let y = Math.floor(g.y0 / 8); y <= Math.floor(g.y1 / 8); y++)
    for (let x = Math.floor(g.x0 / 8); x <= Math.floor(g.x1 / 8); x++) data[y * w + x] = 2;
  return { cells, w: 2, h: 2, size: [264, 264], mask, groups, occ: { g: 8, w, h, data }, seed: 7, tuning: reactionTuning({}), ...extra };
};

test('an uncut piece has nothing to repair', () => {
  assert.equal(planFragment(geo(15, [{ name: 'Eye', kind: 'eye', x0: 170, y0: 60, x1: 200, y1: 90 }])), null);
});

test('a lost eye regrows small, on bare skin of a surviving cell, clear of the wound', () => {
  const eye = { name: 'Eye', kind: 'eye', x0: 170, y0: 60, x1: 200, y1: 90 };
  const plan = planFragment(geo(0b0101, [eye]));
  assert.equal(plan.regrow.length, 1);
  const r = plan.regrow[0], size = 30 * r.k;
  assert.ok(r.k <= 1 && size < 50);
  assert.ok(r.x >= 32 && r.x + size <= 132 - 20 + 1e-6, 'inside the surviving column, off the wound edge');
  assert.deepEqual(plan, planFragment(geo(0b0101, [eye])), 'deterministic per piece');
});

test('regrowth never lands on an original feature', () => {
  const face = { name: 'Face', kind: 'other', x0: 32, y0: 32, x1: 120, y1: 232 };
  const eye = { name: 'Eye', kind: 'eye', x0: 170, y0: 60, x1: 200, y1: 90 };
  const plan = planFragment(geo(0b0101, [face, eye]));
  assert.equal(plan, null, 'no bare skin left, so nothing is invented');
});

test('a large central eye moves its entire layered footprint inside any surviving quarter',()=>{
  const eye={kind:'eye',name:'Eye and teeth',x0:65,x1:199,y0:65,y1:199};
  for(let i=0;i<4;i++){
    const {retract:[m],regrow}=planFragment(geo(1<<i,[eye]));
    const [x,y]=cells[i],half=67*m.sx;
    assert.equal(regrow.length,0);assert.ok(half>25);
    assert.ok(m.ax+m.dx-half>=32+x*100&&m.ax+m.dx+half<=132+x*100);
    assert.ok(m.ay+m.dy-half>=32+y*100&&m.ay+m.dy+half<=132+y*100);
  }
});
test('a cut tongue retracts into the survivors instead of being sliced', () => {
  const tongue = { name: 'Tongue', kind: 'long', x0: 60, y0: 40, x1: 100, y1: 230 };
  const plan = planFragment(geo(0b0011, [tongue]));
  assert.equal(plan.retract.length, 1);
  const t = plan.retract[0];
  assert.equal(t.ay, 40);
  assert.ok(t.sy >= .3 && t.sy < (132 - 40) / 190, 'ends before the wound');
  assert.equal(planFragment(geo(0b0101, [tongue])), null, 'a tongue that still fits is untouched');
});

test('reactions and impact scale are honoured, defaulting to normal', () => {
  assert.equal(reactionTuning({}).mode, 1);
  assert.equal(reactionTuning({ reactions: 0 }).mode, 0);
  assert.equal(reactionTuning({ reactions: 2 }).mode, 2);
  assert.equal(reactionTuning({ impactScale: 9 }).impact, 1.5);
  assert.equal(reactionTuning({ impactScale: .1 }).impact, .5);
  assert.equal(reactionTuning({ impactScale: 'x' }).impact, 1);
});

test('missing organism falls back to stack height; dormant never distresses', () => {
  const low = { rows: 20, cells: [{ y: 18 }] }, high = { rows: 20, cells: [{ y: 1 }] };
  assert.equal(readOrganism(null, low).given, false);
  assert.ok(readOrganism(undefined, high).danger > .9 && readOrganism(null, low).danger === 0);
  const sleeping = readOrganism({ state: 'dormant', danger: 1 }, low);
  assert.equal(distressOf(sleeping, 1), 0);
  const o = readOrganism({ state: 'critical', danger: .8 }, low);
  assert.ok(distressOf(o, 1) > distressOf(o, 0));
});

test('gaze points at the incoming piece in the rig frame and fades with distance', () => {
  assert.ok(gazeVector(3, 0, 0, 7)[0] > 0);
  const [x, y] = gazeVector(3, 0, 1, 7);
  assert.ok(Math.abs(x) < 1e-9 && y < 0, 'a quarter-turn piece sees board-right as rig-up');
  assert.deepEqual(gazeVector(20, 0, 0, 7), [0, 0]);
  assert.ok(Math.hypot(...gazeVector(1, 0, 0, 7)) > Math.hypot(...gazeVector(6, 0, 0, 7)));
  assert.equal(qHalf(.74), 1);
});

test('cleared rows close up: recoil is strongest right at the seam and gone beyond two rows', () => {
  assert.deepEqual(recoilBands([10]), [10]);
  assert.deepEqual(recoilBands([10, 11]), [11]);
  assert.deepEqual(recoilBands([5, 9]), [6, 9]);
  const bands = [10];
  assert.equal(bandDistance(8, 10, bands), 0);
  assert.equal(bandDistance(13, 14, bands), 2);
  const near = recoilPower(1, 0, 1, 1, false), far = recoilPower(1, 2, 1, 1, false);
  assert.ok(near > far && recoilPower(1, 3, 1, 1, false) === 0);
  assert.ok(recoilPower(1, 0, 1.5, 1, false) > recoilPower(1, 0, .5, 1, false));
  assert.ok(recoilPower(1, 0, 1, 1, true) > near, 'a freshly cut fragment flinches harder');
});

test('reaction frames stay valid for every species and scale with hit power', () => {
  for (let id = 0; id < 7; id++) {
    const calm = awareFrame(id, 3, { gx: 2, gy: -1, brace: 0, hit: -1, hp: 4, distress: 0, relax: 0 });
    assert.equal(calm.gx, 1);
    assert.equal(calm.gy, -.5);
    const hard = awareFrame(id, 3, { gx: 0, gy: 0, brace: 0, hit: 7, hp: 6, distress: 0, relax: 0 });
    const soft = awareFrame(id, 3, { gx: 0, gy: 0, brace: 0, hit: 7, hp: 2, distress: 0, relax: 0 });
    assert.ok(hard.hit > soft.hit && soft.hit > 0);
    for (const v of Object.values(awareFrame(id, 3, { gx: 0, gy: 0, brace: 4, hit: 14, hp: 4, distress: 3, relax: 3 })))
      if (typeof v === 'number') assert.ok(Number.isFinite(v));
  }
});
