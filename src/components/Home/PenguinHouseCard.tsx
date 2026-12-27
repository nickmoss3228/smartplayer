// components/Home/PenguinHouseCard.tsx
//
// The penguin's stage on the hub: a tall card at the top of the page where he
// lives at full height in his living room (a picture of the 3D room of /house,
// fire and tree). HomePenguin greets the learner and puts on a show for his
// mood; a tag at the top says how he feels. The corner across from it stays
// empty: his speech bubble opens there. At the bottom two buttons: into the house and to the wardrobe. When the milk runs low or out
// he is sad, and the first button becomes "listen to a story" instead, since a
// story is what earns him milk.
//
// A card with a link inside a link is invalid HTML, so the card is a box: one
// link stretched over the whole card (to /house), and the buttons above it.

import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { IoHeadsetOutline, IoHomeOutline } from 'react-icons/io5';
import { LuFrown, LuIceCreamCone, LuLaugh, LuShirt } from 'react-icons/lu';
import HomePenguin from './HomePenguin';
import { isSad, moodOf } from './penguinGreeting';
import { useAuth } from '../../context/AuthContext';
import { useProfile } from '../../context/ProfileContext';
import { useHubHouse } from './useHubData';
import houseRoom from '../../assets/house/house_room.webp';

const primary =
  'pointer-events-auto flex h-11 min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-white px-3 text-[14px] font-extrabold text-ink no-underline shadow-sm transition-colors hover:bg-white/85 ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal';
const secondary =
  'pointer-events-auto flex h-11 min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-white/15 px-3 text-[14px] font-extrabold text-white no-underline shadow-[inset_0_0_0_1px_rgba(255,255,255,0.35)] backdrop-blur-sm transition-colors hover:bg-white/25 ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal';

const PenguinHouseCard = () => {
  const { t } = useTranslation();
  const { house, failed } = useHubHouse();
  const { user } = useAuth();
  const { profile } = useProfile();
  // how he feels: hungry or about to be (sad: his show asks you to come and feed him), happy, or
  // over the moon after an ice cream; calm while nothing is known
  const mood = moodOf(house ?? null);
  const sad = isSad(mood);
  const MoodIcon = sad ? LuFrown : mood === 'treat' ? LuIceCreamCone : LuLaugh;

  return (
    <div
      className="group relative flex h-[clamp(300px,43svh,387px)] flex-col overflow-hidden rounded-card border border-line bg-[#1d120c] lg:h-full lg:min-h-[360px]"
    >
      {/* His living room fills the card: it leans in a little when the card is hovered, as if stepping closer. */}
      <img
        src={houseRoom}
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover object-[50%_60%] transition-transform duration-500 group-hover:scale-[1.04]"
      />
      {/* shade at the top for the title and at the bottom for the buttons, clear around him */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_bottom,rgba(20,12,8,0.62)_0%,rgba(20,12,8,0)_28%,rgba(20,12,8,0)_58%,rgba(20,12,8,0.9)_100%)]"
      />

      <Link
        to="/house"
        aria-label={t('house.card.enter')}
        className="absolute inset-0 z-0 rounded-card no-underline
          focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
      />

      {/* He greets the learner by name and never stops for long; above the stretched link, so a tap on him is his. */}
      {(house || failed) && (
        <HomePenguin mood={mood} name={profile?.nickname?.trim() || undefined} userId={user?.id} />
      )}

      <div className="pointer-events-none relative z-20 flex flex-1 flex-col justify-between p-4">
        <div className="flex min-w-0 flex-col items-start gap-1.5">
          <span className="text-lg max-[374px]:text-base font-extrabold leading-tight text-white [text-shadow:0_1px_6px_rgba(0,0,0,0.5)]">{t('house.card.title')}</span>
          {house && (
            <span
              className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-bold leading-none shadow-sm ${
                sad ? 'bg-[#fde4e1] text-[#a8322b]' : 'bg-[#e3f6e6] text-[#23733a]'
              }`}
            >
              <MoodIcon size={14} aria-hidden="true" />
              {t(`house.card.mood.${mood}`)}
            </span>
          )}
        </div>

        <div className="flex flex-col gap-3">
          <div className="flex gap-2">
            {sad ? (
              // the longer label, so it gets more of the row
              <Link to="/levels" className={`${primary} grow-[1.35]`}>
                <IoHeadsetOutline size={17} aria-hidden="true" />
                {t('house.card.listen')}
              </Link>
            ) : (
              <Link to="/house" className={primary}>
                <IoHomeOutline size={17} aria-hidden="true" />
                {t('house.card.goInside')}
              </Link>
            )}
            {sad ? (
              <Link to="/house" className={secondary}>
                <IoHomeOutline size={17} aria-hidden="true" />
                {t('house.card.goInside')}
              </Link>
            ) : (
              <Link to="/dashboard#wardrobe" className={secondary}>
                <LuShirt size={17} aria-hidden="true" />
                {t('house.card.dress')}
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default PenguinHouseCard;
