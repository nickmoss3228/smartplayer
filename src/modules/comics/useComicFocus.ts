import { useEffect, useState } from 'react';
import { TALL_ASPECT, type FocusRect } from './comicFocus';

/** The panel to show from a comic page, plus the page's width/height ratio. */
export interface ComicFocus extends FocusRect {
  aspect: number;
}

/** Same edge as Tailwind's `md`: below it, part tiles are short landscape boxes. */
const PHONE = '(max-width: 767.98px)';
/** Results survive reloads; bump the version when comicPanel changes. */
const STORE_KEY = 'comicFocus:v2';
/** Show the ordinary crop rather than an empty tile if the worker is slow. */
const GIVE_UP_MS = 2500;

type Known = ComicFocus | null;

const known = new Map<string, Known>(readStore());
const pending = new Map<string, Promise<Known>>();
const waiting = new Map<number, (answer: { focus: Known; failed?: boolean }) => void>();
let nextId = 0;
let worker: Worker | null | undefined;

function readStore(): [string, Known][] {
  try {
    return Object.entries(JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}'));
  } catch {
    return [];
  }
}

function writeStore() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(Object.fromEntries(known)));
  } catch {
    // Private mode or a full quota: results just are not kept between visits.
  }
}

function getWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    // Without OffscreenCanvas (Safari before 16.4) there is nothing to draw on.
    worker =
      typeof OffscreenCanvas === 'undefined'
        ? null
        : new Worker(new URL('./comicFocus.worker.ts', import.meta.url), { type: 'module' });
    worker?.addEventListener('message', (e: MessageEvent<{ id: number; focus: Known; failed?: boolean }>) => {
      waiting.get(e.data.id)?.(e.data);
      waiting.delete(e.data.id);
    });
  } catch {
    worker = null;
  }
  return worker;
}

/** One page can answer twice: its best landscape panel and its best upright one. */
const keyFor = (src: string, tall: boolean) => (tall ? `${src}|tall` : src);

function focusFor(src: string, tall: boolean): Promise<Known> {
  const key = keyFor(src, tall);
  if (known.has(key)) return Promise.resolve(known.get(key) ?? null);
  const inFlight = pending.get(key);
  if (inFlight) return inFlight;

  const w = getWorker();
  if (!w) return Promise.resolve(null);
  const id = nextId++;
  const promise = new Promise<{ focus: Known; failed?: boolean }>((resolve) => waiting.set(id, resolve)).then(({ focus, failed }) => {
    pending.delete(key);
    if (failed) return null;
    known.set(key, focus);
    writeStore();
    return focus;
  });
  pending.set(key, promise);
  // Absolute, because a relative URL would resolve against the worker's own.
  w.postMessage({
    id,
    url: new URL(src, window.location.href).href,
    aspect: tall ? TALL_ASPECT : undefined,
  });
  return promise;
}

/** Find a page's panels before a card asks for them, both the wide one and the upright one. */
export function warmComicFocus(src: string): void {
  void focusFor(src, false);
  void focusFor(src, true);
}

const isPhone = () => typeof window !== 'undefined' && window.matchMedia?.(PHONE).matches === true;

/**
 * The whole panel a phone part tile shows (see comicFocus.ts).
 *
 * `ready` is false only while a page is being analysed for the first time on
 * a phone, so the tile can wait instead of jumping from the ordinary crop to
 * the panel. Desktop never analyses and is always ready, unless the caller
 * asks for it `everywhere` (the story card's comic page). `tall` looks for an
 * upright panel instead of a landscape one.
 */
export function useComicFocus(
  src: string | undefined,
  { everywhere = false, tall = false }: { everywhere?: boolean; tall?: boolean } = {},
): { focus: Known; ready: boolean } {
  const key = src && keyFor(src, tall);
  const cached = key && known.has(key) ? (known.get(key) ?? null) : undefined;
  const readyNow = cached !== undefined || !src || !(everywhere || isPhone());
  const [state, setState] = useState<{ key?: string; focus: Known; ready: boolean }>({
    key,
    focus: cached ?? null,
    ready: readyNow,
  });

  useEffect(() => {
    if (!src || !key || !(everywhere || isPhone())) {
      setState({ key, focus: null, ready: true });
      return;
    }
    if (known.has(key)) {
      setState({ key, focus: known.get(key) ?? null, ready: true });
      return;
    }
    let alive = true;
    setState({ key, focus: null, ready: false });
    const giveUp = window.setTimeout(() => {
      if (alive) setState((s) => (s.ready ? s : { key, focus: null, ready: true }));
    }, GIVE_UP_MS);
    void focusFor(src, tall).then((focus) => {
      if (alive) setState({ key, focus, ready: true });
    });
    return () => {
      alive = false;
      window.clearTimeout(giveUp);
    };
  }, [src, key, everywhere, tall]);

  // A new page renders once before the effect above catches up.
  return state.key === key ? state : { focus: cached ?? null, ready: readyNow };
}
