import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { IconType } from 'react-icons';
import { LuAnnoyed, LuFlame, LuFrown, LuGift, LuHeartPulse, LuLaugh, LuMeh, LuMilk, LuSmile, LuSnowflake, LuThermometerSnowflake } from 'react-icons/lu';

/**
 * How he is doing, for the room's status button: the fire, the milk in him and
 * his mood, plus a short list of what just happened (the fire went out, he drank
 * a glass, it started to snow...). The latest note also pops up for a few
 * seconds at the top of the room, so you see why he is shivering without
 * opening anything.
 */

export type FireState = 'burning' | 'dying' | 'cold' | 'fetching' | 'carrying';

export type NoteKind = 'fireDying' | 'fireOut' | 'fetching' | 'fireLit' | 'drank' | 'full' | 'snow' | 'gift' | 'giftOpen' | 'hungry' | 'fridgeEmpty';

export interface RoomNote {
  id: number;
  kind: NoteKind;
  /** Date.now() when it happened. */
  at: number;
}

export type MoodReason = 'warm' | 'cold' | 'fed' | 'hungry' | 'fun';

export interface RoomStatusData {
  /** null: there is nothing to burn a fire in yet. */
  fire: FireState | null;
  /** Seconds the fire takes to die down (the bar drains over it). */
  fireDies: number;
  glasses: number;
  /** Glasses that fill him up. */
  full: number;
  /** The account's milk ran out (only /house knows). */
  hungry: boolean;
  /** Days of milk left in the fridge, when known. */
  daysOfMilk?: number;
  mood: { score: number; reasons: MoodReason[] };
  notes: RoomNote[];
}

/** 0–100 from what he feels right now; the reasons say why. */
export function moodOf({ fire, glasses, hungry, fun }: { fire: FireState | null; glasses: number; hungry: boolean; fun: boolean }) {
  let score = 60;
  const reasons: MoodReason[] = [];
  if (fire === 'burning') {
    score += 15;
    reasons.push('warm');
  } else if (fire !== null && fire !== 'dying') {
    score -= 25;
    reasons.push('cold');
  }
  if (hungry) {
    score -= 40;
    reasons.push('hungry');
  } else if (glasses > 0) {
    score += Math.min(glasses, 3) * 5;
    reasons.push('fed');
  }
  if (fun) {
    score += 15;
    reasons.push('fun');
  }
  return { score: Math.max(0, Math.min(100, score)), reasons };
}

/** Red: something needs you (he's cold, no milk); amber: it will soon; none: all well. */
export function alertOf(s: Pick<RoomStatusData, 'fire' | 'hungry'>): 'red' | 'amber' | null {
  if (s.hungry || s.fire === 'cold' || s.fire === 'fetching' || s.fire === 'carrying') return 'red';
  if (s.fire === 'dying') return 'amber';
  return null;
}

const MOODS: { min: number; key: string; icon: IconType; color: string }[] = [
  { min: 80, key: 'happy', icon: LuLaugh, color: '#3f9b5a' },
  { min: 60, key: 'content', icon: LuSmile, color: '#5a9a3f' },
  { min: 40, key: 'meh', icon: LuMeh, color: '#c08a1e' },
  { min: 20, key: 'sad', icon: LuFrown, color: '#c8642c' },
  { min: 0, key: 'miserable', icon: LuAnnoyed, color: '#c23b3b' },
];
const moodBand = (score: number) => MOODS.find((m) => score >= m.min) ?? MOODS[MOODS.length - 1];

const NOTE_ICON: Record<NoteKind, IconType> = {
  fireDying: LuFlame,
  fireOut: LuThermometerSnowflake,
  fetching: LuFlame,
  fireLit: LuFlame,
  drank: LuMilk,
  full: LuMilk,
  snow: LuSnowflake,
  gift: LuGift,
  giftOpen: LuGift,
  hungry: LuMilk,
  fridgeEmpty: LuMilk,
};
const NOTE_BAD: Partial<Record<NoteKind, boolean>> = { fireOut: true, hungry: true, fireDying: true, fridgeEmpty: true };

const FIRE_LEVEL: Record<FireState, number> = { burning: 100, dying: 8, cold: 0, fetching: 0, carrying: 0 };

function Bar({ value, color, seconds = 0.6 }: { value: number; color: string; seconds?: number }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-ink/10">
      <div className="h-full rounded-full" style={{ width: `${value}%`, background: color, transition: `width ${seconds}s linear` }} />
    </div>
  );
}

function ago(t: (k: string, o?: Record<string, unknown>) => string, at: number, now: number) {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 45) return t('house.status.justNow');
  return t('house.status.minutesAgo', { count: Math.max(1, Math.round(s / 60)) });
}

function Row({ icon: Icon, color, title, value, children }: { icon: IconType; color: string; title: string; value: string; children?: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2.5 py-1.5">
      <span className="mt-0.5 flex h-8 w-8 flex-none items-center justify-center rounded-full" style={{ background: `${color}1f`, color }}>
        <Icon size={17} aria-hidden="true" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[12px] font-semibold leading-none text-ink/60">{title}</span>
          <span className="truncate text-[13px] font-semibold leading-none text-ink">{value}</span>
        </div>
        {children}
      </div>
    </div>
  );
}

