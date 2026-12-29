// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import '../../i18n';
import ru from '../../locales/ru/translation.json';
import type { PhraseDemo } from '../LandingVariants/usePhraseDemo';

const said = vi.hoisted(() => [] as string[]);
vi.mock('./speech', () => ({ canSpeak: true, hush: () => {}, say: (text: string) => { said.push(text); } }));
import { WordPractice } from './Checks';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { checks } = ru.iceberg.two;
let root: Root;
let container: HTMLDivElement;
const listen = () => container.querySelector<HTMLButtonElement>('.ck-listen')!;
const title = () => container.querySelector('.ck-head-title:not(.is-waiting)')?.textContent;
const press = (tile: string) => act(() => [...container.querySelectorAll<HTMLButtonElement>('.ck-tiles button')].find((b) => b.textContent === tile)!.click());

beforeEach(() => {
  said.length = 0;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(<WordPractice demo={{ playing: false, ready: false } as PhraseDemo} leo={null} />));
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

it('names the first step on the button and asks for the answer once the word was heard', () => {
  expect(listen().textContent).toBe(checks.wordsHear);
  expect(title()).toBeUndefined(); // the button alone says what to do
  act(() => listen().click());
  expect(said).toEqual(['near']);
  expect(listen().textContent).toBe(checks.wordsAgain);
  expect(title()).toBe(checks.wordsAsk);
});

it('plays the word when a tile is pressed too early, and counts no answer', () => {
  press('около'); // the right one, but by luck
  expect(said).toEqual(['near']);
  expect(container.querySelector('.is-right, .is-wrong')).toBeNull();
  press('около');
  expect(container.querySelector('.is-right')?.textContent).toBe('около');
  expect(said).toEqual(['near', 'convenient']);
});
