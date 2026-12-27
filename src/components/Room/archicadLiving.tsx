import { useMemo, useRef } from "react";
import type { ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import HouseModel, { AtHouse } from "./HouseModel";
import {
  CEILING_Y,
  DOOR_ALONG,
  FIREPLACE,
  HOUSE_ROOM,
  SPLAY as SPLAY_R,
  HOUSE_SCALE,
  houseToRoom,
  onLeftWall,
  onRightWall,
  placePoint,
  placeScale,
  placeTurn,
  type WallSpot,
} from "./houseLayout";
import FairyLights, { hangString, WARM_MULTI, WARM_WHITE } from "./FairyLights";
import { Fire, Lamp } from "./Cabin";
import { cabinTextures } from "./cabinTextures";
import Outside from "./Outside";
import Snow from "./Snow";
import { BACK_Z, CABIN_CAMERA, CAMERA_Z, WINDOW } from "./cabinLayout";
import { lightNow, useDayLight } from "./useDayLight";
import { TIME_LIGHT } from "./roomTime";
import { surfaceMaterial } from "./surfaceMaterials";
import { currentRoomLook } from "./roomLooks";
import { pitchOf, type Floor } from "./roomGeometry";
import PLACEMENT from "./placement.archicad.json";
import { Beams, Curtains, Doormat, MantelThings, Trim, WallThings, WindowLight } from "./archicadDecor";
import type { PlacedFurniture } from "./furniture";
import type { LivingShellProps, LivingSpec } from "./livingLayout";

/**
 * The house drawn in ArchiCAD (HouseModel.tsx, made a trapezium by houseLayout.ts) as a living
 * room for RoomScene: the room on /house-archicad, laid out as the user's sketch has it.
 *   - the back wall: the big window; the kitchen's retro fridge (the milk) in the corner right of
 *     it (there is no kitchen here: the model's own fridge is hidden);
 *   - the left wall, turned toward us: the fireplace (the model's) in the back corner, the
 *     cabin's fire in it;
 *   - near the fire, turned to it: the cabin's leather armchair in dark green (the model's wing
 *     chair is too narrow to sit him in) and a small coffee table in front of it on an oval
 *     carpet beside the fireplace; nothing stands between us and the fire while he sits (the
 *     user's changes); the fireplace's shelf white, its footing black, no glass door;
 *   - the cabin's tree against the left wall, left of the fireplace as we see it;
 *   - the right wall, turned toward us: the door (it leads nowhere).
 * String lights hang on the back wall, the mantel and round the window; a lamp on each side wall.
 *
 * Places are worked out from the house's own metres (houseLayout.ts), so moving a piece there
 * moves where he walks round it, sits on it and taps it.
 */

/** A point of the plan (metres) on the game's floor. */
const floorAt = (x: number, z: number): Floor => {
  const [rx, , rz] = houseToRoom(x, 0, z);
  return { x: rx, z: rz };
};
const B = HOUSE_ROOM.back;

// ── the room's own drawing ──

/**
 * This room's share of the day clock's light. The cabin's daylight (roomTime.ts) is mostly sky light
 * all round; in here, with a big window and lighter surfaces, that lit everything alike and it all
 * seemed to glow. A cartoon is lit from one side: by day the all-round light drops, and a strong
 * golden sun (the `fill` light, from up on our left like his own cartoon key light, TOON_KEY) gives
 * every thing a lit side and a shaded one.
 *
 * Night is properly darker than evening (they looked alike): the sky's light falls to half, and the
 * fire, the lamps and the tree carry the room.
 *
 * `sunny`: 0 from dusk to dawn, 1 at midday. `deep`: 0 at dusk and by day, 1 at night.
 */
const DUSK = TIME_LIGHT.evening.ambient;
const DUSK_AMBIENT = 1.25;
const DAY_AMBIENT = 0.95;
const DAY_SUN = 1.7;
const DAY_SUN_COLOR = new THREE.Color("#ffcf7d");
const FILL_GAIN = 0.8;
const KEY_AT: [number, number, number] = [-2.4, 3.2, 2.4];
const share = (x: number) => Math.min(1, Math.max(0, x));
const deep = (a: number) => share((DUSK - a) / (DUSK - TIME_LIGHT.night.ambient));
const sunny = (a: number) => share((a - DUSK) / (TIME_LIGHT.afternoon.ambient - DUSK));
const ambientHere = (a: number) => (DUSK_AMBIENT + (DAY_AMBIENT - DUSK_AMBIENT) * sunny(a)) * (1 - 0.5 * deep(a));
const fillHere = (fill: number, a: number) => fill * FILL_GAIN * (1 - 0.35 * deep(a)) + DAY_SUN * sunny(a);

/** The day clock's light, as in the cabin: the sky all round, a fill from our side, the sun or the moon. */
function DayLights() {
  const L = useMemo(lightNow, []);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const sun = useRef<THREE.DirectionalLight>(null);
  const fill = useRef<THREE.DirectionalLight>(null);
  useDayLight((l) => {
    hemi.current?.color.copy(l.sky);
    hemi.current?.groundColor.copy(l.ground);
    if (hemi.current) hemi.current.intensity = ambientHere(l.ambient);
    if (sun.current) {
      sun.current.color.copy(l.sun);
      sun.current.intensity = l.sunI;
      sun.current.position.copy(l.sunAt);
    }
    if (fill.current) {
      fill.current.color.copy(l.fill).lerp(DAY_SUN_COLOR, sunny(l.ambient));
      fill.current.intensity = fillHere(l.fillI, l.ambient);
    }
  });
  return (
    <>
      <hemisphereLight ref={hemi} args={[L.sky, L.ground, ambientHere(L.ambient)]} />
      <directionalLight
        ref={fill}
        position={KEY_AT}
        color={L.fill}
        intensity={fillHere(L.fillI, L.ambient)}
      />
      <directionalLight
        ref={sun}
        position={L.sunAt}
        color={L.sun}
        intensity={L.sunI}
      />
    </>
  );
}

/**
 * The ArchiCAD fireplace ("Камин 27") is a marble block on the left wall (x 3.86–4.66 m in the
 * plan) with a firebox facing the room (+x): its opening is z −13.72…−13.00, y 0.10…0.78, behind a
 * glass door at x 4.50, and only 8 cm deep. ArchiCAD fills it with a flat flame picture (parts 8
 * and 9), hidden here; the cabin's fire burns in its place, squeezed to that depth, on a sooty
 * back. These are plan coordinates: placePoint moves them to where the fireplace now stands (and
 * grows them with it; heights grow by placeScale).
 */
const FIREBOX = { x: 4.415, front: 4.49, z: -13.36, y: 0.1, w: 0.72, h: 0.68 };
/**
 * Not drawn: ArchiCAD's flame picture, and the fireplace's glass door with its two iron posts (the
 * user's: an open fire); the front wall (the camera stands where it is, looking in);
 * the sofa, the wing chair and the fridge (the cabin's armchair and the kitchen's fridge stand in);
 * the sloped roof (a flat ceiling instead, CEILING_Y).
 */
const HIDDEN = [
  "roof",
  "fireplace_part5",
  "fireplace_part6",
  "fireplace_part7",
  "fireplace_part8",
  "fireplace_part9",
  "wall_3",
  "sofa",
  "armchair",
  "fridge",
];

/**
 * The chimney: the stone stack the fireplace's hood narrows into, carried on up through the
 * ceiling, so the fireplace reads as one, as the cabin's does. ArchiCAD's hood (fireplace_part4)
 * stops at 1.6 m (plan) as a slab only 16 cm deep; the stack is stouter than that and starts a
 * little below the hood's top, so the hood's slope runs into it. Plan metres, grown with the
 * fireplace (placeScale); against the wall at x 3.855, centred on the firebox (z −13.36).
 */
const CHIMNEY = { wall: 3.855, depth: 0.26, width: 0.56, z: -13.36, from: 1.45 };

function Chimney() {
  const k = placeScale("fireplace");
  const depth = CHIMNEY.depth * k;
  const width = CHIMNEY.width * k;
  const y0 = CHIMNEY.from * k;
  const y1 = CEILING_Y + 0.05; // into the ceiling, no gap at its top
  const [x, z] = placePoint("fireplace", CHIMNEY.wall + CHIMNEY.depth / 2, CHIMNEY.z);
  const mat = useMemo(() => surfaceMaterial("fireplaceStone", [depth, y1 - y0], "chimney"), [depth, y0, y1]);
  return (
    <mesh position={[x, (y0 + y1) / 2, z]} rotation-y={placeTurn("fireplace")} material={mat}>
      <boxGeometry args={[depth, y1 - y0, width]} />
    </mesh>
  );
}

function HouseFire({ fire, still }: { fire: number; still: boolean }) {
  const T = cabinTextures();
  const { x, front, z } = FIREBOX;
  const k = placeScale("fireplace");
  const [y, w, h] = [FIREBOX.y * k, FIREBOX.w * k, FIREBOX.h * k];
  const turn = placeTurn("fireplace") + Math.PI / 2; // +z of the fire is out into the room
  const deep = (front - x) * k;
  const [bx, bz] = placePoint("fireplace", x + 0.002, z);
  const [fx, fz] = placePoint("fireplace", (x + front) / 2, z);
  return (
    <>
      {/* the firebox's sooty inside: its back, two sides and top, standing a centimetre clear of the
          model's stone behind them (2 mm was too close: the two could flicker through each other) */}
      <group position={[bx, y, bz]} rotation-y={turn}>
        <mesh position={[0, h / 2, 0.012]}>
          <planeGeometry args={[w, h]} />
          <meshBasicMaterial map={T.firebox} toneMapped={false} />
        </mesh>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * (w / 2 - 0.01), h / 2, deep / 2]} rotation-y={(-s * Math.PI) / 2}>
            <planeGeometry args={[deep, h]} />
            <meshBasicMaterial map={T.firebox} color="#8a6a58" toneMapped={false} />
          </mesh>
        ))}
        <mesh position={[0, h - 0.01, deep / 2]} rotation-x={Math.PI / 2}>
          <planeGeometry args={[w, deep]} />
          <meshBasicMaterial color="#1c0e08" toneMapped={false} />
        </mesh>
      </group>
      <AtHouse at={[fx, y, fz]} turn={turn}>
        <group scale={k}>
          <Fire
            still={still}
            fire={fire}
            depth={0.3}
            lightAt={[0, 0.32, 0.25]}
            aimAt={[0, -0.5, 2.5]}
          />
        </group>
      </AtHouse>
    </>
  );
}

