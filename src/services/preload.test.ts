import { beforeEach, describe, expect, it, vi } from 'vitest';

class FakeImage {
  static made: FakeImage[] = [];
  onload?: () => void;
  onerror?: () => void;
  src = '';
  constructor() { FakeImage.made.push(this); }
}
const asked = () => FakeImage.made.map((i) => i.src);

describe('preloadImages', () => {
  let m: typeof import('./preload');
  beforeEach(async () => {
    FakeImage.made = [];
    vi.stubGlobal('Image', FakeImage);
    vi.resetModules();
    m = await import('./preload');
  });

  it('asks for each picture once, three at a time', () => {
    m.preloadImages(['a', 'b', 'a', null, 'c', 'd']);
    m.preloadImages(['b', 'd']);
    expect(asked()).toEqual(['a', 'b', 'c']);
    FakeImage.made[0].onload!();
    expect(asked()).toEqual(['a', 'b', 'c', 'd']);
    expect(m.isImageLoaded('a')).toBe(true);
    m.preloadImages(['a']);
    expect(asked()).toHaveLength(4);
  });

  it('lets the open page go ahead of the warm-up', () => {
    m.preloadImages(['a', 'b', 'c', 'd', 'e']);
    m.preloadImages(['e'], { first: true });
    FakeImage.made[0].onload!();
    expect(asked()[3]).toBe('e');
  });

  it('waits while paused, and a failed picture may be asked for again', () => {
    m.pausePreload(true);
    m.preloadImages(['a']);
    expect(asked()).toEqual([]);
    m.pausePreload(false);
    FakeImage.made[0].onerror!();
    expect(m.isImageLoaded('a')).toBe(false);
    m.preloadImages(['a']);
    expect(asked()).toEqual(['a', 'a']);
  });
});
