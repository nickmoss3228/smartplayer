// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reachGoal, reachGoalOnce } from './metrika';

describe('metrika', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });
  afterEach(() => {
    delete window.ym;
  });

  it('calls ym with the counter id and args', () => {
    const ym = vi.fn();
    window.ym = ym;
    reachGoal('part_started', { part: 2 });
    expect(ym).toHaveBeenCalledWith(112301518, 'reachGoal', 'part_started', { part: 2 });
  });

  it('is a no-op without ym', () => {
    expect(() => reachGoal('signup_done')).not.toThrow();
  });

  it('does not throw when ym throws', () => {
    window.ym = () => {
      throw new Error('blocked');
    };
    expect(() => reachGoal('signup_done')).not.toThrow();
  });

  it('reachGoalOnce fires once per key', () => {
    const ym = vi.fn();
    window.ym = ym;
    reachGoalOnce('vocab_opened', 'easy/a/1');
    reachGoalOnce('vocab_opened', 'easy/a/1');
    reachGoalOnce('vocab_opened', 'easy/a/2');
    expect(ym).toHaveBeenCalledTimes(2);
  });
});
