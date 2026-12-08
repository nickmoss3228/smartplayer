// components/Home/PenguinHouseCard.tsx
//
// The hub's way into the penguin's house: a miniature of his cabin (a Blender
// render, house_mini in assets-src/mascot/build_house.py), the penguin in
// front of it, and the glasses of milk left in the fridge. A tap anywhere opens /house. When the fridge is
// empty he is sad and the card says so, with one way to a story to earn milk.
//
// A card with a link inside a link is invalid HTML, so the card is a box with
// two links: one stretched over the whole card (to /house) and the CTA above
// it (to /levels).

import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { IoChevronForward, IoHeadsetOutline, IoTimeOutline } from 'react-icons/io5';
import Mascot from '../Mascot/Mascot';
import { usePenguin } from '../../context/PenguinContext';
import { MilkIcon } from '../ui/MilkIcon';
import { useHubHouse } from './useHubData';
import houseMini from '../../assets/house/house_mini.webp';

const PenguinHouseCard = () => {
  const { t } = useTranslation();
  const { house, failed } = useHubHouse();
  const { look } = usePenguin();
  const hungry = Boolean(house?.hungry);
  const running = Boolean(house) && !hungry && house!.daysOfMilk <= 2;

  return (
    <div className="group relative flex h-full min-h-[220px] flex-col overflow-hidden rounded-card border border-line bg-[linear-gradient(to_bottom,#eaf5fb_0%,#d3e8f4_100%)]">
      <Link
        to="/house"
        aria-label={t('house.card.enter')}
        className="absolute inset-0 z-0 rounded-card no-underline
          focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
      />

      {/* The snow he stands on. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-10 -right-8 h-24 w-64 rounded-[50%] bg-white/80 sm:w-72"
      />

      {/* His house, in miniature: it grows a little when the card is hovered, as if stepping closer. */}
      <img
        src={houseMini}
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute bottom-4 right-1 w-[150px] origin-bottom transition-transform duration-300 group-hover:scale-[1.04] sm:w-[190px]"
      />

      {house && !failed && (
        // Mascot is `relative` itself, so a wrapper places it on the snow
        <div className="pointer-events-none absolute bottom-0 right-[78px] w-[72px] sm:right-[100px] sm:w-[84px] [&_*]:!pointer-events-none">
          <Mascot expression={hungry ? 'sad' : 'neutral'} action={hungry ? 'sad' : 'idle'} look={look} className="w-full" />
        </div>
      )}

      <div className="pointer-events-none relative flex flex-1 flex-col justify-between gap-3 p-4">
        <div className="min-w-0 pr-[148px] sm:pr-[188px]">
          <span className="flex items-center justify-between gap-2">
            <span className="block text-lg font-extrabold leading-tight text-ink">{t('house.card.title')}</span>
            {!house && (
              <IoChevronForward
                size={20}
                aria-hidden="true"
                className="flex-none text-ink transition-transform group-hover:translate-x-0.5"
              />
            )}
          </span>

          {house && (
            <>
              <span className="mt-2 flex items-center gap-1.5 text-[14px] font-semibold text-ink">
                <MilkIcon size={18} className="flex-none text-[#3b82b8]" />
                {t('house.card.milk', { count: house.milk })}
              </span>
              {!hungry && (
                <span className="mt-0.5 block text-[13px] text-dim">{t('house.card.days', { count: house.daysOfMilk })}</span>
              )}
            </>
          )}
        </div>

        {hungry && (
          <div className="pr-[148px] sm:pr-[188px]">
            <p className="m-0 text-[13px] leading-snug text-ink/80">{t('house.card.hungry')}</p>
            <Link
              to="/levels"
              className="pointer-events-auto relative z-10 mt-2 inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5 text-[13px] font-semibold text-ink no-underline transition-colors hover:bg-white/70
                focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
            >
              <IoHeadsetOutline size={16} aria-hidden="true" />
              {t('house.card.listen')}
            </Link>
          </div>
        )}

        {running && (
          <p className="m-0 flex items-center gap-1.5 pr-[148px] text-[13px] leading-snug text-ink/70 sm:pr-[188px]">
            <IoTimeOutline size={16} aria-hidden="true" className="flex-none" />
            {t('house.card.running')}
          </p>
        )}
      </div>
    </div>
  );
};

export default PenguinHouseCard;
