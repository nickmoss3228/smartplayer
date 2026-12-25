/**
 * Every image loaded so far. The elements are kept on purpose: a picture nothing
 * refers to can be dropped from memory, and the next page then reads and decodes
 * it again while its box stands empty.
 */
const loadedImages = new Map<string, HTMLImageElement>();
const queued = new Set<string>();
const queue: string[] = [];
const onLoaded = new Map<string, () => void>();
/** A few at a time, so a warm-up never crowds out what the page itself needs. */
const MAX_PARALLEL = 3;
let running = 0;
let paused = false;

/**
 * The `crossOrigin` for a picture from the bucket. The panel finder (modules/comics)
 * must ask for a comic page with CORS to read its pixels, and the bucket answers
 * `Vary: Origin`, so a plain <img> of the same page was a second download. Every
 * <img> that shows a bucket picture asks the same way, and one copy serves all.
 */
export const imageCors = (url: string | undefined | null): 'anonymous' | undefined =>
  url?.startsWith('https://storage.yandexcloud.net/') ? 'anonymous' : undefined;

/** Has this picture arrived already? Then it can be drawn in the first frame. */
export const isImageLoaded = (url: string | undefined | null): boolean => !!url && loadedImages.has(url);

/** An <img> on the page finished loading: remember it for the next page. */
export const rememberImage = (url: string, img: HTMLImageElement): void => {
  if (loadedImages.has(url)) return;
  loadedImages.set(url, img);
  onLoaded.get(url)?.();
  onLoaded.delete(url);
};

function pump(): void {
  while (!paused && running < MAX_PARALLEL && queue.length > 0) {
    const url = queue.shift()!;
    if (loadedImages.has(url)) {
      queued.delete(url);
      continue;
    }
    running += 1;
    const img = new Image();
    const done = () => {
      running -= 1;
      queued.delete(url);
      pump();
    };
    img.onload = () => {
      rememberImage(url, img);
      done();
    };
    // Not remembered, so a later visit tries again.
    img.onerror = done;
    const cors = imageCors(url);
    if (cors) img.crossOrigin = cors;
    img.src = url;
  }
}

/**
 * Preload an array of image URLs, silently skipping falsy values.
 * `first`: ahead of anything still waiting, for the page that is open now.
 */
export function preloadImages(urls: (string | undefined | null)[], { first = false } = {}): void {
  const wanted = [...new Set(urls)].filter((url): url is string => !!url && !loadedImages.has(url));
  if (first) {
    for (const url of wanted) {
      const at = queue.indexOf(url);
      if (at >= 0) {
        queue.splice(at, 1);
        queued.delete(url);
      }
    }
  }
  const fresh = wanted.filter((url) => !queued.has(url));
  fresh.forEach((url) => queued.add(url));
  if (first) queue.unshift(...fresh);
  else queue.push(...fresh);
  pump();
}

/** Run `then` once this picture is in the cache: at once if it already is. */
export function whenImageLoaded(url: string, then: () => void): void {
  if (loadedImages.has(url)) then();
  else onLoaded.set(url, then);
}

/** Hold the queue while the player is open: there the connection is the audio's. */
export function pausePreload(on: boolean): void {
  paused = on;
  if (!on) pump();
}

/**
 * Preload an audio file via a hidden Audio element.
 *
 * strategy = 'auto'     → browser buffers the full file (use for imminent playback)
 * strategy = 'metadata' → browser fetches only headers/duration (lighter warm-up)
 *
 * priority hints the browser's request scheduler (Chromium; a no-op elsewhere)
 * so the main track doesn't lose its head start to a burst of vocab-clip
 * requests fired moments later on the same origin.
 */
export function preloadAudio(
  url: string,
  strategy: 'auto' | 'metadata' = 'auto',
  priority: 'high' | 'low' | 'auto' = 'auto',
): HTMLAudioElement {
  const audio = new Audio();
  audio.preload = strategy;
  // @ts-expect-error fetchPriority isn't in the lib.dom.d.ts HTMLMediaElement types yet
  audio.fetchPriority = priority;
  audio.src = url;
  return audio;
}

/**
 * Preload multiple audio URLs, skipping falsy values.
 */
export function preloadAudios(
  urls: (string | undefined | null)[],
  strategy: 'auto' | 'metadata' = 'auto',
  priority: 'high' | 'low' | 'auto' = 'auto',
): void {
  urls.forEach(url => url && preloadAudio(url, strategy, priority));
}