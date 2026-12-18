// Walking round things: the shortest way from a to b that stays clear of the
// pieces' footprints (grown by about half his width) and inside the room's walk
// area (which has notches for the hearth and the window seat), through the
// pieces' corners and the notches' corners, as the 2D room does. Pure maths on
// floor points.

import { clampToPolygon, insidePolygon, type Floor } from './roomGeometry';

/** How far he keeps from furniture: about half his width. */
export const KEEP = 0.3;

function segmentsCross(a: Floor, b: Floor, c: Floor, d: Floor) {
  const o = (p: Floor, q: Floor, r: Floor) => (q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x);
  const d1 = o(c, d, a);
  const d2 = o(c, d, b);
  const d3 = o(a, b, c);
  const d4 = o(a, b, d);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

/** Does the segment a-b pass through the (convex) polygon? */
function crosses(poly: readonly Floor[], a: Floor, b: Floor) {
  for (let i = 0; i < poly.length; i++) if (segmentsCross(a, b, poly[i], poly[(i + 1) % poly.length])) return true;
  // wholly inside, or along a diagonal: try points along it
  for (let k = 1; k < 8; k++) {
    const t = k / 8;
    if (insidePolygon(poly, { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t })) return true;
  }
  return false;
}

/** The point pushed out of the polygon, to its nearest edge and a hair beyond. */
function pushOut(poly: readonly Floor[], p: Floor): Floor {
  let best = p;
  let bestD = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const ex = b.x - a.x;
    const ez = b.z - a.z;
    const len2 = ex * ex + ez * ez || 1;
    const s = Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.z - a.z) * ez) / len2));
    const q = { x: a.x + ex * s, z: a.z + ez * s };
    const d = (q.x - p.x) ** 2 + (q.z - p.z) ** 2;
    if (d < bestD) {
      bestD = d;
      best = q;
    }
  }
  const mid = poly.reduce((m, q) => ({ x: m.x + q.x / poly.length, z: m.z + q.z / poly.length }), { x: 0, z: 0 });
  const dx = best.x - mid.x;
  const dz = best.z - mid.z;
  const l = Math.hypot(dx, dz) || 1;
  return { x: best.x + (dx / l) * 0.03, z: best.z + (dz / l) * 0.03 };
}

/**
 * Paths in a room: `walk` is where he may be, `keep` the furniture footprints
 * already grown by KEEP, `corners` the same grown a little more (the way round).
 */
/** The walk area's inward corners (the hearth's and the window seat's), a little inside: the way round them. */
function notchCorners(walk: readonly Floor[], inset: number): Floor[] {
  const n = walk.length;
  let area = 0;
  for (let i = 0; i < n; i++) area += walk[i].x * walk[(i + 1) % n].z - walk[(i + 1) % n].x * walk[i].z;
  const out: Floor[] = [];
  for (let i = 0; i < n; i++) {
    const p = walk[(i + n - 1) % n];
    const c = walk[i];
    const q = walk[(i + 1) % n];
    const turn = (c.x - p.x) * (q.z - c.z) - (c.z - p.z) * (q.x - c.x);
    if (turn * area >= 0) continue; // a convex corner: nothing to get round
    // out along the bisector, away from the obstacle (into the walk area)
    const u1 = { x: c.x - p.x, z: c.z - p.z };
    const u2 = { x: q.x - c.x, z: q.z - c.z };
    const l1 = Math.hypot(u1.x, u1.z) || 1;
    const l2 = Math.hypot(u2.x, u2.z) || 1;
    const bx = -u1.x / l1 + u2.x / l2;
    const bz = -u1.z / l1 + u2.z / l2;
    const bl = Math.hypot(bx, bz) || 1;
    for (const sgn of [1, -1]) {
      const t = { x: c.x + (sgn * bx * inset) / bl, z: c.z + (sgn * bz * inset) / bl };
      if (insidePolygon(walk, t)) {
        out.push(t);
        break;
      }
    }
  }
  return out;
}

export function makePaths(walk: readonly Floor[], keep: readonly (readonly Floor[])[], corners: readonly (readonly Floor[])[]) {
  const free = (p: Floor) => insidePolygon(walk, p) && !keep.some((k) => insidePolygon(k, p));
  const walls = walk.map((p, i) => [p, walk[(i + 1) % walk.length]] as const);
  /** Straight from a to b without leaving the walk area or going through a piece (b may lie inside one: the last step up to it). */
  const clear = (a: Floor, b: Floor) =>
    !walls.some(([c, d]) => segmentsCross(a, b, c, d)) && !keep.some((k) => !insidePolygon(k, b) && crosses(k, a, b));
  const notches = notchCorners(walk, 0.08);

  /** The nearest place he can stand: inside the room, out of the furniture. */
  const settle = (p: Floor): Floor => {
    let q = clampToPolygon(walk, p);
    for (const k of keep) if (insidePolygon(k, q)) q = clampToPolygon(walk, pushOut(k, q));
    return q;
  };

  /** The way from a to b (not counting a), round the furniture. */
  const route = (from: Floor, b: Floor): Floor[] => {
    // starting inside a piece's margin (just got down from it): step out of it first
    const inside = keep.find((k) => insidePolygon(k, from));
    const out = inside ? settle(pushOut(inside, from)) : null;
    const a = out ?? from;
    const lead = out ? [out] : [];
    if (clear(a, b)) return [...lead, b];
    const nodes = [a, ...corners.flat().filter(free), ...notches.filter(free), b];
    const dist = nodes.map(() => Infinity);
    const prev = nodes.map(() => -1);
    const done = nodes.map(() => false);
    dist[0] = 0;
    for (;;) {
      let i = -1;
      for (let j = 0; j < nodes.length; j++) if (!done[j] && dist[j] < Infinity && (i < 0 || dist[j] < dist[i])) i = j;
      if (i < 0 || i === nodes.length - 1) break;
      done[i] = true;
      for (let j = 0; j < nodes.length; j++) {
        if (done[j] || !clear(nodes[i], nodes[j])) continue;
        const d = dist[i] + Math.hypot(nodes[j].x - nodes[i].x, nodes[j].z - nodes[i].z);
        if (d < dist[j]) {
          dist[j] = d;
          prev[j] = i;
        }
      }
    }
    if (prev[nodes.length - 1] < 0) return [...lead, b]; // no way round: just go
    const path: Floor[] = [];
    for (let j = nodes.length - 1; j > 0; j = prev[j]) path.unshift(nodes[j]);
    return [...lead, ...path];
  };

  return { free, settle, route, keep, walk };
}
