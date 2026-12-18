import { useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { CEILING } from './cabinLayout';
import { COUNTER, K_BACK_Z, K_BEAMS, K_DOOR, K_LEFT_X, K_POSTS, K_RIGHT_X, K_WINDOW, TABLE_AT } from './kitchenLayout';
import { cabinTextures } from './cabinTextures';
import { lightNow, useDayLight } from './useDayLight';
import Outside from './Outside';
import FairyLights, { hangString, WARM_MULTI } from './FairyLights';
import RoomDoor from './RoomDoor';
import Snow from './Snow';
import { Q } from './roomQuality';
import { surfaceMaterial } from './surfaceMaterials';

/**
 * The kitchen in 3D (kitchenLayout.ts has its measurements), in the cabin
 * room's style: plank walls, floor and beamed ceiling, the same night outside.
 * The window over the sink with a pot of herbs on its sill, the counter with
 * its cupboards, a copper kettle, a shelf of jars, a clock, the door back to
 * the cabin room, string lights, and a lamp hanging low over the table (its
 * light casts his shadow). The fridge, table and chairs are furniture.
 *
 * Taps: the floor and walls report the point hit (`onFloor`), the window
 * itself (`onSpot`), the door (`onDoor`).
 */

export interface KitchenProps {
  onFloor: (p: THREE.Vector3) => void;
  onSpot: (id: 'window') => void;
  onDoor: () => void;
  still?: boolean;
  snowing?: boolean;
}

const WOOD_DARK = '#3a2213';

function useMaterials() {
  return useMemo(() => {
    return {
      wood: surfaceMaterial('cabinWood', [0.4, 2]),
      woodDark: new THREE.MeshStandardMaterial({ color: WOOD_DARK, roughness: 0.8 }),
      cupboard: surfaceMaterial('cabinWood', [1.5, 0.6]),
      top: surfaceMaterial('kitchenWood', [2.5, 0.5]),
      steel: new THREE.MeshStandardMaterial({ color: '#b9c0c6', roughness: 0.3, metalness: 0.7 }),
      basin: new THREE.MeshStandardMaterial({ color: '#59616a', roughness: 0.4, metalness: 0.6 }),
      brass: new THREE.MeshStandardMaterial({ color: '#b08a4a', roughness: 0.35, metalness: 0.7 }),
      copper: new THREE.MeshStandardMaterial({ color: '#c46a3c', roughness: 0.3, metalness: 0.75 }),
      glass: new THREE.MeshBasicMaterial({ color: '#9db8ff', transparent: true, opacity: 0.07, depthWrite: false }),
      cream: new THREE.MeshStandardMaterial({ color: '#f3e6cc', roughness: 0.6 }),
      pot: new THREE.MeshStandardMaterial({ color: '#b5603a', roughness: 0.85 }),
      leaf: new THREE.MeshStandardMaterial({ color: '#4c8a3f', roughness: 0.9 }),
      shade: new THREE.MeshStandardMaterial({ color: '#2f5a3a', roughness: 0.5, metalness: 0.3, side: THREE.DoubleSide }),
      bulb: new THREE.MeshStandardMaterial({ color: '#fff1d0', emissive: '#ffd48a', emissiveIntensity: 2.2 }),
      cord: new THREE.MeshStandardMaterial({ color: '#1b1512', roughness: 0.8 }),
    };
  }, []);
}

/** The back wall's hole for the window (the glass grown by `grow`). */
function windowRect(grow: number) {
  const { x, w, sill, top } = K_WINDOW;
  const s = new THREE.Path();
  s.moveTo(x - w / 2 - grow, sill - grow);
  s.lineTo(x + w / 2 + grow, sill - grow);
  s.lineTo(x + w / 2 + grow, top + grow);
  s.lineTo(x - w / 2 - grow, top + grow);
  s.closePath();
  return s;
}

function Walls({ onFloor }: Pick<KitchenProps, 'onFloor'>) {
  const M = useMaterials();
  const tap = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    onFloor(e.point);
  };
  const width = K_RIGHT_X - K_LEFT_X;
  const sideLen = 6;
  const backGeo = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(K_LEFT_X, 0);
    s.lineTo(K_RIGHT_X, 0);
    s.lineTo(K_RIGHT_X, CEILING);
    s.lineTo(K_LEFT_X, CEILING);
    s.closePath();
    s.holes.push(windowRect(K_WINDOW.frame));
    return new THREE.ShapeGeometry(s);
  }, []);
  const mats = useMemo(() => {
    return {
      floor: surfaceMaterial('kitchenFloor', [16, 12]),
      back: surfaceMaterial('kitchenWall'),
      side: surfaceMaterial('kitchenWall', [sideLen, CEILING]),
      ceil: surfaceMaterial('cabinWood', [14, 10]),
    };
  }, []);
  const front = 1;
  const beamLen = front - K_BACK_Z;
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[0.6, 0, -2.5]} receiveShadow onClick={tap} material={mats.floor}>
        <planeGeometry args={[16, 12]} />
      </mesh>
      <mesh position={[0, 0, K_BACK_Z]} geometry={backGeo} material={mats.back} receiveShadow onClick={tap} />
      <mesh position={[K_LEFT_X, CEILING / 2, K_BACK_Z + sideLen / 2]} rotation-y={Math.PI / 2} receiveShadow onClick={tap} material={mats.side}>
        <planeGeometry args={[sideLen, CEILING]} />
      </mesh>
      <mesh position={[K_RIGHT_X, CEILING / 2, K_BACK_Z + sideLen / 2]} rotation-y={-Math.PI / 2} receiveShadow onClick={tap} material={mats.side}>
        <planeGeometry args={[sideLen, CEILING]} />
      </mesh>
      <mesh position={[0.6, CEILING, -2]} rotation-x={Math.PI / 2} onClick={tap} material={mats.ceil}>
        <planeGeometry args={[14, 10]} />
      </mesh>
      {K_BEAMS.map((x) => (
        <mesh key={x} position={[x, CEILING - 0.08, K_BACK_Z + beamLen / 2]} material={M.wood}>
          <boxGeometry args={[0.15, 0.16, beamLen]} />
        </mesh>
      ))}
      <mesh position={[(K_LEFT_X + K_RIGHT_X) / 2, CEILING - 0.06, K_BACK_Z + 0.05]} material={M.wood}>
        <boxGeometry args={[width, 0.12, 0.1]} />
      </mesh>
      {K_POSTS.map((x) => (
        <mesh key={x} position={[x, CEILING / 2, K_BACK_Z + 0.045]} material={M.wood} receiveShadow>
          <boxGeometry args={[0.11, CEILING, 0.09]} />
        </mesh>
      ))}
      <mesh position={[(K_LEFT_X + K_RIGHT_X) / 2, 0.04, K_BACK_Z + 0.015]} material={M.woodDark}>
        <boxGeometry args={[width, 0.08, 0.03]} />
      </mesh>
      <mesh position={[K_LEFT_X + 0.015, 0.04, K_BACK_Z + sideLen / 2]} material={M.woodDark}>
        <boxGeometry args={[0.03, 0.08, sideLen]} />
      </mesh>
    </group>
  );
}

