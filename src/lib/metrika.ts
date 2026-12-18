// Yandex Metrika goals. The counter itself is loaded by public/metrika.js.
// Ad blockers remove `ym`, so nothing here may ever throw or block the UI.

const COUNTER_ID = 112301518;

export type MetrikaGoal =
  | 'signup_done'
  | 'onboarding_done'
  | 'part_started'
  | 'quiz_submitted'
  | 'part_completed'
  | 'enhanced_mode_on'
  | 'slow_audio_on'
  | 'vocab_opened'
  | 'feedback_sent';

export type MetrikaParams = Record<string, string | number | boolean>;

declare global {
  interface Window {
    ym?: (counterId: number, method: string, ...args: unknown[]) => void;
  }
}

export function reachGoal(goal: MetrikaGoal, params?: MetrikaParams): void {
  try {
    if (typeof window !== 'undefined' && typeof window.ym === 'function') {
      window.ym(COUNTER_ID, 'reachGoal', goal, params);
    }
  } catch {
    // Analytics must never break the app.
  }
}

/** Fires at most once per browser session for the same goal + key. */
export function reachGoalOnce(goal: MetrikaGoal, key: string, params?: MetrikaParams): void {
  try {
    const storageKey = `metrika:${goal}:${key}`;
    if (window.sessionStorage.getItem(storageKey)) return;
    window.sessionStorage.setItem(storageKey, '1');
  } catch {
    // Storage unavailable: just fire.
  }
  reachGoal(goal, params);
}
