// components/Home/ComicBackdrop.tsx
//
// The art behind a black-and-white hub card: a panel from the stories in
// greyscale, a comic's dot screen over it, and a dark fade on the side the
// card's words sit, so white text always reads. Decorative: hidden from
// screen readers, and it never takes a tap.

type Fade = 'up' | 'right' | 'both';

const FADES: Record<Fade, string> = {
  // words at the bottom
  up: 'bg-[linear-gradient(to_top,rgba(0,0,0,0.92)_25%,rgba(0,0,0,0.35)_70%,rgba(0,0,0,0.2)_100%)]',
  // words on the left
  right: 'bg-[linear-gradient(to_right,rgba(0,0,0,0.92)_28%,rgba(0,0,0,0.25)_100%)]',
  // words at the top and the bottom
  both: 'bg-[linear-gradient(to_bottom,rgba(0,0,0,0.7)_0%,rgba(0,0,0,0.15)_40%,rgba(0,0,0,0.92)_100%)]',
};

export const ComicBackdrop = ({
  src,
  position = '50% 50%',
  fade = 'up',
  dim = 1,
}: {
  src: string;
  /** object-position of the art */
  position?: string;
  fade?: Fade;
  /** how strongly the art shows, 0..1 */
  dim?: number;
}) => (
  <span aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
    <img
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      className="absolute inset-0 h-full w-full object-cover grayscale contrast-[1.15] transition-transform duration-700 ease-out group-hover:scale-[1.04]"
      style={{ objectPosition: position, opacity: dim }}
    />
    <span className="comic-dots absolute inset-0 opacity-45" />
    <span className={`absolute inset-0 ${FADES[fade]}`} />
  </span>
);
