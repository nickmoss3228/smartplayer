// components/Testing/LevelLine.tsx
//
// A1 to C1 as one line of stops: down the screen on phones, across from `sm`
// up. Each stop is a button that opens that level's rules (TestRulesSheet).
// A stop's ring takes the colour of the milk shelf at the same level, so the
// line reads as the same ladder the stories climb.

import { useTranslation } from 'react-i18next';
import { IoChevronForward, IoLockClosedOutline, IoRibbonOutline } from 'react-icons/io5';
import { themes } from '../../modules/levelprogress/themes.levelprogress';
import {
  TEST_LEVELS,
  formatRange,
  isTestLevelOpen,
  type CefrLevel,
} from '../../modules/testing/testLevels';

interface LevelLineProps {
  onPick: (level: CefrLevel) => void;
  /** Levels the student holds a certificate for: marked with a ribbon. */
  certified?: CefrLevel[];
  /** Smaller stops and no details, for the hub card. */
  compact?: boolean;
}

const LevelLine = ({ onPick, certified = [], compact = false }: LevelLineProps) => {
  const { t, i18n } = useTranslation();
  const circle = compact ? 'w-11 h-11 text-[15px]' : 'w-14 h-14 text-lg';

  return (
    <ol
      className={`relative m-0 p-0 list-none flex gap-2 ${
        compact ? 'flex-row justify-between' : 'flex-col sm:flex-row sm:justify-between sm:gap-0'
      }`}
    >
      {/* The line itself, from the first stop's centre to the last one's. */}
      <span
        aria-hidden="true"
        className={
          compact
            ? 'absolute h-0.5 bg-line left-[10%] right-[10%] top-[29px]'
            : 'absolute bg-line w-0.5 left-[35px] top-9 bottom-9 sm:w-auto sm:h-0.5 sm:left-[10%] sm:right-[10%] sm:top-9 sm:bottom-auto'
        }
      />
      {TEST_LEVELS.map((level) => {
        const open = isTestLevelOpen(level.id);
        return (
          <li key={level.id} className={compact ? 'flex-1 min-w-0' : 'sm:flex-1'}>
            <button
              type="button"
              onClick={() => onPick(level.id)}
              aria-label={t('testing.line.open', { level: level.id, name: t(`testing.levels.${level.id}.name`) })}
              className={`group relative w-full flex items-center rounded-tile p-2 cursor-pointer
                bg-transparent border-0 hover:bg-room transition-colors
                focus-visible:outline-2 focus-visible:outline-signal
                ${compact ? 'flex-col gap-1.5 text-center' : 'gap-4 text-left sm:flex-col sm:gap-2 sm:text-center'}`}
            >
              <span
                className={`relative z-10 flex-none ${circle} rounded-full bg-white border-2 flex items-center
                  justify-center font-extrabold text-ink tabular-nums transition-transform group-hover:scale-105`}
                style={{ borderColor: themes[level.shelf].accent }}
              >
                {level.id}
                {certified.includes(level.id) && (
                  <IoRibbonOutline
                    aria-hidden="true"
                    size={14}
                    className="absolute -right-1 -top-1 bg-white rounded-full text-ink"
                  />
                )}
                {!open && (
                  <IoLockClosedOutline
                    aria-hidden="true"
                    size={14}
                    className="absolute -right-1 -bottom-1 bg-white rounded-full text-dim"
                  />
                )}
              </span>
              <span className="min-w-0 flex-1">
                {/* The small line has room for the codes only on phones. */}
                <span className={`font-bold text-ink ${compact ? 'hidden sm:block text-[12px]' : 'block text-[15px]'}`}>
                  {t(`testing.levels.${level.id}.name`)}
                </span>
                {!compact && (
                  <span className="block text-[13px] text-dim tabular-nums">
                    {t('testing.line.meta', {
                      audios: formatRange(level.audios, i18n.language),
                      count: level.plays,
                    })}
                  </span>
                )}
              </span>
              {!compact && (
                <IoChevronForward aria-hidden="true" size={18} className="text-dim flex-none sm:hidden" />
              )}
            </button>
          </li>
        );
      })}
    </ol>
  );
};

export default LevelLine;
