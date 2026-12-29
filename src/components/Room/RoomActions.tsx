import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { IconType } from 'react-icons';
import { LuAppWindow, LuArmchair, LuFlame, LuHand, LuHeadphones, LuMilk, LuMoon, LuMusic, LuPartyPopper, LuPersonStanding, LuSofa, LuUtensils, LuVolume2, LuVolumeX, LuWind } from 'react-icons/lu';
import { PiBirdBold } from 'react-icons/pi';
import type { SoundChannel, SoundMix } from './roomSound';
import { StatusButton, type RoomStatusData } from './RoomStatus';

/** What the buttons under the room ask him to do. */
export const ROOM_COMMANDS = ['drink', 'sit', 'sleep', 'warm', 'window', 'dance', 'music', 'stretch', 'wave'] as const;
export type RoomCommand = (typeof ROOM_COMMANDS)[number];

/** The buttons actually shown. Stretch stays a command (he still stretches by himself) but has no button. */
const SHOWN_COMMANDS = ROOM_COMMANDS.filter((c) => c !== 'stretch');

const ICONS: Record<RoomCommand, IconType> = {
  drink: LuMilk,
  sit: LuArmchair,
  sleep: LuMoon,
  warm: LuFlame,
  window: LuAppWindow,
  dance: LuPartyPopper,
  music: LuHeadphones,
  stretch: LuPersonStanding,
  wave: LuHand,
};

/** A button under the room: an icon with a word under it, so nobody has to guess what it does. */
const ACTION = 'flex h-11 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl border-0 bg-transparent px-0.5 text-ink transition active:scale-95';
const ACTION_WORD = 'max-w-full truncate text-[10px] font-semibold leading-tight sm:text-[11px]';

interface Props {
  onCommand: (c: RoomCommand) => void;
  /** Buttons this home has no use for (nothing to warm up at yet). */
  without?: readonly RoomCommand[];
  /** He has had his fill of milk: the milk button greys out and says so. */
  full?: boolean;
  className?: string;
  /** The sound: a speaker button at the end of the row opens a panel of switches and volumes. */
  sound?: { mix: SoundMix; onMix: (mix: SoundMix) => void };
  /** How he is doing: a button beside the speaker opens the fire, milk and mood, and what just happened. */
  status?: RoomStatusData;
  /** The other room, at the start of the row: a tap takes him there. */
  room?: { to: 'kitchen' | 'living'; onGo: () => void };
}

const CHANNELS: readonly { ch: SoundChannel; icon: IconType }[] = [
  { ch: 'music', icon: LuMusic },
  { ch: 'ambience', icon: LuWind },
  { ch: 'penguin', icon: PiBirdBold },
];

/** Music, the fire and wind, the penguin: each a switch (its icon, struck through while off) and a slider. */
function SoundPanel({ mix, onMix }: { mix: SoundMix; onMix: (mix: SoundMix) => void }) {
  const { t } = useTranslation();
  return (
    <div className="w-64 rounded-2xl bg-white/95 p-3 shadow-lg backdrop-blur" role="group" aria-label={t('house.actions.sound.title')}>
      {CHANNELS.map(({ ch, icon: Icon }) => {
        const { on, volume } = mix[ch];
        const set = (next: Partial<SoundMix[SoundChannel]>) => onMix({ ...mix, [ch]: { ...mix[ch], ...next } });
        const name = t(`house.actions.sound.${ch}`);
        return (
          <div key={ch} className="flex items-center gap-2 py-1">
            <button
              type="button"
              aria-pressed={on}
              title={t(on ? 'house.actions.sound.mute' : 'house.actions.sound.unmute', { name })}
              aria-label={t(on ? 'house.actions.sound.mute' : 'house.actions.sound.unmute', { name })}
              onClick={() => set({ on: !on })}
              className={`relative flex h-8 w-8 flex-none items-center justify-center rounded-full transition active:scale-90 ${
                on ? 'bg-[#e8f2fb] text-ink' : 'bg-ink/5 text-ink/45'
              }`}
            >
              <Icon size={16} aria-hidden="true" />
              {!on && <span aria-hidden="true" className="absolute h-[2px] w-5 rotate-45 rounded-full bg-current" />}
            </button>
            <label className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-[12px] font-semibold leading-none text-ink/70">{name}</span>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(volume * 100)}
                onChange={(e) => set({ volume: Number(e.target.value) / 100, on: true })}
                className="h-4 w-full cursor-pointer accent-[#3b82b8]"
              />
            </label>
          </div>
        );
      })}
    </div>
  );
}

