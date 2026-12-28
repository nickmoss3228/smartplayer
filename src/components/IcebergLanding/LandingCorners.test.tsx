// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import i18n, { i18nReady, setLanguage } from '../../i18n';
import IcebergLanding from './IcebergLanding';

// the three.js scenes are separate chunks and need WebGL: not part of this test
vi.mock('./three/MarineSnow', () => ({ default: () => null }));
vi.mock('./three/Iceberg3D', () => ({ default: () => null }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// jsdom's CSS parser cannot read the colour-mix() gradients of water(); the colours are not under test
Object.defineProperty(Object.getPrototypeOf(document.body.style), 'background', { configurable: true, get: () => '', set: () => {} });

let root: Root;
let container: HTMLDivElement;

beforeEach(async () => {
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } });
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })) as unknown as typeof window.matchMedia;
  await i18nReady;
  await setLanguage('ru');
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root.render(<MemoryRouter><IcebergLanding layout={{ className: 'lay-dive' }} /></MemoryRouter>));
});
afterEach(async () => {
  act(() => root.unmount());
  container.remove();
  await setLanguage('ru');
  vi.unstubAllGlobals();
});

it('opens with the language and the way in, and no block name in a bar', () => {
  const corners = container.querySelector('.ib')!.firstElementChild!;
  expect(corners.className).toBe('ib-corners');
  expect(corners.querySelector('a')?.getAttribute('href')).toBe('/login');
  expect(container.querySelector('.dr-now')).toBeNull();
});

it('switches the page to English and marks the language chosen', async () => {
  const [ru, en] = [...container.querySelectorAll<HTMLButtonElement>('.ib-corners button')];
  expect(ru.getAttribute('aria-pressed')).toBe('true');
  await act(async () => { en.click(); });
  await vi.waitFor(() => expect(i18n.language).toBe('en'));
  expect(en.getAttribute('aria-pressed')).toBe('true');
  expect(ru.getAttribute('aria-pressed')).toBe('false');
});

it('keeps sign-in and feedback at the end of the page', async () => {
  const links = container.querySelector('.ib-footer-nav')!;
  expect(links.querySelector('a[href="/login"]')).not.toBeNull();
  await act(async () => { links.querySelector('button')!.click(); });
  expect(document.body.querySelector('textarea')).not.toBeNull();
});
