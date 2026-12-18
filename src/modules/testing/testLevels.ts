// modules/testing/testLevels.ts
//
// The certificate levels of the Testing page (/testing), A1 to C1, and the
// rules each one is taken under. The page, the hub card and (later) the test
// generator all read this one list, so a rule changes in one place.
//
// The idea: a test is listening only. Its audio and its tasks are generated
// for each attempt and never shown to the same student twice, so a level can
// be retried as often as wanted without learning the answers. Audio cannot
// be slowed down or cut into sentences; it can only be played again, a few
// times at most. Pass, and the student gets a certificate for that level.
//
// The generator, the attempt history that keeps tests from repeating and the
// certificate itself are not built yet; TESTS_OPEN keeps the start button off in production.

import type { DifficultySlug } from '../../types/storyGroups';

export type CefrLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1';

/** Task kinds a test mixes. Each is one malako already has. */
export type TestTaskKind = 'quiz' | 'gapFill' | 'dictation' | 'words';

export interface TestLevel {
  id: CefrLevel;
  /** The milk shelf at the same level, for its colour (themes.levelprogress). */
  shelf: DifficultySlug;
  /** How many recordings one test has, fewest to most. */
  audios: [number, number];
  /** How many times each recording may be played, the first time included. */
  plays: number;
  /** Rough length of one recording, in minutes. */
  audioMinutes: [number, number];
  /** Rough length of the whole test, in minutes. */
  totalMinutes: number;
  /** Share of points needed for the certificate, in per cent. */
  passPercent: number;
  tasks: TestTaskKind[];
}

export const TEST_LEVELS: TestLevel[] = [
  {
    id: 'A1',
    shelf: 'easy',
    audios: [1, 2],
    plays: 3,
    audioMinutes: [0.5, 1],
    totalMinutes: 10,
    passPercent: 70,
    tasks: ['quiz', 'words'],
  },
  {
    id: 'A2',
    shelf: 'easy',
    audios: [2, 3],
    plays: 3,
    audioMinutes: [1, 1.5],
    totalMinutes: 15,
    passPercent: 70,
    tasks: ['quiz', 'words', 'gapFill'],
  },
  {
    id: 'B1',
    shelf: 'medium',
    audios: [3, 3],
    plays: 2,
    audioMinutes: [1.5, 2],
    totalMinutes: 20,
    passPercent: 70,
    tasks: ['quiz', 'gapFill', 'dictation'],
  },
  {
    id: 'B2',
    shelf: 'hard',
    audios: [3, 4],
    plays: 2,
    audioMinutes: [2, 3],
    totalMinutes: 25,
    passPercent: 75,
    tasks: ['quiz', 'gapFill', 'dictation', 'words'],
  },
  {
    id: 'C1',
    shelf: 'hard',
    audios: [4, 5],
    plays: 1,
    audioMinutes: [2, 4],
    totalMinutes: 30,
    passPercent: 75,
    tasks: ['quiz', 'gapFill', 'dictation', 'words'],
  },
];

/**
 * Can a test be started yet? On in development only: it opens in production
 * once certificates exist (phase 3), and until then the rules sheet says the
 * tests are on their way.
 */
export const TESTS_OPEN = import.meta.env.DEV;

/**
 * Which levels a student may pick. For now every one: the student chooses.
 * The plan is for levels to open as the student's results on malako show
 * they are ready, and this is the one place that decision will go.
 */
export const isTestLevelOpen = (level: CefrLevel): boolean =>
  TEST_LEVELS.some((l) => l.id === level);

/** "1–2" for a range, "3" when both ends are the same. */
export const formatRange = ([from, to]: [number, number], locale: string): string => {
  const fmt = (n: number) => n.toLocaleString(locale);
  return from === to ? fmt(from) : `${fmt(from)}–${fmt(to)}`;
};
