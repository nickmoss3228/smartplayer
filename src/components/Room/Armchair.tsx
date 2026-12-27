import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { currentRoomLook } from './roomLooks';

/**
 * The armchair: a deep leather club chair in cognac brown. A buttoned (tufted)
 * back with a gentle arched top, rolled arms with buttoned scrolls at their
 * fronts, a loose seat cushion with piping, turned wooden legs, and a red and
 * cream plaid throw over its right arm. The penguin sits on the cushion
 * (its top is at 0.46). Front is +z, its foot at the origin; 0.92 x 0.8.
 */

const SEAT_TOP = 0.46;
const DECK = 0.36; // the top of the base, under the cushion
const ARM_X = 0.385;
const ROLL_Y = 0.6;
const ROLL_R = 0.085;
const BACK_W = 0.9;
const BACK_H = 0.66;
const BACK_Z = -0.235; // the back's front face

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** The leather's colours: cognac brown (the cabin) or bottle green (the ArchiCAD house). */
export type ArmchairTone = 'cognac' | 'green';
interface Palette {
  base: string;
  light: string;
  dark: string;
  grainDark: string;
  grainLight: string;
  puff: string;
  crease: string;
  /** r,g,b of the shadow round each button */
  dimple: string;
  button: string;
}
const PALETTES: Record<ArmchairTone, Palette> = {
  cognac: {
    base: '#8c4a24',
    light: 'rgba(178,104,58,0.22)',
    dark: 'rgba(70,30,12,0.2)',
    grainDark: 'rgba(60,24,8,0.12)',
    grainLight: 'rgba(190,120,70,0.1)',
    puff: 'rgba(206,132,80,0.32)',
    crease: 'rgba(45,18,6,0.55)',
    dimple: '35,12,4',
    button: '#4a200c',
  },
  green: {
    base: '#1e4630',
    light: 'rgba(72,128,92,0.22)',
    dark: 'rgba(8,26,15,0.22)',
    grainDark: 'rgba(6,22,12,0.12)',
    grainLight: 'rgba(92,150,112,0.1)',
    puff: 'rgba(98,158,120,0.28)',
    crease: 'rgba(4,15,8,0.55)',
    dimple: '4,15,8',
    button: '#0d2818',
  },
};

/** Leather dyed any colour: the green one's patches, grain and creases, moved to that hue. */
function dyed(base: string): Palette {
  const at = (toward: string, k: number) => {
    const c = new THREE.Color(base).lerp(new THREE.Color(toward), k);
    return `${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)}`;
  };
  const light = at('#ffffff', 0.22);
  const dark = at('#000000', 0.72);
  return {
    base,
    light: `rgba(${light},0.22)`,
    dark: `rgba(${dark},0.22)`,
    grainDark: `rgba(${dark},0.12)`,
    grainLight: `rgba(${light},0.12)`,
    puff: `rgba(${light},0.3)`,
    crease: `rgba(${dark},0.6)`,
    dimple: dark,
    button: `rgb(${at('#000000', 0.45)})`,
  };
}

