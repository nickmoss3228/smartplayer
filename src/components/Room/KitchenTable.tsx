import * as THREE from 'three';
import { Q } from './roomQuality';

/**
 * The kitchen's round table, under a red gingham cloth, with a jug of milk, two
 * mugs and a plate of biscuits on it; and its wooden chairs with check
 * cushions. Simple shapes in the cabin's woods (furniture.ts sizes them: the
 * table 0.9 across, its top at 0.62; a chair's seat at 0.4).
 */

const TOP_Y = 0.62;
const R = 0.45;

/** Red and white gingham, drawn once. */
function gingham(color: string, n: number) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fbf3e6';
  g.fillRect(0, 0, 128, 128);
  const step = 128 / n;
  g.fillStyle = color;
  g.globalAlpha = 0.55;
  for (let i = 0; i < n; i += 2) {
    g.fillRect(i * step, 0, step, 128);
    g.fillRect(0, i * step, 128, step);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

let mats: ReturnType<typeof make> | null = null;
function make() {
  const cloth = gingham('#c0392b', 8);
  const skirt = cloth.clone();
  skirt.repeat.set(6, 0.5);
  skirt.needsUpdate = true;
  const cushion = gingham('#2f6f9f', 6);
  return {
    wood: new THREE.MeshStandardMaterial({ color: '#7a4a26', roughness: 0.7 }),
    woodDark: new THREE.MeshStandardMaterial({ color: '#4a2a14', roughness: 0.8 }),
    cloth: new THREE.MeshStandardMaterial({ map: cloth, roughness: 0.95 }),
    skirt: new THREE.MeshStandardMaterial({ map: skirt, roughness: 0.95, side: THREE.DoubleSide }),
    cushion: new THREE.MeshStandardMaterial({ map: cushion, roughness: 0.95 }),
    china: new THREE.MeshStandardMaterial({ color: '#f4efe6', roughness: 0.35 }),
    milk: new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#f4f1ea', emissiveIntensity: 0.25, roughness: 0.5 }),
    red: new THREE.MeshStandardMaterial({ color: '#b8322a', roughness: 0.4 }),
    blue: new THREE.MeshStandardMaterial({ color: '#2f6f9f', roughness: 0.4 }),
    biscuit: new THREE.MeshStandardMaterial({ color: '#c98a45', roughness: 0.9 }),
  };
}
const M = () => (mats ??= make());

/** A mug: a cylinder and a ring of a handle. */
function Mug({ x, z, rot, mat }: { x: number; z: number; rot: number; mat: THREE.Material }) {
  return (
    <group position={[x, TOP_Y + 0.045, z]} rotation-y={rot}>
      <mesh material={mat} castShadow={Q.propShadows}>
        <cylinderGeometry args={[0.04, 0.036, 0.09, 14]} />
      </mesh>
      <mesh position={[0.045, 0, 0]} material={mat}>
        <torusGeometry args={[0.022, 0.007, 6, 12]} />
      </mesh>
    </group>
  );
}

export function KitchenTable() {
  const m = M();
  return (
    <group>
      {/* the top on a turned pedestal and a cross foot */}
      <mesh position={[0, TOP_Y - 0.02, 0]} material={m.wood} castShadow receiveShadow>
        <cylinderGeometry args={[R, R, 0.04, 32]} />
      </mesh>
      <mesh position={[0, TOP_Y / 2, 0]} material={m.wood} castShadow={Q.propShadows}>
        <cylinderGeometry args={[0.05, 0.07, TOP_Y - 0.04, 12]} />
      </mesh>
      {[0, Math.PI / 2].map((a) => (
        <mesh key={a} position={[0, 0.03, 0]} rotation-y={a} material={m.woodDark} castShadow={Q.propShadows}>
          <boxGeometry args={[0.6, 0.05, 0.07]} />
        </mesh>
      ))}
      {/* the cloth, hanging a little over the edge */}
      <mesh position={[0, TOP_Y + 0.002, 0]} rotation-x={-Math.PI / 2} material={m.cloth} receiveShadow>
        <circleGeometry args={[R + 0.03, 40]} />
      </mesh>
      <mesh position={[0, TOP_Y - 0.06, 0]} material={m.skirt} castShadow>
        <cylinderGeometry args={[R + 0.03, R + 0.06, 0.13, 40, 1, true]} />
      </mesh>
      {/* a jug of milk, two mugs, a plate of biscuits */}
      <group position={[-0.1, TOP_Y, -0.12]}>
        <mesh position={[0, 0.08, 0]} material={m.china} castShadow={Q.propShadows}>
          <cylinderGeometry args={[0.05, 0.065, 0.16, 16]} />
        </mesh>
        <mesh position={[0, 0.162, 0]} rotation-x={-Math.PI / 2} material={m.milk}>
          <circleGeometry args={[0.048, 16]} />
        </mesh>
        <mesh position={[-0.065, 0.09, 0]} material={m.china}>
          <torusGeometry args={[0.035, 0.009, 6, 12, Math.PI]} />
        </mesh>
      </group>
      <Mug x={0.18} z={0.05} rot={0.6} mat={m.red} />
      <Mug x={-0.2} z={0.16} rot={2.4} mat={m.blue} />
      <group position={[0.1, TOP_Y + 0.008, 0.2]}>
        <mesh material={m.china} receiveShadow>
          <cylinderGeometry args={[0.1, 0.08, 0.014, 20]} />
        </mesh>
        {[
          [0, 0.02, 0],
          [0.04, 0.03, 0.03],
          [-0.035, 0.026, 0.02],
          [0.01, 0.036, -0.03],
        ].map(([x, y, z], i) => (
          <mesh key={i} position={[x, y, z]} rotation={[0.2 * i, 0, 0.15 * i]} material={m.biscuit}>
            <cylinderGeometry args={[0.035, 0.035, 0.012, 14]} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/** A wooden chair: four legs, a seat with a cushion, a back of three spindles under a curved rail. */
export function Chair() {
  const m = M();
  const seatY = 0.36;
  const half = 0.18;
  return (
    <group>
      {[
        [-half, -half],
        [half, -half],
        [-half, half],
        [half, half],
      ].map(([x, z]) => (
        <mesh key={`${x}${z}`} position={[x, seatY / 2, z]} material={m.wood} castShadow={Q.propShadows}>
          <cylinderGeometry args={[0.018, 0.022, seatY, 8]} />
        </mesh>
      ))}
      <mesh position={[0, seatY, 0]} material={m.wood} castShadow receiveShadow>
        <boxGeometry args={[0.42, 0.035, 0.42]} />
      </mesh>
      <mesh position={[0, seatY + 0.035, 0.01]} material={m.cushion} castShadow={Q.propShadows}>
        <boxGeometry args={[0.36, 0.035, 0.36]} />
      </mesh>
      {/* the back */}
      {[-half, half].map((x) => (
        <mesh key={x} position={[x, seatY + 0.26, -half]} material={m.wood} castShadow={Q.propShadows}>
          <cylinderGeometry args={[0.018, 0.018, 0.52, 8]} />
        </mesh>
      ))}
      {[-0.07, 0, 0.07].map((x) => (
        <mesh key={x} position={[x, seatY + 0.2, -half]} material={m.woodDark}>
          <cylinderGeometry args={[0.009, 0.009, 0.36, 6]} />
        </mesh>
      ))}
      <mesh position={[0, seatY + 0.48, -half]} material={m.wood} castShadow>
        <boxGeometry args={[0.42, 0.07, 0.03]} />
      </mesh>
    </group>
  );
}
