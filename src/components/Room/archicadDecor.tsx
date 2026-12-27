import { useMemo, useRef, type ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { DOOR_ALONG, HOUSE_ROOM, HOUSE_SCALE, onLeftWall, onRightWall, placePoint, placeScale, placeTurn, SPLAY, CEILING_Y } from "./houseLayout";
import { currentRoomLook } from "./roomLooks";
import { surfaceMaterial } from "./surfaceMaterials";
import { getHour } from "./roomTime";
import { blurCanvas } from "./canvasBlur";
import { cabinTextures } from "./cabinTextures";
import { noInk } from "./toonLook";

/**
 * The ArchiCAD living room's finishing: wooden beams under the ceiling, skirting and a ceiling
 * moulding along the walls, shelves with books and bits on the walls, and the daylight coming in
 * at the big window. Drawn inside HouseModel, so in house metres (x across, y up, z toward us).
 * All cheap: plain meshes, the daylight is glow (no real light).
 */

const B = HOUSE_ROOM.back;
const F = HOUSE_ROOM.front;
const X0 = HOUSE_ROOM.x0;
const X1 = HOUSE_ROOM.x1;
/** How long a side wall is, from the back corner to the room's front edge. */
const SIDE_LEN = (F - B) / Math.cos(SPLAY);

function useWood(key: string, darken: number) {
  return useMemo(() => {
    const m = surfaceMaterial("houseWood", undefined, key) as THREE.MeshStandardMaterial;
    // from the wood's own colour each time: the material is shared, and darkening what it already
    // was made it darker with every shelf, down to black
    const own = (m.userData.woodColor ??= m.color.clone()) as THREE.Color;
    m.color.copy(own).multiplyScalar(darken);
    return m;
  }, [key, darken]);
}

/** A straight piece along a wall: a box of `len` from `a` along the wall, `h` high at `y`, `d` deep, its back on the wall. */
function AlongWall({
  side,
  from,
  len,
  y,
  h,
  d,
  material,
}: {
  side: "back" | "left" | "right";
  from: number;
  len: number;
  y: number;
  h: number;
  d: number;
  material: THREE.Material;
}) {
  if (side === "back") {
    return (
      <mesh position={[from + len / 2, y, B + d / 2]} material={material} receiveShadow>
        <boxGeometry args={[len, h, d]} />
      </mesh>
    );
  }
  const at = (side === "left" ? onLeftWall : onRightWall)(from + len / 2, d / 2);
  return (
    <mesh position={[at.x, y, at.z]} rotation-y={at.turn} material={material} receiveShadow>
      <boxGeometry args={[len, h, d]} />
    </mesh>
  );
}

/** Wooden beams under the ceiling, from the back wall toward us, and a plate along the back wall's top. */
export function Beams() {
  const wood = useWood("beam", 0.8);
  const w = 0.17;
  const h = 0.22;
  const mid = (X0 + X1) / 2;
  const xs = [-2, -1, 0, 1, 2].map((k) => mid + k * 1.2);
  const len = F - B + 1.5; // on out past the front, over the camera
  return (
    <group>
      {xs.map((x) => (
        <mesh key={x} position={[x, CEILING_Y - h / 2, B + len / 2]} material={wood}>
          <boxGeometry args={[w, h, len]} />
        </mesh>
      ))}
      {/* the wall plate the beams rest on */}
      <mesh position={[mid, CEILING_Y - 0.11, B + 0.09]} material={wood}>
        <boxGeometry args={[X1 - X0, 0.22, 0.18]} />
      </mesh>
    </group>
  );
}

/** Skirting at the floor and a moulding at the ceiling, along the back wall and both side walls (not across the door). */
export function Trim() {
  const skirting = useWood("skirting", 0.7);
  const moulding = useWood("moulding", 0.8);
  const door = { from: DOOR_ALONG - 0.55, to: DOOR_ALONG + 0.55 };
  const sk = { y: 0.065, h: 0.13, d: 0.03 };
  const mo = { y: CEILING_Y - 0.05, h: 0.1, d: 0.07 };
  return (
    <group>
      {[sk, mo].map((t, i) => {
        const m = i === 0 ? skirting : moulding;
        return (
          <group key={i}>
            <AlongWall side="back" from={X0} len={X1 - X0} {...t} material={m} />
            <AlongWall side="left" from={0} len={SIDE_LEN} {...t} material={m} />
            {i === 0 ? (
              <>
                <AlongWall side="right" from={0} len={door.from} {...t} material={m} />
                <AlongWall side="right" from={door.to} len={SIDE_LEN - door.to} {...t} material={m} />
              </>
            ) : (
              <AlongWall side="right" from={0} len={SIDE_LEN} {...t} material={m} />
            )}
          </group>
        );
      })}
    </group>
  );
}

/** A row of books standing on a shelf, `w` long, from its left end; a few leaning, colours varied. */
function Books({ w, seed }: { w: number; seed: number }) {
  const books = useMemo(() => {
    let s = seed;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const cols = ["#7a2e2a", "#2f4f6f", "#5b6b3a", "#8a6a2f", "#3d3a5a", "#a04a3a", "#2e5a55", "#c9a46a"];
    const out: { x: number; t: number; h: number; c: string; lean: number }[] = [];
    let x = 0;
    while (x < w) {
      const t = 0.025 + r() * 0.03;
      if (x + t > w) break;
      out.push({ x: x + t / 2, t, h: 0.16 + r() * 0.08, c: cols[Math.floor(r() * cols.length)], lean: r() < 0.12 ? (r() - 0.5) * 0.5 : 0 });
      x += t + 0.002;
    }
    return out;
  }, [w, seed]);
  // one draw for the whole row: an instanced box, each book its own size, lean and colour
  const mesh = useMemo(() => {
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 0.15), new THREE.MeshStandardMaterial({ roughness: 0.85 }), books.length);
    const o = new THREE.Object3D();
    const c = new THREE.Color();
    books.forEach((b, i) => {
      o.position.set(b.x, b.h / 2, 0);
      o.rotation.set(0, 0, b.lean);
      o.scale.set(b.t, b.h, 1);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      m.setColorAt(i, c.set(b.c));
    });
    return m;
  }, [books]);
  return <primitive object={mesh} />;
}