/**
 * A wall lamp on each side wall, 2 m up, lit from dusk to dawn: on the left past the fireplace,
 * on the right between the back corner and the door (the back wall has the tree and the fridge).
 */
// the left one between the fireplace and the tree
const LAMP_SPOTS: readonly WallSpot[] = [onLeftWall(2.7), onRightWall(0.6)];
const LAMP_Y = 2.0;

/** The big window's arch (window_big): straight sides to SPRING, a segmental arch over them to the crown. */
const ARCH = {
  x0: 6.02,
  x1: 9.52,
  sill: 0.3,
  spring: 2.35,
  crown: 2.8,
  wallZ: HOUSE_ROOM.back,
};

/** The string lights, in house metres: along the back wall, the mantel's edge, round the big window. */
function houseStrings() {
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  // the back wall, high up, swagging between nails
  const by = 3.05;
  const bz = ARCH.wallZ + 0.08;
  const { x0, x1 } = HOUSE_ROOM;
  const back = hangString(
    [0, 0.25, 0.5, 0.75, 1].map((k) =>
      v(x0 + 0.15 + k * (x1 - x0 - 0.3), by, bz),
    ),
    0.13,
    0.16,
  );
  // the mantel shelf (fireplace_part3: x to 4.58, y 0.92–1.00, z −14.17…−12.55), along its front edge
  const mx = 4.6;
  const my = 0.905 * placeScale("fireplace");
  const onMantel = (z: number) => {
    const [x, zz] = placePoint("fireplace", mx, z);
    return v(x, my, zz);
  };
  const mantel = hangString(
    [onMantel(-14.12), onMantel(-13.36), onMantel(-12.6)],
    0.12,
    0.08,
  );
  // the window: up one side, over the arch, down the other, 6 cm outside the frame
  const m = 0.06;
  const cx = (ARCH.x0 + ARCH.x1) / 2;
  const r = (ARCH.x1 - ARCH.x0) / 2 + m;
  const rise = ARCH.crown - ARCH.spring + m;
  const z = ARCH.wallZ + 0.05;
  const step = 0.13;
  const ring: THREE.Vector3[] = [];
  for (let y = ARCH.sill + 0.06; y < ARCH.spring; y += step)
    ring.push(v(cx - r, y, z));
  const n = Math.round((Math.PI * Math.max(r, rise)) / step);
  for (let k = 0; k <= n; k++) {
    const a = Math.PI - (k / n) * Math.PI;
    ring.push(v(cx + Math.cos(a) * r, ARCH.spring + Math.sin(a) * rise, z));
  }
  for (let y = ARCH.spring - step; y > ARCH.sill + 0.05; y -= step)
    ring.push(v(cx + r, y, z));
  // the lights are made in penguin heights (bulb sizes, sag): hand them the points in those
  const toRoom = (pts: THREE.Vector3[]) =>
    pts.map((p) => p.multiplyScalar(HOUSE_SCALE));
  return { back: toRoom(back), mantel: toRoom(mantel), ring: toRoom(ring) };
}

