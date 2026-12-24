// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useShelfCongrats, type ShelfProgress } from './useShelfCongrats';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let shown: string | null;
const Shelf = ({ user, stories }: { user: string; stories: ShelfProgress[] }) => {
  shown = useShelfCongrats('easy', user, stories).slug;
  return null;
};
/** One visit to the shelf: mounted, left to settle, then unmounted. */
const visit = (user: string, stories: ShelfProgress[]) => {
  root = createRoot(document.createElement('div'));
  act(() => root.render(<Shelf user={user} stories={stories} />));
  act(() => void vi.advanceTimersByTime(600));
  const result = shown;
  act(() => root.unmount());
  return result;
};

describe('useShelfCongrats', () => {
  beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); });
  afterEach(() => vi.useRealTimers());

  it('congratulates once on a story finished since the shelf was last seen', () => {
    expect(visit('a', [{ slug: 'leo', finished: false }])).toBeNull();
    expect(visit('a', [{ slug: 'leo', finished: true }])).toBe('leo');
    expect(visit('a', [{ slug: 'leo', finished: true }])).toBeNull();
  });

  it('says nothing about stories that were finished before', () => {
    expect(visit('b', [{ slug: 'leo', finished: true }, { slug: 'news', finished: true }])).toBeNull();
  });

  it('does not carry one account over to another', () => {
    visit('c', [{ slug: 'leo', finished: false }]);
    expect(visit('d', [{ slug: 'leo', finished: true }])).toBeNull();
  });
});
