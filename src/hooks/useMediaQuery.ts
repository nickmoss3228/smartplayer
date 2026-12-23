import { useEffect, useState } from 'react';

const matches = (query: string) =>
  typeof window !== 'undefined' && window.matchMedia?.(query).matches === true;

/** Whether a media query matches, kept up to date. */
export function useMediaQuery(query: string): boolean {
  const [on, setOn] = useState(() => matches(query));
  useEffect(() => {
    setOn(matches(query));
    const list = window.matchMedia?.(query);
    if (!list) return;
    const update = () => setOn(list.matches);
    list.addEventListener('change', update);
    return () => list.removeEventListener('change', update);
  }, [query]);
  return on;
}
