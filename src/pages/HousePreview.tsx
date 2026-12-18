// pages/HousePreview.tsx: the penguin's house as drawn in ArchiCAD (dev only, /house-archicad),
// working like /house: the buttons, the status and sound menus, the snow, the fire, the presents,
// the kitchen next door, and tapping to walk him about. Only the living room differs
// (components/Room/archicadLiving.tsx); the two are kept apart so both can be worked on.
// The camera button switches between the game's camera (it follows him) and a free one.
// ?hungry shows him sad; ?snow starts a snowfall after a few seconds, ?gift a present,
// ?fire lets the fire die down.

import { useCallback, useMemo, useRef, useState } from 'react';
import RoomScene from '../components/Room/RoomScene';
import { ARCHICAD_LIVING } from '../components/Room/archicadLiving';
import type { MascotAction, MascotExpression } from '../components/Mascot/mascotClips';

export default function HousePreview() {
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
        living={ARCHICAD_LIVING}
        snowAfter={snowAfter}
        giftAfter={giftAfter}
        fireAfter={fireAfter}
      />
    </div>
  );
}
