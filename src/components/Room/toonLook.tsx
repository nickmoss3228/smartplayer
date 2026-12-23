import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

/**
 * The cartoon look for the whole room, so the world is drawn the way the penguin is
 * (Mascot/clayMaterials.ts, the "toon" set): flat cel shading in a few hard steps, colours
 * painted rather than photographed, and a dark ink line round things.
 *
 * Done in one place, over the finished scene, rather than in each piece's own material:
 *   - ToonMaterials walks the scene now and then and swaps every lit, physically based
 *     material (walls, floor, furniture, the ArchiCAD model's own) for a MeshToonMaterial
 *     with the penguin's ramp, keeping its colour and maps. Photo textures are pulled toward
 *     their own blurred colour, so the planks and stones read as painted. Anything under an
 *     object with userData.keepLook (the penguin, who has his own toon set), and every unlit
 *     material (flames, glows, snow, the panorama), is left alone.
 *   - InkPass draws the scene into a texture and puts it on screen with an outline where the
 *     depth breaks: round every object, and along the creases where walls meet.
 * Both are mounted by RoomScene only when LOOK is "toon" (roomQuality.ts).
 */

// ── cel materials ────────────────────────────────────────────────────────────

let ramp: THREE.DataTexture | null = null;
/** The penguin's ramp: shadow, mid, lit (clayMaterials toonGradient). */
function toonRamp() {
  if (ramp) return ramp;
  const t = new THREE.DataTexture(new Uint8Array([140, 205, 255]), 3, 1, THREE.RedFormat);
  t.minFilter = THREE.NearestFilter;
  t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  ramp = t;
  return t;
}

/** How much of a texture's fine detail stays (the rest is its blurred colour): 1 photo, 0 flat paint. */
const DETAIL = 0.45;
/**
 * How far a coloured light may tint the room: 1 as physics has it, 0 only brighter or darker. The
 * fire's and the lamps' orange on brown wood leaves almost no green or blue: the walls and the
 * floor went blood red. (The penguin has the same, stronger: clayMaterials TOON_TINT.)
 */
const TINT = 0.55;
/** Light a surface gives itself, so its shadow side keeps its colour (the penguin's TOON_SELF is 0.24). */
const SELF = 0.2;

type Lit = THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial | THREE.MeshLambertMaterial | THREE.MeshPhongMaterial;

function isLit(m: THREE.Material): m is Lit {
  return (
    (m as THREE.MeshStandardMaterial).isMeshStandardMaterial === true ||
    (m as THREE.MeshLambertMaterial).isMeshLambertMaterial === true ||
    (m as THREE.MeshPhongMaterial).isMeshPhongMaterial === true
  );
}

const made = new WeakMap<THREE.Material, THREE.Material>();

/** A material whose things get no ink line (small things crowded together, where lines turn to scribble). */
export function noInk<M extends THREE.Material>(m: M): M {
  m.userData.noInk = true;
  return m;
}

function toToon(src: Lit): THREE.MeshToonMaterial {
  const plain = Boolean(src.userData.noInk) && !src.transparent;
  const m = new THREE.MeshToonMaterial({
    name: src.name,
    color: src.color,
    map: src.map,
    alphaMap: src.alphaMap,
    emissive: src.emissive,
    emissiveMap: src.emissiveMap,
    emissiveIntensity: src.emissiveIntensity,
    gradientMap: toonRamp(),
    transparent: src.transparent,
    opacity: src.opacity,
    alphaTest: src.alphaTest,
    side: src.side,
    vertexColors: src.vertexColors,
    depthWrite: src.depthWrite,
    depthTest: src.depthTest,
    toneMapped: src.toneMapped,
    fog: src.fog,
  });
  // (its alpha is written as it is, 0: InkPass reads that)
  if (plain) m.blending = THREE.NoBlending;
  m.polygonOffset = src.polygonOffset;
  m.polygonOffsetFactor = src.polygonOffsetFactor;
  m.polygonOffsetUnits = src.polygonOffsetUnits;
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
  vec4 toonTexel = texture2D( map, vMapUv );
  vec4 toonFlat = texture2D( map, vMapUv, 5.0 );
  toonTexel.rgb = mix( toonFlat.rgb, toonTexel.rgb, ${DETAIL.toFixed(2)} );
  diffuseColor *= toonTexel;
#endif`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
  totalEmissiveRadiance += diffuseColor.rgb * ${SELF.toFixed(2)};`,
      )
      .replace(
        '#include <opaque_fragment>',
        `{
  vec3 lit = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
  float bright = dot( lit / max( diffuseColor.rgb, vec3( 1e-3 ) ), vec3( 0.299, 0.587, 0.114 ) );
  outgoingLight += ( diffuseColor.rgb * bright - lit ) * ${(1 - TINT).toFixed(2)};
}
#include <opaque_fragment>`,
      );
    if (plain) shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  gl_FragColor.a = 0.0;');
  };
  m.customProgramCacheKey = () => (plain ? 'room-toon-plain' : 'room-toon');
  return m;
}

function toonOf(src: THREE.Material): THREE.Material {
  if (!isLit(src)) return src;
  const hit = made.get(src);
  if (hit) return hit;
  const m = toToon(src);
  made.set(src, m);
  // the original's colour may still change after this (a tint, a glow): follow it
  m.userData.source = src;
  return m;
}

function convert(root: THREE.Object3D) {
  const walk = (o: THREE.Object3D) => {
    if (o.userData.keepLook) return;
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && !(o as THREE.Points).isPoints && !(o as THREE.Sprite).isSprite) {
      const mat = mesh.material;
      if (Array.isArray(mat)) mesh.material = mat.map(toonOf);
      else if (mat) mesh.material = toonOf(mat);
    }
    for (const c of o.children) walk(c);
  };
  walk(root);
}

