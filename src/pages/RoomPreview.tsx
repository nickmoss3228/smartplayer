// pages/RoomPreview.tsx: the penguin's room without an account (dev only, /room-preview).
// ?hungry shows him sad; ?snow starts a snowfall after a few seconds, ?gift a present,
// ?fire lets the fire die down.

import { useCallback, useMemo, useRef, useState } from 'react';
import RoomScene from '../components/Room/RoomScene';
import type { MascotAction, MascotExpression } from '../components/Mascot/mascotClips';

export default function RoomPreview() {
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
      <RoomScene penguin={penguin} wander={!hungry} hungry={hungry} onPenguinTap={onTap} controls devCamera snowAfter={snowAfter} giftAfter={giftAfter} fireAfter={fireAfter} />
    </div>
  );
}
