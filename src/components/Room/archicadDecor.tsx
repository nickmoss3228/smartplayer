import { useMemo, useRef, type ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { DOOR_ALONG, HOUSE_ROOM, onLeftWall, onRightWall, SPLAY, CEILING_Y } from "./houseLayout";
import { surfaceMaterial } from "./surfaceMaterials";
import { getHour } from "./roomTime";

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
    const m = surfaceMaterial("cabinWood", undefined, key) as THREE.MeshStandardMaterial;
    m.color.multiplyScalar(darken);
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
  const wood = useWood("beam", 0.62);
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
  const skirting = useWood("skirting", 0.5);
  const moulding = useWood("moulding", 0.72);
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
  const pictures = [
    { s: DOOR_ALONG + 1.35, y: 1.55, w: 0.38, h: 0.5, tint: "#9fc3e6" },
    { s: DOOR_ALONG + 2.05, y: 1.65, w: 0.3, h: 0.3, tint: "#f0c08a" },
  ];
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
      {/* pictures on the right wall, past the door */}
      {pictures.map((p) => {
        const at = onRightWall(p.s, 0.02);
        return (
          <group key={p.s} position={[at.x, p.y, at.z]} rotation-y={at.turn}>
            <Picture w={p.w} h={p.h} tint={p.tint} />
          </group>
        );
      })}
    </group>
  );
}

/** The window's three panes, soft-edged, as a picture of the light they let in. */
function paneLightTexture() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const g = c.getContext("2d")!;
  g.filter = "blur(14px)";
  g.fillStyle = "#ffffff";
  const panes = [
    [24, 30, 140, 196],
    [186, 30, 140, 196],
    [348, 30, 140, 196],
  ];
  for (const [x, y, w, h] of panes) {
    g.fillRect(x, y, w, h);
  }
  // the bar across the panes
  g.filter = "blur(8px)";
  g.globalCompositeOperation = "destination-out";
  g.fillRect(0, 92, 512, 12);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** How much daylight comes in at an hour (0 at night), and its colour. */
function daylight(hour: number, out: THREE.Color) {
  const s = (a: number, b: number, x: number) => {
    const k = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return k * k * (3 - 2 * k);
  };
  const k = s(6.6, 8.2, hour) * (1 - s(16.6, 18.2, hour));
  if (hour < 11) out.set("#ffcf98").lerp(new THREE.Color("#fff3df"), s(8, 11, hour));
  else if (hour > 14.5) out.set("#fff3df").lerp(new THREE.Color("#ffb070"), s(14.5, 17.5, hour));
  else out.set("#fff3df");
  return k;
}

/** The daylight through the big window: its panes laid on the floor in front of it, and a faint beam slanting down. */
export function WindowLight({ x0, x1, top }: { x0: number; x1: number; top: number }) {
  const tex = useMemo(paneLightTexture, []);
  const pool = useRef<THREE.MeshBasicMaterial>(null);
  const beam = useRef<THREE.MeshBasicMaterial>(null);
  const col = useMemo(() => new THREE.Color(), []);
  const beamTex = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 4;
    c.height = 128;
    const g = c.getContext("2d")!;
    const gr = g.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0, "rgba(255,255,255,0.0)");
    gr.addColorStop(0.15, "rgba(255,255,255,0.9)");
    gr.addColorStop(1, "rgba(255,255,255,0.0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 4, 128);
    const t = new THREE.CanvasTexture(c);
    return t;
  }, []);
  useFrame(() => {
    const k = daylight(getHour(), col);
    if (pool.current) {
      pool.current.color.copy(col);
      pool.current.opacity = 0.45 * k;
      pool.current.visible = k > 0.01;
    }
    if (beam.current) {
      beam.current.color.copy(col);
      beam.current.opacity = 0.07 * k;
      beam.current.visible = k > 0.01;
    }
  });
  const w = x1 - x0;
  const mid = (x0 + x1) / 2;
  // the pool: on the floor in front of the window seat, the sun a little to the right, so it falls
  // toward us and a touch left
  const poolNear = B + 0.75;
  const poolLen = 2.0;
  const beamTop = { y: top - 0.2, z: B + 0.02 };
  const beamFoot = { y: 0.01, z: poolNear + poolLen * 0.75 };
  const beamLen = Math.hypot(beamTop.y - beamFoot.y, beamFoot.z - beamTop.z);
  const tilt = Math.atan2(beamFoot.z - beamTop.z, beamTop.y - beamFoot.y);
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[mid - 0.25, 0.012, poolNear + poolLen / 2]} renderOrder={2}>
        <planeGeometry args={[w * 0.95, poolLen]} />
        <meshBasicMaterial ref={pool} map={tex} transparent blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh position={[mid - 0.12, (beamTop.y + beamFoot.y) / 2, (beamTop.z + beamFoot.z) / 2]} rotation-x={tilt} renderOrder={2}>
        <planeGeometry args={[w * 0.9, beamLen]} />
        <meshBasicMaterial ref={beam} map={beamTex} transparent blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} toneMapped={false} />
      </mesh>
    </group>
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
  const top = crown + CURTAIN.above;
  const z = B + CURTAIN.out;
  const leftOuter = x0 + CURTAIN.lap - CURTAIN.width;
  const rightOuter = x1 - CURTAIN.lap + CURTAIN.width;
  const geos = useMemo(
    () => [curtainGeometry(leftOuter, 1, top - 0.03, z), curtainGeometry(rightOuter, -1, top - 0.03, z)],
    [leftOuter, rightOuter, top, z],
  );
  const mats = useMemo(
    () => ({
      cloth: new THREE.MeshLambertMaterial({ color: CURTAIN.color, side: THREE.FrontSide }),
      lining: new THREE.MeshLambertMaterial({ color: CURTAIN.lining, side: THREE.BackSide }),
      rod: new THREE.MeshLambertMaterial({ color: CURTAIN.rod }),
      brass: new THREE.MeshLambertMaterial({ color: CURTAIN.brass }),
    }),
    [],
  );
  const rodX0 = leftOuter - 0.08;
  const rodX1 = rightOuter + 0.08;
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
      <mesh position={[(rodX0 + rodX1) / 2, top, rodZ]} rotation-z={Math.PI / 2} material={mats.rod}>
        <cylinderGeometry args={[0.018, 0.018, rodX1 - rodX0, 10]} />
      </mesh>
      {[rodX0, rodX1].map((x) => (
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
