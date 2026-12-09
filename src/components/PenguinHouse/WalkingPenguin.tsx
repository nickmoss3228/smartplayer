import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Penguin } from '../Mascot/MascotScene';
import type { MascotAction, MascotExpression } from '../Mascot/mascotClips';
import type { HouseEntry } from '../../config/houseCatalog';
import type { PenguinLook } from '../../config/wardrobeCatalog';
import { CELL } from './houseGrid';
import { findPath, type Cell, type SeatSpot } from './houseWalk';

/**
 * The penguin at home, free to move: a tap on the floor sends him walking
 * there round the furniture, a tap on a seat sends him to hop up and sit on
 * it. A small state machine; the motion itself is moved along every frame.
 *
 *   stand -> walk -> stand
 *                 -> hopUp -> settle (sitDown) -> sit -> rise (standUp) -> hopDown -> walk | stand
 *
 * A new tap mid-way is kept and picked up as soon as he is back on the floor.
 */

export type WalkGoal = { kind: 'floor'; cell: Cell; n: number } | { kind: 'seat'; seat: SeatSpot; n: number };

type Phase = 'stand' | 'walk' | 'hopUp' | 'settle' | 'sit' | 'rise' | 'hopDown';

/** World units a second, matched by eye to the walk clip's stride at his house scale. */
const WALK_SPEED = 0.95;
/** How fast he turns towards where he is going, radians a second. */
const TURN_RATE = 9;
/** Seconds a hop onto (or off) a seat takes, and how high it arcs above the straight line. */
const HOP_TIME = 0.55;
const HOP_ARC = 0.3;
/** He sits a little back from the seat's front edge, so his legs hang over it. */
const SEAT_BACK = 0.12;

const centre = (c: Cell) => new THREE.Vector3((c.x + 0.5) * CELL, 0, (c.z + 0.5) * CELL);
const cellOf = (p: THREE.Vector3): Cell => ({ x: Math.floor(p.x / CELL), z: Math.floor(p.z / CELL) });

function seatPoint(s: SeatSpot) {
  const p = centre(s.seat);
  p.x -= Math.sin(s.facing) * SEAT_BACK;
  p.z -= Math.cos(s.facing) * SEAT_BACK;
  p.y = s.y;
  return p;
}

/** The shortest signed turn from one heading to another. */
const turnTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

const BODY: Record<Exclude<Phase, 'stand'>, MascotAction> = {
  walk: 'walk',
  hopUp: 'jump',
  hopDown: 'jump',
  settle: 'sitDown',
  sit: 'sit',
  rise: 'standUp',
};

interface Props {
  /** Where he stands when the room opens (houseGrid.penguinSpot). */
  home: Cell;
  layout: HouseEntry[];
  goal: WalkGoal | null;
  /** What the page wants while he stands about (idle, sad, a cheer); the walk overrides the body. */
  penguin: { action: MascotAction; expression: MascotExpression; replay: number };
  look?: PenguinLook;
  scale: number;
  /** A floor point (x, z) he turns to face while standing: the camera. */
  lookAt: readonly [number, number];
  onTap: () => void;
  onReady: () => void;
  groupRef: RefObject<THREE.Group | null>;
}

