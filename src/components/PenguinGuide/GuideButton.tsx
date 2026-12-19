// components/PenguinGuide/GuideButton.tsx
//
// The penguin's face in a round button: tap it and he explains the page again.
// Sits beside a page's heading wherever a page has a guide.

import portrait from '../../assets/penguin/penguin_portrait.webp';

const GuideButton = ({ onClick, label, expanded }: { onClick: () => void; label: string; expanded?: boolean }) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={label}
    title={label}
    aria-expanded={expanded}
    className="group relative h-11 w-11 flex-none overflow-hidden rounded-full border border-line-strong bg-white transition-transform
      hover:-translate-y-0.5 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
  >
    <img
      src={portrait}
      alt=""
      className="h-full w-full object-cover object-[50%_8%] transition-transform duration-300 group-hover:scale-110"
    />
  </button>
);

export default GuideButton;
