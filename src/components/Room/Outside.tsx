import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { BACK_Z, CAMERA_Z } from './cabinLayout';
import { PANO_HORIZON, panoramaTexture, type PanoLayer } from './cabinTextures';
import { blendAt, getHour } from './roomTime';

/**
 * What the windows look out on: a painted panorama in the style of the user's reference (the
 * 2D room's night picture): a deep sky with stars, castle-like towers with spires and warm
 * windows, layered snowy firs, soft drifts (cabinTextures.ts panoramaTexture). One for each time
 * of day; they cross-fade as the day clock (roomTime.ts) moves on.
 *
 * For depth it is three layers at three distances: the sky far off, the town and the far firs in
 * the middle, the near firs and the drifts close behind the window. Each is grown with its
 * distance about the eye, so from the room's middle the picture lines up as painted; as the camera
 * slides sideways the near layer slides past the far ones (parallax) and the outside reads deep.
 * The falling snow is the room's own (Snow.tsx), in front of it all. Six flat, unlit planes: cheap.
 *
 * Coordinates are the cabin's (the back wall at BACK_Z); `backZ` moves it for another room's window.
 */

/** How far behind the back wall each layer stands. */
const DEPTHS: Record<PanoLayer, number> = { sky: 30, far: 14, near: 5 };
/** The middle layer's size (penguin heights) and where the picture's middle is across. */
const HEIGHT_AT_FAR = 9;
const MID_X = 4;
/** The eye the layers are lined up from: the camera's height and distance in front of the wall. */
const EYE_Y = 1.0;
const EYE_FROM_WALL = CAMERA_Z - BACK_Z;
/** The snow line at about his eye level, as through a real window (at the middle layer). */
const SNOW_LINE_Y = 0.8;
const ORDER: readonly PanoLayer[] = ['sky', 'far', 'near'];

function Layer({ layer }: { layer: PanoLayer }) {
  const a = useRef<THREE.MeshBasicMaterial>(null);
  const b = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(() => {
    if (!a.current || !b.current) return;
    const { a: ta, b: tb, k } = blendAt(getHour());
    a.current.map = panoramaTexture(ta, layer);
    b.current.map = panoramaTexture(tb, layer);
    b.current.opacity = k;
    b.current.visible = k > 0.002 && ta !== tb;
  });
  // grown with its distance from the eye, about the eye's height, so all three line up from there
  const k = (EYE_FROM_WALL + DEPTHS[layer]) / (EYE_FROM_WALL + DEPTHS.far);
  const h = HEIGHT_AT_FAR * k;
  const yAtFar = SNOW_LINE_Y + HEIGHT_AT_FAR * (PANO_HORIZON - 0.5);
  const y = EYE_Y + (yAtFar - EYE_Y) * k;
  const z = BACK_Z - DEPTHS[layer];
  const i = ORDER.indexOf(layer);
  const sky = layer === 'sky';
  return (
    <>
      <mesh position={[MID_X, y, z]} renderOrder={-10 + i * 2}>
        <planeGeometry args={[h * 4, h]} />
        <meshBasicMaterial ref={a} toneMapped={false} depthWrite={false} transparent={!sky} />
      </mesh>
      <mesh position={[MID_X, y, z + 0.01]} renderOrder={-9 + i * 2}>
        <planeGeometry args={[h * 4, h]} />
        <meshBasicMaterial ref={b} toneMapped={false} transparent opacity={0} depthWrite={false} />
      </mesh>
    </>
  );
}

export default function Outside({ backZ = BACK_Z }: { backZ?: number; still?: boolean }) {
  return (
    <group position={[0, 0, backZ - BACK_Z]}>
      {ORDER.map((l) => (
        <Layer key={l} layer={l} />
      ))}
    </group>
  );
}
