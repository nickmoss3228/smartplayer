// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { BrowserRouter, Link, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parentOf, resetBackNav } from '../services/backNav';
import { useBackLayer, useBackMoves, useBackNavRoot, useGoBack } from './useBackNav';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let container: HTMLDivElement;
let start = 0;

const Layer = ({ name, onClose, guard = false }: { name: string; onClose: () => void; guard?: boolean }) => {
  useBackLayer(true, () => {
    onClose();
    return guard ? false : undefined;
  });
  return <div data-layer={name}><Link to="/kopilka">out</Link></div>;
};

const Page = () => {
  const [open, setOpen] = useState<string[]>([]);
  const [asked, setAsked] = useState(0);
  const { pathname } = useLocation();
  const goBack = useGoBack();
  const moves = useBackMoves();
  const act_ = {
    back: goBack,
    a: () => setOpen(['a']),
    b: () => setOpen(['a', 'b']),
    onlyA: () => setOpen(['a']),
    swap: () => setOpen(['c']),
    guard: () => setOpen(['guard']),
    none: () => setOpen([]),
    leave: moves.leavePage,
    next: () => moves.replacePage('/levels/easy/leo/2'),
    up: () => moves.returnTo('/levels/easy'),
  };
  return (
    <div>
      {Object.entries(act_).map(([k, f]) => <button key={k} data-do={k} onClick={f} />)}
      {['/home', '/levels', '/levels/easy', '/levels/easy/leo', '/levels/easy/leo/1', '/kopilka'].map((to) => (
        <span key={to}><Link data-to={to} to={to}>x</Link><button data-tab={to} onClick={() => moves.openTab(to)} /></span>
      ))}
      <p data-asked>{asked}</p>
      {open.map((name) => (
        <Layer
          key={name}
          name={name}
          guard={name === 'guard'}
          onClose={() => (name === 'guard' ? setAsked((n) => n + 1) : setOpen((o) => o.filter((x) => x !== name)))}
        />
      ))}
      <i data-path={pathname} />
    </div>
  );
};

const App = () => {
  useBackNavRoot();
  const { pathname } = useLocation();
  return <Page key={pathname} />;
};

// Twice: effects run when act returns, and what they ask of history comes after that.
const pause = () => act(async () => { await new Promise((r) => setTimeout(r, 80)); });
const wait = async () => { await pause(); await pause(); };
const press = async (selector: string) => {
  act(() => (container.querySelector(selector) as HTMLElement).click());
  await wait();
};
const go = (to: string) => press(`[data-to="${to}"]`);
const tab = (to: string) => press(`[data-tab="${to}"]`);
const run = (what: string) => press(`[data-do="${what}"]`);
const system = async () => { act(() => window.history.back()); await wait(); };
const path = () => window.location.pathname;
const shown = () => container.querySelector('[data-path]')?.getAttribute('data-path');
const open = () => [...container.querySelectorAll('[data-layer]')].map((e) => e.getAttribute('data-layer')).join();
const idx = () => (window.history.state as { idx: number }).idx - start;