/** A small potted plant: a terracotta pot and a round green crown. */
function Plant() {
  return (
    <group>
      <mesh position={[0, 0.06, 0]}>
        <cylinderGeometry args={[0.06, 0.045, 0.12, 14]} />
        <meshStandardMaterial color="#b3623c" roughness={0.9} />
      </mesh>
      {[
        [0, 0.19, 0, 0.09],
        [-0.05, 0.16, 0.02, 0.06],
        [0.05, 0.17, -0.01, 0.065],
      ].map(([x, y, z, r], i) => (
        <mesh key={i} position={[x, y, z]}>
          <sphereGeometry args={[r, 12, 10]} />
          <meshStandardMaterial color="#3f7a3c" roughness={0.9} />
        </mesh>
      ))}
    </group>
  );
}

/** A shelf against the back wall at height `y`: its board, two brackets, and what stands on it. */
function Shelf({ x, y, w, children }: { x: number; y: number; w: number; children?: ReactNode }) {
  const wood = useWood("shelf", 0.8);
  const d = 0.22;
  return (
    <group position={[x, y, B + d / 2]}>
      <mesh material={wood} receiveShadow>
        <boxGeometry args={[w, 0.035, d]} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * (w / 2 - 0.08), -0.08, -d / 2 + 0.05]} material={wood}>
          <boxGeometry args={[0.03, 0.14, 0.1]} />
        </mesh>
      ))}
      <group position={[-w / 2, 0.018, 0]}>{children}</group>
    </group>
  );
}

