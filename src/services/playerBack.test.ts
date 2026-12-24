import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearPlayerFromShelf, playerBackPath, savePlayerFromShelf } from './playerBack';

describe('playerBack', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('sessionStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('leads to the story page unless the part was opened from the shelf', () => {
    expect(playerBackPath('easy', 'leo')).toBe('/levels/easy/leo');
    savePlayerFromShelf('easy', 'leo');
    expect(playerBackPath('easy', 'leo')).toBe('/levels/easy');
  });

  it('is remembered for that story only, and forgotten on the story page', () => {
    savePlayerFromShelf('easy', 'leo');
    expect(playerBackPath('medium', 'maya')).toBe('/levels/medium/maya');
    clearPlayerFromShelf();
    expect(playerBackPath('easy', 'leo')).toBe('/levels/easy/leo');
  });

  it('falls back to the story page when storage is blocked', () => {
    vi.stubGlobal('sessionStorage', { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } });
    expect(() => savePlayerFromShelf('easy', 'leo')).not.toThrow();
    expect(playerBackPath('easy', 'leo')).toBe('/levels/easy/leo');
  });
});
