// auth/Dashboard/badgeText.ts
//
// The words around the badges that the shelf and the badges window share.

import type { TFunction } from 'i18next';
import { formatAmount, type AchievementCategory, type AchievementTier } from '../../config/achievementsConfig';
import type { NextBadge } from '../../modules/profile/profileModel';

/** "Слушатель II", or just "Слушатель" for the whole ladder. */
export const badgeName = (t: TFunction, category: AchievementCategory, tier?: AchievementTier): string =>
  t(`profile.badges.names.${category.key}`, {
    tier: tier ? t(`profile.badges.tiers.${tier.tier}`) : '',
  }).trim();

/**
 * What is left to a badge: "ещё 16 слов". A streak has to be run from its first
 * day, so counting on from the record would promise too little: it says the
 * whole length instead, "30 дней подряд".
 */
export const leftToEarn = (t: TFunction, next: NextBadge): string => {
  if (next.category.key === 'studyStreak') {
    return t('profile.badges.inARow', { amount: formatAmount(t, next.category, next.tier.threshold) });
  }
  // Listening is stored in seconds and shown in minutes: round up, never "0 min".
  const missing = next.category.unitKey === 'hours' ? Math.ceil(next.missing / 60) * 60 : next.missing;
  return t('profile.badges.left', { amount: formatAmount(t, next.category, missing) });
};
