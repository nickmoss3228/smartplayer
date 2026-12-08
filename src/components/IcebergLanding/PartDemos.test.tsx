// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SlowDemo, SplitDemo, ThriceDemo, thriceStepMs } from './PartDemos';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;

describe('PartDemos', () => {
  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it.each([0, 1, 2, 3] as const)('ThriceDemo step %i marks that many badges done', (step) => {
    act(() => root.render(<ThriceDemo step={step} />));
    expect(container.querySelectorAll('.dv-part-badge')).toHaveLength(3);
    expect(container.querySelectorAll('.dv-part-badge.is-done')).toHaveLength(step);
    expect(container.querySelectorAll('.dv-part-badge.is-current')).toHaveLength(step < 3 ? 1 : 0);
    expect(container.querySelectorAll('.dv-part-check')).toHaveLength(step === 3 ? 1 : 0);
    expect(container.textContent).toContain('want to do?');
  });

  it('thriceStepMs shortens as the listens speed up', () => {
    expect(thriceStepMs(0)).toBeCloseTo(1500 / 0.65);
    expect(thriceStepMs(1)).toBeCloseTo(1500 / 0.8);
    expect(thriceStepMs(2)).toBe(1500);
  });

  it.each([[0, '0.65×'], [1, '0.8×'], [2, '1×']] as const)('ThriceDemo step %i shows the speed %s', (step, label) => {
    act(() => root.render(<ThriceDemo step={step} />));
    expect(container.querySelector('.dv-part-speed')?.textContent).toBe(label);
    const head = container.querySelector<HTMLElement>('.dv-part-head');
    expect(parseFloat(head?.style.animationDuration ?? '')).toBeCloseTo(thriceStepMs(step));
  });

  it('ThriceDemo puts the speed label under the wave and stretches the wave for slower listens', () => {
    act(() => root.render(<ThriceDemo step={0} />));
    const wave = container.querySelector<HTMLElement>('.dv-part-wave')!;
    const label = container.querySelector('.dv-part-speed')!;
    expect(wave.compareDocumentPosition(label) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(wave.style.getPropertyValue('--tw')).toBe('100.00%');
    act(() => root.render(<ThriceDemo step={2} />));
    expect(container.querySelector<HTMLElement>('.dv-part-wave')!.style.getPropertyValue('--tw')).toBe('65.00%');
  });

  it('ThriceDemo shows no speed label at step 3', () => {
    act(() => root.render(<ThriceDemo step={3} />));
    expect(container.querySelector('.dv-part-speed')).toBeNull();
  });

  it.each([true, false])('SplitDemo renders both fragments with play=%s', (play) => {
    act(() => root.render(<SplitDemo play={play} />));
    expect(container.textContent).toContain('Hi, Tom!');
    expect(container.textContent).toContain('What do you');
    expect(container.textContent).toContain('want to do?');
    expect(!!container.querySelector('.is-play')).toBe(play);
  });

  it.each([true, false])('SlowDemo renders the waveform and both speed labels with play=%s', (play) => {
    act(() => root.render(<SlowDemo play={play} />));
    expect(container.textContent).toContain('want to do?');
    ['1×', '0.8×', '0.65×'].forEach((l) => expect(container.textContent).toContain(l));
    expect(container.querySelectorAll('.dv-part-slow .dv-part-bar')).toHaveLength(24);
    expect(!!container.querySelector('.is-play')).toBe(play);
  });
});
