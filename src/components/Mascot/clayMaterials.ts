import * as THREE from 'three';

/**
 * Plasticine for the web. Blender's node materials do not survive glTF, so the
 * look is rebuilt here on MeshPhysicalMaterial: a soft sheen for the velvety
 * clay, a fine grain and soft thumb dents bumped into the normal, and a slight
 * unevenness in colour. All procedural (no textures, no UVs): it reads the
 * mesh's own rest position, so the grain sticks to the clay while it moves.
 *
 * The body also paints its belly: the GLB carries, per vertex in COLOR_0,
 *   R = 0.5 + d * BELLY_PACK  (d: signed distance to the belly edge, < 0 inside)
 *   G = how strongly the yellow edge line shows
 * which the shader turns into crisp, anti-aliased cream / yellow / blue.
 * Keep BELLY_PACK and STRIPE_W in step with build_penguin.py.
 */
const BELLY_PACK = 4.0;
const STRIPE_W = 0.02;

export const PENGUIN_COLORS = {
  // v2 (Dec 2026): the bright plush penguin, as in assets-src/mascot/build_penguin.py COLORS.
  // The belly has no edge line any more: the stripe takes the belly's colour.
  body: '#3F7FEA',
  belly: '#F1F4FE',
  stripe: '#F1F4FE',
  nose: '#F6A623',
  feet: '#F6A623',
  eye: '#FFFFFF',
  pupil: '#1A2D6E',
  brow: '#1D3577',
  mouth: '#5A1020',
  tongue: '#EC6A82',
} as const;

const NOISE = /* glsl */ `
varying vec3 vClayPos;
uniform float uGrain;
float clayHash(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
/** 1 while noise of this frequency spans several pixels, 0 once a feature is about a pixel. */
float clayLod(float px, float freq) { return 1.0 - smoothstep(0.12, 0.45, px * freq); }
float clayNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(clayHash(i), clayHash(i + vec3(1, 0, 0)), f.x),
        mix(clayHash(i + vec3(0, 1, 0)), clayHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(clayHash(i + vec3(0, 0, 1)), clayHash(i + vec3(1, 0, 1)), f.x),
        mix(clayHash(i + vec3(0, 1, 1)), clayHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
`;

const BELLY_PARS = /* glsl */ `
varying vec2 vBelly;
uniform vec3 uBellyColor;
uniform vec3 uStripeColor;
float bellyDist() { return (vBelly.x - 0.5) / ${BELLY_PACK.toFixed(1)}; }
`;

interface ClayOptions {
  color: string;
  roughness?: number;
  sheen?: number;
  /** Strength of the grain bump; 0 for smooth parts. */
  grain?: number;
  belly?: boolean;
}

function clay({ color, roughness = 0.82, sheen = 0.55, grain = 1, belly = false }: ClayOptions) {
  const mat = new THREE.MeshPhysicalMaterial({
    color,
    roughness,
    sheen,
    sheenRoughness: 0.6,
    sheenColor: new THREE.Color('#ffffff'),
    specularIntensity: 0.35,
  });
  const uniforms = {
    uGrain: { value: grain },
    uBellyColor: { value: new THREE.Color(PENGUIN_COLORS.belly) },
    uStripeColor: { value: new THREE.Color(PENGUIN_COLORS.stripe) },
  };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vClayPos;
${belly ? 'attribute vec3 color;\nvarying vec2 vBelly;' : ''}`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vClayPos = position;
${belly ? 'vBelly = color.rg;' : ''}`,
      );

    let frag = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
${NOISE}
${belly ? BELLY_PARS : ''}`,
    );
    // colour: kneaded unevenness, and on the body the belly and its yellow edge
    frag = frag.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
${belly ? `
  float bd = bellyDist();
  float aa = max(fwidth(bd) * 0.8, 1e-4);
  float inside = 1.0 - smoothstep(-aa, aa, bd);
  float band = (1.0 - smoothstep(${STRIPE_W.toFixed(3)} - aa, ${STRIPE_W.toFixed(3)} + aa, abs(bd))) * vBelly.y;
  diffuseColor.rgb = mix(diffuseColor.rgb, uBellyColor, inside);
  diffuseColor.rgb = mix(diffuseColor.rgb, uStripeColor, band);
