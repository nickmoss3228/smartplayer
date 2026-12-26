// Shapes for the characters and their clothes. A garment is the body's own outline
// pushed outwards, so every piece fits every character without modelling it three times.
import * as THREE from "three";

export type Outline = [y: number, r: number][];

const cache = new Map<string, THREE.BufferGeometry>();
/** The number of shapes is small and fixed, so they are built once and kept. */
export function geo(key: string, build: () => THREE.BufferGeometry) {
  let g = cache.get(key);
  if (!g) cache.set(key, (g = build()));
  return g;
}

/** Radius of an outline at height y: a smooth curve through its points. */
export function radiusAt(o: Outline, y: number): number {
  if (y <= o[0][0]) return o[0][1];
  const n = o.length - 1;
  if (y >= o[n][0]) return o[n][1];
  let i = 0;
  while (o[i + 1][0] < y) i++;
  const slope = (k: number) => {
    const a = o[Math.max(0, k - 1)];
    const b = o[Math.min(n, k + 1)];
    return (b[1] - a[1]) / (b[0] - a[0]);
  };
  const h = o[i + 1][0] - o[i][0];
  const t = (y - o[i][0]) / h;
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    (2 * t3 - 3 * t2 + 1) * o[i][1] + (t3 - 2 * t2 + t) * h * slope(i) +
    (-2 * t3 + 3 * t2) * o[i + 1][1] + (t3 - t2) * h * slope(i + 1)
  );
}

interface ShellOptions {
  y0: number;
  y1: number;
  /** Radius at height y; k runs 0..1 from bottom to top. */
  r: (y: number, k: number) => number;
  depth: number;
  /** Opening at the front, in radians. */
  gap?: number;
  closedBottom?: boolean;
  pleats?: number;
  /** How deep the pleats are. */
  fullness?: number;
  /** Fold at the hem and collar, so the cloth looks thick. */
  fold?: number;
}

/** Cloth around the body. The front is +z. */
export function shell({ y0, y1, r, depth, gap = 0, closedBottom, pleats = 0, fullness = 0.055, fold = 0.03 }: ShellOptions) {
  const rows = 36;
  const pts: THREE.Vector2[] = [];
  if (closedBottom) pts.push(new THREE.Vector2(0.001, y0));
  else pts.push(new THREE.Vector2(r(y0, 0) - fold, y0 + 0.02), new THREE.Vector2(r(y0, 0) - fold * 0.3, y0));
  for (let i = 0; i <= rows; i++) {
    const k = i / rows;
    const y = y0 + 0.012 + (y1 - y0 - 0.024) * k;
    pts.push(new THREE.Vector2(r(y, k), y));
  }
  pts.push(new THREE.Vector2(r(y1, 1) - fold * 0.3, y1), new THREE.Vector2(r(y1, 1) - fold, y1 - 0.02));
  const g = new THREE.LatheGeometry(pts, pleats ? 144 : 56, gap ? gap / 2 : Math.PI, Math.PI * 2 - gap);
  if (pleats) {
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const k = Math.min(1, Math.max(0, (y1 - p.getY(i)) / (y1 - y0)));
      const f = 1 + fullness * k * Math.cos(Math.atan2(p.getX(i), p.getZ(i)) * pleats);
      p.setX(i, p.getX(i) * f);
      p.setZ(i, p.getZ(i) * f);
    }
    g.computeVertexNormals();
  }
  g.scale(1, 1, depth);
  return g;
}

export type P3 = [number, number, number];
export const curve = (points: P3[]) => new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));

/** The part of a path between two of its points. */
class Stretch extends THREE.Curve<THREE.Vector3> {
  constructor(private path: THREE.Curve<THREE.Vector3>, private from: number, private to: number) {
    super();
  }
  getPoint(t: number, target = new THREE.Vector3()) {
    return this.path.getPoint(this.from + (this.to - this.from) * t, target);
  }
}

/** A tube whose thickness changes along the way: arms, sleeves, hair, the tip of Santa's hat. */
export function tube(path: THREE.Curve<THREE.Vector3>, r: (t: number) => number, from = 0, to = 1, segs = 40) {
  const part = new Stretch(path, from, to);
  const radial = 20;
  const g = new THREE.TubeGeometry(part, segs, 1, radial, false);
  const p = g.attributes.position as THREE.BufferAttribute;
  const c = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    part.getPointAt(i / segs, c);
    const rad = r(i / segs);
    for (let j = 0; j <= radial; j++) {
      const n = i * (radial + 1) + j;
      p.setXYZ(n, c.x + (p.getX(n) - c.x) * rad, c.y + (p.getY(n) - c.y) * rad, c.z + (p.getZ(n) - c.z) * rad);
    }
  }
  return g;
}

/** A flat band hanging down along the points: the ends of a scarf. */
export function band(points: P3[], width: number, thick: number) {
  const path = curve(points);
  const rows = 24;
  const cols = 16;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= rows; i++) {
    const c = path.getPoint(i / rows);
    const end = i === 0 || i === rows ? 0.05 : 1;
    for (let j = 0; j < cols; j++) {
      const a = (j / cols) * Math.PI * 2;
      const sx = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.5;
      pos.push(c.x + sx * width * 0.5 * (end === 1 ? 1 : 0.9), c.y, c.z + Math.sin(a) * thick * 0.5 * end);
      uv.push(j / cols, i / rows);
      const k = (j + 1) % cols;
      if (i < rows) idx.push(i * cols + j, i * cols + k, (i + 1) * cols + j, i * cols + k, (i + 1) * cols + k, (i + 1) * cols + j);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