/** Keeps the converted materials in step with their originals' colours and fades (they are animated in places). */
function follow(root: THREE.Object3D) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      const src = m?.userData?.source as Lit | undefined;
      if (!src) continue;
      const t = m as THREE.MeshToonMaterial;
      t.color.copy(src.color);
      t.emissive.copy(src.emissive);
      t.emissiveIntensity = src.emissiveIntensity;
      t.opacity = src.opacity;
      t.visible = src.visible;
      if (t.map !== src.map) {
        t.map = src.map;
        t.needsUpdate = true;
      }
    }
  });
}

/** Swaps the room's lit materials for cel ones, and keeps them in step. */
export function ToonMaterials() {
  const scene = useThree((s) => s.scene);
  const tick = useMemo(() => ({ n: 0 }), []);
  useFrame(() => {
    // new pieces mount over time (a room change, a present, the furniture GLBs as they load):
    // a sweep a few times a second catches them; following colours is cheap enough each frame
    if (tick.n++ % 15 === 0) convert(scene);
    follow(scene);
  });
  return null;
}

// ── ink outlines ─────────────────────────────────────────────────────────────

const INK = new THREE.Color('#141414'); // the penguin's outline colour

const vertex = /* glsl */ `
void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

/**
 * The outline. Over a flat surface 1/depth changes evenly across the screen, so its second
 * difference is zero; where it is not, a surface ends (an object's edge) or turns (a corner).
 * Measured relative to the depth itself, so a line is as likely near as far.
 *
 * Depths are fetched by whole pixel (texelFetch) and mixed by hand for a part of a pixel. Sampled
 * by position instead, a step of exactly half a pixel (at 1x sharpness) or a buffer one pixel off
 * the screen's (at 1.25x, an iPhone's) left it to the graphics chip which pixel it got: on steep
 * surfaces, like the inside of the fireplace, that drew stray ink dots that never moved.
 * What is drawn with no alpha (noInk materials: the little things in the fridge) gets no line.
 */
const fragment = /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform float uWidth;
uniform float uNear;
uniform float uFar;
uniform vec3 uInk;
ivec2 here;
ivec2 last;
float invDepth(ivec2 o) {
  float z = texelFetch(tDepth, clamp(here + o, ivec2(0), last), 0).x * 2.0 - 1.0;
  return (uFar + uNear - z * (uFar - uNear)) / (2.0 * uNear * uFar);
}
// uWidth pixels away along dir, between two whole pixels
float beside(ivec2 dir) {
  int i = int(floor(uWidth));
  return mix(invDepth(dir * i), invDepth(dir * (i + 1)), fract(uWidth));
}
void main() {
  here = ivec2(gl_FragCoord.xy);
  last = textureSize(tDepth, 0) - 1;
  vec4 c = texelFetch(tColor, min(here, last), 0);
  float w = invDepth(ivec2(0));
  float l = beside(ivec2(-1, 0));
  float r = beside(ivec2(1, 0));
  float d = beside(ivec2(0, -1));
  float u = beside(ivec2(0, 1));
  float lap = (abs(l + r - 2.0 * w) + abs(u + d - 2.0 * w)) / max(w, 1e-6);
  float edge = smoothstep(0.012, 0.04, lap);
  // nothing drawn there (the background): no line
  edge *= step(texelFetch(tDepth, min(here, last), 0).x, 0.9999);
  edge *= smoothstep(0.6, 0.95, c.a);
  gl_FragColor = vec4(mix(c.rgb, uInk, edge), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const buffer = new THREE.Vector2();
/** Renders the scene into a texture, then onto the screen with ink lines. Takes over r3f's own render. */
export function InkPass() {
  const { gl, scene, camera } = useThree();
  const dpr = useThree((s) => s.viewport.dpr);
  const target = useMemo(() => {
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    rt.depthTexture = new THREE.DepthTexture(1, 1);
    return rt;
  }, []);
  const [quad, quadScene, quadCam, uniforms] = useMemo(() => {
    const u = {
      tColor: { value: target.texture },
      tDepth: { value: target.depthTexture },
      uWidth: { value: 1.5 },
      uNear: { value: 0.1 },
      uFar: { value: 100 },
      uInk: { value: INK },
    };
    const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: vertex, fragmentShader: fragment, depthTest: false, depthWrite: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    mesh.frustumCulled = false;
    const s = new THREE.Scene();
    s.add(mesh);
    return [mesh, s, new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), u] as const;
  }, [target]);

  useEffect(() => {
    // the line is about 3 CSS pixels wide whatever the sharpness, like the penguin's outline
    uniforms.uWidth.value = 1.5 * dpr;
  }, [dpr, uniforms]);

  useEffect(
    () => () => {
      target.dispose();
      quad.geometry.dispose();
      (quad.material as THREE.Material).dispose();
    },
    [target, quad],
  );

  useFrame(() => {
    // exactly as big as what is on screen (the renderer rounds a fraction of a pixel its own way)
    gl.getDrawingBufferSize(buffer);
    if (target.width !== buffer.x || target.height !== buffer.y) target.setSize(Math.max(1, buffer.x), Math.max(1, buffer.y));
    const cam = camera as THREE.PerspectiveCamera;
    uniforms.uNear.value = cam.near;
    uniforms.uFar.value = cam.far;
    gl.setRenderTarget(target);
    gl.render(scene, camera);
    gl.setRenderTarget(null);
    gl.render(quadScene, quadCam);
  }, 1);
  return null;
}