/** Mottled leather: a base with soft darker and lighter patches, as worn leather has. */
function paintLeather(g: CanvasRenderingContext2D, w: number, h: number, seed: number, P: Palette) {
  g.fillStyle = P.base;
  g.fillRect(0, 0, w, h);
  const r = rng(seed);
  for (let i = 0; i < 260; i++) {
    const x = r() * w;
    const y = r() * h;
    const rad = 6 + r() * 28;
    const light = r() < 0.45;
    const grad = g.createRadialGradient(x, y, 0, x, y, rad);
    grad.addColorStop(0, light ? P.light : P.dark);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // a fine grain
  for (let i = 0; i < 1800; i++) {
    g.fillStyle = r() < 0.5 ? P.grainDark : P.grainLight;
    g.fillRect(r() * w, r() * h, 1.5, 1.5);
  }
}

/** Where the back's buttons are (in the back's own frame, metres): a diamond grid. */
const BUTTONS: readonly [number, number][] = (() => {
  const out: [number, number][] = [];
  const rows = [0.2, 0.33, 0.46];
  rows.forEach((y, i) => {
    const xs = i % 2 === 0 ? [-0.3, -0.1, 0.1, 0.3] : [-0.2, 0, 0.2];
    xs.forEach((x) => out.push([x, y]));
  });
  return out;
})();

interface Textures {
  leather: THREE.CanvasTexture;
  tufted: THREE.CanvasTexture;
  plaid: THREE.CanvasTexture;
}

const cached = new Map<string, Textures>();
function textures(P: Palette): Textures {
  const hit = cached.get(P.base);
  if (hit) return hit;
  const make = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    draw(c.getContext('2d')!);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  const leather = make(256, 256, (g) => paintLeather(g, 256, 256, 3, P));

  // the back's face: leather, pulled into diamonds by its buttons, plump between them
  const PX = 512 / BACK_W;
  const tufted = make(512, Math.round(BACK_H * PX), (g) => {
    const w = 512;
    const h = Math.round(BACK_H * PX);
    paintLeather(g, w, h, 9, P);
    const at = ([x, y]: readonly [number, number]) => [(x + BACK_W / 2) * PX, h - y * PX] as const;
    // the puffs: a highlight in each diamond
    const puffs: [number, number][] = [];
    for (let y = 0.135; y < 0.6; y += 0.065) for (let x = -0.4; x <= 0.4; x += 0.1) if (Math.round((x + 0.4) / 0.1 + (y - 0.135) / 0.065) % 2 === 0) puffs.push([x, y]);
    puffs.forEach((p) => {
      const [cx, cy] = at(p);
      const grad = g.createRadialGradient(cx, cy - 4, 0, cx, cy, 46);
      grad.addColorStop(0, P.puff);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      g.fillRect(cx - 46, cy - 46, 92, 92);
    });
    // the creases between neighbouring buttons
    g.strokeStyle = P.crease;
    g.lineWidth = 3;
    g.lineCap = 'round';
    BUTTONS.forEach((a) =>
      BUTTONS.forEach((b) => {
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        if (dy <= 0 || Math.abs(Math.abs(dx) - 0.1) > 0.01 || Math.abs(dy - 0.13) > 0.01) return;
        const [x0, y0] = at(a);
        const [x1, y1] = at(b);
        g.beginPath();
        g.moveTo(x0, y0);
        g.lineTo(x1, y1);
        g.stroke();
      }),
    );
    // dimples round the buttons
    BUTTONS.forEach((b) => {
      const [cx, cy] = at(b);
      const grad = g.createRadialGradient(cx, cy, 0, cx, cy, 16);
      grad.addColorStop(0, `rgba(${P.dimple},0.7)`);
      grad.addColorStop(1, `rgba(${P.dimple},0)`);
      g.fillStyle = grad;
      g.fillRect(cx - 16, cy - 16, 32, 32);
    });
  });
  tufted.repeat.set(1 / BACK_W, 1 / BACK_H);
  tufted.offset.set(0.5, 0);

  // a soft red and cream plaid for the throw
  const plaid = make(256, 256, (g) => {
    g.fillStyle = '#b3242c';
    g.fillRect(0, 0, 256, 256);
    const band = (horizontal: boolean, at: number, width: number, color: string) => {
      g.fillStyle = color;
      if (horizontal) g.fillRect(0, at, 256, width);
      else g.fillRect(at, 0, width, 256);
    };
    for (let k = 0; k < 256; k += 64) {
      for (const hz of [true, false]) {
        band(hz, k + 6, 22, 'rgba(244,232,214,0.55)');
        band(hz, k + 34, 4, 'rgba(30,60,40,0.6)');
        band(hz, k + 44, 2, 'rgba(244,232,214,0.7)');
      }
    }
    // the knit: fine diagonal texture
    g.strokeStyle = 'rgba(0,0,0,0.08)';
    g.lineWidth = 1;
    for (let k = -256; k < 256; k += 4) {
      g.beginPath();
      g.moveTo(k, 0);
      g.lineTo(k + 256, 256);
      g.stroke();
    }
  });
  plaid.wrapS = plaid.wrapT = THREE.RepeatWrapping;
  plaid.repeat.set(1.5, 2.2);
  const made = { leather, tufted, plaid };
  cached.set(P.base, made);
  return made;
}

/** The throw: a cloth draped over the right arm's roll and hanging down its outside, in soft folds. */
function throwGeometry() {
  const along = 28;
  const across = 14;
  const width = 0.4;
  const cx = ARM_X;
  const cy = ROLL_Y;
  const r = ROLL_R + 0.012;
  // the path across the arm: over the roll from its inner top, then down the outside
  const path: THREE.Vector2[] = [];
  const arc = 12;
  for (let i = 0; i <= arc; i++) {
    const a = THREE.MathUtils.lerp(Math.PI * 0.72, 0, i / arc);
    path.push(new THREE.Vector2(cx + Math.cos(a) * r, cy + Math.sin(a) * r));
  }
  const drop = along - arc;
  for (let i = 1; i <= drop; i++) {
    const t = i / drop;
    path.push(new THREE.Vector2(cx + r + 0.015 + 0.03 * t * t, cy - t * 0.36));
  }
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  let len = 0;
  path.forEach((p, i) => {
    if (i) len += p.distanceTo(path[i - 1]);
    const hang = Math.max(0, i - arc) / drop; // 0 on the roll, 1 at the hem
    for (let j = 0; j <= across; j++) {
      const v = j / across;
      const z = (v - 0.5) * width * (1 + 0.12 * hang);
      // folds: deeper toward the hem
      const fold = Math.sin(v * Math.PI * 4 + 0.6) * 0.016 * hang;
      pos.push(p.x + fold, p.y, z + 0.04);
      uv.push(v, len * 2);
    }
  });
  for (let i = 0; i < path.length - 1; i++) {
    for (let j = 0; j < across; j++) {
      const a = i * (across + 1) + j;
      const b = a + across + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** The buttons: on the back's diamonds and the arms' scrolls, one draw call. */
function Buttons({ material }: { material: THREE.Material }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const placed = useRef(false);
  const items = useMemo(() => {
    const m = new THREE.Matrix4();
    const back = new THREE.Matrix4().makeRotationX(-0.1).premultiply(new THREE.Matrix4().makeTranslation(0, DECK, BACK_Z));
    const out: THREE.Matrix4[] = BUTTONS.map(([x, y]) => back.clone().multiply(m.clone().makeTranslation(x, y, 0.002)).multiply(new THREE.Matrix4().makeScale(1, 1, 0.55)));
    [-1, 1].forEach((sd) => out.push(new THREE.Matrix4().makeTranslation(sd * ARM_X, ROLL_Y, 0.415).multiply(new THREE.Matrix4().makeScale(1.2, 1.2, 0.6))));
    return out;
  }, []);
  useFrame(() => {
    const mesh = ref.current;
    if (!mesh || placed.current) return;
    items.forEach((mx, i) => mesh.setMatrixAt(i, mx));
    mesh.instanceMatrix.needsUpdate = true;
    placed.current = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, material, items.length]} frustumCulled={false}>
      <sphereGeometry args={[0.014, 10, 8]} />
    </instancedMesh>
  );
}

export default function Armchair({ tone = 'cognac' }: { tone?: ArmchairTone }) {
  const dye = currentRoomLook().paint?.chair;
  const P = useMemo(() => (dye ? dyed(dye) : PALETTES[tone]), [dye, tone]);
  const T = textures(P);
  const M = useMemo(
    () => ({
      leather: new THREE.MeshStandardMaterial({ map: T.leather, roughness: 0.42 }),
      dark: new THREE.MeshStandardMaterial({ map: T.leather, color: '#8a6a5a', roughness: 0.48 }),
      tufted: new THREE.MeshStandardMaterial({ map: T.tufted, roughness: 0.42 }),
      button: new THREE.MeshStandardMaterial({ color: P.button, roughness: 0.35 }),
      wood: new THREE.MeshStandardMaterial({ color: '#3a1f10', roughness: 0.4 }),
      brass: new THREE.MeshStandardMaterial({ color: '#c9a04a', roughness: 0.3, metalness: 0.85 }),
      plaid: new THREE.MeshStandardMaterial({ map: T.plaid, roughness: 0.95, side: THREE.DoubleSide }),
    }),
    [T, P],
  );

  const geo = useMemo(() => {
    // the back: an arched slab with soft edges
    const s = new THREE.Shape();
    const hw = BACK_W / 2;
    s.moveTo(-hw, 0);
    s.lineTo(hw, 0);
    s.lineTo(hw, BACK_H - 0.14);
    s.bezierCurveTo(hw, BACK_H - 0.02, hw * 0.45, BACK_H, 0, BACK_H);
    s.bezierCurveTo(-hw * 0.45, BACK_H, -hw, BACK_H - 0.02, -hw, BACK_H - 0.14);
    s.closePath();
    const depth = 0.1;
    const bev = 0.035;
    const back = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 4, curveSegments: 16 });
    back.translate(0, 0, -(depth + bev));
    // a turned leg
    const leg = new THREE.LatheGeometry(
      [
        [0, 0],
        [0.018, 0],
        [0.021, 0.012],
        [0.016, 0.03],
        [0.024, 0.06],
        [0.03, 0.085],
        [0.03, 0.1],
        [0, 0.1],
      ].map(([x, y]) => new THREE.Vector2(x, y)),
      14,
    );
    return { back, leg, blanket: throwGeometry() };
  }, []);

  const legs: [number, number][] = [
    [-0.37, -0.3],
    [0.37, -0.3],
    [-0.37, 0.31],
    [0.37, 0.31],
  ];
  return (
    <group>
      {legs.map(([x, z]) => (
        <group key={`${x}${z}`} position={[x, 0, z]}>
          <mesh geometry={geo.leg} material={M.wood} />
          <mesh position={[0, 0.006, 0]} material={M.brass}>
            <cylinderGeometry args={[0.02, 0.02, 0.012, 10]} />
          </mesh>
        </group>
      ))}
      {/* the base, and the loose seat cushion with piping along its front */}
      <RoundedBox args={[0.88, 0.26, 0.74]} radius={0.05} smoothness={3} position={[0, 0.1 + 0.13, 0.01]} material={M.dark} castShadow receiveShadow />
      <RoundedBox args={[0.62, 0.11, 0.64]} radius={0.05} smoothness={4} position={[0, SEAT_TOP - 0.055, 0.05]} material={M.leather} receiveShadow />
      <mesh position={[0, SEAT_TOP - 0.012, 0.365]} rotation-z={Math.PI / 2} material={M.dark}>
        <capsuleGeometry args={[0.011, 0.56, 4, 8]} />
      </mesh>
      {/* the arms: a block, a fat roll on top, a scroll at the front */}
      {[-1, 1].map((sd) => (
        <group key={sd} position={[sd * ARM_X, 0, 0]}>
          <RoundedBox args={[0.15, 0.26, 0.74]} radius={0.04} smoothness={3} position={[0, 0.48, 0.01]} material={M.leather} castShadow receiveShadow />
          <mesh position={[0, ROLL_Y, 0.01]} rotation-x={Math.PI / 2} material={M.leather} castShadow receiveShadow>
            <capsuleGeometry args={[ROLL_R, 0.62, 6, 16]} />
          </mesh>
          <mesh position={[0, ROLL_Y, 0.39]} rotation-x={Math.PI / 2} material={M.dark}>
            <cylinderGeometry args={[ROLL_R + 0.004, ROLL_R + 0.004, 0.04, 20]} />
          </mesh>
        </group>
      ))}
      {/* the buttoned back, leaning back a little */}
      <group position={[0, DECK, BACK_Z]} rotation-x={-0.1}>
        <mesh geometry={geo.back} material={[M.tufted, M.leather]} castShadow receiveShadow />
      </group>
      <Buttons material={M.button} />
      {/* the throw over the right arm */}
      <mesh geometry={geo.blanket} material={M.plaid} receiveShadow />
    </group>
  );
}