/** Where the snow is seen from: the big window, in the game's units. */
const SNOW_WINDOW = {
  x: WINDOW.x,
  w: (ARCH.x1 - ARCH.x0) * HOUSE_SCALE,
  sill: ARCH.sill * HOUSE_SCALE,
  wallZ: BACK_Z,
};

/**
 * The round rug in front of the fireplace, under the coffee table and the armchair (metres: middle,
 * diameter): a warm red one with cream and green rings and a snowflake in the middle, painted on a
 * canvas. A little thickness, and a rolled edge.
 */
const CARPET = { x: 5.2, z: B + 2.5, size: 2.4 };
const RUG_OWN = { red: "#a8443c", deep: "#7f2f2c", cream: "#ead9bb", green: "#4c6f58" };
/** The rug's wools in the room's look now. */
const rugColors = () => {
  const rug = currentRoomLook().paint?.rug;
  return rug ? { red: rug.field, deep: rug.edge, cream: RUG_OWN.cream, green: rug.ring } : RUG_OWN;
};

function rugTexture() {
  const RUG = rugColors();
  const S = 1024;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d")!;
  g.fillStyle = RUG.red;
  g.fillRect(0, 0, S, S);
  g.translate(S / 2, S / 2);
  const R = S / 2;
  const ring = (r: number, w: number, color: string) => {
    g.strokeStyle = color;
    g.lineWidth = w * R;
    g.beginPath();
    g.arc(0, 0, r * R, 0, Math.PI * 2);
    g.stroke();
  };
  ring(0.95, 0.1, RUG.deep);
  ring(0.875, 0.035, RUG.cream);
  ring(0.78, 0.1, RUG.green);
  ring(0.69, 0.025, RUG.cream);
  // a zigzag round the green ring, and little diamonds inside it
  g.strokeStyle = RUG.cream;
  g.lineWidth = 0.02 * R;
  g.lineJoin = "round";
  g.beginPath();
  const n = 48;
  for (let k = 0; k <= n * 2; k++) {
    const a = (k / (n * 2)) * Math.PI * 2;
    const r = (k % 2 ? 0.808 : 0.752) * R;
    g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.stroke();
  g.fillStyle = RUG.cream;
  for (let k = 0; k < 16; k++) {
    g.save();
    g.rotate((k / 16) * Math.PI * 2);
    g.translate(0.585 * R, 0);
    g.rotate(Math.PI / 4);
    const d = 0.045 * R;
    g.fillRect(-d / 2, -d / 2, d, d);
    g.restore();
  }
  // the snowflake: six arms, each with two pairs of barbs
  g.lineCap = "round";
  g.lineWidth = 0.032 * R;
  for (let k = 0; k < 6; k++) {
    g.save();
    g.rotate((k / 6) * Math.PI * 2 + Math.PI / 2);
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0.42 * R, 0);
    for (const at of [0.18, 0.3]) {
      const l = at === 0.18 ? 0.12 : 0.09;
      for (const s of [-1, 1]) {
        g.moveTo(at * R, 0);
        g.lineTo((at + l * 0.7) * R, s * l * 0.75 * R);
      }
    }
    g.stroke();
    g.restore();
  }
  // the weave: fine rows, so it reads as wool rather than print
  g.globalAlpha = 0.07;
  g.lineCap = "butt";
  g.lineWidth = 2;
  g.strokeStyle = "#2a0f0c";
  for (let r = 6; r < R; r += 6) {
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function Carpet() {
  const { body, rim } = useMemo(
    () => ({
      // (held down a little: right under the fire, its cream and red burned out)
      body: new THREE.MeshLambertMaterial({ map: rugTexture(), color: "#c9bfb6" }),
      rim: new THREE.MeshLambertMaterial({ color: rugColors().deep }),
    }),
    [],
  );
  const [x, , z] = houseToRoom(CARPET.x, 0, CARPET.z);
  const r = (CARPET.size / 2) * HOUSE_SCALE;
  const h = 0.014; // its thickness (penguin heights): thin, or his feet and his shadow sink into it
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, h, 0]} rotation-x={-Math.PI / 2} material={body} receiveShadow>
        <circleGeometry args={[r - h * 0.6, 96]} />
      </mesh>
      {/* the rolled edge: a soft round rim all the way round */}
      <mesh position={[0, h * 0.5, 0]} rotation-x={-Math.PI / 2} material={rim} receiveShadow>
        <torusGeometry args={[r - h * 0.6, h * 0.56, 10, 96]} />
      </mesh>
    </group>
  );
}