/** A framed picture on a wall: a wooden frame and a little painted scene. */
function Picture({ w, h, tint }: { w: number; h: number; tint: string }) {
  const tex = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 80;
    const g = c.getContext("2d")!;
    const sky = g.createLinearGradient(0, 0, 0, 80);
    sky.addColorStop(0, tint);
    sky.addColorStop(1, "#f3ead8");
    g.fillStyle = sky;
    g.fillRect(0, 0, 64, 80);
    g.fillStyle = "#3e6b4a";
    g.beginPath();
    g.moveTo(0, 62);
    g.quadraticCurveTo(20, 42, 34, 58);
    g.quadraticCurveTo(48, 46, 64, 60);
    g.lineTo(64, 80);
    g.lineTo(0, 80);
    g.fill();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [tint]);
  const frame = useWood("frame", 0.55);
  return (
    <group>
      <mesh material={frame}>
        <boxGeometry args={[w + 0.06, h + 0.06, 0.025]} />
      </mesh>
      <mesh position={[0, 0, 0.014]}>
        <planeGeometry args={[w, h]} />
        <meshStandardMaterial map={tex} roughness={0.9} />
      </mesh>
    </group>
  );
}

/** What hangs on and stands against the walls: shelves of books and bits, and pictures. */
export function WallThings() {
  // into the corners, clear of the window's curtains (each hangs 0.45 m past the frame)
  const leftOfWindow = { x: X0 + 0.42, w: 0.66 };
  const rightCorner = { x: 10.42, w: 0.8 };
  const jar = useMemo(() => new THREE.MeshStandardMaterial({ color: "#d9e7ef", roughness: 0.2, transparent: true, opacity: 0.75 }), []);
  const candle = useMemo(() => new THREE.MeshStandardMaterial({ color: "#f3ead6", roughness: 0.8, emissive: "#ffcf8a", emissiveIntensity: 0.15 }), []);
  return (
    <group>
      {/* the corner between the fireplace's wall and the window: two shelves, books and a plant */}
      <Shelf x={leftOfWindow.x} y={1.35} w={leftOfWindow.w}>
        <Books w={0.4} seed={7} />
        <group position={[0.53, 0, 0]}>
          <Plant />
        </group>
      </Shelf>
      <Shelf x={leftOfWindow.x} y={1.8} w={leftOfWindow.w}>
        <group position={[0.09, 0, 0]}>
          <mesh position={[0, 0.07, 0]} material={jar}>
            <cylinderGeometry args={[0.05, 0.05, 0.14, 14]} />
          </mesh>
        </group>
        <group position={[0.26, 0.12, -0.04]}>
          <Picture w={0.16} h={0.2} tint="#e8b4a0" />
        </group>
        <group position={[0.38, 0, 0]}>
          <Books w={0.25} seed={19} />
        </group>
      </Shelf>
      {/* high on the right, over the fridge: books and a candle */}
      <Shelf x={rightCorner.x} y={2.25} w={rightCorner.w}>
        <Books w={0.48} seed={31} />
        <mesh position={[0.63, 0.07, 0]} material={candle}>
          <cylinderGeometry args={[0.035, 0.035, 0.14, 12]} />
        </mesh>
      </Shelf>
    </group>
  );
}

/** The doormat inside the door: striped, fringed at its ends. */
export function Doormat() {
  const mat = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 144;
    const g = c.getContext("2d")!;
    g.fillStyle = "#4c6f58";
    g.fillRect(0, 0, 256, 144);
    g.fillStyle = "#ead9bb";
    for (const x of [22, 40, 206, 224]) g.fillRect(x, 0, 9, 144);
    g.fillStyle = "#a8443c";
    g.fillRect(62, 0, 14, 144);
    g.fillRect(180, 0, 14, 144);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshLambertMaterial({ map: t });
  }, []);
  const at = onRightWall(DOOR_ALONG, 0.5);
  return (
    <mesh position={[at.x, 0.008, at.z]} rotation={[-Math.PI / 2, 0, at.turn]} material={mat} receiveShadow raycast={() => null}>
      <planeGeometry args={[1.05, 0.6]} />
    </mesh>
  );
}

