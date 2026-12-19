// components/Home/PenguinHouseCard.tsx
//
// The hub's way into the penguin's house: his living room fills the card (a
// picture of the 3D room of /house, fire and tree, taken from the room itself),
// the live penguin in the middle of it, and a tag that says how he feels
// (HomePenguin: he greets the learner and puts on a show for his mood), and the
// glasses of milk left in the fridge. A tap anywhere opens /house. When the
// milk runs low or out he is sad, and a button under his feet leads to a story
// to earn milk.
//
// A card with a link inside a link is invalid HTML, so the card is a box with
// two links: one stretched over the whole card (to /house) and the CTA above
// it (to /levels).

import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { IoChevronForward, IoHeadsetOutline } from 'react-icons/io5';
import { LuFrown, LuIceCreamCone, LuLaugh } from 'react-icons/lu';
import HomePenguin from './HomePenguin';
import { isSad, moodOf } from './penguinGreeting';
import { useAuth } from '../../context/AuthContext';
import { useProfile } from '../../context/ProfileContext';
import { MilkIcon } from '../ui/MilkIcon';
import { useHubHouse } from './useHubData';
import houseRoom from '../../assets/house/house_room.webp';

const PenguinHouseCard = () => {
  const { t } = useTranslation();
  const { house, failed } = useHubHouse();
  const { user } = useAuth();
  const { profile } = useProfile();
  const hungry = Boolean(house?.hungry);
  // how he feels: hungry or about to be (sad: his show asks you to come and feed him), happy, or
  // over the moon after an ice cream; calm while nothing is known
  const mood = moodOf(house ?? null);
  const sad = isSad(mood);
  const MoodIcon = sad ? LuFrown : mood === 'treat' ? LuIceCreamCone : LuLaugh;

  return (
    <div className="group relative flex h-full min-h-[270px] flex-col overflow-hidden rounded-card border border-line bg-[#1d120c]">
      {/* His living room fills the card: it leans in a little when the card is hovered, as if stepping closer. */}
      <img
        src={houseRoom}
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover object-[50%_62%] transition-transform duration-500 group-hover:scale-[1.04]"
      />
      {/* a soft shade at the top and the left, so the words read over the room */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_bottom,rgba(20,12,8,0.72)_0%,rgba(20,12,8,0.25)_45%,rgba(20,12,8,0)_70%),linear-gradient(to_right,rgba(20,12,8,0.45)_0%,rgba(20,12,8,0)_55%)]"
      />

      <Link
        to="/house"
        aria-label={t('house.card.enter')}
        className="absolute inset-0 z-0 rounded-card no-underline
          focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
      />

      {/* He greets the learner by name and never stops for long; above the stretched link, so a tap on him is his. */}
      {(house || failed) && (
        <HomePenguin mood={mood} lifted={sad} name={profile?.nickname?.trim() || undefined} userId={user?.id} />
      )}

      <div className="pointer-events-none relative z-20 flex flex-1 flex-col justify-between gap-3 p-4">
        <div className="min-w-0">
          <span className="flex items-center justify-between gap-2">
            <span className="block text-lg font-extrabold leading-tight text-white [text-shadow:0_1px_6px_rgba(0,0,0,0.5)]">{t('house.card.title')}</span>
            {house ? (
              <span
                className={`flex flex-none items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-bold leading-none shadow-sm ${
                  sad ? 'bg-[#fde4e1] text-[#a8322b]' : 'bg-[#e3f6e6] text-[#23733a]'
                }`}
              >
                <MoodIcon size={14} aria-hidden="true" />
                {t(`house.card.mood.${mood}`)}
              </span>
            ) : (
              <IoChevronForward size={20} aria-hidden="true" className="flex-none text-white transition-transform group-hover:translate-x-0.5" />
            )}
          </span>

          {house && (
            <>
              <span className="mt-2 flex items-center gap-1.5 text-[14px] font-semibold text-white [text-shadow:0_1px_4px_rgba(0,0,0,0.5)]">
                <MilkIcon size={18} className="flex-none text-[#bfe3ff]" />
                {t('house.card.milk', { count: house.milk })}
              </span>
              {!hungry && (
                <span className="mt-0.5 block text-[13px] text-white/80 [text-shadow:0_1px_4px_rgba(0,0,0,0.5)]">{t('house.card.days', { count: house.daysOfMilk })}</span>
              )}
            </>
          )}
        </div>

        {/* under his feet, in the middle: he says he's hungry himself (his greeting and a tap) */}
        {sad && (
          <div className="flex justify-center">
            <Link
              to="/levels"
              className="pointer-events-auto relative z-30 inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[13px] font-semibold text-ink no-underline shadow-sm transition-colors hover:bg-white/85
                focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
            >
              <IoHeadsetOutline size={16} aria-hidden="true" />
              {t('house.card.listen')}
            </Link>
          </div>
        )}
      </div>
    </div>
  );
};

export default PenguinHouseCard;
