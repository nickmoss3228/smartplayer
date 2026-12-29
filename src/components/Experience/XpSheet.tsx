// components/Experience/XpSheet.tsx
//
// What XP is, said once and in one place: what it means, what it is for, where
// it comes from and the ladder of levels. Opened from the profile's level card,
// the level bar in the player and the new-level window.

import { useTranslation } from 'react-i18next';
import Sheet from '../Sheet/Sheet';
import { useExperience } from '../../context/ExperienceContext';
import { useLevelName } from '../../modules/experience/useLevelName';
import { useUnlockNames } from '../../modules/experience/unlocks';
import { levelThresholds, XP_SOURCES } from '../../modules/experience/math';
import { levelPortraitUrl } from '../Penguin/portraits';

const XpSheet: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { t, i18n } = useTranslation();
  const { economy, xp, info, sources } = useExperience();
  const levelName = useLevelName();
  const unlockName = useUnlockNames();
  const number = (n: number) => n.toLocaleString(i18n.language);
  const steps = levelThresholds(economy);
  const { short, long } = economy.sentenceXp;
  const pays: Record<(typeof XP_SOURCES)[number], string> = {
    listening: t('profile.xp.rules.listening', { short, long, seconds: economy.longSentenceSeconds }),
    words: t('profile.xp.rules.words', { xp: economy.wordXp }),
    quizzes: t('profile.xp.rules.quizzes', { xp: economy.quizXp.audio }),
    recording: t('profile.xp.rules.recording', { times: number(economy.recording.xpMultiplier) }),
  };
  return (
    <Sheet onClose={onClose} labelledBy="xp-sheet-title">
      <div className="p-5 overflow-y-auto">
        <h2 id="xp-sheet-title" className="m-0 text-[19px] font-black text-ink">{t('profile.xp.title')}</h2>
        <p className="m-0 mt-2 text-[15px] leading-relaxed text-ink">{t('profile.xp.what')}</p>
        <p className="m-0 mt-2 text-[15px] leading-relaxed text-ink">{t('profile.xp.why')}</p>
        <p className="m-0 mt-2 text-[14px] font-bold text-ink">
          {t('profile.xp.levelLine', { level: info.level, xp: number(xp ?? 0) })}
        </p>

        <h3 className="m-0 mt-6 text-[17px] font-black text-ink">{t('profile.xp.sourcesTitle')}</h3>
        <ul className="m-0 mt-3 p-0 list-none flex flex-col gap-2">
          {XP_SOURCES.map((key) => (
            <li key={key} className="flex items-center gap-3 rounded-[14px] border-2 border-ink px-3 py-2.5">
              <span className="flex-1 min-w-0">
                <span className="block text-[15px] font-bold text-ink">{t(`profile.xp.source.${key}`)}</span>
                <span className="block text-[13px] text-dim">{pays[key]}</span>
                {key === 'listening' && economy.sos.xp > 0 && (
                  <span className="block text-[13px] text-dim">{t('profile.xp.sos', { xp: economy.sos.xp })}</span>
                )}
              </span>
              <span className="shrink-0 text-[16px] font-black text-ink tabular-nums">{number(sources[key])} XP</span>
            </li>
          ))}
        </ul>
        <p className="m-0 mt-3 text-[13px] text-dim">
          {t('profile.xp.difficulty', {
            medium: number(economy.multiplier.medium),
            hard: number(economy.multiplier.hard),
          })}
        </p>

        <h3 className="m-0 mt-6 text-[17px] font-black text-ink">{t('profile.xp.levels')}</h3>
        <ol className="m-0 mt-3 p-0 list-none flex flex-col">
          {economy.levels.map((level, i) => {
            const reached = info.level >= i + 1;
            return (
              <li key={i} className="flex items-center gap-3 border-t border-ink/15 py-2.5">
                <img
                  src={levelPortraitUrl(i + 1)}
                  alt=""
                  loading="lazy"
                  className={`h-11 w-11 shrink-0 rounded-full border-2 border-ink bg-[#d8ebf6] object-cover ${reached ? '' : 'opacity-45 grayscale'}`}
                />
                <span className="flex-1 min-w-0">
                  <span className="block text-[15px] font-bold text-ink">
                    {i + 1}. {levelName(i + 1)}
                  </span>
                  {level.unlocks.length > 0 && (
                    <span className="block text-[13px] text-dim">{level.unlocks.map((id) => unlockName(id).name).join(', ')}</span>
                  )}
                </span>
                <span className="shrink-0 text-right text-[13px] font-semibold tabular-nums text-ink">
                  {reached ? t('profile.xp.reached') : `${number(steps[i])} XP`}
                </span>
              </li>
            );
          })}
        </ol>
        <p className="m-0 mt-3 text-[13px] text-dim">{t('profile.xp.neverDrops')}</p>
      </div>
    </Sheet>
  );
};

export default XpSheet;
