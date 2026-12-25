// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../i18n';
import ru from '../../locales/ru/translation.json';
import type { LandingAudio } from '../Landing/landingAudio';
import type { LandingData } from '../Landing/leoPart1';
import Steps from './Steps';
import StoryCast from './StoryCast';
import PlayerBlock from './PlayerBlock';
import QuizShow from './QuizShow';
import Iceberg from './Iceberg';
import { StoryDemoProvider } from './StoryDemo';

// the 3D scenes need WebGL and the story comes from the server: neither is under test
vi.mock('../Mascot/Mascot', () => ({ default: () => null }));
vi.mock('./three/MarineSnow', () => ({ default: () => null }));
// the app's quiz has its own tests; here it only reports how the one question went
vi.mock('../Quiz/QuizPenguin', () => ({ default: () => null }));
vi.mock('../Quiz/Quiz', () => ({
  default: ({ questions, checkAnswer, onQuizComplete }: import('../../types/Quiz').QuizProps) => (
    <div data-testid="quiz">
      {questions[0].options.map((o, i) => (
        <button key={o} type="button" onClick={async () => {
          const { correct } = await checkAnswer!(0, i);
          onQuizComplete?.({ correctAnswers: correct ? 1 : 0, totalQuestions: 1, answers: [i] });
        }}>{o}</button>
      ))}
    </div>
  ),
}));

const { two } = ru.iceberg;

