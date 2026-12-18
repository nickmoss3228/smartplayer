import * as THREE from 'three';
import Cabin from './Cabin';
import RoomDoor from './RoomDoor';
import KitchenGlimpse from './KitchenGlimpse';
import Garlands from './Garlands';
import { pitchOf } from './roomGeometry';
import { PLACED } from './furniture';
import { BACK_Z, CABIN_CAMERA, CAMERA_X, CAMERA_Z, DOOR, DOOR_ENTRY, DOOR_OPEN, FIRE_AT, FIREPLACE, HOME, onLeftWall, RIGHT_X, SPOTS, WALK, WINDOW } from './cabinLayout';
import type { LivingShellProps, LivingSpec } from './livingLayout';

/**
 * The log cabin (Cabin.tsx) as a living room for RoomScene: the room on /house.
 */

/** The cabin itself, the open kitchen door with its glimpse of the kitchen, and the string lights. */
function CabinShell({ onFloor, onSpot, onDoor, still, snowing, fire, time }: LivingShellProps) {
  return (
    <>
      <Cabin onFloor={onFloor} onSpot={onSpot} still={still} snowing={snowing} fire={fire} />
      {/* the kitchen door in the right wall, standing open onto a glimpse of the kitchen */}
      <group position={[RIGHT_X, 0, DOOR.z]} rotation-y={-Math.PI / 2}>
        <RoomDoor w={DOOR.w} h={DOOR.h} wreath open={DOOR_OPEN} onTap={onDoor} />
      </group>
      <KitchenGlimpse time={time} still={still} onTap={onDoor} />
      <Garlands still={still} />
    </>
  );
}

/** Up on the window seat, at its front edge, right of the armchair (which would hide him). */
const WINDOW_SEAT_AT = new THREE.Vector3(WINDOW.x + 0.45, WINDOW.seat.h + 0.04, BACK_Z + WINDOW.seat.d - 0.06);

export const CABIN_LIVING: LivingSpec = {
  walk: WALK,
  pieces: PLACED,
  home: HOME,
  entry: DOOR_ENTRY,
  entryFacing: -Math.PI / 2,
  camera: { x: CAMERA_X, z: CAMERA_Z, eye: CABIN_CAMERA.eye, vfov: CABIN_CAMERA.vfov, pitch: pitchOf(CABIN_CAMERA), yaw: 0 },
  fire: {
    spot: SPOTS.fire,
    at: FIRE_AT,
    // he throws the log on from the tree side of the hearth, so he doesn't hide the fire from us
    stoke: onLeftWall(FIREPLACE.s - 0.5, FIREPLACE.hearth.d + 0.42),
  },
  window: {
    at: { x: WINDOW.x, z: BACK_Z },
    // right of the armchair, which would hide him from us in front of the window
    spot: { x: SPOTS.window.x + 0.5, z: SPOTS.window.z + 0.15 },
    snow: {
      from: { x: WINDOW_SEAT_AT.x, z: BACK_Z + WINDOW.seat.d + 0.38 },
      up: WINDOW_SEAT_AT,
      look: { x: WINDOW.x + 0.2, z: BACK_Z - 1 },
    },
  },
  // under the tree, in front of the others (inside the tree's keep-out zone, so he walks round it)
  gift: { at: { x: -1.72, z: -2.62 }, stand: { x: -1.15, z: -2.35 } },
  // in the corner between the hearth and the window, against the back wall (where the tree stood)
  basket: { at: { x: 0.0, z: -4.16 }, facing: 0, stand: { x: 0.2, z: -3.6 } },
  Shell: CabinShell,
};