/** One Christmas stocking, hung by its cuff from the origin, flat against what is behind it (+z is out). */
function Stocking({ color }: { color: string }) {
  const { geo, sock, cuff } = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(-0.055, 0);
    s.lineTo(0.055, 0);
    s.lineTo(0.055, -0.15);
    s.quadraticCurveTo(0.06, -0.185, 0.12, -0.2);
    s.quadraticCurveTo(0.16, -0.225, 0.13, -0.265);
    s.quadraticCurveTo(0.1, -0.28, 0.03, -0.275);
    s.quadraticCurveTo(-0.06, -0.265, -0.055, -0.19);
    s.closePath();
    return {
      geo: new THREE.ExtrudeGeometry(s, { depth: 0.025, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2, curveSegments: 6 }),
      sock: new THREE.MeshLambertMaterial({ color }),
      cuff: new THREE.MeshLambertMaterial({ color: "#efe3cd" }),
    };
  }, [color]);
  return (
    <group>
      <mesh geometry={geo} material={sock} />
      <mesh position={[0, -0.022, 0.013]} material={cuff}>
        <boxGeometry args={[0.145, 0.06, 0.055]} />
      </mesh>
    </group>
  );
}

/**
 * On the fireplace's mantel shelf (fireplace_part3: its front edge at x 4.58 of the plan, its top at
 * 1.00 m, from z -14.17 to -12.55; all grown with the fireplace): two candles at each end, and a
 * stocking hung either side of the fire, clear of its opening.
 */
export function MantelThings() {
  const k = placeScale("fireplace");
  const turn = placeTurn("fireplace") + Math.PI / 2; // +z out into the room
  const on = (x: number, y: number, z: number): [number, number, number] => {
    const [px, pz] = placePoint("fireplace", x, z);
    return [px, y * k, pz];
  };
  const m = useMemo(
    () => ({
      // (thin things: an ink line either side would leave nothing of them)
      wax: noInk(new THREE.MeshLambertMaterial({ color: "#f1e4c8", emissive: "#ffc27a", emissiveIntensity: 0.18 })),
      flame: new THREE.MeshBasicMaterial({ color: "#ffd98a", toneMapped: false, transparent: true, depthWrite: false }),
      glow: new THREE.SpriteMaterial({ map: cabinTextures().glow, color: "#ffb45a", blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.4, toneMapped: false }),
      brass: new THREE.MeshLambertMaterial({ color: "#c9a24a" }),
    }),
    [],
  );
  // by day the candles burn without a halo
  useFrame(() => {
    m.glow.opacity = 0.4 * (1 - daylight(getHour(), scratch));
  });
  const candles = [
    { z: -14.06, h: 0.2 },
    { z: -13.93, h: 0.13 },
    { z: -12.79, h: 0.13 },
    { z: -12.66, h: 0.2 },
  ];
  return (
    <group>
      {candles.map((c) => (
        <group key={c.z} position={on(4.5, 1.0, c.z)}>
          <mesh position={[0, 0.008, 0]} material={m.brass}>
            <cylinderGeometry args={[0.05, 0.055, 0.016, 16]} />
          </mesh>
          <mesh position={[0, 0.016 + c.h / 2, 0]} material={m.wax}>
            <cylinderGeometry args={[0.028, 0.03, c.h, 14]} />
          </mesh>
          <mesh position={[0, 0.045 + c.h, 0]} scale={[0.6, 1.5, 0.6]} material={m.flame}>
            <sphereGeometry args={[0.022, 8, 8]} />
          </mesh>
          <sprite position={[0, 0.045 + c.h, 0.02]} scale={[0.26, 0.26, 1]} material={m.glow} />
        </group>
      ))}
      {[
        { z: -13.93, color: "#a8443c" },
        { z: -12.8, color: "#4c6f58" },
      ].map((s) => (
        <group key={s.z} position={on(4.595, 0.925, s.z)} rotation-y={turn} scale={1 / HOUSE_SCALE}>
          <Stocking color={s.color} />
        </group>
      ))}
    </group>
  );
}

