// services/backNav.ts
//
// One rule for going back, whoever asks: the arrow on the page, the browser's
// back button, the iPhone's edge swipe, Android's back button.
//
//   1. What is open on top (a sheet, a dialog, a quiz inside the player) closes.
//   2. Otherwise the screen that opened this one comes back.
//   3. With no such screen (a shared link, a new tab), its parent does.
//
// The arrows used to PUSH the previous screen, so the browser's back button then
// led forward again, and a sheet was no step at all, so back left the page under
// it. Now an arrow steps back in the browser's own history, and every open layer
// has a history entry of its own for back to use up.
//
// Layer entries are written straight to window.history, not through the router:
// the URL does not change, so nothing should render. They carry `layer`, how many
// layers are open at that entry. Everything here keeps that number and the list
// of open layers the same; `settle` is the only place that adds or drops entries.
// React goes through hooks/useBackNav.ts.

interface EntryState {
  /** react-router's position of the entry, and its key */
  idx?: number;
  key?: string;
  /** how many layers are open at this entry; absent on a page's own entry */
  layer?: number;
}

/** Closes the layer. Returning false keeps it open (the timed test asks first). */
export type CloseLayer = () => void | false;

interface Layer {
  close: CloseLayer;
}

const TRAIL_KEY = 'malako:trail';

let layers: Layer[] = [];
let settling: ReturnType<typeof setTimeout> | undefined;
/** Runs when the step back we asked for lands, instead of the router. */
let onRewound: (() => void) | null = null;
/**
 * A step back of our own (`settle` dropping entries) that has not landed yet. It
 * takes the browser a moment, and until then the current entry is still the old
 * one: a second look at it would step back again, off the page or off the site.
 */
let stepping: ReturnType<typeof setTimeout> | undefined;
/** Moves asked for meanwhile; they need to know where they start from. */
let waiting: (() => void)[] = [];
/** Longer than any step back takes; only for one the browser never reports. */
const STEP_LOST_MS = 500;
/** The router's key of the page on screen. */
let pageKey = 'default';

const entry = (): EntryState => (window.history.state as EntryState | null) ?? {};
const depthOf = (state: EntryState) => state.layer ?? 0;

// ── The trail: which page sits at which history position ───────────────────

const readTrail = (): (string | null)[] => {
  try {
    const parsed: unknown = JSON.parse(sessionStorage.getItem(TRAIL_KEY) ?? '[]');
    return Array.isArray(parsed) ? (parsed as (string | null)[]) : [];
  } catch {
    return [];
  }
};

const writeTrail = (idx: number, path: string | null): void => {
  try {
    const trail = readTrail().slice(0, idx);
    while (trail.length < idx) trail.push(null);
    trail[idx] = path;
    sessionStorage.setItem(TRAIL_KEY, JSON.stringify(trail));
  } catch {
    // Storage blocked: going back to a named page replaces instead.
  }
};

/** Where `path` was last open, at or before the current entry. -1 if it was not. */
const lastIndexOf = (path: string): number =>
  readTrail().slice(0, (entry().idx ?? 0) + 1).lastIndexOf(path);

/** The router moved to a page. Called for every location (Layout.tsx). */
export function notePage(pathname: string, key: string): void {
  pageKey = key;
  const state = entry();
  if (!depthOf(state)) writeTrail(state.idx ?? 0, pathname);
}

// ── Layers ─────────────────────────────────────────────────────────────────

/** Our own step back has landed. */
const landed = (): void => {
  clearTimeout(stepping);
  stepping = undefined;
  const moves = waiting;
  waiting = [];
  if (moves.length > 0) moves.forEach((move) => move());
  else settleSoon();
};

/** Runs a move now, or once our own step back has landed. */
const whenLanded = (move: () => void): void => {
  if (stepping === undefined) move();
  else waiting.push(move);
};

/** Makes the history entries match the layers that are open. */
const settle = (): void => {
  settling = undefined;
  if (onRewound || stepping !== undefined) return;
  const state = entry();
  const depth = depthOf(state);
  if (depth > layers.length) {
    stepping = setTimeout(landed, STEP_LOST_MS);
    window.history.go(layers.length - depth);
    return;
  }
  for (let n = depth + 1; n <= layers.length; n += 1) {
    const idx = (state.idx ?? 0) + n - depth;
    window.history.pushState({ ...state, idx, layer: n }, '');
    writeTrail(idx, null);
  }
};

// A tick later, so one layer closing as another opens (the practice window
// giving way to a quiz) settles to no change at all, and so a link inside a
// layer has already moved the page on.
function settleSoon(): void {
  if (settling === undefined) settling = setTimeout(settle, 0);
}

