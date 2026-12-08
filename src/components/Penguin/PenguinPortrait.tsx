// components/Penguin/PenguinPortrait.tsx
//
// The penguin as a learner's picture: his head (and hat) in the colour he was
// dressed in, cropped round on a soft background. Replaces the voxel portrait.
import React from "react";
import type { PenguinLook } from "../../config/wardrobeCatalog";
import { portraitUrl } from "./portraits";

interface PenguinPortraitProps {
  look?: PenguinLook | null;
  /** Side in px. Without it the size comes from `className`. */
  size?: number;
  alt?: string;
  className?: string;
}

const PenguinPortrait: React.FC<PenguinPortraitProps> = ({ look, size, alt = "", className = "" }) => (
  <img
    src={portraitUrl(look)}
    alt={alt}
    width={size}
    height={size}
    draggable={false}
    style={size ? { width: size, height: size } : undefined}
    className={`rounded-full bg-[#d8ebf6] object-cover ${className}`}
  />
);

export default PenguinPortrait;