/** The sun through the window's three panes, as it falls on the floor: slanted patches with clean edges, as a cartoon draws it. */
function paneLightTexture() {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 512;
  const g = c.getContext("2d")!;
  g.fillStyle = "#ffffff";
  // the far edge (under the window) is at the top; the panes lean to the left as they come toward us
  const lean = -150;
  for (const x of [210, 480, 750]) {
    for (const [y0, y1] of [
      [40, 160],
      [190, 470],
    ]) {
      const at = (y: number) => x + (lean * y) / 512;
      g.beginPath();
      g.moveTo(at(y0), y0);
      g.lineTo(at(y0) + 235, y0);
      g.lineTo(at(y1) + 235, y1);
      g.lineTo(at(y1), y1);
      g.closePath();
      g.fill();
    }
  }
  blurCanvas(c, 2.5); // just enough to not look cut with scissors
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const scratch = new THREE.Color();
/** How much daylight comes in at an hour (0 at night), and its colour. */
function daylight(hour: number, out: THREE.Color) {
  const s = (a: number, b: number, x: number) => {
    const k = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return k * k * (3 - 2 * k);
  };
  const k = s(6.6, 8.2, hour) * (1 - s(16.6, 18.2, hour));
  const noon = "#ffc862";
  if (hour < 11) out.set("#ffbf80").lerp(new THREE.Color(noon), s(8, 11, hour));
  else if (hour > 14.5) out.set(noon).lerp(new THREE.Color("#ff9d5c"), s(14.5, 17.5, hour));
  else out.set(noon);
  return k;
}

/**
 * The daylight through the big window: its panes laid on the floor in front of it. Painted on, not
 * added on: a warm patch, not a glow. (There was a faint beam in the air too; it only hazed the room.)
 */
export function WindowLight({ x0, x1 }: { x0: number; x1: number }) {
  const tex = useMemo(paneLightTexture, []);
  const pool = useRef<THREE.MeshBasicMaterial>(null);
  const col = useMemo(() => new THREE.Color(), []);
  useFrame(() => {
    if (!pool.current) return;
    const k = daylight(getHour(), col);
    pool.current.color.copy(col);
    pool.current.opacity = 0.27 * k; // the boards show through: more, and it is a mat, not light
    pool.current.visible = k > 0.01;
  });
  const len = 2.0;
  return (
    // drawn before the soft shadows under him and the furniture, so they fall on it (it washed his out)
    <mesh rotation-x={-Math.PI / 2} position={[(x0 + x1) / 2 - 0.1, 0.004, B + 0.75 + len / 2]} renderOrder={-2} raycast={() => null}>
      <planeGeometry args={[x1 - x0, len]} />
      <meshBasicMaterial ref={pool} map={tex} transparent opacity={0} depthWrite={false} />
    </mesh>
  );
}

// ── curtains ─────────────────────────────────────────────────────────────────

const CURTAIN = {
  /** how far each panel reaches past the frame, and how far it laps over it */
  width: 0.45,
  lap: 0.05,
  /** off the wall, the rod's height over the arch's crown, the hem off the floor */
  out: 0.12,
  above: 0.16,
  hem: 0.03,
  /** the tie-back: its height, and how much of the panel's width it gathers it to */
  tieY: 1.05,
  tieK: 0.32,
  /** at the hem the panel flares back out to this much of its width */
  hemK: 0.55,
  folds: 5,
  depth: 0.05,
  color: "#e8a0a0",
  lining: "#c98484",
  rod: "#3a2a1e",
  brass: "#c9a24a",
};

/**
 * One panel, hung from `top` down to the floor, its fixed edge at `outer` (away from the window)
 * and gathered by a tie-back toward that edge, so it never comes in front of the glass.
 * `dir` is +1 when the window is to the panel's right.
 */
function curtainGeometry(outer: number, dir: 1 | -1, top: number, z: number) {
  const { width, tieY, tieK, hemK, folds, depth, hem } = CURTAIN;
  const cols = 48;
  const rows = 40;
  const g = new THREE.PlaneGeometry(1, 1, cols, rows);
  const p = g.attributes.position as THREE.BufferAttribute;
  const smooth = (a: number, b: number, t: number) => {
    const k = Math.min(1, Math.max(0, (t - a) / (b - a)));
    return k * k * (3 - 2 * k);
  };
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) + 0.5; // 0 at the outer edge, 1 at the window's
    const v = p.getY(i) + 0.5; // 0 at the hem, 1 at the rod
    const y = hem + v * (top - hem);
    // how much of its width the panel spans at this height: full at the rod, pinched at the tie,
    // flaring a little toward the hem
    const above = smooth(tieY, top, y);
    const below = smooth(tieY, hem, y);
    const k = y >= tieY ? tieK + (1 - tieK) * above : tieK + (hemK - tieK) * below;
    // the pinched panel bunches up: deeper folds where it is narrow
    const d = depth * (0.6 + 0.9 * (1 - k)) * (0.5 + 0.5 * Math.sin(Math.PI * Math.min(1, u * 1.15 + 0.05)));
    const fold = Math.sin(u * folds * 2 * Math.PI) * d;
    // the window-side edge swags in a soft curve from the rod down to the tie
    const sag = y >= tieY ? 0.04 * Math.sin(Math.PI * (1 - above)) : 0;
    p.setXYZ(i, outer + dir * (u * width * k + sag * u), y, z + fold + d);
  }
  g.computeVertexNormals();
  return g;
}