/** Opens a layer; the returned function takes it away again. */
export function openLayer(close: CloseLayer): () => void {
  const layer: Layer = { close };
  layers.push(layer);
  settleSoon();
  return () => {
    if (!layers.includes(layer)) return;
    layers = layers.filter((l) => l !== layer);
    settleSoon();
  };
}

const onPopState = (event: PopStateEvent): void => {
  if (onRewound) {
    const done = onRewound;
    onRewound = null;
    event.stopImmediatePropagation();
    done();
    return;
  }
  const state = (event.state as EntryState | null) ?? {};
  // Between a page and its own layers the page has not changed: the router
  // need not hear of it.
  if ((state.key ?? 'default') === pageKey) event.stopImmediatePropagation();

  // Nobody pressed back: a layer that opened meanwhile stays open.
  if (stepping !== undefined) {
    landed();
    return;
  }

  for (const layer of layers.slice(depthOf(state)).reverse()) {
    if (layer.close() === false) break;
    layers = layers.filter((l) => l !== layer);
  }
  // Also steps over an entry whose layer is long gone: a link inside a sheet
  // leaves the sheet's entry behind it.
  settleSoon();
};

/** Starts listening. Capture, to come before the router's own listener. */
export function startBackNav(): () => void {
  window.addEventListener('popstate', onPopState, true);
  // A reload with a layer open keeps its entry but not the layer.
  settleSoon();
  return () => window.removeEventListener('popstate', onPopState, true);
}

// ── Moves ──────────────────────────────────────────────────────────────────

type Navigate = (to: string, options?: { replace?: boolean; state?: unknown }) => void;

/** Steps `count` entries back with no page shown on the way, then runs `then`. */
const rewind = (count: number, then: () => void): void => {
  layers = [];
  if (count <= 0) {
    then();
    return;
  }
  onRewound = then;
  window.history.go(-count);
};

/** The page above this one, for when nothing opened it. */
export function parentOf(pathname: string): string {
  const parts = pathname.split('/').filter(Boolean);
  switch (parts[0]) {
    case 'levels':
      return parts.length > 1 ? `/${parts.slice(0, -1).join('/')}` : '/';
    case 'testing':
      return parts.length > 1 ? '/testing' : '/';
    case 'review':
      return '/kopilka';
    case 'settings':
      return '/dashboard';
    case 'player':
      return '/levels';
    default:
      // The landing for a guest, the hub for a student (App.tsx, LandingOrHub).
      return '/';
  }
}

/** The arrow: exactly what the browser's back button would do. */
export function goBack(navigate: Navigate, pathname: string): void {
  whenLanded(() => {
    if ((entry().idx ?? 0) > 0) window.history.back();
    else navigate(parentOf(pathname), { replace: true });
  });
}

/** Leaves the page even if layers are open on it. */
export function leavePage(navigate: Navigate, pathname: string): void {
  whenLanded(() => {
    const state = entry();
    const depth = depthOf(state);
    layers = [];
    if ((state.idx ?? 0) > depth) window.history.go(-depth - 1);
    else rewind(depth, () => navigate(parentOf(pathname), { replace: true }));
  });
}

/** Swaps the page for another of the same rank: the story's next part. */
export function replacePage(navigate: Navigate, to: string, state?: unknown): void {
  whenLanded(() => {
    rewind(depthOf(entry()), () => navigate(to, { replace: true, state }));
  });
}

/** Back up to a named page: to where it was open, or in place of this one. */
export function returnTo(navigate: Navigate, to: string): void {
  whenLanded(() => {
    const at = lastIndexOf(to);
    if (at === -1) {
      replacePage(navigate, to);
      return;
    }
    layers = [];
    const delta = at - (entry().idx ?? 0);
    if (delta < 0) window.history.go(delta);
  });
}

/**
 * A tab of the bottom bar. Behind any tab there is only Home, so back on a tab
 * leads Home and not through every tab tapped before it.
 */
export function openTab(navigate: Navigate, pathname: string, to: string): void {
  whenLanded(() => {
    if (pathname === to) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (to === '/home') {
      returnTo(navigate, to);
      return;
    }
    const home = lastIndexOf('/home');
    const current = entry().idx ?? 0;
    if (home === -1) {
      rewind(depthOf(entry()), () => {
        navigate('/home', { replace: true });
        navigate(to);
      });
    } else if (home === current) {
      navigate(to);
    } else {
      rewind(current - home - 1, () => navigate(to, { replace: true }));
    }
  });
}

/** Tests only. */
export function resetBackNav(): void {
  layers = [];
  onRewound = null;
  pageKey = 'default';
  clearTimeout(settling);
  settling = undefined;
  clearTimeout(stepping);
  stepping = undefined;
  waiting = [];
}