/** The string lights (houseStrings): off for now (the user's); true brings them back. */
const STRING_LIGHTS: boolean = false;

function ArchicadShell({
  onFloor,
  onSpot,
  onDoor,
  still,
  snowing,
  fire,
}: LivingShellProps) {
  const strings = useMemo(houseStrings, []);
  const onElement = (name: string, e: ThreeEvent<MouseEvent>) => {
    // (the carpet lies over the floor: a tap there is a tap on the floor too)
    if (name === "floor") onFloor(e.point);
    else if (name === "fireplace") onSpot("fire");
    else if (name === "window_big") onSpot("window");
    else if (name === "door_1") onDoor();
    else return false;
    return true;
  };
  return (
    <>
      <DayLights />
      <Outside still={still} />
      <Snow still={still} heavy={snowing} win={SNOW_WINDOW} />
      <HouseModel hide={HIDDEN} onElement={onElement} ceiling={CEILING_Y}>
        <HouseFire fire={fire} still={still} />
        <Chimney />
        {/* the finishing: beams, trim, shelves and pictures, and the daylight at the window (archicadDecor.tsx) */}
        <Beams />
        <Trim />
        <WallThings />
        <MantelThings />
        <Doormat />
        <WindowLight x0={ARCH.x0} x1={ARCH.x1} />
        {/* curtains either side, tied back clear of the glass */}
        <Curtains x0={ARCH.x0} x1={ARCH.x1} crown={ARCH.crown} />
        {/* the lamp by the fireplace glows but throws no light of its own: the fire lights that
            corner, and every real light costs every lit pixel */}
        {LAMP_SPOTS.map((l, i) => (
          <AtHouse key={l.x} at={[l.x, LAMP_Y, l.z]} turn={l.turn}>
            <Lamp x={0} y={0} z={0} light={i !== 0} />
          </AtHouse>
        ))}
        {STRING_LIGHTS && (
          <AtHouse at={[0, 0, 0]}>
            <FairyLights
              points={strings.back}
              palette={WARM_MULTI}
              pattern="twinkle"
              wire
              bulb={0.011}
              halo={0.1}
              seed={3}
              still={still}
            />
            <FairyLights
              points={strings.mantel}
              palette={WARM_WHITE}
              pattern="twinkle"
              wire
              bulb={0.01}
              halo={0.09}
              seed={11}
              still={still}
            />
            <FairyLights
              points={strings.ring}
              palette={WARM_MULTI}
              pattern="chase"
              wire
              bulb={0.011}
              halo={0.1}
              seed={21}
              still={still}
            />
          </AtHouse>
        )}
      </HouseModel>
      <group onClick={(e) => (e.stopPropagation(), onFloor(e.point))}>
        <Carpet />
      </group>
    </>
  );
}

