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
  body: '#2B3A86',
  belly: '#EFE4CC',
  stripe: '#EDB61C',
  nose: '#E3202F',
  feet: '#F2891E',
  eye: '#F7F4EE',
  pupil: '#121216',
  brow: '#161D4A',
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
    // relief: fine grit + soft dents (+ the stripe's rolled coil), as a bump on the normal
    frag = frag.replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
  {
    // each octave fades out before it gets smaller than a pixel, or it turns to sand
    float px = length(fwidth(vClayPos));
    float h = clayNoise(vClayPos * 70.0) * 0.010 * clayLod(px, 70.0)
            + clayNoise(vClayPos * 140.0) * 0.005 * clayLod(px, 140.0)
            + clayNoise(vClayPos * 7.0) * 0.02 * clayLod(px, 7.0);
    ${belly ? `h += (1.0 - smoothstep(0.0, ${STRIPE_W.toFixed(3)}, abs(bellyDist()))) * vBelly.y * 0.012;` : ''}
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
  const blue = clay({ color: PENGUIN_COLORS.body });
  return {
    'Clay.Body': clay({ color: PENGUIN_COLORS.body, belly: true }),
    'Clay.Blue': blue,
    'Clay.Nose': clay({ color: PENGUIN_COLORS.nose, roughness: 0.65, sheen: 0.2, grain: 0.7 }),
    'Clay.Feet': clay({ color: PENGUIN_COLORS.feet, roughness: 0.78 }),
    'Clay.Eye': clay({ color: PENGUIN_COLORS.eye, roughness: 0.45, sheen: 0.15, grain: 0.25 }),
    'Clay.Tongue': clay({ color: PENGUIN_COLORS.tongue, roughness: 0.5, sheen: 0.2, grain: 0.4 }),
    'Clay.Brow': clay({ color: PENGUIN_COLORS.brow, roughness: 0.85, grain: 0.6 }),
    'Clay.Cheek': clay({ color: '#f49ab4', roughness: 0.7, sheen: 0.3, grain: 0.3 }),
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
