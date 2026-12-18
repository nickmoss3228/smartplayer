import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { getHour, lightAt, newLiveLight, type LiveLight } from './roomTime';

/** Runs `apply` every frame with the light of the day clock's hour (one shared scratch object: copy, don't keep). */
export function useDayLight(apply: (L: LiveLight, hour: number) => void) {
  const L = useMemo(newLiveLight, []);
  useFrame(() => {
    const hour = getHour();
    apply(lightAt(hour, L), hour);
  });
}

/** The light right now, for a first render's props (a fresh object). */
export const lightNow = () => lightAt(getHour());