// ── the layout ──

/**
 * The Christmas tree (the small one: 1.1 m across), tucked into the back-left corner between the
 * back wall and the fireplace's end, its branches just clear of both.
 */
/** The cabin's armchair (dark green), near the fire and turned toward it, so the fire is in the picture while he sits. */
// left of the window seat's end (it stood at 6.3, B + 1.6, in front of the seat), on the rug, facing the fire
const ARMCHAIR = { ...floorAt(5.3, B + 2.0), rot: -1.0 };
/**
 * The Christmas tree, the cabin's full-size one (1.5 times the small one we had; 1.7 m across at
 * its foot), right beside the fridge on its left, before the window's right side. He opens the
 * fridge from in front (cornerFridge), not from its left.
 */
// (Dec 18: moved from beside the fridge to the left wall, left of the fireplace as we see it,
// past the coffee table toward us; 0.95 m out so its 1.7 m foot clears the wall)
const TREE_AT = onLeftWall(FIREPLACE.s + 2.3, 0.95);
const TREE = floorAt(TREE_AT.x, TREE_AT.z);
/**
 * The small coffee table: in front of the armchair, beside the fireplace on its left as we see it
 * (toward us along the wall), its long side along the wall; it leaves the fire in view.
 */
const TABLE_AT = onLeftWall(FIREPLACE.s + 1.1, FIREPLACE.front + 0.57);
const TABLE = { ...floorAt(TABLE_AT.x, TABLE_AT.z), rot: TABLE_AT.turn };
/** The kitchen's fridge (0.79 × 0.74 m), in the back-right corner right of the window. */
const FRIDGE = floorAt(HOUSE_ROOM.x1 - 0.46, B + 0.42);