/** The speaker button and its panel (above the row, closing on a tap elsewhere). */
function SoundButton({ mix, onMix }: { mix: SoundMix; onMix: (mix: SoundMix) => void }) {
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
  const silent = CHANNELS.every(({ ch }) => !mix[ch].on || mix[ch].volume === 0);
  const Icon = silent ? LuVolumeX : LuVolume2;
  return (
    <div ref={box} className="relative flex-none">
      <button
        type="button"
        title={t('house.actions.sound.title')}
        aria-label={t('house.actions.sound.title')}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`${ACTION} w-13 ${open ? 'bg-[#e8f2fb]' : 'hover:bg-[#e8f2fb]'}`}
      >
        <Icon size={20} aria-hidden="true" />
        <span aria-hidden="true" className={ACTION_WORD}>
          {t('house.actions.sound.title')}
        </span>
      </button>
      {open && (
        <div className="absolute right-0 bottom-full mb-3">
          <SoundPanel mix={mix} onMix={onMix} />
        </div>
      )}
    </div>
  );
}

export default function RoomActions({ onCommand, full = false, without = [], className = '', sound, status, room }: Props) {
  const { t } = useTranslation();
  const RoomIcon = room?.to === 'kitchen' ? LuUtensils : LuSofa;
  return (
    // phones: the actions across the whole width, the mood and the sound in a row of their own above;
    // wider: all in one line
    <div className={`flex w-full max-w-[460px] flex-col items-end gap-2 sm:w-auto sm:max-w-full sm:flex-row sm:items-center sm:gap-1.5 ${className}`}>
      {room && (
        <button
          type="button"
          onClick={room.onGo}
          title={t(room.to === 'kitchen' ? 'house.rooms.toKitchen' : 'house.rooms.toLiving')}
          aria-label={t(room.to === 'kitchen' ? 'house.rooms.toKitchen' : 'house.rooms.toLiving')}
          className="flex h-11 flex-none items-center gap-1.5 self-start rounded-full bg-white/90 px-3 text-ink shadow-sm backdrop-blur transition hover:bg-white active:scale-95 sm:h-13 sm:self-auto"
        >
          <RoomIcon size={18} aria-hidden="true" />
          <span className="hidden text-[13px] font-semibold sm:inline">{t(room.to === 'kitchen' ? 'house.rooms.kitchen' : 'house.rooms.living')}</span>
        </button>
      )}
      <div
        role="toolbar"
        aria-label={t('house.actions.label')}
        className="order-last flex w-full items-stretch rounded-2xl bg-white/90 p-1 shadow-sm backdrop-blur sm:order-none sm:w-auto"
      >
        {SHOWN_COMMANDS.filter((c) => !without.includes(c)).map((c) => {
          const Icon = ICONS[c];
          const off = c === 'drink' && full;
          const label = off ? t('house.actions.full') : t(`house.actions.${c}`);
          return (
            <button
              key={c}
              type="button"
              title={label}
              aria-label={label}
              aria-disabled={off || undefined}
              onClick={() => onCommand(c)}
              className={`${ACTION} min-w-0 flex-1 sm:w-15 sm:flex-none ${off ? 'opacity-40' : 'hover:bg-[#e8f2fb] active:bg-[#d8e9f8]'}`}
            >
              <Icon size={20} aria-hidden="true" />
              <span aria-hidden="true" className={ACTION_WORD}>
                {t(`house.actions.short.${c}`)}
              </span>
            </button>
          );
        })}
      </div>
      {(sound || status) && (
        <div className="flex flex-none rounded-2xl bg-white/90 p-1 shadow-sm backdrop-blur">
          {status && <StatusButton status={status} className={`${ACTION} w-13`} wordClassName={ACTION_WORD} />}
          {sound && <SoundButton mix={sound.mix} onMix={sound.onMix} />}
        </div>
      )}
    </div>
  );
}
