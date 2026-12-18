import { parts } from './content.js';

// A short articulated arm reaches in from the chamber wall and flashes the
// photographed caged rotating beacon (public/assets/equipment/alarm.png) when an
// assist or enemy shot fires. It never covers the active piece.
// Sheet: 9 columns of FW x FH (0 = unlit, 1..8 = lit, reflector at 8 sweep
// phases); row 0 is the red attack lamp, row 1 the teal assist lamp.
let lamp = null;
let handle,screw;
const FW = 84, FH = 79, SWEEP = 8, SPIN = 13; // reflector frames per second
export async function loadBeacon() {
  if (lamp) return;
  const im = new Image();
  handle=new Image();screw=new Image();
  im.src = './assets/equipment/alarm.png';
  handle.src='./assets/equipment/rack.webp';screw.src='./assets/screw.png';
  await Promise.all([im.decode(),handle.decode(),screw.decode()]);
  lamp = im;
}

const clamp = (n, a = 0, b = 1) => Math.max(a, Math.min(b, n));
const ease = n => 1 - (1 - n) * (1 - n) * (1 - n);
const TOTAL = 1.15, OUT = .16, BACK = .78, FLASH0 = .12, FLASH1 = .62;
let cache = { shot:null, side: 1, y: 0 };

// Room (px from wall) the lamp can enter at height [y0,y1] before touching the piece.
function room(piece, side, f, cell, y0, y1, gap) {
  let limit = Infinity;
  if (!piece) return limit;
  const sh = parts[piece.id][piece.rot];
  for (const [cx, cy] of sh.cells) {
    const top = f.y + (piece.y + cy) * cell, bot = top + cell;
    if (bot + gap <= y0 || top - gap >= y1) continue;
    const left = f.x + (piece.x + cx) * cell, right = left + cell;
    limit = Math.min(limit, side < 0 ? left - f.x - gap : f.x + f.w - right - gap);
  }
  return limit;
}

function pick(s, f, cell, lh, shot) {
  if (cache.shot === shot) return cache;
  const p = s.piece;
  let side = shot.type === 'attack' ? 1 : -1, y = f.y + f.h * .35;
  if (p) {
    const sh = parts[p.id][p.rot];
    const mid = p.x + sh.w / 2;
    // Prefer the wall with more empty board beside the piece; keep assist on the
    // left and enemy fire on the right unless the piece crowds that wall.
    const crowded = side < 0 ? mid < s.cols * .3 : mid > s.cols * .7;
    if (crowded) side = -side;
    const top = f.y + p.y * cell, bot = top + sh.h * cell, mid_y = (top + bot) / 2;
    const cands = [mid_y - lh / 2, top - lh - cell * .3, bot + cell * .3];
    let best = -1, bestY = cands[0];
    for (const c of cands) {
      const yy = clamp(c, f.y + cell * .2, f.y + f.h - lh - cell * 2.2);
      const r = room(p, side, f, cell, yy, yy + lh, cell * .2);
      if (r > best) { best = r; bestY = yy; }
      if (r >= cell * 1.1) break;
    }
    y = bestY;
  }
  cache = { shot, side, y };
  return cache;
}

function rod(c, x0, y0, x1, y1, w) {
  const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1;
  c.save();
  c.translate(x0, y0);
  c.rotate(Math.atan2(dy, dx));
  c.rotate(-Math.PI/2);
  c.drawImage(handle,46,165,14,106,-w/2,0,w,len);
  c.restore();
}

function joint(c, x, y, r) {
  c.drawImage(screw,x-r,y-r,2*r,2*r);
}

export function drawBeacon(c, s, f, shot, reduce) {
  if (!lamp || !shot) return;
  const age = s.time - shot.at;
  if (age < 0 || age > TOTAL) return;
  const u = f.unit, cell = f.w / s.cols;
  // Cage is nearly square; keep it inside the old strip's footprint so the
  // wall-side reach and the piece clearance (room/pick) are unchanged.
  const lh = u * .92, lw = lh * FW / FH;
  const { side, y } = pick(s, f, cell, lh, shot);

  // Arm extension 0..1 (reduce motion: a still, fading peek with no travel).
  let ext = reduce ? 1 : age < OUT ? ease(age / OUT) : age < BACK ? 1 : 1 - ease((age - BACK) / (TOTAL - BACK));
  if(ext<=0)return;
  const lit=reduce||age>FLASH0&&age<FLASH1;
  const frame=!lit?0:reduce?1:1+Math.floor((age-FLASH0)*SPIN)%SWEEP;
  const row=shot.type==='attack'?0:1;
  const fade=clamp(Math.min(age/.11,(TOTAL-age)/.22));

  const piece = s.piece;
  const maxPeek = Math.min(u * 1.1, Math.max(0, room(piece, side, f, cell, y, y + lh, cell * .2)));
  const wall = side < 0 ? f.x : f.x + f.w;
  // Cabinet inner edges are fixed at 573 / 1027, unlike the board width.
  const edge = side < 0 ? 573 : 1027;
  const clearance = Math.max(0, (edge-wall)*side);
  const ax = wall + side * Math.min(clearance*.74, 46);
  const cy = y + lh / 2;
  const tipX = ax - side * ext * (Math.abs(ax-wall) + maxPeek);
  // Elbow lifts while moving, straightens when extended.
  const lift = reduce ? 0 : (1 - ext) * u * .9;
  const ex = (ax + tipX) / 2, ey = cy - u * .55 - lift;

  c.save();
  c.globalAlpha = fade;
  const slot=Math.min(u*.2,clearance*.25);
  c.beginPath();c.rect(side<0?ax-slot:f.x,0,f.w+Math.abs(ax-wall)+slot,c.canvas.height);
  c.clip();
  // Clip all bloom and linkage, not only the lamp, out of occupied cells.
  c.beginPath();c.rect(0,0,c.canvas.width,c.canvas.height);
  if(piece)for(const [dx,dy] of parts[piece.id][piece.rot].cells)
    c.rect(f.x+(piece.x+dx)*cell,f.y+(piece.y+dy)*cell,cell,cell);
  c.clip('evenodd');
  c.imageSmoothingEnabled = true;
  // Wall-mounted bracket, two segments, lamp cradle.
  rod(c, ax, cy + u * .35, ex, ey, u * .22);
  rod(c, ex, ey, tipX + side * u * .1, cy, u * .18);
  joint(c, ax, cy + u * .35, u * .26);
  joint(c, ex, ey, u * .2);
  joint(c, tipX + side * u * .1, cy, u * .14);
  // The lamp trails behind the tip, hanging on the arm so its face stays outward
  // of the piece. Mirror for the right wall.
  c.translate(tipX, cy);
  c.scale(-side, 1); // photo faces +x; side<0 keeps it, side>0 mirrors
  const dw = lw;
  if (lit) {
    const r = lw * .95, gx = -dw * .5;
    const g = c.createRadialGradient(gx, 0, 2, gx, 0, r);
    g.addColorStop(0,row?'#62ffd49a':'#ff613e9a');g.addColorStop(1,'#0000');
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = g;
    c.fillRect(gx - r, -r, r * 2, r * 2);
    c.globalCompositeOperation = 'source-over';
  }
  // Pre-dithered pixels: keep them crisp instead of smoothing the grid away.
  c.imageSmoothingEnabled = false;
  c.drawImage(lamp, frame * FW, row * FH, FW, FH, -dw, -lh / 2, dw, lh);
  c.restore();
}
