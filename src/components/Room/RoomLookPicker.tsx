// components/Room/RoomLookPicker.tsx: the room's colours; levels open more of them.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { IoCheckmark, IoColorPaletteOutline, IoLockClosed } from 'react-icons/io5';
import { useExperience } from '../../context/ExperienceContext';
import { ROOM_LOOKS } from './roomLooks';

interface RoomLookPickerProps {
  current: string;
  busy: boolean;
  failed: boolean;
  onPick: (id: string) => void;
}

export default function RoomLookPicker({ current, busy, failed, onPick }: RoomLookPickerProps) {
  const { t } = useTranslation();
  const { economy, info } = useExperience();
  const [open, setOpen] = useState(false);
  /** The level that opens it, or 0 when no level holds it. */
  const levelOf = (id: string) => economy.levels.findIndex((l) => l.unlocks.includes(`room:${id}`)) + 1;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="house-looks"
        aria-label={t('house.looks.title')}
        title={t('house.looks.title')}
        className={`flex h-10 w-10 flex-none cursor-pointer items-center justify-center rounded-full border-0 shadow-sm ${open ? 'bg-ink text-white' : 'bg-white/90 text-ink hover:bg-white'}`}
      >
        <IoColorPaletteOutline size={20} aria-hidden="true" />
      </button>
      {open && (
        <div id="house-looks" className="absolute left-0 top-12 w-[276px] rounded-card bg-white/95 p-2.5 text-ink shadow-sm">
          <p className="m-0 px-1 pb-1.5 text-[14px] font-extrabold">{t('house.looks.title')}</p>
          <div className="grid grid-cols-3 gap-1.5 [&>*]:min-w-0">
            {ROOM_LOOKS.map((l) => {
              const needs = levelOf(l.id);
              const locked = needs > info.level;
              const on = l.id === current;
              return (
                <button
                  key={l.id}
                  type="button"
                  disabled={locked || busy}
                  aria-pressed={on}
                  onClick={() => onPick(l.id)}
                  className={`flex min-h-[76px] cursor-pointer flex-col items-center justify-center gap-1 rounded-[10px] border-2 bg-white p-1.5 text-[12px] font-semibold leading-tight text-ink disabled:cursor-default ${on ? 'border-ink' : 'border-line'}`}
                >
                  <span
                    aria-hidden="true"
                    className={`grid h-8 w-8 place-items-center rounded-full border border-black/10 text-white ${locked ? 'opacity-55' : ''}`}
                    style={{ background: `linear-gradient(135deg, ${l.swatch[0]} 50%, ${l.swatch[1]} 50%)` }}
                  >
                    {locked ? <IoLockClosed size={14} /> : on ? <IoCheckmark size={18} /> : null}
                  </span>
                  {t(`house.looks.${l.id}`)}
                  {locked && <span className="whitespace-nowrap font-medium text-dim">{t('house.looks.locked', { n: needs })}</span>}
                </button>
              );
            })}
          </div>
          {failed && (
            <p role="alert" className="m-0 px-1 pt-1.5 text-[12px] text-red-600">
              {t('house.kitchen.failed')}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