/** The hall stand (HallStand.tsx): just past the door, towards us. */
const STAND_AT = onRightWall(DOOR_ALONG + 1.08, 0.23);

/** The furniture he walks round (the model draws the fireplace). The armchair first: "sit" goes to it. */
const PIECES_DRAWN: readonly PlacedFurniture[] = [
  { id: "armchair", kind: "greenArmchair", ...ARMCHAIR },
  {
    id: "fireplace",
    kind: "bigHearth",
    ...floorAt(...placePoint("fireplace", 4.26, -13.36)),
    rot: placeTurn("fireplace") + Math.PI / 2,
  },
  { id: "fridge", kind: "cornerFridge", ...FRIDGE, rot: 0 },
  { id: "table", kind: "coffeeTable", ...TABLE },
  // the window seat, built in under the big window across its whole width (WindowSeat.tsx)
  { id: "windowSeat", kind: "windowSeat", ...floorAt((ARCH.x0 + ARCH.x1) / 2, B + 0.275), rot: 0 },
  { id: "tree", kind: "tree", ...TREE, rot: 0 },
  // on the right wall between the door and the side window, its back to the wall
  { id: "hallStand", kind: "hallStand", ...floorAt(STAND_AT.x, STAND_AT.z), rot: STAND_AT.turn },
];

/**
 * Where the developer placed them with the placement tool (the dev-only "Расстановка" button on
 * /house-archicad, PlacementEditor.tsx), in the game's units: each piece saved there stands there
 * instead of where it is drawn above.
 */
const SAVED = PLACEMENT as { pieces?: Record<string, { x: number; z: number; rot?: number }> };
const PIECES_PLACED: readonly PlacedFurniture[] = PIECES_DRAWN.map((p) => {
  const o = SAVED.pieces?.[p.id];
  return o ? { ...p, x: o.x, z: o.z, rot: o.rot ?? p.rot } : p;
});

/** How far in from the walls he keeps, and how deep into the room he goes (metres; the room is 5.05 deep). */
const PAD = 0.36;
const WALK_DEPTH = 3.6;

/** Where he can walk: the trapezium inside the walls, from the back wall to WALK_DEPTH. */
const WALK: readonly Floor[] = (() => {
  const side = (d: number, sign: -1 | 1) => {
    // the wall's line at depth d, moved PAD in across it
    const x = sign < 0 ? HOUSE_ROOM.x0 : HOUSE_ROOM.x1;
    const lean = d * Math.tan(SPLAY_R) - PAD / Math.cos(SPLAY_R);
    return floorAt(x + sign * lean, B + d);
  };
  return [
    side(WALK_DEPTH, -1),
    side(WALK_DEPTH, 1),
    side(PAD, 1),
    side(PAD, -1),
  ];
})();

/** In front of the fireplace: `out` metres from its face, `along` the wall from its middle (-: toward the back corner). */
const atFire = (out: number, along: number) => {
  const p = onLeftWall(FIREPLACE.s + along, FIREPLACE.front + out);
  return floorAt(p.x, p.z);
};

