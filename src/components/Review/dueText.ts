import type { TFunction } from "i18next";
import { dueIn } from "../../modules/vocab/reviewSession";

/** «через 3 дня» / «уже можно»; null when no review is scheduled. */
export const dueText = (t: TFunction, nextDueAt: string | null | undefined): string | null => {
  const when = dueIn(nextDueAt);
  if (!when) return null;
  if (when.kind === "now") return t("review.dueNow");
  return t(when.kind === "hours" ? "review.inHours" : "review.inDays", { count: when.n });
};
