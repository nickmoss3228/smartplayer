import { useCallback } from "react";
import { useExperience } from "../../context/ExperienceContext";
import { useAppLocale } from "../../types/storyGroups";
import type { Economy } from "./math";

/** A level's name («Звание») in one language; 0 is the newcomer. */
export const levelNameIn = (economy: Economy, level: number, locale: "ru" | "en"): string => {
  const of = economy.levels[level - 1] ?? economy.newcomer;
  return locale === "ru" ? of.nameRu : of.nameEn;
};

/** The names the admin gave the levels, in the reader's language. */
export const useLevelName = (): ((level: number) => string) => {
  const { economy } = useExperience();
  const locale = useAppLocale();
  return useCallback((level: number) => levelNameIn(economy, level, locale), [economy, locale]);
};
