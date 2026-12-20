// components/Room/HouseLoading.tsx
//
// What /house shows while the room gets ready, in place of a dark screen: the
// drawing of the room (it is already cached from the home card), the penguin
// bobbing, and a bar. Shown twice in a row with the same look: first while the
// page's code downloads (the route's Suspense fallback, no progress known), then
// inside RoomScene while the 3D models load (with progress). Kept free of three.js
// so the route fallback stays in the main bundle cheaply.

import { useTranslation } from 'react-i18next';
import houseRoom from '../../assets/house/house_room.webp';
import penguinPortrait from '../../assets/penguin/penguin_portrait.webp';

interface Props {
  /** 0-100; leave out while nothing is known yet (the bar then runs on its own) */
  progress?: number;
  /** fading out once the room is ready */
  leaving?: boolean;
  className?: string;
}

export default function HouseLoading({ progress, leaving = false, className = 'absolute inset-0 z-[15]' }: Props) {
  const { t } = useTranslation();
  const known = typeof progress === 'number';
  const pct = known ? Math.max(4, Math.min(100, Math.round(progress))) : 0;
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy={!leaving}
      className={`${className} flex items-center justify-center overflow-hidden bg-[#140c08] transition-opacity duration-500 ${leaving ? 'pointer-events-none opacity-0' : 'opacity-100'}`}
    >
      <img src={houseRoom} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full scale-110 object-cover opacity-35 blur-md" />
      <div className="absolute inset-0 bg-gradient-to-b from-[#140c08]/30 via-[#140c08]/50 to-[#140c08]/85" aria-hidden="true" />

      <div className="relative flex w-[min(80vw,300px)] flex-col items-center text-center text-white">
        <img
          src={penguinPortrait}
          alt=""
          aria-hidden="true"
          className="house-loading-bob h-28 w-28 rounded-full border-4 border-white/90 bg-white object-cover shadow-xl"
        />
        <p className="m-0 mt-5 text-[19px] font-extrabold tracking-[-0.02em]">{t('house.loading.title')}</p>
        <p className="m-0 mt-1 text-[14px] text-white/75">{t('house.loading.text')}</p>

        <div
          className="mt-5 h-2.5 w-full overflow-hidden rounded-full bg-white/20"
          role="progressbar"
          aria-label={t('house.loading.title')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={known ? pct : undefined}
        >
          {known ? (
            <div className="h-full rounded-full bg-white transition-[width] duration-300 ease-out" style={{ width: `${pct}%` }} />
          ) : (
            <div className="house-loading-run h-full w-1/3 rounded-full bg-white" />
          )}
        </div>
        <p className="m-0 mt-2 h-4 text-[12px] font-semibold tabular-nums text-white/60">{known ? `${pct}%` : ''}</p>
      </div>
    </div>
  );
}