function Window({ onSpot, still, snowing = false }: { onSpot: KitchenProps['onSpot']; still?: boolean; snowing?: boolean }) {
  const M = useMaterials();
  const T = cabinTextures();
  const { x, w, sill, top, frame } = K_WINDOW;
  const h = top - sill;
  const glassZ = K_BACK_Z - 0.1;
  const tap = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    onSpot('window');
  };
  const moonGlow = useMemo(
    () => new THREE.MeshBasicMaterial({ map: T.glow, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false }),
    [T],
  );
  useDayLight((L) => {
    moonGlow.color.copy(L.pool);
    moonGlow.opacity = L.poolI * 0.85;
  });
  return (
    <group onClick={tap}>
      <Outside backZ={K_BACK_Z} still={still} />
      <Snow still={still} heavy={snowing} win={{ x, w, sill, wallZ: K_BACK_Z }} />
      {/* the frame, set into the thickness of the wall */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[x + s * (w / 2 + frame / 2), sill + h / 2, K_BACK_Z - 0.07]} material={M.wood}>
          <boxGeometry args={[frame, h + frame * 2, 0.3]} />
        </mesh>
      ))}
      {[sill - frame / 2, top + frame / 2].map((y) => (
        <mesh key={y} position={[x, y, K_BACK_Z - 0.07]} material={M.wood}>
          <boxGeometry args={[w + frame * 2, frame, 0.3]} />
        </mesh>
      ))}
      {/* glazing bars: a cross */}
      <mesh position={[x, sill + h / 2, glassZ]} material={M.woodDark}>
        <boxGeometry args={[0.035, h, 0.04]} />
      </mesh>
      <mesh position={[x, sill + h * 0.55, glassZ]} material={M.woodDark}>
        <boxGeometry args={[w, 0.035, 0.04]} />
      </mesh>
      <mesh position={[x, sill + h / 2, glassZ + 0.01]} material={M.glass}>
        <planeGeometry args={[w, h]} />
      </mesh>
      {/* the inside sill, and a pot of herbs on it */}
      <mesh position={[x, sill - frame / 2 + 0.01, K_BACK_Z + 0.08]} material={M.wood} receiveShadow>
        <boxGeometry args={[w + frame * 2 + 0.1, 0.04, 0.18]} />
      </mesh>
      <group position={[x + w / 2 - 0.16, sill + 0.03, K_BACK_Z + 0.08]}>
        <mesh position={[0, 0.05, 0]} material={M.pot} castShadow={Q.propShadows}>
          <cylinderGeometry args={[0.055, 0.04, 0.1, 12]} />
        </mesh>
        {[
          [0, 0.15, 0, 0.05],
          [0.035, 0.12, 0.02, 0.04],
          [-0.03, 0.13, -0.01, 0.042],
          [0.01, 0.19, 0.01, 0.035],
        ].map(([lx, ly, lz, r], i) => (
          <mesh key={i} position={[lx, ly, lz]} material={M.leaf} castShadow={Q.propShadows}>
            <sphereGeometry args={[r, 8, 6]} />
          </mesh>
        ))}
      </group>
      <mesh rotation-x={-Math.PI / 2} position={[x, 0.004, K_BACK_Z + 1.3]} scale={[1.6, 1.2, 1]} material={moonGlow}>
        <planeGeometry args={[1, 1]} />
      </mesh>
    </group>
  );
}

