// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../i18n';
import PlayerGuide from './PlayerGuide';

vi.mock('../Mascot/Mascot', () => ({ default: () => null }));
vi.mock('../../context/PenguinContext', () => ({ usePenguin: () => ({ look: undefined }) }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;

const main = () => {
  const buttons = [...document.querySelectorAll<HTMLButtonElement>('[role=dialog] button')];
  return buttons.find((b) => b.className.includes('bg-ink'))!;
};

describe('PlayerGuide', () => {
  beforeEach(() => {
    // jsdom lays nothing out: every element gets a size, so the parts count as on screen
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 100, 40));
    // neither exists in jsdom
    vi.stubGlobal('CSS', { escape: (v: string) => v });
    window.scrollBy = vi.fn() as unknown as typeof window.scrollBy;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('goes on from the hello when it opens in the same render as the player', () => {
    const onClose = vi.fn();
    act(() =>
      root.render(
        <>
          <div data-guide="controls-m" />
          <div data-guide="speed-m" />
          <PlayerGuide onClose={onClose} />
        </>,
      ),
    );
    act(() => main().click());
    expect(onClose).not.toHaveBeenCalled();
    act(() => main().click());
    expect(onClose).not.toHaveBeenCalled();
    act(() => main().click());
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