const WINDOW_LOOK = { x: WINDOW.x + 0.2, z: BACK_Z - 1 };
/** Nose to the glass, at the window's left side (the tree is before its right side). */
// He looks out from up on the window seat, standing on its cushion between the two heaps of pillows.
const SEAT_NOW = PIECES_PLACED.find((p) => p.id === "windowSeat")!;
const AT_WINDOW = { x: SEAT_NOW.x - 0.25, z: SEAT_NOW.z + 0.75 }; // where he hops up from
const ON_SEAT = new THREE.Vector3(AT_WINDOW.x, 0.45, SEAT_NOW.z + 0.06);
// on the floor by the armchair, on its window side (it stood left of the fireplace, where the
// tree is now). Game units, not plan metres: placed by eye against the armchair's saved spot.
const BASKET = { x: 0.55, z: -2.85, turn: 0 };
// he stands beside it, on its window side, so his bend over it shows side-on (from in front
// of it, his back was to us)
const BASKET_STAND = { x: 1.2, z: -2.8 };
// the present: on the tree's room side; he stands a little further in, toward the fire
const GIFT = onLeftWall(FIREPLACE.s + 2.3, 1.75);
const GIFT_STAND = onLeftWall(FIREPLACE.s + 2.0, 2.45);
const ENTRY = onRightWall(DOOR_ALONG, 0.65);

/**
 * The camera: placed as in the cabin (/house, cabinLiving.tsx): at his head's height (1 penguin up),
 * looking almost level down the room with a 40 degree lens, standing as far from the back wall as
 * the cabin's does, sliding sideways after him. The ceiling (CEILING_Y, lowered for it) shows
 * across the top of the picture, as the cabin's beams do.
 */
const CAMERA = (() => {
  const [, , back] = houseToRoom(0, 0, B);
  const mid = (HOUSE_ROOM.x0 + HOUSE_ROOM.x1) / 2;
  // from the fireplace on the left to the door on the right
  const [x0] = houseToRoom(mid - 3.0, 0, 0);
  const [x1] = houseToRoom(mid + 3.4, 0, 0);
  return {
    x: [x0, x1] as const,
    z: back + (CAMERA_Z - BACK_Z), // as far from the back wall as the cabin camera stands from its own
    eye: CABIN_CAMERA.eye,
    vfov: CABIN_CAMERA.vfov,
    pitch: pitchOf(CABIN_CAMERA),
    yaw: 0,
  };
})();

export const ARCHICAD_LIVING: LivingSpec = {
  walk: WALK,
  pieces: PIECES_PLACED,
  // in the middle of the room, in front of the armchair
  home: floorAt(7.9, B + 2.5),
  // the open floor in the middle, in front of the log basket and clear of the armchair
  stage: { x: [0.9, 3.0], z: -2.1 },
  // any nearer to us and his feet are behind the buttons (he may still pass there, round the armchair)
  front: -1.68,
  // just inside the door in the right wall (where he'd come in)
  entry: floorAt(ENTRY.x, ENTRY.z),
  entryFacing: ENTRY.turn,
  camera: CAMERA,
  fire: {
    // (both spots in game units, by eye: the open floor before the hearth, between the coffee table
    // and the armchair where they were placed. They must be clear of the furniture's margins: a spot
    // inside one has no way round it, and he walked through the armchair to get there)
    spot: { x: -1.1, z: -1.88 },
    at: atFire(-0.3, 0),
    // a step to the right of the fire as we see it, on our side of the armchair: he, the log's
    // arc and the flames all show
    stoke: { x: -0.95, z: -1.8 },
    // the fire is behind him from here: half turned, his face (and the cheer) still shows
    turn: 0.5,
  },
  window: {
    at: { x: WINDOW.x, z: BACK_Z },
    spot: AT_WINDOW,
    up: ON_SEAT,
    snow: { from: AT_WINDOW, up: ON_SEAT, look: WINDOW_LOOK },
  },
  // under the tree, on its room side; he stands in front of it
  gift: {
    at: floorAt(GIFT.x, GIFT.z),
    stand: floorAt(GIFT_STAND.x, GIFT_STAND.z),
  },
  // on the floor beside the armchair, on its window side
  basket: {
    at: { x: BASKET.x, z: BASKET.z },
    facing: BASKET.turn,
    stand: BASKET_STAND,
  },
  // no kitchen: the milk is in the fridge here
  kitchen: false,
  Shell: ArchicadShell,
};
