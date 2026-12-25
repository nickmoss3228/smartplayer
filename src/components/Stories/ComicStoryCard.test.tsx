// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ComicStoryCard from './ComicStoryCard';
import { rememberImage } from '../../services/preload';
import type { StoryGroup } from '../../types/storyGroups';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, o?: Record<string, unknown>) => (o ? `${key}(${Object.values(o).join(',')})` : key),
  }),
}));
vi.mock('../../modules/comics/useComicFocus', () => ({ useComicFocus: () => ({ focus: null, ready: true }) }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });

const story = (over: Partial<StoryGroup> = {}): StoryGroup => ({
  slug: 'leo', title: 'Leo', description: '', character: 'Leo', totalTracks: 10, coverEmoji: '', category: 'general',
  parts: Array.from({ length: 10 }, (_, i) => ({ number: i + 1, title: `Title ${i + 1}`, comicUrl: `/c/${i + 1}.jpg` })),
  ...over,
});
const onOpenPart = vi.fn();
const onLockedPart = vi.fn();
const onPreviewPart = vi.fn();
const render = (s: StoryGroup, completed: number[] = [], signupLock = false) => {
  onOpenPart.mockClear();
  onLockedPart.mockClear();
  onPreviewPart.mockClear();
  act(() => root.render(
    <MemoryRouter>
      <ComicStoryCard
        story={s} difficulty="easy" accent="green" completed={completed} slot={{ form: 'wide', span: 4 }}
        index={0} lead signupLock={signupLock} onOpenPart={onOpenPart} onLockedPart={onLockedPart}
        onPreviewPart={onPreviewPart} cast={<i data-cast />}
      />
    </MemoryRouter>,
  ));
};
const panels = () => [...container.querySelectorAll<HTMLAnchorElement>('a[aria-label]')];
const click = (el: Element) => act(() => {
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
});
const button = () => [...container.querySelectorAll('a')].find((a) => a.className.includes('h-12'));

describe('ComicStoryCard', () => {
  it('shows a picture that already arrived in the first frame, and fades in one that has not', () => {
    rememberImage('/c/1.jpg', new Image());
    render(story());
    const [ready, waiting] = [...container.querySelectorAll('img')];
    expect(ready.className).toContain('opacity-100');
    expect(ready.getAttribute('decoding')).toBe('sync');
    expect(waiting.className).toContain('opacity-0');
    act(() => { waiting.dispatchEvent(new Event('load')); });
    expect(waiting.className).toContain('opacity-100');
  });

  it('draws a link to the player for every part, and the title leads to the story', () => {
    render(story());
    expect(panels().map((a) => a.getAttribute('href'))).toEqual(
      Array.from({ length: 10 }, (_, i) => `/levels/easy/leo/${i + 1}`),
    );
    expect(container.querySelector('h3 a')?.getAttribute('href')).toBe('/levels/easy/leo');
  });

  it('continues from the first part not passed, and outlines it', () => {
    render(story(), [1, 2, 3]);
    expect(button()?.getAttribute('href')).toBe('/levels/easy/leo/4');
    expect(button()?.textContent).toContain('levelProgress.continue');
    expect(container.querySelector('polygon')).not.toBeNull();
    expect(panels()[0].getAttribute('aria-label')).toContain('list.partDone');
  });

  it('has nothing to continue once every part is passed', () => {
    render(story(), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(button()).toBeUndefined();
    expect(container.querySelector('polygon')).toBeNull();
  });

  it('opens part 1 at once, and the card first for any other panel', () => {
    render(story());
    click(panels()[0]);
    expect(onOpenPart).toHaveBeenCalledWith(1);
    click(panels()[4]);
    expect(onPreviewPart).toHaveBeenCalledWith(5);
    expect(onOpenPart).toHaveBeenCalledTimes(1);
  });

  it('goes straight on from the button, without the card', () => {
    render(story(), [1, 2]);
    click(button()!);
    expect(onOpenPart).toHaveBeenCalledWith(3);
    expect(onPreviewPart).not.toHaveBeenCalled();
  });

  it('shows the characters on a long story only', () => {
    render(story());
    expect(container.querySelector('[data-cast]')).not.toBeNull();
    render(story({ totalTracks: 2 }));
    expect(container.querySelector('[data-cast]')).toBeNull();
  });

  it('opens a free part and stops at a locked one', () => {
    render(story({ locked: true, freeParts: 3 }), [], true);
    click(panels()[2]);
    expect(onPreviewPart).toHaveBeenCalledWith(3);
    click(panels()[3]);
    expect(onLockedPart).toHaveBeenCalledWith(4);
    expect(onPreviewPart).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain('list.lockedRange(4,10)');
  });

  it('asks a guest who has used up the free parts to sign up, from the button too', () => {
    render(story({ locked: true, freeParts: 3 }), [1, 2, 3], true);
    click(button()!);
    expect(onLockedPart).toHaveBeenCalledWith(4);
    expect(container.querySelector('polygon')).toBeNull();
  });

  it('shows a timed sample as playable, with its length', () => {
    render(story({ totalTracks: 2, locked: true, freeParts: 0, previewSeconds: 30 }), [], true);
    expect(container.textContent).toContain('shelf.previewBadge(30)');
    click(panels()[0]);
    expect(onOpenPart).toHaveBeenCalledWith(1);
    click(panels()[1]);
    expect(onLockedPart).toHaveBeenCalledWith(2);
  });

  it('still draws every part when the list carries no part cards', () => {
    render(story({ parts: undefined }));
    expect(panels()).toHaveLength(10);
  });
});
