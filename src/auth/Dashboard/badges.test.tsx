// The badge shelf and the window with all 25: what they count, and that both
// say the same thing. (The old window read other numbers than the card did.)

import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import i18n, { type TFunction } from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from '../../locales/en/translation.json';
import ru from '../../locales/ru/translation.json';
import { ACHIEVEMENT_CATEGORIES } from '../../config/achievementsConfig';
import { badgeLadders, nextBadge, type BadgeValues } from '../../modules/profile/profileModel';
import { BadgeShelf } from './ProfileCards';
import BadgesSheet from './BadgesSheet';
import { badgeName, leftToEarn } from './badgeText';

i18n.use(initReactI18next).init({
  lng: 'ru',
  resources: { en: { translation: en }, ru: { translation: ru } },
  interpolation: { escapeValue: false },
});
const t = i18n.t.bind(i18n) as TFunction;

const zero: BadgeValues = { listeningTime: 0, questionsAnswered: 0, studyStreak: 0, storiesListened: 0, wordsLearned: 0 };
const some: BadgeValues = { listeningTime: 22_000, questionsAnswered: 412, studyStreak: 12, storiesListened: 7, wordsLearned: 34 };
const all: BadgeValues = { listeningTime: 1e6, questionsAnswered: 1e6, studyStreak: 1e6, storiesListened: 1e6, wordsLearned: 1e6 };

const shelf = (values: BadgeValues, loading = false) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <BadgeShelf ladders={badgeLadders(values)} next={nextBadge(values)} loading={loading} onOpenAll={() => {}} />
    </MemoryRouter>,
  );
const sheet = (values: BadgeValues) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <BadgesSheet ladders={badgeLadders(values)} onClose={() => {}} />
    </MemoryRouter>,
  );
const medals = (html: string, state: string) => html.split(`data-medal="${state}"`).length - 1;

describe('badge shelf', () => {
  it('shows one medal of each kind, the highest earned', () => {
    const html = shelf(some);
    expect(medals(html, 'earned')).toBe(5);
    expect(html).toContain('Отвечающий III');
    expect(html).toContain('Все: 10 из 25');
    expect(html).toContain('Ближе всего: Словарь II');
    expect(html).toContain('ещё 16 слов');
  });

  it('gives a new learner five medals to fill, not an empty card', () => {
    const html = shelf(zero);
    expect(medals(html, 'next')).toBe(5);
    expect(html).toContain('Все: 0 из 25');
  });

  it('says so when every badge is earned', () => {
    expect(shelf(all)).toContain('Все 25 значков собраны.');
  });

  it('counts nothing while the numbers are on their way', () => {
    const html = shelf(zero, true);
    expect(medals(html, 'locked')).toBe(5);
    expect(html).not.toContain('0 из 25');
  });
});

describe('badges window', () => {
  it('draws all 25, in the state the shelf counts them in', () => {
    const html = sheet(some);
    expect(medals(html, 'earned')).toBe(10);
    expect(medals(html, 'next')).toBe(5);
    expect(medals(html, 'locked')).toBe(10);
  });

  it('gives every medal its own clip and pattern ids', () => {
    const ids = [...sheet(some).matchAll(/ id="(medal-[^"]+)"/g)].map((m) => m[1]);
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('closes a finished ladder instead of naming a sixth tier', () => {
    const html = sheet(all);
    expect(html.split('Все пять собраны').length - 1).toBe(5);
    expect(medals(html, 'earned')).toBe(25);
  });
});

describe('badge words', () => {
  const next = (values: BadgeValues, key: string) => badgeLadders(values).find((l) => l.category.key === key)!.next!;

  it('asks for a whole streak, not the days missing from the record', () => {
    expect(leftToEarn(t, next(some, 'studyStreak'))).toBe('30 дней подряд');
  });

  it('never says that no minutes are left', () => {
    expect(leftToEarn(t, next({ ...zero, listeningTime: 3_599 }, 'listeningTime'))).toBe('ещё 1 мин');
  });

  it.each([['en', en], ['ru', ru]] as const)('names every kind and tier in %s', (lng, locale) => {
    const tr = i18n.getFixedT(lng) as TFunction;
    for (const category of ACHIEVEMENT_CATEGORIES) {
      expect(locale.profile.badges.short).toHaveProperty(category.key);
      expect(badgeName(tr, category)).not.toMatch(/profile\.|\{\{|\s$/);
      for (const tier of category.tiers) expect(badgeName(tr, category, tier)).toMatch(/ (I|II|III|IV|V)$/);
    }
  });
});
