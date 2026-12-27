import { useMemo } from 'react';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { currentRoomLook } from './roomLooks';

/**
 * The window seat built in under the ArchiCAD house's big window, after the user's reference: a
 * white painted bench as long as the window with drawers along its front (dark pulls), on a dark
 * plinth, a thick seat cushion in a soft sage trellis print, and pillows at both ends leaning on
 * the glass, a plain lavender-grey one and a leafy one each side. He can sit on it.
 *
 * Its own frame: centred, front toward +z, its foot on the floor; penguin heights (1.2 m each).
 */
export const SEAT = {
  w: 2.92, // 3.5 m: the window's width
  d: 0.46, // 0.55 m out from the wall
  h: 0.375, // the bench, 0.45 m
  cushion: 0.075,
};

/** A small repeating print on a canvas: a trellis for the cushion, little leaves for the pillows. */
function printTexture(kind: 'trellis' | 'leaves') {
  const N = 128;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!;
  g.fillStyle = kind === 'trellis' ? '#dfe3d8' : '#e4e6dd';
  g.fillRect(0, 0, N, N);
  g.strokeStyle = '#7f8a76';
  g.fillStyle = '#7f8a76';
  if (kind === 'trellis') {
    g.lineWidth = 3;
    for (let i = -1; i <= 2; i++) {
      g.beginPath();
      g.moveTo(i * 64, 0);
      g.quadraticCurveTo(i * 64 + 32, 64, i * 64, 128);
      g.stroke();
      g.beginPath();
      g.moveTo(i * 64 + 64, 0);
      g.quadraticCurveTo(i * 64 + 32, 64, i * 64 + 64, 128);
      g.stroke();
    }
  } else {
    // sprigs of small leaves, scattered on a grid
    for (let y = 8; y < N; y += 32) {
      for (let x = (y / 32) % 2 ? 24 : 8; x < N; x += 32) {
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2 + y * 0.1;
          g.beginPath();
          g.ellipse(x + Math.cos(a) * 6, y + Math.sin(a) * 6, 4, 2, a, 0, Math.PI * 2);
          g.fill();
        }
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

export default function WindowSeat() {
  const M = useMemo(() => {
    const trellis = printTexture('trellis');
    trellis.repeat.set(14, 2.2);
    const leaves = printTexture('leaves');
    leaves.repeat.set(2, 2);
    return {
      paint: new THREE.MeshStandardMaterial({ color: '#f1eee8', roughness: 0.75 }),
      panel: new THREE.MeshStandardMaterial({ color: '#e9e5dd', roughness: 0.8 }),
      plinth: new THREE.MeshStandardMaterial({ color: '#2b2522', roughness: 0.9 }),
      pull: new THREE.MeshStandardMaterial({ color: '#1b1b1d', roughness: 0.5, metalness: 0.3 }),
      cushion: new THREE.MeshStandardMaterial({ color: '#ffffff', map: trellis, roughness: 1 }),
      plain: new THREE.MeshStandardMaterial({ color: currentRoomLook().paint?.cushion ?? '#c8c6d8', roughness: 0.9 }),
      leafy: new THREE.MeshStandardMaterial({ color: '#ffffff', map: leaves, roughness: 1 }),
    };
  }, []);
  const { w, d, h, cushion } = SEAT;
  const toe = 0.05;
  const drawers = 4;
  const dw = (w - 0.06) / drawers;
  return (
    <group>
      {/* the plinth, set back a little, and the painted body */}
      <mesh position={[0, toe / 2, -0.02]} material={M.plinth} receiveShadow>
        <boxGeometry args={[w - 0.02, toe, d - 0.05]} />
      </mesh>
      <mesh position={[0, toe + (h - toe) / 2, 0]} material={M.paint} castShadow receiveShadow>
        <boxGeometry args={[w, h - toe, d]} />
      </mesh>
      {/* the drawer fronts: a raised panel each, a dark pull in its middle */}
      {Array.from({ length: drawers }, (_, i) => {
        const x = -w / 2 + 0.03 + dw * (i + 0.5);
        const y = toe + (h - toe) * 0.48;
        return (
          <group key={i} position={[x, y, d / 2]}>
            <mesh position={[0, 0, 0.006]} material={M.paint}>
              <boxGeometry args={[dw - 0.035, (h - toe) * 0.72, 0.012]} />
            </mesh>
            <mesh position={[0, 0, 0.014]} material={M.panel}>
              <boxGeometry args={[dw - 0.1, (h - toe) * 0.5, 0.006]} />
            </mesh>
            <mesh position={[0, (h - toe) * 0.06, 0.03]} rotation-z={Math.PI / 2} material={M.pull}>
              <cylinderGeometry args={[0.007, 0.007, 0.11, 8]} />
            </mesh>
          </group>
        );
      })}
      {/* the top's lip */}
      <mesh position={[0, h + 0.008, 0.005]} material={M.paint} receiveShadow>
        <boxGeometry args={[w + 0.02, 0.016, d + 0.02]} />
      </mesh>
      {/* the cushion, plump, its edges rounded */}
      <RoundedBox args={[w - 0.03, cushion, d - 0.02]} radius={0.03} smoothness={3} position={[0, h + 0.016 + cushion / 2, 0]} material={M.cushion} castShadow receiveShadow />
      {/* pillows at each end, leaning back on the glass: a big plain one behind, a leafy one in front */}
      {[-1, 1].map((s) => (
        <group key={s} position={[s * (w / 2 - 0.3), h + 0.016 + cushion, -d / 2 + 0.12]}>
          <RoundedBox args={[0.42, 0.42, 0.13]} radius={0.06} smoothness={4} position={[s * 0.05, 0.2, 0]} rotation={[-0.22, s * -0.25, s * 0.06]} material={M.plain} castShadow />
          <RoundedBox args={[0.34, 0.34, 0.11]} radius={0.05} smoothness={4} position={[-s * 0.16, 0.16, 0.08]} rotation={[-0.3, s * 0.3, -s * 0.08]} material={M.leafy} castShadow />
        </group>
      ))}
    </group>
  );
}