function StatusPanel({ s }: { s: RoomStatusData }) {
  const { t } = useTranslation();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, []);
  const mood = moodBand(s.mood.score);
  const fireColor = s.fire === 'burning' ? '#e0782a' : s.fire === 'dying' ? '#c08a1e' : '#5d84b0';
  const milkColor = s.hungry ? '#c23b3b' : '#3b82b8';
  const milkText = s.hungry
    ? t('house.status.milk.out')
    : s.glasses >= s.full
      ? t('house.status.milk.full')
      : s.glasses > 0
        ? t('house.status.milk.some', { count: s.glasses })
        : t('house.status.milk.none');
  return (
    <div className="w-72 max-w-[calc(100vw-1.5rem)] rounded-2xl bg-white/95 p-3 shadow-lg backdrop-blur" role="group" aria-label={t('house.status.title')}>
      {s.fire && (
        <Row icon={LuFlame} color={fireColor} title={t('house.status.fire.title')} value={t(`house.status.fire.${s.fire}`)}>
          <Bar value={FIRE_LEVEL[s.fire]} color={fireColor} seconds={s.fire === 'dying' ? s.fireDies : 0.6} />
        </Row>
      )}
      <Row icon={LuMilk} color={milkColor} title={t('house.status.milk.title')} value={milkText}>
        <div className="flex gap-1" aria-hidden="true">
          {Array.from({ length: s.full }, (_, i) => (
            <span key={i} className="h-1.5 flex-1 rounded-full" style={{ background: i < s.glasses ? milkColor : 'rgba(0,0,0,0.1)' }} />
          ))}
        </div>
        {s.daysOfMilk !== undefined && !s.hungry && (
          <span className="text-[12px] leading-none text-ink/55">{t('house.status.milk.days', { count: s.daysOfMilk })}</span>
        )}
      </Row>
      <Row icon={mood.icon} color={mood.color} title={t('house.status.mood.title')} value={t(`house.status.mood.${mood.key}`)}>
        <Bar value={s.mood.score} color={mood.color} />
        {s.mood.reasons.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {s.mood.reasons.map((r) => (
              <span key={r} className={`rounded-full px-1.5 py-0.5 text-[12px] leading-none ${r === 'cold' || r === 'hungry' ? 'bg-[#c23b3b]/10 text-[#a83232]' : 'bg-ink/5 text-ink/70'}`}>
                {t(`house.status.why.${r}`)}
              </span>
            ))}
          </div>
        )}
      </Row>
      <div className="mt-1.5 border-t border-ink/10 pt-2">
        <div className="mb-1 text-[12px] font-semibold leading-none text-ink/60">{t('house.status.notes')}</div>
        {s.notes.length === 0 ? (
          <p className="m-0 py-1 text-[12px] text-ink/50">{t('house.status.quiet')}</p>
        ) : (
          <ul className="m-0 flex max-h-40 list-none flex-col gap-1 overflow-y-auto p-0">
            {s.notes.map((n) => {
              const Icon = NOTE_ICON[n.kind];
              return (
                <li key={n.id} className="flex items-center gap-2 text-[12.5px] leading-snug text-ink">
                  <Icon size={14} aria-hidden="true" className={`flex-none ${NOTE_BAD[n.kind] ? 'text-[#c8642c]' : 'text-ink/50'}`} />
                  <span className="min-w-0 flex-1">{t(`house.status.note.${n.kind}`)}</span>
                  <span className="flex-none text-[12px] text-ink/45">{ago(t, n.at, now)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

/** The button in the room's bar; a dot shows when something needs a look. */
export function StatusButton({ status, className = '', wordClassName = '' }: { status: RoomStatusData; className?: string; wordClassName?: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);
  const alert = alertOf(status);
  return (
    <div ref={box} className="relative flex-none">
      <button
        type="button"
        title={t('house.status.title')}
        aria-label={t('house.status.title')}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`relative ${className} ${open ? 'bg-[#e8f2fb]' : 'hover:bg-[#e8f2fb]'}`}
      >
        <LuHeartPulse size={20} aria-hidden="true" />
        <span aria-hidden="true" className={wordClassName}>
          {t('house.status.title')}
        </span>
        {alert && (
          <span
            aria-hidden="true"
            className={`absolute right-2 top-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white ${alert === 'red' ? 'bg-[#d6453d]' : 'bg-[#e0a52a]'} ${alert === 'red' ? 'animate-pulse' : ''}`}
          />
        )}
      </button>
      {open && (
        <div className="absolute right-0 bottom-full mb-3">
          <StatusPanel s={status} />
        </div>
      )}
    </div>
  );
}

/** The newest note, shown for a few seconds at the top of the room. */
export function StatusToast({ note, className = '' }: { note: RoomNote | null; className?: string }) {
  const { t } = useTranslation();
  const [shown, setShown] = useState<RoomNote | null>(null);
  useEffect(() => {
    if (!note) return;
    setShown(note);
    const id = window.setTimeout(() => setShown(null), 4500);
    return () => window.clearTimeout(id);
  }, [note]);
  if (!shown) return null;
  const Icon = NOTE_ICON[shown.kind];
  return (
    <div role="status" className={`pointer-events-none absolute inset-x-0 z-20 flex justify-center px-3 ${className}`}>
      <div className="flex items-center gap-2 rounded-full bg-white/92 px-3.5 py-2 text-[13px] font-semibold text-ink shadow-md backdrop-blur">
        <Icon size={16} aria-hidden="true" className={NOTE_BAD[shown.kind] ? 'text-[#c8642c]' : 'text-[#3b82b8]'} />
        {t(`house.status.note.${shown.kind}`)}
      </div>
    </div>
  );
}