/** Floor-length curtains either side of the big window, tied back clear of the glass, on a rod. */
export function Curtains({ x0, x1, crown }: { x0: number; x1: number; crown: number }) {
  // under the plate along the wall's top (Beams): any higher they poke through it
  const top = Math.min(crown + CURTAIN.above, CEILING_Y - 0.22 - 0.05);
  const z = B + CURTAIN.out;
  const leftOuter = x0 + CURTAIN.lap - CURTAIN.width;
  const rightOuter = x1 - CURTAIN.lap + CURTAIN.width;
  const geos = useMemo(
    () => [curtainGeometry(leftOuter, 1, top - 0.03, z), curtainGeometry(rightOuter, -1, top - 0.03, z)],
    [leftOuter, rightOuter, top, z],
  );
  const mats = useMemo(
    () => {
      const cloth = currentRoomLook().paint?.curtain;
      const lining = cloth ? new THREE.Color(cloth).multiplyScalar(0.72) : CURTAIN.lining;
      return {
        cloth: new THREE.MeshLambertMaterial({ color: cloth ?? CURTAIN.color, side: THREE.FrontSide }),
        lining: new THREE.MeshLambertMaterial({ color: lining, side: THREE.BackSide }),
        rod: new THREE.MeshLambertMaterial({ color: CURTAIN.rod }),
        brass: new THREE.MeshLambertMaterial({ color: CURTAIN.brass }),
      };
    },
    [],
  );
  // a short rod over each panel, not one across the arch's glass
  const rods = [
    [leftOuter - 0.08, leftOuter + CURTAIN.width + 0.06],
    [rightOuter - CURTAIN.width - 0.06, rightOuter + 0.08],
  ] as const;
  const rodZ = z + 0.03;
  // where each tie-back holds its panel: a third of the way in from the outer edge
  const tie = (outer: number, dir: 1 | -1) => outer + dir * CURTAIN.width * CURTAIN.tieK * 0.55;
  return (
    <group>
      {geos.map((g, i) => (
        <group key={i}>
          <mesh geometry={g} material={mats.cloth} castShadow={false} receiveShadow />
          <mesh geometry={g} material={mats.lining} />
        </group>
      ))}
      {/* the rod and its finials */}
      {rods.map(([a, b]) => (
        <mesh key={a} position={[(a + b) / 2, top, rodZ]} rotation-z={Math.PI / 2} material={mats.rod}>
          <cylinderGeometry args={[0.018, 0.018, b - a, 10]} />
        </mesh>
      ))}
      {rods.flat().map((x) => (
        <mesh key={x} position={[x, top, rodZ]} material={mats.brass}>
          <sphereGeometry args={[0.04, 12, 8]} />
        </mesh>
      ))}
      {/* the brackets into the wall */}
      {[leftOuter + 0.05, rightOuter - 0.05].map((x) => (
        <mesh key={x} position={[x, top, (B + rodZ) / 2]} material={mats.rod}>
          <boxGeometry args={[0.02, 0.025, rodZ - B]} />
        </mesh>
      ))}
      {/* the tie-backs: a brass band round each gathered panel */}
      {[tie(leftOuter, 1), tie(rightOuter, -1)].map((x) => (
        <mesh key={x} position={[x, CURTAIN.tieY, z + 0.06]} rotation-x={Math.PI / 2} scale={[1, 0.55, 1]} material={mats.brass}>
          <torusGeometry args={[CURTAIN.width * CURTAIN.tieK * 0.6, 0.012, 6, 24]} />
        </mesh>
      ))}
    </group>
  );
}