/** The counter under the window: cupboards, a wooden top, the sink and its tap, a copper kettle. */
function Counter() {
  const M = useMaterials();
  const { x0, x1, d, h } = COUNTER;
  const w = x1 - x0;
  const mid = (x0 + x1) / 2;
  const z = K_BACK_Z + d / 2;
  const doors = 4;
  const dw = w / doors;
  const sinkX = K_WINDOW.x;
  return (
    <group>
      <mesh position={[mid, (h - 0.04) / 2, z - 0.01]} material={M.cupboard} castShadow={Q.propShadows} receiveShadow>
        <boxGeometry args={[w, h - 0.04, d - 0.02]} />
      </mesh>
      {/* the doors' edges and knobs, and the kick board */}
      {Array.from({ length: doors - 1 }, (_, i) => (
        <mesh key={i} position={[x0 + dw * (i + 1), (h - 0.04) / 2 + 0.03, K_BACK_Z + d - 0.015]} material={M.woodDark}>
          <boxGeometry args={[0.012, h - 0.16, 0.01]} />
        </mesh>
      ))}
      {Array.from({ length: doors }, (_, i) => (
        <mesh key={i} position={[x0 + dw * (i + 0.5) + (i % 2 ? -1 : 1) * (dw / 2 - 0.07), h * 0.62, K_BACK_Z + d - 0.005]} material={M.brass}>
          <sphereGeometry args={[0.016, 10, 8]} />
        </mesh>
      ))}
      <mesh position={[mid, 0.03, K_BACK_Z + d - 0.04]} material={M.woodDark}>
        <boxGeometry args={[w, 0.06, 0.02]} />
      </mesh>
      {/* the top, a little proud of the cupboards */}
      <mesh position={[mid, h - 0.02, z + 0.02]} material={M.top} castShadow={Q.propShadows} receiveShadow>
        <boxGeometry args={[w + 0.06, 0.04, d + 0.04]} />
      </mesh>
      {/* the sink: a steel rim round a dark basin, a brass tap behind */}
      <mesh position={[sinkX, h + 0.004, z]} material={M.steel}>
        <boxGeometry args={[0.56, 0.01, 0.34]} />
      </mesh>
      <mesh position={[sinkX, h + 0.011, z]} rotation-x={-Math.PI / 2} material={M.basin}>
        <planeGeometry args={[0.46, 0.25]} />
      </mesh>
      <group position={[sinkX, h, K_BACK_Z + 0.06]}>
        <mesh position={[0, 0.09, 0]} material={M.brass}>
          <cylinderGeometry args={[0.014, 0.018, 0.18, 8]} />
        </mesh>
        <mesh position={[0, 0.17, 0.06]} rotation-x={Math.PI / 2} material={M.brass}>
          <cylinderGeometry args={[0.012, 0.012, 0.13, 8]} />
        </mesh>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * 0.07, 0.05, 0]} material={M.brass}>
            <sphereGeometry args={[0.02, 8, 6]} />
          </mesh>
        ))}
      </group>
      {/* the kettle at the left end */}
      <group position={[x0 + 0.32, h, z - 0.02]}>
        <mesh position={[0, 0.09, 0]} scale={[1, 0.8, 1]} material={M.copper} castShadow={Q.propShadows}>
          <sphereGeometry args={[0.11, 16, 12]} />
        </mesh>
        <mesh position={[0, 0.02, 0]} material={M.copper}>
          <cylinderGeometry args={[0.09, 0.08, 0.04, 16]} />
        </mesh>
        <mesh position={[0.12, 0.11, 0]} rotation-z={-0.9} material={M.copper}>
          <cylinderGeometry args={[0.012, 0.025, 0.12, 8]} />
        </mesh>
        <mesh position={[0, 0.19, 0]} material={M.woodDark}>
          <torusGeometry args={[0.07, 0.012, 6, 14, Math.PI]} />
        </mesh>
        <mesh position={[0, 0.18, 0]} material={M.woodDark}>
          <sphereGeometry args={[0.02, 8, 6]} />
        </mesh>
      </group>
    </group>
  );
}

