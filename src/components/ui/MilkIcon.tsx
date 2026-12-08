import React from "react";

/**
 * A glass of milk: a slightly tapered tumbler, filled about two-thirds. It is
 * BitAward's icon — the learner earns milk to feed the penguin and build its
 * house. Same outline style as JarIcon (24 box, round caps, currentColor).
 */
export const MilkIcon: React.FC<{ size?: number; className?: string }> = ({ size = 16, className }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M5.6 10h12.8l-1 9.2a1.8 1.8 0 0 1-1.8 1.6H8.4a1.8 1.8 0 0 1-1.8-1.6L5.6 10Z" fill="currentColor" fillOpacity={0.22} stroke="none" />
    <path d="M5 4h14l-1.5 15.2a1.8 1.8 0 0 1-1.8 1.6H8.3a1.8 1.8 0 0 1-1.8-1.6L5 4Z" />
    <path d="M5.6 10h12.8" />
  </svg>
);