const asked: { start: number; end: number; rate: number }[] = [];
let finish: () => void = () => {};
let tick: (seconds: number) => void = () => {};
const audio = {
  claim() {},
  release() {},
  duration: () => 69.56,
  playClip: () => () => {},
  playRange: (start: number, end: number, rate: number, onTick: (s: number) => void, done: () => void) => {
    asked.push({ start, end, rate });
    finish = done;
    tick = onTick;
    return () => {};
  },
} as unknown as LandingAudio;
const data: LandingData = {
  audio,
  failed: false,
  leo: { totalParts: 10, audioUrl: 'a.mp3', comicUrl: null, markers: [0, 5, 10], durationGuess: 70, panelQuiz: null, words: [], shape: null, quiz: [0, 1, 2].map((n) => ({ question: `q${n}`, options: ['At a bank', 'At a school', 'At a restaurant', 'At a local shop'], referenceTime: 17 })) },
};
vi.mock('../Landing/leoPart1', () => ({ useLeoPart1Loader: () => data }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let box: HTMLDivElement;
const render = (el: React.ReactElement) => act(async () => root.render(<MemoryRouter><StoryDemoProvider>{el}</StoryDemoProvider></MemoryRouter>));
const click = (el: Element | null | undefined) => act(async () => (el as HTMLElement).click());
const byLabel = (label: string) => [...box.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === label);
const openQuiz = async () => {
  await click(button(ru.practice.button));
  // the quiz is a chunk of its own
  await vi.waitFor(() => { if (!box.querySelector('[data-testid=quiz]')) throw new Error('no quiz yet'); });
};
const button = (text: string) => [...box.querySelectorAll('button')].find((b) => b.textContent?.includes(text));

describe('the landing with two problems', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} });
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
    window.matchMedia ??= (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
    asked.length = 0;
    Element.prototype.scrollIntoView = () => {}; // jsdom has none
    box = document.body.appendChild(document.createElement('div'));
    root = createRoot(box);
  });
  afterEach(() => {
    act(() => root.unmount());
    box.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('puts two untitled layers on the iceberg, the words marked with stars in bold', async () => {
    await render(<Iceberg keys={['spelling', 'speed']} base="iceberg.two.berg" titles={false} />);
    expect(box.querySelectorAll('.ib-deep')).toHaveLength(2);
    expect(box.querySelector('.ib-deep-t')).toBeNull();
    const marked = [...two.berg.spelling.lines, ...two.berg.speed.lines].flatMap((l) => [...l.matchAll(/\*+([^*]+)\*+/g)].map((m) => m[1]));
    expect([...box.querySelectorAll('.ib-deep-l b')].map((e) => e.textContent)).toEqual(marked);
    expect(box.textContent).not.toContain('*');
  });

  it('shows the vocabulary with its practice, the quiz, the comics, then the voice recording', async () => {
    await render(<Steps />);
    expect([...box.querySelectorAll('h2, h3')].map((e) => e.textContent)).toEqual([two.also, ru.iceberg.steps.items[0].title, two.quizzes.title, two.comic.title, ru.landingV.c.more.voice.title]);
    // nothing to swipe any more
    expect(box.querySelector('.pd')).toBeNull();
    expect(box.querySelectorAll('.ck-row')).toHaveLength(1);
    // no dictation any more
    expect(box.querySelector('input')).toBeNull();
  });

  it('plays only the two sentences, each slow, faster, then at normal speed', async () => {
    await render(<PlayerBlock />);
    await click(byLabel(ru.controls.play));
    for (let i = 0; i < 6; i++) await act(async () => { finish(); vi.advanceTimersByTime(500); });
    expect(asked.map((a) => [a.start, a.rate])).toEqual([[29, 0.65], [29, 0.8], [29, 1], [33, 0.65], [33, 0.8], [33, 1]]);
    expect(asked[5].end).toBeCloseTo(37.55);
  });

  it('lights the practice up once both sentences are heard', async () => {
    await render(<PlayerBlock />);
    // the last sentence, to its end
    await click(byLabel(ru.controls.nextPhrase));
    await click(byLabel(ru.controls.play));
    for (let i = 0; i < 3; i++) await act(async () => { tick(37.55); finish(); vi.advanceTimersByTime(500); });
    expect(button(ru.practice.button)?.className).toContain('tpl-lit');
  });

  it('opens the quiz inside the player, and leads on from a right answer or back from a wrong one', async () => {
    await render(<PlayerBlock />);
    await openQuiz();
    // it took the player's place, as in the app
    expect(byLabel(ru.controls.play)).toBeUndefined();
    await click(button('At a bank'));
    expect(box.querySelector('.tpl')?.textContent).toContain(two.quiz.wrong);
    await click(button(ru.quiz.end.backToPart));
    expect(byLabel(ru.controls.play)).toBeDefined();
    await openQuiz();
    await click(button('At a local shop'));
    expect(box.querySelector('.tpl')?.textContent).toContain(two.quiz.right);
    expect(box.querySelector('.tpl a')?.textContent).toBe(ru.iceberg.cast.cta);
  });

  it('shows the start of the comic, the rest on request, and folds it back', async () => {
    await render(<StoryCast />);
    expect(box.querySelectorAll('.ib-cs-group')).toHaveLength(2);
    await click(button(two.cast.open));
    expect(box.querySelectorAll('.ib-cs-group')).toHaveLength(8);
    await click(button(two.cast.fold));
    expect(box.querySelectorAll('.ib-cs-group')).toHaveLength(2);
  });

  it('asks a question in the quiz block, and a wrong answer leads back to the question', async () => {
    // everything counts as on screen
    vi.stubGlobal('IntersectionObserver', class { cb; constructor(cb: (e: unknown[]) => void) { this.cb = cb; } observe() { this.cb([{ isIntersecting: true }]); } unobserve() {} disconnect() {} });
    await render(<QuizShow />);
    await vi.waitFor(() => { if (!box.querySelector('[data-testid=quiz]')) throw new Error('no quiz yet'); });
    await click(button('At a bank'));
    expect(box.querySelector('.qz')?.textContent).toContain(two.quiz.wrong);
    await click(button(ru.quiz.end.backToPart));
    await click(button('At a local shop'));
    expect(box.querySelector('.qz')?.textContent).toContain(two.quiz.right);
  });
});
