import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLeoPart1Loader, type LeoPart1 } from '../Landing/leoPart1';
import { usePhraseDemo, type PhraseDemo } from '../LandingVariants/usePhraseDemo';
import { hush } from './speech';
import { TRY_MARKERS, TRY_UNTIL } from './TryPlayer';

/**
 * One story and one sound for the whole landing: the player and the checks in
 * the solutions, and the scenes at the end, all play through it, so starting one
 * stops the other. The story is asked for only once somebody `want`s it, which a
 * section does when the reader gets near.
 */
interface StoryDemo {
  demo: PhraseDemo;
  /** The part as the demo plays it: `markers` are its two sentences, `allMarkers` the whole part's. */
  leo: LeoPart1 | null;
  want: () => void;
}
const Context = createContext<StoryDemo | null>(null);

export function StoryDemoProvider({ children }: { children: ReactNode }) {
  const [wanted, setWanted] = useState(false);
  const want = useCallback(() => setWanted(true), []);
  const data = useLeoPart1Loader(wanted);
  const two = useMemo(() => ({ ...data, leo: data.leo && { ...data.leo, markers: TRY_MARKERS, allMarkers: data.leo.markers } }), [data]);
  const demo = usePhraseDemo(two, TRY_UNTIL);
  const { playing } = demo;
  // the story and the browser's voice never sound together
  useEffect(() => { if (playing) hush(); }, [playing]);
  return <Context.Provider value={{ demo, leo: two.leo, want }}>{children}</Context.Provider>;
}

/** The page's story, asked for as soon as `near` is true. */
export function useStoryDemo(near: boolean): StoryDemo {
  const value = useContext(Context);
  if (!value) throw new Error('useStoryDemo needs a StoryDemoProvider above it');
  const { want } = value;
  useEffect(() => { if (near) want(); }, [near, want]);
  return value;
}
