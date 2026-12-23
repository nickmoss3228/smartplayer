import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { surfaceMaterial } from './surfaceMaterials';
import { cabinTextures } from './cabinTextures';
import { noInk } from './toonLook';

/**
 * The fridge: a rounded retro one in powder blue with chrome, a penguin's
 * drawing held on its door by magnets. Its door is hinged on its right, so it
 * swings open toward the wall and shows the whole inside to the room: a white
 * lining that lights up, a frosty freezer box at the top (with a tub of ice
 * cream), glass shelves of milk, a jug, cheese, jam and a little cake, crisper
 * drawers of apples and carrots, and the door's own shelves of eggs, juice and
 * more milk. Front is +z, its foot at the origin. `open` swings the door; it
 * eases there.
 */

const W = 0.66;
const D = 0.62;
const H = 1.45;
const BASE = 0.08; // the plinth under the cabinet
const BODY_H = H - BASE;
const T = 0.045; // wall thickness
const R = 0.085; // the corners' roundness
const BEV = 0.012;
const DOOR_D = 0.075;
const SHELL_D = D - DOOR_D;
const BACK = -D / 2;
const FRONT = BACK + SHELL_D; // the cabinet's open front, where the door closes
const OPEN = 1.72; // radians: the door's open angle (toward the wall on its right)

// the cavity
const IN_W = W - 2 * T;
const IN_Y0 = BASE + T;
const IN_Y1 = H - T;
const IN_Z0 = BACK + T;
const IN_Z1 = FRONT - 0.09; // the shelves stop short of the door's own shelves
const SHELVES = [0.37, 0.62, 0.88] as const;
const FREEZER_Y = 1.13;

function roundRect<P extends THREE.Path>(path: P, w: number, h: number, r: number, cx: number, cy: number): P {
  const x = cx - w / 2;
  const y = cy - h / 2;
  path.moveTo(x + r, y);
  path.lineTo(x + w - r, y);
  path.quadraticCurveTo(x + w, y, x + w, y + r);
  path.lineTo(x + w, y + h - r);
  path.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  path.lineTo(x + r, y + h);
  path.quadraticCurveTo(x, y + h, x, y + h - r);
  path.lineTo(x, y + r);
  path.quadraticCurveTo(x, y, x + r, y);
  return path;
}

// the enamel: Plastic008 (surfaces.config.ts), with a breath of its own colour so it reads in the dim kitchen
const paint = surfaceMaterial('fridgePaint', [0.66, 1.4], 'glow') as THREE.MeshStandardMaterial;
paint.emissive?.set('#5fb0e6');
paint.emissiveIntensity = 0.07;
const chrome = new THREE.MeshStandardMaterial({ color: '#e3e7ec', roughness: 0.12, metalness: 0.95 });
const dark = new THREE.MeshStandardMaterial({ color: '#33373b', roughness: 0.7 });
const gasket = new THREE.MeshStandardMaterial({ color: '#5b6166', roughness: 0.8, side: THREE.DoubleSide });
/**
 * What's inside: soft, milky colours, never paper white, and each with a little glow of its own in
 * place of a lamp. (A real light in here shone on white shelves an arm's length away: a glare,
 * worst on a phone at night, and adding it as the door opened froze the game for a second while
 * every material in the room was rebuilt for one more light.) No ink lines either: round things
 * this small they turn to scribble.
 */
const GLOW = 0.3;
const food = (color: string, more: THREE.MeshStandardMaterialParameters = {}) =>
  noInk(new THREE.MeshStandardMaterial({ color, roughness: 0.6, emissive: color, emissiveIntensity: GLOW, ...more }));
const clear = (color: string, opacity: number, more: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.4, transparent: true, opacity, depthWrite: false, ...more });
const white = food('#b9c4cb', { side: THREE.DoubleSide });
const glass = clear('#a5c3ce', 0.3);
const ice = clear('#a9c8d8', 0.32, { side: THREE.DoubleSide });
const binMat = clear('#a9c0cb', 0.32);
const milk = food('#d8d3c4');
const bottleGlass = clear('#b5cdd6', 0.22);
const capBlue = food('#2b5fb0');
const capRed = food('#b8322e');
const juice = food('#dd8b22');
const egg = food('#d3b48e');
const cheese = food('#dcae3e');
const jam = food('#93182a');
const pink = food('#d98aa2');
const apple = food('#b8302a');
const greenApple = food('#7ba83a');
const carrot = food('#d6701f');
const leaf = food('#46873a');

