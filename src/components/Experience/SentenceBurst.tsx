// components/Experience/SentenceBurst.tsx
//
// The moment a sentence is finished: where the playhead was, a star opens with
// a ring and a few sparks, and is gone a second later. Gold when the sentence
// was repeated, white for a single hearing. Give it a new `key` per sentence.
//
// Everything stays within 28px of the centre: the phone player's upper half
// scrolls, and a spark past its edge made a scroll bar blink in and out.
import "./experience.css";

const SPARKS = [22, 67, 112, 157, 202, 247, 292, 337];

export default function SentenceBurst({ gold }: { gold: boolean }) {
  const colour = gold ? "var(--xp-gold)" : "#ffffff";
  return (
    <span aria-hidden="true" className="pointer-events-none absolute left-0 top-1/2 block h-0 w-0">
      <span className="xp-ring absolute -left-6 -top-6 h-12 w-12 rounded-full border-2 border-white" />
      {SPARKS.map((angle, i) => (
        <span
          key={angle}
          className="xp-spark absolute -left-[2.5px] -top-[2.5px] h-[5px] w-[5px] rounded-full"
          style={{ "--a": `${angle}deg`, backgroundColor: i % 2 ? "#ffffff" : colour } as React.CSSProperties}
        />
      ))}
      <svg
        viewBox="0 0 24 24"
        width={30}
        height={30}
        className="xp-star absolute -left-[15px] -top-[15px] overflow-visible drop-shadow-[0_2px_3px_rgba(0,0,0,0.3)]"
      >
        <path
          d="M12 2.6l2.8 6 6.5.8-4.8 4.5 1.3 6.5L12 17.2l-5.8 3.2 1.3-6.5-4.8-4.5 6.5-.8L12 2.6z"
          fill={colour}
          stroke={gold ? "#ffffff" : "var(--xp-gold)"}
          strokeWidth={2.4}
          strokeLinejoin="round"
          paintOrder="stroke"
        />
      </svg>
    </span>
  );
}
