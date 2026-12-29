// pages/ShopPictures.tsx: the shop's furniture one piece at a time on a clear background
// (dev only, /shop-pictures?item=stove), to take the pictures in assets/house/shop from.
// ?room=cabin|stove|full|big shows a whole room without the buttons; &empty without him,
// &hour=19 at that time of day.

import { Suspense, useMemo } from 'react';
import { Canvas } from '@react-three/fiber';
import RoomScene from '../components/Room/RoomScene';
import { setHour } from '../components/Room/roomTime';
import { ARCHICAD_LIVING } from '../components/Room/archicadLiving';
import { cabinLiving } from '../components/Room/cabinLiving';
import { Fireplace, Picture, Rug } from '../components/Room/Cabin';
import Stove from '../components/Room/Stove';
import Armchair from '../components/Room/Armchair';
import ChristmasTree from '../components/Room/ChristmasTree';
import CoffeeTable from '../components/Room/CoffeeTable';
import FairyLights, { hangString, WARM_MULTI } from '../components/Room/FairyLights';
import { Chair } from '../components/Room/KitchenTable';
import { Crate, WovenMat } from '../components/Room/cabinExtras';
import { FIREPLACE, LEFT_ANGLE, onLeftWall, PICTURE, RUG } from '../components/Room/cabinLayout';
import { SHOP_ITEMS, type Placed } from '../config/houseShop';
import * as THREE from 'three';

const nothing = () => {};
/** Nothing of the app in the picture, not even its background. */
const HIDE = 'html,body{background:transparent!important}body *{visibility:hidden}#shot,#shot *{visibility:visible}';

/** A piece that knows its place on the left wall, taken back to the middle and turned to us. */
function OffWall({ s, children }: { s: number; children: React.ReactNode }) {
  const at = onLeftWall(s, 0);
  return (
    <group rotation-y={-LEFT_ANGLE}>
      <group position={[-at.x, 0, -at.z]}>{children}</group>
    </group>
  );
}

function Garland() {
  const points = useMemo(() => [0.95, 0.6, 0.25].flatMap((y) => hangString([-0.62, 0, 0.62].map((x) => new THREE.Vector3(x, y, 0)), 0.16, 0.12)), []);
  return <FairyLights points={points} palette={WARM_MULTI} pattern="twinkle" wire bulb={0.026} halo={0.16} seed={3} still />;
}

/** The piece, how much of it the picture takes (heights), the middle of it, how far round and up we stand. */
const VIEWS: Record<string, { draw: () => React.JSX.Element; size: number; y: number; turn?: number; up?: number }> = {
  stove: { draw: () => <OffWall s={FIREPLACE.s}><Stove onTap={nothing} still /></OffWall>, size: 1.5, y: 0.6, turn: 0.45 },
  fireplace: { draw: () => <OffWall s={FIREPLACE.s}><Fireplace onSpot={nothing} still /></OffWall>, size: 2.35, y: 1, turn: 0.35 },
  chair: { draw: () => <Chair />, size: 1.05, y: 0.45, turn: -0.5 },
  armchair: { draw: () => <Armchair />, size: 1.35, y: 0.46, turn: -0.5 },
  mat: { draw: () => <WovenMat x={0} z={0} />, size: 1.25, y: 0, up: 0.75 },
  rug: { draw: () => <group position={[-RUG.x, 0, -RUG.z]}><Rug /></group>, size: 2.1, y: 0, up: 0.75 },
  crate: { draw: () => <Crate />, size: 0.72, y: 0.15, turn: -0.5 },
  coffeeTable: { draw: () => <CoffeeTable />, size: 0.85, y: 0.18, turn: -0.5 },
  picture: { draw: () => <OffWall s={PICTURE.s}><Picture /></OffWall>, size: 0.52, y: PICTURE.y, up: 0.02 },
  garland: { draw: () => <Garland />, size: 1.5, y: 0.6, up: 0 },
  tree: { draw: () => <ChristmasTree still />, size: 2.25, y: 0.95 },
};

const FULL: Placed = { heat: 'fireplace', seat: 'armchair', rug: 'rug', table: 'coffeeTable', picture: 'picture', garland: 'garland', tree: 'tree' };
const ROOMS: Record<string, Placed> = { cabin: {}, stove: { heat: 'stove', seat: 'chair', rug: 'mat', table: 'crate' }, full: FULL };
const EVERYTHING = SHOP_ITEMS.map((i) => i.id);

export default function ShopPictures() {
  const params = new URLSearchParams(window.location.search);
  const room = params.get('room');
  if (room) {
    setHour(Number(params.get('hour') ?? 19));
    return (
      <div id="shot" className="fixed inset-0 z-50">
        <style>{HIDE}</style>
        <RoomScene
          penguin={{ action: 'idle', expression: 'neutral', replay: 0 }}
          empty={params.has('empty')}
          wander={params.has('wander')}
          onPenguinTap={nothing}
          controls={params.has('controls')}
          snowAfter={9999}
          giftAfter={9999}
          fireAfter={9999}
          living={room === 'big' ? ARCHICAD_LIVING : cabinLiving(ROOMS[room] ?? {}, EVERYTHING)}
        />
      </div>
    );
  }
  const view = VIEWS[params.get('item') ?? 'stove'];
  const far = 6;
  const up = view.up ?? 0.28;
  const turn = view.turn ?? 0;
  return (
    <div id="shot" className="fixed inset-0 z-50 bg-transparent">
      <style>{HIDE}</style>
      <Canvas
        orthographic
        shadows
        gl={{ antialias: true, alpha: true, preserveDrawingBuffer: true }}
        camera={{ position: [Math.sin(turn) * Math.cos(up) * far, view.y + Math.sin(up) * far, Math.cos(turn) * Math.cos(up) * far], zoom: Math.min(window.innerWidth, window.innerHeight) / view.size, near: 0.1, far: 30 }}
        onCreated={({ camera }) => camera.lookAt(0, view.y, 0)}
      >
        <hemisphereLight args={['#ffffff', '#c9b8a0', 1.9]} />
        <directionalLight position={[2.5, 4, 4]} intensity={2.1} />
        <Suspense fallback={null}>{view.draw()}</Suspense>
      </Canvas>
    </div>
  );
}