/** A shelf on the back wall left of the window, with jars of flour, sugar and biscuits, and two mugs. */
function Shelf() {
  const M = useMaterials();
  const jars = useMemo(
    () =>
      [
        { x: -1.52, h: 0.2, r: 0.06, fill: '#f2ebdd' },
        { x: -1.36, h: 0.16, r: 0.055, fill: '#fafafa' },
        { x: -1.21, h: 0.13, r: 0.06, fill: '#c98a45' },
      ].map((j) => ({ ...j, mat: new THREE.MeshStandardMaterial({ color: j.fill, roughness: 0.9 }) })),
    [],
  );
  const lid = useMemo(() => new THREE.MeshStandardMaterial({ color: '#b8322a', roughness: 0.5 }), []);
  const y = 1.42;
  const z = K_BACK_Z + 0.1;
  return (
    <group>
      <mesh position={[-1.22, y, z]} material={M.wood} castShadow={Q.propShadows}>
        <boxGeometry args={[0.8, 0.035, 0.18]} />
      </mesh>
      {[-1.52, -0.92].map((x) => (
        <mesh key={x} position={[x, y - 0.07, K_BACK_Z + 0.06]} material={M.woodDark}>
          <boxGeometry args={[0.03, 0.12, 0.1]} />
        </mesh>
      ))}
      {jars.map((j) => (
        <group key={j.x} position={[j.x, y + 0.018, z]}>
          <mesh position={[0, j.h / 2, 0]} material={j.mat} castShadow={Q.propShadows}>
            <cylinderGeometry args={[j.r, j.r, j.h, 14]} />
          </mesh>
          <mesh position={[0, j.h + 0.012, 0]} material={lid}>
            <cylinderGeometry args={[j.r + 0.006, j.r + 0.006, 0.025, 14]} />
          </mesh>
        </group>
      ))}
      <mesh position={[-1.02, y + 0.06, z]} material={M.cream} castShadow={Q.propShadows}>
        <cylinderGeometry args={[0.04, 0.036, 0.09, 12]} />
      </mesh>
    </group>
  );
}