` : ''}
  diffuseColor.rgb *= mix(0.94, 1.06, clayNoise(vClayPos * 3.5));`,
    );
    // relief: fine grit + soft dents, as a bump on the normal (v2's belly has no rolled edge)
    frag = frag.replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
  {
    // each octave fades out before it gets smaller than a pixel, or it turns to sand
    float px = length(fwidth(vClayPos));
    float h = clayNoise(vClayPos * 70.0) * 0.010 * clayLod(px, 70.0)
            + clayNoise(vClayPos * 140.0) * 0.005 * clayLod(px, 140.0)
            + clayNoise(vClayPos * 7.0) * 0.02 * clayLod(px, 7.0);
    h *= uGrain;
    vec3 sx = dFdx(-vViewPosition);
    vec3 sy = dFdy(-vViewPosition);
    vec3 r1 = cross(sy, normal);
    vec3 r2 = cross(normal, sx);
    float det = dot(sx, r1) * faceDirection;
    vec2 dh = vec2(dFdx(h), dFdy(h));
    vec3 grad = sign(det) * (dh.x * r1 + dh.y * r2);
    normal = normalize(abs(det) * normal - grad);
  }`,
    );
    shader.fragmentShader = frag;
  };
  // one compiled program per variant, not per instance
  mat.customProgramCacheKey = () => `clay-${belly ? 'belly' : 'plain'}`;
  return mat;
}

/** The same clay for anything else made of it (the penguin's house and its furniture). */
export function makeClay(color: string, grain = 0.6): THREE.MeshPhysicalMaterial {
  return clay({ color, grain, sheen: 0.4 });
}

function gloss(color: string, roughness: number) {
  return new THREE.MeshPhysicalMaterial({ color, roughness, clearcoat: 0.6, clearcoatRoughness: 0.15 });
}

/** Material by the name it has in the GLB (Blender's material names). */
export function makePenguinMaterials(): Record<string, THREE.Material> {
  // v2 is plush, not clay: a softer grain and more sheen on the body and flippers
  const blue = clay({ color: PENGUIN_COLORS.body, sheen: 0.7, grain: 0.15 });
  return {
    'Clay.Body': clay({ color: PENGUIN_COLORS.body, belly: true, sheen: 0.7, grain: 0.15 }),
    'Clay.Blue': blue,
    'Clay.Nose': clay({ color: PENGUIN_COLORS.nose, roughness: 0.65, sheen: 0.2, grain: 0.7 }),
    'Clay.Feet': clay({ color: PENGUIN_COLORS.feet, roughness: 0.78 }),
    'Clay.Eye': clay({ color: PENGUIN_COLORS.eye, roughness: 0.45, sheen: 0.15, grain: 0.25 }),
    'Clay.Tongue': clay({ color: PENGUIN_COLORS.tongue, roughness: 0.5, sheen: 0.2, grain: 0.4 }),
    'Clay.Brow': clay({ color: PENGUIN_COLORS.brow, roughness: 0.85, grain: 0.6 }),
    'Clay.Cheek': clay({ color: '#f49ab4', roughness: 0.7, sheen: 0.3, grain: 0.3 }),
    'Clay.Ear': clay({ color: '#16203f', roughness: 0.85 }),
    'Clay.EarRim': clay({ color: '#141414', roughness: 0.9 }),
    'Clay.EarHole': clay({ color: '#06080e', roughness: 0.9 }),
    'Clay.Nostril': clay({ color: '#6e3a0c', roughness: 0.8 }),
    'Gloss.Pupil': gloss(PENGUIN_COLORS.pupil, 0.15),
    'Gloss.Mouth': gloss(PENGUIN_COLORS.mouth, 0.4),
    // the props (Mascot's `wear`): headphones in white and sky blue, a navy phone with a softly lit screen
    'Clay.Gear': clay({ color: '#f3f6fa', roughness: 0.55, sheen: 0.2, grain: 0.3 }),
    'Clay.GearAccent': clay({ color: '#7fc3ea', roughness: 0.6, sheen: 0.2, grain: 0.3 }),
    'Gloss.Phone': gloss('#1f2a44', 0.25),
    'Glow.Screen': new THREE.MeshStandardMaterial({ color: '#a6e3ff', emissive: '#7fd2ff', emissiveIntensity: 0.6, roughness: 0.3 }),
    // the glass of milk (the logo's glass): see-through pale-blue walls, a dark-blue rim, white milk.
    // depthWrite off so the milk inside still shows through the walls.
    'Glass.Walls': new THREE.MeshPhysicalMaterial({
      color: '#e2f1fa', roughness: 0.18, clearcoat: 0.6, clearcoatRoughness: 0.1,
      transparent: true, opacity: 0.42, depthWrite: false,
    }),
    'Clay.GlassRim': clay({ color: '#1e4f7a', roughness: 0.5, sheen: 0.1, grain: 0.2 }),
    'Clay.Milk': clay({ color: '#ffffff', roughness: 0.45, sheen: 0.1, grain: 0.1 }),
  };
}

// ── The cartoon look: the 2D penguin (Mascot2D/PenguinPuppet) in 3D ──────────────
//
// Flat cel shading in three tones (a shadow, a mid, a light: the puppet's sh / base
// / hi), the puppet's palette, and a near-black outline round each part (an
// inflated back-facing copy, see makeOutline). Same material names as the plush
// set, so the GLB needs no change.

/** The 2D puppet's palette (PenguinPuppet COLORS): a deeper blue that sits in the cabin. */
export const PENGUIN_TOON_COLORS = {
  body: '#2d5aa8',
  belly: '#dde2ec',
  nose: '#df9a2c',
  feet: '#d6922a',
  eye: '#eceff5',
  pupil: '#11204f',
  brow: '#1a2348',
  cheek: '#d48797',
  ear: '#16203f',
  earHole: '#06080e',
  nostril: '#7a3e0c',
  mouth: '#7a1f2c',
  tongue: '#ef7d93',
  outline: '#141414',
} as const;

let toonRamp: THREE.DataTexture | null = null;
/** Three hard steps of light: shadow, mid, lit. */
function toonGradient() {
  if (toonRamp) return toonRamp;
  const t = new THREE.DataTexture(new Uint8Array([140, 205, 255]), 3, 1, THREE.RedFormat);
  t.minFilter = THREE.NearestFilter;
  t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  toonRamp = t;
  return t;
}

/** How much of its own colour a cartoon part keeps whatever the light (the 2D puppet's flat colours). */
const TOON_SELF = 0.24;
/**
 * How far a coloured light may tint him: 1 as physics has it, 0 only brighter or darker. The fire's
 * orange has almost no blue in it, so by the hearth his blue came out slate grey.
 */
const TOON_TINT = 0.35;

/**
 * The 2D puppet's cel tones (PenguinPuppet TONE): each part's shadow side and its reflex,
 * the bright edge facing the light. In 3D they follow one cartoon key light, TOON_KEY:
 * a narrow hard-edged shadow crescent on the side away from it, a thin reflex on the
 * edge toward it. The room's real lights still colour him on top.
 */
export const TOON_TONES = {
  body: { sh: '#1c3d7a', hi: '#5b86cc' },
  belly: { sh: '#aeb7c9', hi: '#f1f3f7' },
  eye: { sh: '#bcc4d6', hi: '#f7f8fb' },
  beak: { sh: '#b96d14', hi: '#f2c46e' },
  foot: { sh: '#a9670f', hi: '#efc06c' },
} as const;
type Tone = { sh: string; hi: string };
/** The cartoon key light, in the world: from up, in front and to the left (the fire's side in his room). Shared by every cartoon part. */
export const TOON_KEY = { value: new THREE.Vector3(-0.55, 0.75, 0.55).normalize() };

/** A tone as a multiplier of its part's colour (so it carries over the belly's paint too). */
function toneMul(base: string, tone: string) {
  const b = new THREE.Color(base);
  const t = new THREE.Color(tone);
  return new THREE.Vector3(t.r / Math.max(b.r, 1e-3), t.g / Math.max(b.g, 1e-3), t.b / Math.max(b.b, 1e-3));
}

function toon(color: string, belly = false, tone?: Tone) {
  const mat = new THREE.MeshToonMaterial({ color, gradientMap: toonGradient() });
  const B = PENGUIN_TOON_COLORS.belly;
  const uniforms = {
    uBellyColor: { value: new THREE.Color(B) },
    uKey: TOON_KEY,
    uSh: { value: tone ? toneMul(color, tone.sh) : new THREE.Vector3(1, 1, 1) },
    uHi: { value: tone ? toneMul(color, tone.hi) : new THREE.Vector3(1, 1, 1) },
    uShB: { value: toneMul(B, TOON_TONES.belly.sh) },
    uHiB: { value: toneMul(B, TOON_TONES.belly.hi) },
  };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    if (belly) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 color;\nvarying vec2 vBelly;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBelly = color.rg;');
    }
    let frag = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>\n${belly ? 'varying vec2 vBelly;\nuniform vec3 uBellyColor;' : ''}\nuniform vec3 uKey;\nuniform vec3 uSh;\nuniform vec3 uHi;\nuniform vec3 uShB;\nuniform vec3 uHiB;`,
    );
    frag = frag.replace(
      '#include <color_fragment>',
      belly
        ? `#include <color_fragment>
  float bd = (vBelly.x - 0.5) / ${BELLY_PACK.toFixed(1)};
  float aa = max(fwidth(bd) * 0.8, 1e-4);
  float bellyK = 1.0 - smoothstep(-aa, aa, bd);
  diffuseColor.rgb = mix(diffuseColor.rgb, uBellyColor, bellyK);`
        : `#include <color_fragment>
  float bellyK = 0.0;`,
    );
    if (tone) {
      // the 2D cel tones: a hard shadow crescent away from the key light, a thin reflex on the edge toward it
      frag = frag.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
  {
    vec3 kd = normalize((viewMatrix * vec4(uKey, 0.0)).xyz);
    float nl = dot(normal, kd);
    float rim = 1.0 - max(dot(normal, normalize(vViewPosition)), 0.0);
    float w = max(fwidth(nl), 1e-3);
    float shade = 1.0 - smoothstep(-0.28 - w, -0.28 + w, nl);
    float wr = max(fwidth(rim), 1e-3);
    float reflex = smoothstep(0.62 - wr, 0.62 + wr, rim) * smoothstep(0.18, 0.3, nl);
    vec3 sh = mix(uSh, uShB, bellyK);
    vec3 hi = mix(uHi, uHiB, bellyK);
    diffuseColor.rgb *= mix(vec3(1.0), sh, shade);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * hi, reflex);
  }`,
      );
    }
    // its own colour, a little, so the fire's orange tints it rather than repaints it
    frag = frag.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
  totalEmissiveRadiance += diffuseColor.rgb * ${TOON_SELF.toFixed(2)};`,
    );
    // the light on him, with most of its colour taken out (its brightness stays)
    frag = frag.replace(
      '#include <opaque_fragment>',
      `{
    vec3 lit = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
    float bright = dot( lit / max( diffuseColor.rgb, vec3( 1e-3 ) ), vec3( 0.299, 0.587, 0.114 ) );
    outgoingLight += ( diffuseColor.rgb * bright - lit ) * ${(1 - TOON_TINT).toFixed(2)};
  }
#include <opaque_fragment>`,
    );
    shader.fragmentShader = frag;
  };
  mat.customProgramCacheKey = () => `${belly ? 'toon-belly' : 'toon'}${tone ? '-cel' : ''}`;
  return mat;
}

