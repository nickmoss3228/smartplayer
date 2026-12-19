import { describe, expect, it } from 'vitest';
import {
  BADGE_TOTAL,
  earnedBadges,
  levelFor,
  levelStart,
  moscowDay,
  nextBadge,
  partsByDay,
  weekRow,
  xpFrom,
} from './profileModel';
import type { DetailedProgressMap } from '../../types/Dashboard';

describe('xpFrom', () => {
  it('adds the four sources by their rules', () => {
    const xp = xpFrom({ listeningSeconds: 3_659, questionsAnswered: 10, wordsLearned: 4, uniqueStoriesCount: 2 });
    expect(xp).toEqual({ total: 60 + 20 + 20 + 40, listening: 60, answers: 20, words: 20, stories: 40 });
  });

  it('treats missing or negative numbers as zero', () => {
    expect(xpFrom({ listeningSeconds: NaN, questionsAnswered: -3, wordsLearned: 0, uniqueStoriesCount: 1 }).total).toBe(20);
  });
});

describe('levelFor', () => {
  it('starts every level 100 XP further on than the last step', () => {
    expect([1, 2, 3, 4].map(levelStart)).toEqual([0, 100, 300, 600]);
  });

  it('places XP inside a level', () => {
    expect(levelFor(0)).toMatchObject({ level: 1, into: 0, span: 100, toNext: 100, percent: 0, titleKey: 'chick' });
    expect(levelFor(99).level).toBe(1);
    expect(levelFor(100).level).toBe(2);
    expect(levelFor(450)).toMatchObject({ level: 3, into: 150, span: 300, toNext: 150, percent: 50, titleKey: 'listener' });
  });

  it('gives later titles at higher levels', () => {
    expect(levelFor(levelStart(6)).titleKey).toBe('connoisseur');
    expect(levelFor(levelStart(15)).titleKey).toBe('legend');
  });
});

describe('days', () => {
  it('counts a late-evening UTC part on the next Moscow day', () => {
    expect(moscowDay(new Date('2026-12-18T22:30:00Z'))).toBe('2026-12-19');
  });

  const progress: DetailedProgressMap = {
    easy: {
      totalLevels: 5,
      completedLevels: [1, 2, 3],
      currentLevel: 4,
      levelResults: {
        1: { completed: true, correctAnswers: 5, totalQuestions: 5, completedAt: '2026-12-15T10:00:00Z' },
        2: { completed: true, correctAnswers: 5, totalQuestions: 5, completedAt: '2026-12-15T12:00:00Z' },
        3: { completed: true, correctAnswers: 5, totalQuestions: 5, completedAt: '2026-12-17T10:00:00Z' },
        4: { completed: false, correctAnswers: 1, totalQuestions: 5, completedAt: '2026-12-18T10:00:00Z' },
      },
    },
  } as unknown as DetailedProgressMap;

  it('groups passed parts by day', () => {
    const byDay = partsByDay(progress);
    expect(Object.fromEntries(byDay)).toEqual({ '2026-12-15': 2, '2026-12-17': 1 });
  });

  it('lays out Monday to Sunday of this week', () => {
    // Saturday 19 December 2026, Moscow.
    const row = weekRow(partsByDay(progress), new Date('2026-12-19T09:00:00Z'));
    expect(row.map((d) => d.day)).toEqual([
      '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20',
    ]);
    expect(row.map((d) => d.parts)).toEqual([0, 2, 0, 1, 0, 0, 0]);
    expect(row[5]).toMatchObject({ isToday: true, isFuture: false });
    expect(row[6].isFuture).toBe(true);
  });
});

describe('badges', () => {
  const zero = { listeningTime: 0, questionsAnswered: 0, studyStreak: 0, storiesListened: 0, wordsLearned: 0 };

  it('has 25 badges and none at the start', () => {
    expect(BADGE_TOTAL).toBe(25);
    expect(earnedBadges(zero)).toEqual([]);
  });

  it('lists earned tiers and picks the nearest next one', () => {
    const values = { ...zero, questionsAnswered: 160, listeningTime: 1_800 };
    expect(earnedBadges(values).map((b) => b.id)).toEqual(['questionsAnswered:bronze', 'questionsAnswered:silver']);
    const next = nextBadge(values);
    expect(next?.id).toBe('listeningTime:bronze');
    expect(next?.percent).toBe(50);
    expect(next?.missing).toBe(1_800);
  });
});