/** A wall clock between the window and the fridge, telling the real time. */
function Clock() {
  const M = useMaterials();
  const hour = useRef<THREE.Mesh>(null);
  const minute = useRef<THREE.Mesh>(null);
  useFrame(() => {
    const d = new Date();
    const m = d.getMinutes() + d.getSeconds() / 60;
    const h = (d.getHours() % 12) + m / 60;
    if (minute.current) minute.current.rotation.z = -(m / 60) * Math.PI * 2;
    if (hour.current) hour.current.rotation.z = -(h / 12) * Math.PI * 2;
  });
  return (
    <group position={[1.3, 1.6, K_BACK_Z + 0.02]}>
      <mesh position={[0, 0, 0.01]} material={M.cream}>
        <circleGeometry args={[0.15, 32]} />
      </mesh>
      <mesh position={[0, 0, 0.015]} material={M.wood}>
        <torusGeometry args={[0.155, 0.018, 8, 32]} />
      </mesh>
      {Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2;
        return (
          <mesh key={i} position={[Math.sin(a) * 0.125, Math.cos(a) * 0.125, 0.014]} material={M.woodDark}>
            <boxGeometry args={[0.008, i % 3 ? 0.012 : 0.022, 0.002]} />
          </mesh>
        );
      })}
      <mesh ref={hour} position={[0, 0, 0.02]} material={M.woodDark}>
        <boxGeometry args={[0.012, 0.075, 0.003]} />
      </mesh>
      <mesh ref={minute} position={[0, 0, 0.024]} material={M.woodDark}>
        <boxGeometry args={[0.008, 0.11, 0.003]} />
      </mesh>
    </group>
  );
}

/** The lamp over the table: a green enamel shade on a cord, its warm pool of light on the cloth. */
function PendantLamp() {
  const M = useMaterials();
  const T = cabinTextures();
  const target = useMemo(() => new THREE.Object3D(), []);
  const halo = useMemo(
    () => new THREE.SpriteMaterial({ map: T.glow, color: '#ffc77a', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.4, toneMapped: false }),
    [T],
  );
  const y = 1.45;
  return (
    <group position={[TABLE_AT.x, 0, TABLE_AT.z]}>
      <mesh position={[0, (CEILING + y) / 2, 0]} material={M.cord}>
        <cylinderGeometry args={[0.006, 0.006, CEILING - y, 6]} />
      </mesh>
      <mesh position={[0, y, 0]} material={M.shade} castShadow>
        <cylinderGeometry args={[0.05, 0.2, 0.15, 24, 1, true]} />
      </mesh>
      <mesh position={[0, y + 0.08, 0]} material={M.shade}>
        <cylinderGeometry args={[0.05, 0.05, 0.03, 16]} />
      </mesh>
      <mesh position={[0, y - 0.04, 0]} material={M.bulb}>
        <sphereGeometry args={[0.045, 14, 10]} />
      </mesh>
      <sprite material={halo} position={[0, y - 0.07, 0]} scale={[0.8, 0.8, 1]} />
      <primitive object={target} position={[0, 0, 0.15]} />
      <spotLight
        target={target}
        position={[0, y - 0.05, 0]}
        color="#ffcf8a"
        intensity={5}
        distance={0}
        decay={1.6}
        angle={1.0}
        penumbra={0.7}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.002}
        shadow-camera-near={0.1}
        shadow-camera-far={5}
      />
      <pointLight position={[0, y + 0.3, 0]} color="#ffbe73" intensity={2.4} distance={0} decay={1.6} />
    </group>
  );
}

