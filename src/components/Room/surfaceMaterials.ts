import * as THREE from 'three';
import { QUALITY } from './roomQuality';
import { SCUFF_SET, SURFACES, TEXTURE_SETS, type MapName, type SurfaceId, type SurfaceSpec } from './surfaces.config';
import { currentRoomLook } from './roomLooks';

/**
 * Materials made from the texture sets named in surfaces.config.ts (the one place that says
 * which surface wears which set). `surfaceMaterial('cabinWall', [w, h])` gives a physically
 * based material with colour, normal, roughness and occlusion maps, tiled so one repeat
 * covers `tile` room units: pass the surface's size in room units when its UVs run 0 to 1
 * across it (a plane, a box face, a circle), nothing when its UVs are already in room units
 * (a shape built from room coordinates). In the "light" quality it is a plain Lambert with
 * just the colour map. Images load in the background; the tint shows until they arrive.
 */

const BASE = `${import.meta.env.BASE_URL}textures`;
const loader = new THREE.TextureLoader();
const base = new Map<string, THREE.Texture>();

const MAP_FILES: Record<MapName, string> = { color: 'color.jpg', normal: 'normal.jpg', roughness: 'roughness.jpg', ao: 'ao.jpg', metalness: 'metalness.jpg' };

/** One image of a set, loaded once and shared; null if the set has no such file. */
function baseTexture(set: string, name: MapName): THREE.Texture | null {
  const key = `${set}/${name}`;
  const hit = base.get(key);
  if (hit) return hit;
  const t = loader.load(`${BASE}/${set}/${MAP_FILES[name]}`);
  // sRGB only for the colour; the rest are data
  t.colorSpace = name === 'color' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  base.set(key, t);
  return t;
}

/** A copy of a shared image, repeated `rx` x `ry` times (copies share the image). */
function repeated(t: THREE.Texture, rx: number, ry: number) {
  // the repeat is a uniform: no upload needed (and the shared image may not have arrived yet)
  const c = t.clone();
  c.repeat.set(rx, ry);
  return c;
}

const tileOf = (s: SurfaceSpec): [number, number] => (typeof s.tile === 'number' ? [s.tile, s.tile] : [s.tile[0], s.tile[1]]);

/**
 * Puts a set's map on the material if the set lists it (TEXTURE_SETS), at once: the material
 * compiles a single time with its final maps, and the images fill in as they load.
 */
function mapIfPresent(_material: THREE.Material, set: string, name: MapName, apply: (t: THREE.Texture) => void, rx: number, ry: number) {
  if (!TEXTURE_SETS[set]?.includes(name)) return;
  apply(repeated(baseTexture(set, name)!, rx, ry));
}

const made = new Map<string, THREE.Material>();

/** The surface a room look paints. */
const PAINTED: SurfaceId = 'houseLogWall';

/**
 * A set's colour image without its colour: the grain and the joints in light greys, for paint to
 * tint (a dark wood swallows any tint). White until the image has loaded.
 */
const grains = new Map<string, { canvas: HTMLCanvasElement; copies: THREE.Texture[] }>();
function grainTexture(set: string, rx: number, ry: number): THREE.Texture {
  let grain = grains.get(set);
  if (!grain) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1024;
    const g = canvas.getContext('2d', { willReadFrequently: true })!;
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 1024, 1024);
    const made = { canvas, copies: [] as THREE.Texture[] };
    grain = made;
    grains.set(set, made);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      g.drawImage(img, 0, 0, 1024, 1024);
      const data = g.getImageData(0, 0, 1024, 1024);
      const px = data.data;
      let sum = 0;
      for (let k = 0; k < px.length; k += 4) sum += px[k] = 0.3 * px[k] + 0.59 * px[k + 1] + 0.11 * px[k + 2];
      const mean = sum / (px.length / 4) || 1;
      for (let k = 0; k < px.length; k += 4) px[k] = px[k + 1] = px[k + 2] = Math.min(255, 215 * (px[k] / mean) ** 0.7);
      g.putImageData(data, 0, 0);
      for (const t of made.copies) t.needsUpdate = true;
    };
    img.src = `${BASE}/${set}/${MAP_FILES.color}`;
  }
  const t = new THREE.CanvasTexture(grain.canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.repeat.set(rx, ry);
  grain.copies.push(t);
  return t;
}

/**
 * The material for a surface. `size`: the surface's width and height in room units, for UVs
 * that run 0-1 across it. Materials are shared: the same surface at the same size is one
 * material (cheap to ask for in a render). Pass `own` for a copy that is changed after
 * (a tint, a glow), so the shared one is left alone.
 */