describe('going back', () => {
  beforeEach(async () => {
    resetBackNav();
    sessionStorage.clear();
    // a new visit: the router starts counting again
    window.history.pushState(null, '', '/home');
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root.render(<BrowserRouter><App /></BrowserRouter>));
    await wait();
    start = (window.history.state as { idx: number }).idx;
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('the arrow steps back, so system back then goes on back and not forward', async () => {
    await go('/levels');
    await go('/levels/easy');
    await go('/levels/easy/leo');
    await run('back');
    await run('back');
    expect(path()).toBe('/levels');
    await system();
    expect(path()).toBe('/home');
    expect(shown()).toBe('/home');
  });

  it('the arrow leads to the parent when nothing opened the page', async () => {
    act(() => root.unmount());
    sessionStorage.clear();
    window.history.pushState(null, '', '/levels/easy/leo');
    root = createRoot(container);
    act(() => root.render(<BrowserRouter><App /></BrowserRouter>));
    await wait();
    await run('back');
    expect(shown()).toBe('/levels/easy');
  });

  it('system back closes layers one at a time, then leaves', async () => {
    await go('/levels');
    await run('a');
    await run('b');
    expect(open()).toBe('a,b');
    await system();
    expect(open()).toBe('a');
    await system();
    expect([open(), path()]).toEqual(['', '/levels']);
    await system();
    expect(path()).toBe('/home');
  });

  it('a layer closed by its own button leaves no extra step', async () => {
    await go('/levels');
    await run('a');
    expect(idx()).toBe(2);
    await run('none');
    expect(idx()).toBe(1);
    await system();
    expect(path()).toBe('/home');
  });

  it('one layer giving way to another is still one step', async () => {
    await go('/levels');
    await run('a');
    await run('swap');
    expect([open(), idx()]).toEqual(['c', 2]);
    await system();
    expect([open(), path()]).toEqual(['', '/levels']);
  });

  it('back from a page opened inside a layer lands on the page under it', async () => {
    await go('/levels');
    await run('a');
    await press('[data-layer] a');
    expect(path()).toBe('/kopilka');
    await system();
    expect([shown(), open(), idx()]).toEqual(['/levels', '', 1]);
    await system();
    expect(shown()).toBe('/home');
  });

  it('two layers closing a moment apart step back two entries, not three', async () => {
    await go('/levels');
    await run('a');
    await run('b');
    expect(idx()).toBe(3);
    // a real browser takes some milliseconds over a step back; jsdom hardly any
    const step = window.history.go.bind(window.history);
    const slow = vi.spyOn(window.history, 'go').mockImplementation((n) => void setTimeout(() => step(n), 30));
    act(() => (container.querySelector('[data-do="onlyA"]') as HTMLElement).click());
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    act(() => (container.querySelector('[data-do="none"]') as HTMLElement).click());
    await wait();
    slow.mockRestore();
    expect([shown(), open(), idx()]).toEqual(['/levels', '', 1]);
  });

  it('a layer may refuse to close, and is asked every time', async () => {
    await go('/levels');
    await run('guard');
    await system();
    await system();
    expect([path(), open(), container.querySelector('[data-asked]')?.textContent]).toEqual(['/levels', 'guard', '2']);
    await run('leave');
    expect(shown()).toBe('/home');
  });

  it('the next part takes the place of this one, layers and all', async () => {
    await go('/levels/easy');
    await go('/levels/easy/leo/1');
    await run('a');
    await run('next');
    expect(shown()).toBe('/levels/easy/leo/2');
    await system();
    expect(shown()).toBe('/levels/easy');
  });

  it('returns to a page that is still open below', async () => {
    await go('/levels/easy');
    await go('/levels/easy/leo');
    await go('/levels/easy/leo/1');
    await run('up');
    expect([shown(), idx()]).toEqual(['/levels/easy', 1]);
  });

  it('behind any tab there is only Home', async () => {
    await tab('/levels');
    await go('/levels/easy');
    await go('/levels/easy/leo');
    await tab('/kopilka');
    expect([shown(), idx()]).toEqual(['/kopilka', 1]);
    await tab('/levels');
    await system();
    expect([shown(), idx()]).toEqual(['/home', 0]);
  });

  it('the Home tab goes back to Home', async () => {
    await tab('/levels');
    await go('/levels/easy');
    await tab('/home');
    expect([shown(), idx()]).toEqual(['/home', 0]);
  });
});

describe('parentOf', () => {
  it.each([
    ['/levels/easy/leo/3', '/levels/easy/leo'],
    ['/levels/easy/leo', '/levels/easy'],
    ['/levels/easy', '/levels'],
    ['/levels', '/'],
    ['/review', '/kopilka'],
    ['/settings', '/dashboard'],
    ['/testing/abc', '/testing'],
    ['/player', '/levels'],
    ['/house', '/'],
    ['/how-to-use', '/'],
  ])('%s -> %s', (from, to) => expect(parentOf(from)).toBe(to));
});