/** A round rag rug under the table. */
function Rug() {
  const T = cabinTextures();
  return (
    <mesh rotation-x={-Math.PI / 2} position={[TABLE_AT.x, 0.006, TABLE_AT.z]} scale={[1.2, 0.95, 1]} receiveShadow>
      <circleGeometry args={[0.85, 48]} />
      <meshStandardMaterial map={T.rug} emissiveMap={T.rug} emissive="#ffffff" emissiveIntensity={0.22} color="#d9e2f2" roughness={1} />
    </mesh>
  );
}

/** String lights swagging along the top of the back wall, and round the window. */
function Lights({ still }: { still?: boolean }) {
  const strings = useMemo(() => {
    const y = CEILING - 0.16;
    const z = K_BACK_Z + 0.11;
    const nails = [K_LEFT_X + 0.3, -0.6, 0.6, 1.7, K_RIGHT_X - 0.15].map((x) => new THREE.Vector3(x, y, z));
    const back = hangString(nails, 0.11, 0.13);
    const { x, w, sill, top, frame } = K_WINDOW;
    const g = frame + 0.04;
    const wz = K_BACK_Z + 0.1;
    const corners = [
      new THREE.Vector3(x - w / 2 - g, sill + 0.04, wz),
      new THREE.Vector3(x - w / 2 - g, top + g, wz),
      new THREE.Vector3(x + w / 2 + g, top + g, wz),
      new THREE.Vector3(x + w / 2 + g, sill + 0.04, wz),
    ];
    const ring: THREE.Vector3[] = [];
    for (let i = 0; i < 3; i++) {
      const a = corners[i];
      const b = corners[i + 1];
      const n = Math.max(1, Math.round(a.distanceTo(b) / 0.11));
      for (let k = 0; k < n; k++) ring.push(a.clone().lerp(b, k / n));
    }
    ring.push(corners[3]);
    return { back, ring };
  }, []);
  return (
    <>
      <FairyLights points={strings.back} palette={WARM_MULTI} pattern="twinkle" wire bulb={0.011} halo={0.1} seed={5} still={still} />
      <FairyLights points={strings.ring} palette={WARM_MULTI} pattern="chase" wire bulb={0.011} halo={0.1} seed={17} still={still} />
    </>
  );
}

export default function Kitchen({ onFloor, onSpot, onDoor, still, snowing }: KitchenProps) {
  const L = useMemo(lightNow, []);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const fill = useRef<THREE.DirectionalLight>(null);
  const sun = useRef<THREE.DirectionalLight>(null);
  useDayLight((l) => {
    if (hemi.current) {
      hemi.current.color.copy(l.sky);
      hemi.current.groundColor.copy(l.ground);
      hemi.current.intensity = l.ambient * 1.2;
    }
    if (fill.current) {
      fill.current.color.copy(l.fill);
      fill.current.intensity = l.fillI * 1.4;
    }
    if (sun.current) {
      sun.current.color.copy(l.sun);
      sun.current.intensity = l.sunI * 0.9;
      sun.current.position.set(l.sunAt.x - 1, l.sunAt.y, l.sunAt.z);
    }
  });
  // the kitchen is a little brighter than the living room at every time (its own pendant lamp too)
  return (
    <group>
      <hemisphereLight ref={hemi} args={[L.sky, L.ground, L.ambient * 1.2]} />
      <directionalLight ref={fill} position={[0.5, 2.5, 3]} color={L.fill} intensity={L.fillI * 1.4} />
      <directionalLight ref={sun} position={[L.sunAt.x - 1, L.sunAt.y, L.sunAt.z]} color={L.sun} intensity={L.sunI * 0.9} />
      <Walls onFloor={onFloor} />
      <Window onSpot={onSpot} still={still} snowing={snowing} />
      <Counter />
      <Shelf />
      <Clock />
      <PendantLamp />
      <Rug />
      <Lights still={still} />
      <group position={[K_LEFT_X, 0, K_DOOR.z]} rotation-y={Math.PI / 2}>
        <RoomDoor w={K_DOOR.w} h={K_DOOR.h} onTap={onDoor} />
      </group>
    </group>
  );
}
