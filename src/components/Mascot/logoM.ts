import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * The «м» of the malako wordmark (the navbar logo is «малако» set in Manrope ExtraBold), as a
 * shape for the penguin's chest. The outline is the glyph's own, read from the font file
 * (@fontsource/manrope, manrope-cyrillic-800-normal.woff, glyph «м», 2000 units per em):
 *   M138 0 L138 1080 L358 1080 L734 380 L1110 1080 L1330 1080 L1330 0 L1070 0 L1070 538 L782 0 L686 0 L398 538 L398 0 Z
 * To use another letter or weight, replace GLYPH with that glyph's points.
 */
const GLYPH: readonly (readonly [number, number])[] = [
  [138, 0], [138, 1080], [358, 1080], [734, 380], [1110, 1080], [1330, 1080], [1330, 0], [1070, 0], [1070, 538], [782, 0], [686, 0], [398, 538], [398, 0],
];
const [X0, X1, Y1] = [138, 1330, 1080];

/** The letter, centred on the origin and `width` wide, standing in the XY plane, `depth` thick toward +z; soft: every corner well rounded, the edge a low pillow. */
export function logoMGeometry(width: number, depth: number): THREE.ExtrudeGeometry {
  const k = width / (X1 - X0);
  const cx = (X0 + X1) / 2;
  const cy = Y1 / 2;
  const pts = GLYPH.map(([x, y]) => new THREE.Vector2((x - cx) * k, (y - cy) * k));
  const round = width * 0.11; // how far from each corner the rounding starts
  const shape = new THREE.Shape();
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const prev = pts[(i + n - 1) % n];
    const cur = pts[i];
    const next = pts[(i + 1) % n];
    const toPrev = prev.clone().sub(cur);
    const toNext = next.clone().sub(cur);
    const r = Math.min(round, toPrev.length() / 2, toNext.length() / 2);
    const a = cur.clone().add(toPrev.normalize().multiplyScalar(r));
    const b = cur.clone().add(toNext.normalize().multiplyScalar(r));
    if (i === 0) shape.moveTo(a.x, a.y);
    else shape.lineTo(a.x, a.y);
    shape.quadraticCurveTo(cur.x, cur.y, b.x, b.y);
  }
  shape.closePath();
  // most of the thickness is the bevel: a rounded, low edge rather than a cut slab
  const g = new THREE.ExtrudeGeometry(shape, { depth: depth * 0.2, curveSegments: 8, bevelEnabled: true, bevelThickness: depth * 0.4, bevelSize: depth * 0.9, bevelSegments: 6 });
  g.computeVertexNormals();
  return g;
}

/**
 * The letter printed onto `body` (the penguin's skinned Body, as it stands at rest), in `frame`'s
 * space (the chest bone it rides) at `at`: every point of the letter is moved along the frame's
 * −z onto the body's surface, so it follows the belly's curve instead of standing off it as a
 * flat plate. Its back sinks `relief` into the body and its face stands `relief` out of it.
 * The caller puts the mesh at `at` under `frame`; `frame` and `body` need fresh world matrices.
 */
export function logoMOnBody(width: number, relief: number, body: THREE.Mesh, frame: THREE.Object3D, at: THREE.Vector3): THREE.BufferGeometry {
  const flat = logoMGeometry(width, relief * 2);
  flat.computeBoundingBox();
  const bb = flat.boundingBox!;

  // the body's surface in front of the letter, in the frame's space (skinned, so as he stands)
  const toFrame = new THREE.Matrix4().copy(frame.matrixWorld).invert().multiply(body.matrixWorld);
  const src = body.geometry.attributes.position;
  const v = new THREE.Vector3();
  const pts = new Float32Array(src.count * 3);
  for (let i = 0; i < src.count; i++) {
    body.getVertexPosition(i, v).applyMatrix4(toFrame);
    pts.set([v.x, v.y, v.z], i * 3);
  }
  const m = width * 0.25;
  const [x0, x1, y0, y1] = [at.x + bb.min.x - m, at.x + bb.max.x + m, at.y + bb.min.y - m, at.y + bb.max.y + m];
  const near = (i: number) => pts[i * 3] > x0 && pts[i * 3] < x1 && pts[i * 3 + 1] > y0 && pts[i * 3 + 1] < y1 && pts[i * 3 + 2] > at.z - width;
  const index = body.geometry.index;
  const tris = index ? (index.array as ArrayLike<number>).length / 3 : src.count / 3;
  const patch: number[] = [];
  for (let t = 0; t < tris; t++) {
    const ids = index ? [index.getX(t * 3), index.getX(t * 3 + 1), index.getX(t * 3 + 2)] : [t * 3, t * 3 + 1, t * 3 + 2];
    if (!ids.some(near)) continue;
    for (const i of ids) patch.push(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]);
  }
  const surface = new THREE.BufferGeometry();
  surface.setAttribute('position', new THREE.Float32BufferAttribute(patch, 3));
  const target = new THREE.Mesh(surface, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  target.updateMatrixWorld(true);

  // each point of the letter: down onto the surface, plus its own height in the relief
  const ray = new THREE.Raycaster();
  const down = new THREE.Vector3(0, 0, -1);
  const depthAt = new Map<string, number>();
  const pos = flat.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const key = `${x.toFixed(5)},${y.toFixed(5)}`;
    let z = depthAt.get(key);
    if (z === undefined) {
      ray.set(new THREE.Vector3(at.x + x, at.y + y, at.z + 1), down);
      const hit = ray.intersectObject(target, false)[0];
      z = hit ? hit.point.z - at.z : 0;
      depthAt.set(key, z);
    }
    pos.setZ(i, z + (pos.getZ(i) - bb.min.z) - relief);
  }
  surface.dispose();
  (target.material as THREE.Material).dispose();

  // smooth shading over the bent letter (the extrusion's own normals point the flat way)
  flat.deleteAttribute('normal');
  flat.deleteAttribute('uv');
  const g = mergeVertices(flat, 1e-5);
  g.computeVertexNormals();
  flat.dispose();
  return g;
}

/** The logo's ink. */
export const LOGO_M_COLOR = '#14213d';
