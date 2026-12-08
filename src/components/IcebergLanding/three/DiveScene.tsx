import { Suspense, useRef, type RefObject } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Penguin, type PenguinMotion } from '../../Mascot/MascotScene';
import type { MascotAction, MascotExpression } from '../../Mascot/mascotClips';
import { BASE_H, BOX } from '../penguinDive';

/**
 * The landing's penguin, in a small canvas of its own that DivingPenguin
 * carries around the page. An orthographic camera, so the penguin looks the
 * same wherever the box goes; the page turns it in the picture (`roll`) and
 * sets how deep the water is (`depth`, 0 in the air to 1 at the bottom), which
 * cools and dims the light on it.
 */
export interface DiveMotion extends PenguinMotion {
  roll: number;
  depth: number;
}

/** Model units from the feet to the top of the head. */
const MODEL_H = 2.3;

const AIR_SKY = new THREE.Color('#e6eeff');
const AIR_GROUND = new THREE.Color('#9aa6c4');
const SEA_SKY = new THREE.Color('#7fb7de');
const SEA_GROUND = new THREE.Color('#1c4a72');
/** How the water tints him: towards `color`, by `under` just below the surface plus `deep` times the depth (0-1). */
const WATER_TINT = { color: new THREE.Color('#3f86b8'), haze: new THREE.Color('#2a6fa3'), under: 0.32, deep: 0.22 };

function Rig({ motion, ...pose }: { motion: RefObject<DiveMotion>; action: MascotAction; expression: MascotExpression; replay: number; onReady: () => void }) {
  const turn = useRef<THREE.Group>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const key = useRef<THREE.DirectionalLight>(null);
  const glow = useRef<THREE.DirectionalLight>(null);

  // under water his own colours wash towards the water's: the clay's base colours, kept per material, lerp
  // to a sea blue and pick up a faint blue haze. Strong right under the surface, a little more with depth.
  const baseColors = useRef(new Map<THREE.MeshStandardMaterial, THREE.Color>());
  const wetness = useRef(-1);

  useFrame(() => {
    const m = motion.current;
    if (!m) return;
    if (turn.current) turn.current.rotation.z = m.roll;
    const d = m.depth;
    const wet = WATER_TINT.under * THREE.MathUtils.smoothstep(d, 0, 0.06) + WATER_TINT.deep * d;
    if (turn.current && Math.abs(wet - wetness.current) > 0.002) {
      wetness.current = wet;
      turn.current.traverse((o) => {
        const mat = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if (!mat || !(o as THREE.Mesh).isMesh || !mat.color) return;
        let base = baseColors.current.get(mat);
        if (!base) {
          base = mat.color.clone();
          baseColors.current.set(mat, base);
        }
        mat.color.lerpColors(base, WATER_TINT.color, wet);
        if (mat.emissive) mat.emissive.copy(WATER_TINT.haze).multiplyScalar(wet * 0.35);
      });
    }
    hemi.current?.color.lerpColors(AIR_SKY, SEA_SKY, d);
    hemi.current?.groundColor.lerpColors(AIR_GROUND, SEA_GROUND, d);
    if (key.current) key.current.intensity = 2.1 - d * 0.9;
    if (glow.current) glow.current.intensity = d * 1.2;
  });

  return (
    <>
      <hemisphereLight ref={hemi} args={[AIR_SKY, AIR_GROUND, 1.15]} />
      <directionalLight ref={key} position={[-3, 5, 5]} intensity={2.1} color="#fff6ea" />
      <directionalLight position={[-1, 1.5, 6]} intensity={0.7} />
      <directionalLight position={[3.5, 3, -4]} intensity={1.1} />
      {/* light from the surface, felt only under water */}
      <directionalLight ref={glow} position={[0, 6, 2]} intensity={0} color="#bfe8ff" />
      {/* turned about the middle of the body, in the picture's plane */}
      <group ref={turn}>
        {/* three-quarter view, looking left towards the text, seen a little from above */}
        <group rotation={[0.15, -0.45, 0]}>
          <group position={[0, -MODEL_H / 2, 0]}>
            <Penguin {...pose} still={false} shadow={false} motion={motion} bodyFade={0.4} />
          </group>
        </group>
      </group>
    </>
  );
}

export default function DiveScene({
  motion,
  active,
  ...pose
}: {
  motion: RefObject<DiveMotion>;
  active: boolean;
  action: MascotAction;
  expression: MascotExpression;
  replay: number;
  onReady: () => void;
}) {
  const size = Math.round(BASE_H * BOX);
  return (
    <Canvas
      flat
      orthographic
      dpr={[1, 2]}
      frameloop={active ? 'always' : 'never'}
      // the page scales the box with a CSS transform: measure the layout size, which a transform leaves alone
      resize={{ offsetSize: true }}
      gl={{ alpha: true, antialias: true, powerPreference: 'low-power' }}
      camera={{ zoom: BASE_H / MODEL_H, position: [0, 0, 10], near: 0.1, far: 50 }}
      style={{ width: size, height: size, background: 'transparent' }}
    >
      <Suspense fallback={null}>
        <Rig motion={motion} {...pose} />
      </Suspense>
    </Canvas>
  );
}
