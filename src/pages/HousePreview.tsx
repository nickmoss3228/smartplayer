// pages/HousePreview.tsx: the penguin's house without logging in (dev only), with the dev tools:
// /house-archicad is the ArchiCAD house that /house shows (components/Room/archicadLiving.tsx),
// /house-cabin the cabin room it replaced (components/Room/cabinLiving.tsx), kept to look back at.
// Both work like /house: the buttons, the status and sound menus, the snow, the fire, the presents,
// the kitchen next door, and tapping to walk him about.
// The camera button switches between the game's camera (it follows him) and a free one, and
// "Расстановка" moves the furniture (the ArchiCAD house saves it to placement.archicad.json).
// ?hungry shows him sad; ?snow starts a snowfall after a few seconds, ?gift a present,
// ?fire lets the fire die down.

import { useCallback, useMemo, useRef, useState } from 'react';
import RoomScene from '../components/Room/RoomScene';
import { ARCHICAD_LIVING } from '../components/Room/archicadLiving';
import { CABIN_LIVING } from '../components/Room/cabinLiving';
import type { MascotAction, MascotExpression } from '../components/Mascot/mascotClips';

export default function HousePreview({ cabin = false }: { cabin?: boolean }) {
  const living = cabin ? CABIN_LIVING : ARCHICAD_LIVING;
  const params = new URLSearchParams(window.location.search);
  const hungry = params.has('hungry');
  const snowAfter = params.has('snow') ? 4 : undefined;
  const giftAfter = params.has('gift') ? 3 : undefined;
  const fireAfter = params.has('fire') ? 3 : undefined;
  const [cheer, setCheer] = useState(0);
  const [cheering, setCheering] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const penguin = useMemo<{ action: MascotAction; expression: MascotExpression; replay: number }>(() => {
    if (cheering) return { action: 'jump', expression: 'happy', replay: cheer };
    return hungry ? { action: 'sad', expression: 'sad', replay: 0 } : { action: 'idle', expression: 'neutral', replay: 0 };
  }, [cheering, hungry, cheer]);
  const onTap = useCallback(() => {
    setCheer((n) => n + 1);
    setCheering(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCheering(false), 2200);
  }, []);
  return (
    <div className="fixed inset-x-0 top-13 bottom-(--tabbar-h) overflow-hidden">
      <RoomScene
        penguin={penguin}
        wander={!hungry}
        hungry={hungry}
        onPenguinTap={onTap}
        controls
        devCamera
        living={living}
        snowAfter={snowAfter}
        giftAfter={giftAfter}
        fireAfter={fireAfter}
      />
    </div>
  );
}