export function surfaceMaterial(id: SurfaceId, size?: readonly [number, number], own?: string): THREE.Material {
  const look = id === PAINTED ? currentRoomLook().id : '';
  const key = `${id}|${look}|${size ? `${size[0].toFixed(3)}x${size[1].toFixed(3)}` : 'world'}|${own ?? ''}`;
  const hit = made.get(key);
  if (hit) return hit;
  const m = makeSurface(id, size);
  made.set(key, m);
  return m;
}

function makeSurface(id: SurfaceId, size?: readonly [number, number]): THREE.Material {
  const spec: SurfaceSpec = SURFACES[id];
  const paint = id === PAINTED ? currentRoomLook().paint?.wall : undefined;
  const [tx, ty] = tileOf(spec);
  const rx = (size ? size[0] : 1) / tx;
  const ry = (size ? size[1] : 1) / ty;
  const tint = paint ? new THREE.Color(paint) : new THREE.Color(spec.tint ?? '#ffffff').multiplyScalar(spec.gain ?? 1);
  const colour = (m: THREE.MeshLambertMaterial | THREE.MeshStandardMaterial) =>
    paint ? (m.map = grainTexture(spec.set, rx, ry)) : mapIfPresent(m, spec.set, 'color', (t) => (m.map = t), rx, ry);

  if (QUALITY !== 'high') {
    const m = new THREE.MeshLambertMaterial({ color: tint });
    colour(m);
    return m;
  }
  const m = new THREE.MeshStandardMaterial({ color: tint, roughness: spec.roughness ?? 1, metalness: spec.metalness ?? 0 });
  colour(m);
  mapIfPresent(m, spec.set, 'normal', (t) => {
    m.normalMap = t;
    const n = spec.normalScale ?? 1;
    m.normalScale.set(n, n);
  }, rx, ry);
  mapIfPresent(m, spec.set, 'roughness', (t) => (m.roughnessMap = t), rx, ry);
  mapIfPresent(m, spec.set, 'ao', (t) => {
    m.aoMap = t;
    m.aoMapIntensity = spec.ao ?? 1;
  }, rx, ry);
  if (spec.metalness) mapIfPresent(m, spec.set, 'metalness', (t) => (m.metalnessMap = t), rx, ry);
  if (spec.scuff) scuffRoughness(m, spec.set, spec.scuff, rx, ry);
  return m;
}

/**
 * The set's roughness with the smudge/wear pattern laid over it (screened in at `strength`):
 * one canvas per set, made when both images have loaded.
 */
const scuffed = new Map<string, THREE.Texture>();
const scuffCopies = new Map<string, THREE.Texture[]>();
function scuffRoughness(m: THREE.MeshStandardMaterial, set: string, strength: number, rx: number, ry: number) {
  const key = `${set}@${strength}`;
  let tex = scuffed.get(key);
  if (!tex) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1024;
    const g0 = canvas.getContext('2d')!;
    g0.fillStyle = '#b4b4b4';
    g0.fillRect(0, 0, 1024, 1024);
    tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.NoColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    scuffed.set(key, tex);
    const load = (url: string) => new Promise<HTMLImageElement>((ok, no) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = no;
      i.src = url;
    });
    Promise.all([load(`${BASE}/${set}/roughness.jpg`), load(`${BASE}/${SCUFF_SET}/roughness.jpg`)])
      .then(([r, s]) => {
        const g = canvas.getContext('2d')!;
        g.drawImage(r, 0, 0, 1024, 1024);
        // 'screen' only ever lightens: the smudges make the finish duller, never shinier
        g.globalCompositeOperation = 'screen';
        g.globalAlpha = strength;
        // the smudges twice per repeat (a whole number, so the result still tiles without a seam)
        const k = 2;
        for (let x = 0; x < 1024; x += 1024 / k) for (let y = 0; y < 1024; y += 1024 / k) g.drawImage(s, x, y, 1024 / k, 1024 / k);
        tex!.needsUpdate = true;
        for (const c of scuffCopies.get(key) ?? []) c.needsUpdate = true;
      })
      .catch(() => undefined);
  }
  const c = tex.clone();
  c.repeat.set(rx, ry);
  c.needsUpdate = true;
  scuffCopies.set(key, [...(scuffCopies.get(key) ?? []), c]);
  m.roughnessMap = c;
}