/** A child's drawing for the door: a fish, the sea and a sun, in crayon. */
let drawing: THREE.CanvasTexture | null = null;
function drawingTexture() {
  if (drawing) return drawing;
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 120;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fbf7ec';
  g.fillRect(0, 0, 160, 120);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  // the sea
  g.strokeStyle = '#4d8bff';
  g.lineWidth = 4;
  g.beginPath();
  for (let x = 6; x <= 154; x += 4) g.lineTo(x, 96 + Math.sin(x / 9) * 4);
  g.stroke();
  // the sun
  g.fillStyle = '#ffc83d';
  g.beginPath();
  g.arc(130, 26, 13, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#ffb21f';
  g.lineWidth = 3;
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    g.beginPath();
    g.moveTo(130 + Math.cos(a) * 17, 26 + Math.sin(a) * 17);
    g.lineTo(130 + Math.cos(a) * 24, 26 + Math.sin(a) * 24);
    g.stroke();
  }
  // the fish
  g.fillStyle = '#ff8a3d';
  g.beginPath();
  g.ellipse(68, 62, 30, 17, 0, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.moveTo(96, 62);
  g.lineTo(118, 46);
  g.lineTo(118, 78);
  g.closePath();
  g.fill();
  g.fillStyle = '#1b1b1b';
  g.beginPath();
  g.arc(52, 57, 3.5, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#d4552a';
  g.lineWidth = 2.5;
  g.beginPath();
  g.arc(72, 62, 10, -1.2, 1.2);
  g.stroke();
  drawing = new THREE.CanvasTexture(c);
  drawing.colorSpace = THREE.SRGBColorSpace;
  return drawing;
}

/** A milk bottle: lathe-turned glass full of milk (or juice), with a coloured cap. */
function MilkBottle({ at, cap = capBlue, s = 1, fill = milk }: { at: [number, number, number]; cap?: THREE.Material; s?: number; fill?: THREE.Material }) {
  const { outer, inner } = useMemo(() => {
    const prof = [
      [0, 0],
      [0.038, 0],
      [0.042, 0.01],
      [0.042, 0.115],
      [0.028, 0.155],
      [0.019, 0.185],
      [0.02, 0.2],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const outer = new THREE.LatheGeometry(prof, 20);
    const inner = new THREE.LatheGeometry(
      prof.slice(0, 5).map((v) => new THREE.Vector2(Math.max(0, v.x - 0.004), Math.min(v.y, 0.15))),
      20,
    );
    return { outer, inner };
  }, []);
  return (
    <group position={at} scale={s}>
      <mesh geometry={inner} material={fill} />
      <mesh geometry={outer} material={bottleGlass} />
      <mesh position={[0, 0.206, 0]} material={cap}>
        <cylinderGeometry args={[0.022, 0.022, 0.016, 14]} />
      </mesh>
    </group>
  );
}

/** A glass shelf with a chrome front edge. */
function Shelf({ y }: { y: number }) {
  const depth = IN_Z1 - IN_Z0;
  return (
    <group position={[0, y, (IN_Z0 + IN_Z1) / 2]}>
      <mesh material={glass}>
        <boxGeometry args={[IN_W - 0.004, 0.01, depth]} />
      </mesh>
      <mesh position={[0, 0, depth / 2]} material={chrome}>
        <boxGeometry args={[IN_W - 0.004, 0.018, 0.008]} />
      </mesh>
    </group>
  );
}

/** What's on the shelves, in the crisper drawers and in the freezer. */
function Contents() {
  const zMid = (IN_Z0 + IN_Z1) / 2;
  const [s0, s1, s2] = SHELVES;
  return (
    <group>
      {/* the crisper drawers: two clear boxes of apples and carrots */}
      {[-1, 1].map((sd) => (
        <mesh key={sd} position={[sd * (IN_W / 4), IN_Y0 + (s0 - IN_Y0) / 2 - 0.01, zMid]} material={binMat}>
          <boxGeometry args={[IN_W / 2 - 0.016, s0 - IN_Y0 - 0.035, IN_Z1 - IN_Z0 - 0.01]} />
        </mesh>
      ))}
      <mesh position={[-0.17, IN_Y0 + 0.045, zMid + 0.04]} material={apple}>
        <sphereGeometry args={[0.042, 16, 12]} />
      </mesh>
      <mesh position={[-0.08, IN_Y0 + 0.042, zMid - 0.04]} material={greenApple}>
        <sphereGeometry args={[0.04, 16, 12]} />
      </mesh>
      <mesh position={[-0.11, IN_Y0 + 0.045, zMid + 0.12]} material={apple}>
        <sphereGeometry args={[0.04, 16, 12]} />
      </mesh>
      {[0, 1, 2].map((k) => (
        <group key={k} position={[0.07 + k * 0.055, IN_Y0 + 0.03, zMid + 0.02]} rotation={[Math.PI / 2 - 0.15, 0, 0.25 - k * 0.2]}>
          <mesh material={carrot}>
            <coneGeometry args={[0.018, 0.2, 10]} />
          </mesh>
          <mesh position={[0, -0.12, 0]} material={leaf}>
            <coneGeometry args={[0.014, 0.05, 6]} />
          </mesh>
        </group>
      ))}
      <Shelf y={s0} />
      {/* on the crisper's lid: a little pink cake on a plate, and the cheese board */}
      <group position={[-0.12, s0 + 0.005, zMid - 0.02]}>
        <mesh position={[0, 0.004, 0]} material={white}>
          <cylinderGeometry args={[0.085, 0.075, 0.008, 24]} />
        </mesh>
        <mesh position={[0, 0.045, 0]} material={pink}>
          <cylinderGeometry args={[0.06, 0.06, 0.07, 24]} />
        </mesh>
        <mesh position={[0, 0.082, 0]} material={milk}>
          <cylinderGeometry args={[0.062, 0.062, 0.012, 24]} />
        </mesh>
        <mesh position={[0, 0.1, 0]} material={capRed}>
          <sphereGeometry args={[0.014, 12, 10]} />
        </mesh>
      </group>
      <group position={[0.14, s0 + 0.005, zMid]}>
        <mesh position={[0, 0.02, 0]} material={white}>
          <boxGeometry args={[0.13, 0.04, 0.08]} />
        </mesh>
        <mesh position={[0, 0.05, 0]} material={cheese}>
          <boxGeometry args={[0.1, 0.03, 0.055]} />
        </mesh>
      </group>
      <Shelf y={s1} />
      {/* the milk: bottles in a row, and a carton */}
      <MilkBottle at={[-0.19, s1 + 0.005, zMid - 0.03]} />
      <MilkBottle at={[-0.09, s1 + 0.005, zMid + 0.01]} />
      <MilkBottle at={[0.01, s1 + 0.005, zMid - 0.04]} cap={capRed} />
      <group position={[0.15, s1 + 0.005, zMid]} rotation-y={-0.25}>
        <mesh position={[0, 0.085, 0]} material={milk}>
          <boxGeometry args={[0.08, 0.17, 0.08]} />
        </mesh>
        <mesh position={[0, 0.1, 0]} material={capBlue}>
          <boxGeometry args={[0.082, 0.05, 0.082]} />
        </mesh>
        <mesh position={[0, 0.19, 0]} rotation-z={Math.PI / 4} scale={[1, 1, 1.4]} material={milk}>
          <boxGeometry args={[0.04, 0.04, 0.057]} />
        </mesh>
      </group>
      <Shelf y={s2} />
      {/* top shelf: a jug of milk, a wedge of cheese, a pot of jam */}
      <group position={[-0.16, s2 + 0.005, zMid - 0.02]}>
        <mesh position={[0, 0.075, 0]} material={milk}>
          <cylinderGeometry args={[0.048, 0.055, 0.15, 18]} />
        </mesh>
        <mesh position={[0.055, 0.085, 0]} material={milk}>
          <torusGeometry args={[0.03, 0.009, 8, 14, Math.PI]} />
        </mesh>
      </group>
      <mesh position={[0.0, s2 + 0.035, zMid + 0.02]} rotation-y={0.5} material={cheese}>
        <cylinderGeometry args={[0.09, 0.09, 0.06, 3, 1, false, 0, Math.PI / 2.2]} />
      </mesh>
      <group position={[0.17, s2 + 0.005, zMid - 0.03]}>
        <mesh position={[0, 0.045, 0]} material={jam}>
          <cylinderGeometry args={[0.04, 0.04, 0.09, 16]} />
        </mesh>
        <mesh position={[0, 0.098, 0]} material={capRed}>
          <cylinderGeometry args={[0.046, 0.044, 0.018, 16]} />
        </mesh>
      </group>
      {/* the freezer box: frosty, with a tub of ice cream and an ice tray, behind a clear flap */}
      <mesh position={[0, FREEZER_Y, zMid]} material={ice}>
        <boxGeometry args={[IN_W - 0.004, 0.012, IN_Z1 - IN_Z0]} />
      </mesh>
      <group position={[-0.1, FREEZER_Y + 0.006, zMid - 0.03]}>
        <mesh position={[0, 0.05, 0]} material={milk}>
          <cylinderGeometry args={[0.075, 0.065, 0.1, 20]} />
        </mesh>
        <mesh position={[0, 0.105, 0]} material={pink}>
          <cylinderGeometry args={[0.079, 0.079, 0.014, 20]} />
        </mesh>
      </group>
      <mesh position={[0.14, FREEZER_Y + 0.025, zMid]} material={ice}>
        <boxGeometry args={[0.14, 0.035, 0.22]} />
      </mesh>
      <mesh position={[0, FREEZER_Y + (IN_Y1 - FREEZER_Y) * 0.35, IN_Z1 + 0.01]} rotation-x={-0.08} material={ice}>
        <planeGeometry args={[IN_W - 0.02, (IN_Y1 - FREEZER_Y) * 0.7]} />
      </mesh>
      <mesh position={[0, FREEZER_Y + 0.02, IN_Z1 + 0.018]} material={chrome}>
        <boxGeometry args={[0.1, 0.012, 0.012]} />
      </mesh>
    </group>
  );
}

/** The door's inside: its lining, the seal round it, and its shelves of eggs, juice and milk. */
function DoorInside() {
  const g = useMemo(() => {
    const cy = BASE + BODY_H / 2;
    const ring = roundRect(new THREE.Shape(), W - 0.03, BODY_H - 0.03, R - 0.01, -W / 2, cy);
    ring.holes.push(roundRect(new THREE.Path(), W - 0.075, BODY_H - 0.075, R - 0.03, -W / 2, cy));
    const panel = roundRect(new THREE.Shape(), W - 0.075, BODY_H - 0.075, R - 0.03, -W / 2, cy);
    return { ring: new THREE.ShapeGeometry(ring, 8), panel: new THREE.ShapeGeometry(panel, 8) };
  }, []);
  const bins = [0.3, 0.62, 0.95, 1.2] as const;
  const binW = W - 0.13;
  return (
    <group>
      <mesh geometry={g.ring} material={gasket} position-z={-0.003} />
      <mesh geometry={g.panel} material={white} position-z={-0.002} />
      {bins.map((y) => (
        <group key={y} position={[-W / 2, y, -0.045]}>
          <mesh position={[0, -0.005, 0]} material={binMat}>
            <boxGeometry args={[binW, 0.008, 0.075]} />
          </mesh>
          <mesh position={[0, 0.025, -0.037]} material={binMat}>
            <boxGeometry args={[binW, 0.06, 0.006]} />
          </mesh>
        </group>
      ))}
      {/* bottom: juice and big milks */}
      <MilkBottle at={[-W / 2 - 0.12, bins[0], -0.045]} fill={juice} cap={capRed} s={1.05} />
      <MilkBottle at={[-W / 2, bins[0], -0.045]} s={1.05} />
      <MilkBottle at={[-W / 2 + 0.12, bins[0], -0.045]} s={1.05} cap={capRed} />
      {/* small milks */}
      {[-0.15, -0.05, 0.05, 0.15].map((x, i) => (
        <MilkBottle key={x} at={[-W / 2 + x, bins[1], -0.045]} s={0.7} cap={i % 2 ? capRed : capBlue} />
      ))}
      {/* eggs in a row */}
      {[-0.17, -0.105, -0.04, 0.025, 0.09, 0.155].map((x) => (
        <mesh key={x} position={[-W / 2 + x, bins[2] + 0.028, -0.045]} scale={[1, 1.3, 1]} material={egg}>
          <sphereGeometry args={[0.022, 12, 10]} />
        </mesh>
      ))}
      {/* a butter dish */}
      <group position={[-W / 2 - 0.05, bins[3], -0.045]}>
        <mesh position={[0, 0.02, 0]} material={white}>
          <boxGeometry args={[0.14, 0.04, 0.06]} />
        </mesh>
        <mesh position={[0, 0.045, 0]} material={cheese}>
          <boxGeometry args={[0.1, 0.012, 0.045]} />
        </mesh>
      </group>
    </group>
  );
}

const MAGNETS = [
  { x: -0.075, y: 0.06, color: '#e04848' },
  { x: 0.075, y: 0.06, color: '#f2c14e' },
] as const;

export default function Fridge({ open, still }: { open: boolean; still?: boolean }) {
  const door = useRef<THREE.Group>(null);
  const spill = useRef<THREE.MeshBasicMaterial>(null);
  // drawn for its first moments too, behind the shut door: its materials are made ready while the
  // room loads, not as the door first swings open
  const warm = useRef(60);
  const lining = useRef<THREE.MeshStandardMaterial>(null);
  // what's inside is only drawn while the door is open (some hundred meshes we can't see otherwise)
  const inside = useRef<THREE.Group>(null);
  const doorInside = useRef<THREE.Group>(null);
  const angle = useRef(0);

  const { shell, doorGeo } = useMemo(() => {
    const cy = BASE + BODY_H / 2;
    const outline = roundRect(new THREE.Shape(), W - 2 * BEV, BODY_H - 2 * BEV, R, 0, cy);
    outline.holes.push(roundRect(new THREE.Path(), IN_W, IN_Y1 - IN_Y0, R - T + 0.02, 0, (IN_Y0 + IN_Y1) / 2));
    const shell = new THREE.ExtrudeGeometry(outline, { depth: SHELL_D - 2 * BEV, bevelEnabled: true, bevelThickness: BEV, bevelSize: BEV, bevelSegments: 3, curveSegments: 10 });
    shell.translate(0, 0, BACK + BEV);
    const face = roundRect(new THREE.Shape(), W - 2 * BEV, BODY_H - 2 * BEV, R, -W / 2, cy);
    const doorGeo = new THREE.ExtrudeGeometry(face, { depth: DOOR_D - 2 * BEV, bevelEnabled: true, bevelThickness: BEV, bevelSize: BEV, bevelSegments: 3, curveSegments: 10 });
    doorGeo.translate(0, 0, BEV);
    return { shell, doorGeo };
  }, []);
  const art = drawingTexture();

  useFrame((_, dt) => {
    const want = open ? OPEN : 0;
    angle.current = still ? want : angle.current + (want - angle.current) * Math.min(1, dt * (open ? 3.5 : 5));
    if (door.current) door.current.rotation.y = angle.current;
    const k = Math.min(1, Math.max(0, angle.current / OPEN));
    if (spill.current) {
      spill.current.opacity = 0.2 * k;
      spill.current.visible = k > 0.01;
    }
    const shown = angle.current > 0.02 || warm.current-- > 0;
    if (inside.current) inside.current.visible = shown;
    if (doorInside.current) doorInside.current.visible = shown;
    if (lining.current) lining.current.emissiveIntensity = 0.05 + 0.27 * k;
  });

  return (
    <group>
      {/* the plinth: a dark kick plate with a chrome grille, on little feet */}
      <mesh position={[0, BASE / 2 + 0.01, -0.01]} material={dark}>
        <boxGeometry args={[W - 0.08, BASE - 0.02, D - 0.08]} />
      </mesh>
      {[0.03, 0.05].map((y) => (
        <mesh key={y} position={[0, y, D / 2 - 0.05]} material={chrome}>
          <boxGeometry args={[W - 0.16, 0.006, 0.006]} />
        </mesh>
      ))}
      {[-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) => (
          <mesh key={`${sx}${sz}`} position={[sx * (W / 2 - 0.06), 0.012, sz * (D / 2 - 0.07)]} material={chrome}>
            <cylinderGeometry args={[0.02, 0.024, 0.024, 12]} />
          </mesh>
        )),
      )}
      {/* the cabinet: a rounded shell, its back, and the white lining that lights up */}
      <mesh geometry={shell} material={paint} receiveShadow />
      <mesh position={[0, (IN_Y0 + IN_Y1) / 2, BACK + T / 2]} material={paint}>
        <boxGeometry args={[IN_W + 0.01, IN_Y1 - IN_Y0 + 0.01, T]} />
      </mesh>
      {/* (its back stands clear of the cabinet's: in the same place, the two showed through each other in dots) */}
      <mesh position={[0, (IN_Y0 + IN_Y1) / 2, (IN_Z0 + 0.008 + FRONT) / 2]}>
        <boxGeometry args={[IN_W - 0.004, IN_Y1 - IN_Y0 - 0.004, FRONT - IN_Z0 - 0.008]} />
        <meshStandardMaterial ref={lining} color="#a9bac5" emissive="#c4d8e4" emissiveIntensity={0.05} roughness={0.6} side={THREE.BackSide} />
      </mesh>
      {/* its light on the floor in front: a painted glow, not a lamp (see GLOW) */}
      <mesh position={[0, 0.006, D / 2 + 0.42]} rotation-x={-Math.PI / 2} renderOrder={-1} raycast={() => null}>
        <planeGeometry args={[1.5, 1.1]} />
        <meshBasicMaterial ref={spill} map={cabinTextures().glow} color="#cfe6f5" transparent opacity={0} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>
      <group ref={inside} visible={false}>
        <Contents />
      </group>

      {/* the door, hinged at the front-right edge */}
      <group ref={door} position={[W / 2, 0, FRONT]}>
        <mesh geometry={doorGeo} material={paint} receiveShadow />
        {/* a chrome band across it, the badge above, the handle on the free side */}
        <mesh position={[-W / 2, 1.08, DOOR_D + 0.002]} material={chrome}>
          <boxGeometry args={[W - 0.03, 0.014, 0.006]} />
        </mesh>
        <mesh position={[-W / 2, 1.2, DOOR_D + 0.003]} rotation-z={Math.PI / 2} material={chrome}>
          <capsuleGeometry args={[0.01, 0.1, 4, 8]} />
        </mesh>
        <group position={[-W + 0.055, 0.9, DOOR_D]}>
          <mesh position={[0, 0, 0.04]} material={chrome}>
            <capsuleGeometry args={[0.013, 0.26, 6, 12]} />
          </mesh>
          {[-0.12, 0.12].map((y) => (
            <mesh key={y} position={[0, y, 0.02]} rotation-x={Math.PI / 2} material={chrome}>
              <cylinderGeometry args={[0.011, 0.014, 0.04, 10]} />
            </mesh>
          ))}
        </group>
        {/* the drawing, held up by two magnets, and one more magnet */}
        <group position={[-W / 2 + 0.04, 0.74, DOOR_D + 0.002]} rotation-z={-0.06}>
          <mesh>
            <planeGeometry args={[0.2, 0.15]} />
            <meshStandardMaterial map={art} roughness={0.85} />
          </mesh>
          {MAGNETS.map((mg) => (
            <mesh key={mg.color} position={[mg.x, mg.y, 0.005]} rotation-x={Math.PI / 2}>
              <cylinderGeometry args={[0.016, 0.016, 0.01, 14]} />
              <meshStandardMaterial color={mg.color} roughness={0.35} />
            </mesh>
          ))}
        </group>
        <mesh position={[-W / 2 + 0.16, 0.5, DOOR_D + 0.006]} rotation-x={Math.PI / 2}>
          <cylinderGeometry args={[0.02, 0.02, 0.012, 5]} />
          <meshStandardMaterial color="#4d8bff" roughness={0.35} />
        </mesh>
        <group ref={doorInside} visible={false}>
          <DoorInside />
        </group>
      </group>
    </group>
  );
}