export default function WalkingPenguin({ home, layout, goal, penguin, look, scale, lookAt, onTap, onReady, groupRef }: Props) {
  const [phase, setPhase] = useState<Phase>('stand');
  const [replay, setReplay] = useState(0);
  const m = useRef({
    phase: 'stand' as Phase,
    pos: centre(home),
    heading: Math.atan2(lookAt[0] - (home.x + 0.5) * CELL, lookAt[1] - (home.z + 0.5) * CELL),
    route: [] as THREE.Vector3[],
    hop: { from: new THREE.Vector3(), to: new THREE.Vector3(), t: 0, facing: 0 },
    seat: null as SeatSpot | null,
    /** A tap waiting for him to be back on the floor. */
    pending: null as WalkGoal | null,
  });

  const go = useCallback((next: Phase) => {
    m.current.phase = next;
    setPhase(next);
    setReplay((r) => r + 1);
  }, []);

  // set off towards a goal from where he stands on the floor
  const head = useCallback(
    (g: WalkGoal) => {
      const s = m.current;
      const target = g.kind === 'seat' ? g.seat.approach : g.cell;
      const path = findPath(layout, cellOf(s.pos), target);
      if (!path) return go('stand');
      s.route = path.slice(1).map(centre);
      // already in the cell: still step to its middle (or straight on to the seat)
      if (!s.route.length) s.route = [centre(target)];
      s.seat = g.kind === 'seat' ? g.seat : null;
      go('walk');
    },
    [layout, go],
  );

  // a new tap: go now from the floor, or after getting down from the seat
  const lastTap = useRef(0);
  useEffect(() => {
    if (!goal || goal.n === lastTap.current) return;
    lastTap.current = goal.n;
    const s = m.current;
    if (s.phase === 'stand' || s.phase === 'walk') head(goal);
    else {
      s.pending = goal;
      if (s.phase === 'sit' || s.phase === 'settle') go('rise');
    }
    // goal.n: the same place tapped again is a new goal
  }, [goal, head, go]);

  const onActionEnd = useCallback(
    (action: MascotAction) => {
      const s = m.current;
      if (action === 'sitDown' && s.phase === 'settle') go('sit');
      if (action === 'standUp' && s.phase === 'rise' && s.seat) {
        s.hop = { from: s.pos.clone(), to: centre(s.seat.approach), t: 0, facing: s.heading };
        go('hopDown');
      }
    },
    [go],
  );

  useFrame((_, dt) => {
    const g = groupRef.current;
    if (!g) return;
    const s = m.current;
    const step = Math.min(dt, 0.05);
    let want: number | null = null;

    if (s.phase === 'walk') {
      const next = s.route[0];
      const dx = next.x - s.pos.x;
      const dz = next.z - s.pos.z;
      const dist = Math.hypot(dx, dz);
      const move = WALK_SPEED * step;
      if (dist <= move) {
        s.pos.x = next.x;
        s.pos.z = next.z;
        s.route.shift();
        if (!s.route.length) {
          if (s.seat) {
            s.hop = { from: s.pos.clone(), to: seatPoint(s.seat), t: 0, facing: s.seat.facing };
            go('hopUp');
          } else go('stand');
        }
      } else {
        s.pos.x += (dx / dist) * move;
        s.pos.z += (dz / dist) * move;
      }
      if (dist > 1e-3) want = Math.atan2(dx, dz);
    } else if (s.phase === 'hopUp' || s.phase === 'hopDown') {
      const h = s.hop;
      h.t = Math.min(1, h.t + step / HOP_TIME);
      s.pos.lerpVectors(h.from, h.to, h.t);
      s.pos.y += Math.sin(Math.PI * h.t) * HOP_ARC;
      // up: turn round in the air to sit facing out; down: face where he lands
      want = s.phase === 'hopUp' ? h.facing : Math.atan2(h.to.x - h.from.x, h.to.z - h.from.z);
      if (h.t >= 1) {
        if (s.phase === 'hopUp') go('settle');
        else {
          s.pos.y = 0;
          s.seat = null;
          const p = s.pending;
          s.pending = null;
          if (p) head(p);
          else go('stand');
        }
      }
    } else if (s.phase === 'stand') {
      want = Math.atan2(lookAt[0] - s.pos.x, lookAt[1] - s.pos.z);
    } else if (s.seat) {
      want = s.seat.facing;
    }

    if (want !== null) {
      const d = turnTo(s.heading, want);
      const rate = s.phase === 'stand' ? TURN_RATE * 0.35 : TURN_RATE;
      s.heading += Math.sign(d) * Math.min(Math.abs(d), rate * step);
    }
    g.position.copy(s.pos);
    g.rotation.y = s.heading;
  });

  const standing = phase === 'stand';
  return (
    <group
      ref={groupRef}
      position={m.current.pos}
      rotation-y={m.current.heading}
      scale={scale}
      onClick={(e) => {
        e.stopPropagation();
        onTap();
      }}
    >
      <Penguin
        action={standing ? penguin.action : BODY[phase]}
        expression={penguin.expression}
        replay={standing ? penguin.replay : replay}
        look={look}
        still={false}
        shadow={false}
        onReady={onReady}
        onActionEnd={onActionEnd}
      />
    </group>
  );
}
