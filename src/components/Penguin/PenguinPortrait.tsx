// components/Penguin/PenguinPortrait.tsx
//
// The penguin as a learner's picture, cropped round on a soft background: the
// avatar of the learner's level where it is known, the plain penguin elsewhere.
import React from "react";
import type { PenguinLook } from "../../config/wardrobeCatalog";
import { levelPortraitUrl, portraitUrl } from "./portraits";

interface PenguinPortraitProps {
  look?: PenguinLook | null;
  /** The learner's level: each has an avatar of its own. */
  level?: number;
  /** Side in px. Without it the size comes from `className`. */
  size?: number;
  alt?: string;
  className?: string;
}

const PenguinPortrait: React.FC<PenguinPortraitProps> = ({ look, level, size, alt = "", className = "" }) => (
  <img
    src={level === undefined ? portraitUrl(look) : levelPortraitUrl(level)}
    alt={alt}
    width={size}
    height={size}
    draggable={false}
    style={size ? { width: size, height: size } : undefined}
    className={`rounded-full bg-[#d8ebf6] object-cover ${className}`}
  />
);

export default PenguinPortrait;