/** Toon for anything else he wears (the wardrobe's pieces). */
export function makeToon(color: string): THREE.MeshToonMaterial {
  return toon(color);
}

/** The cartoon set, by the GLB's material names; other props keep their plush materials. */
export function makeToonPenguinMaterials(): Record<string, THREE.Material> {
  const C = PENGUIN_TOON_COLORS;
  return {
    ...makePenguinMaterials(),
    // his headphones, cel shaded too and in a coral that stands out from his blue (their plush
    // pale blue took the fire's orange and turned a muddy brown behind his head)
    'Clay.Gear': toon('#f3f6fa'),
    'Clay.GearAccent': toon('#ee6f5b'),
    'Clay.Body': toon(C.body, true, TOON_TONES.body),
    'Clay.Blue': toon(C.body, false, TOON_TONES.body),
    'Clay.Nose': toon(C.nose, false, TOON_TONES.beak),
    'Clay.Feet': toon(C.feet, false, TOON_TONES.foot),
    'Clay.Eye': toon(C.eye, false, TOON_TONES.eye),
    'Clay.Tongue': toon(C.tongue),
    'Clay.Brow': toon(C.brow),
    'Clay.Cheek': toon(C.cheek),
    // the ears: dark dots pressed flush into the sides of his head; the nostrils: two on the beak
    'Clay.Ear': toon(C.ear),
    'Clay.EarRim': toon(C.outline),
    'Clay.EarHole': toon(C.earHole),
    'Clay.Nostril': toon(C.nostril),
    // the pupils keep a glossy highlight, like the 2D eyes' shine
    'Gloss.Pupil': gloss(C.pupil, 0.15),
    'Gloss.Mouth': toon(C.mouth),
  };
}

/** The parts that get an outline, by material name (not the cheeks, brows, pupils or mouth). */
export const OUTLINED: ReadonlySet<string> = new Set(['Clay.Body', 'Clay.Blue', 'Clay.Nose', 'Clay.Feet', 'Clay.Eye']);

/**
 * The outline: the part drawn again, pushed out along its normals by `thick`
 * (model units, after skinning) and showing only its back faces, in near-black.
 */
export function makeOutlineMaterial(thick: number) {
  const mat = new THREE.MeshBasicMaterial({ color: PENGUIN_TOON_COLORS.outline, side: THREE.BackSide });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uThick = { value: thick };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float uThick;').replace(
      '#include <skinning_vertex>',
      `#include <skinning_vertex>
#ifdef USE_SKINNING
  transformed += normalize(objectNormal) * uThick;
#else
  transformed += normalize(normal) * uThick;
#endif`,
    );
  };
  mat.customProgramCacheKey = () => `outline-${thick}`;
  return mat;
}
