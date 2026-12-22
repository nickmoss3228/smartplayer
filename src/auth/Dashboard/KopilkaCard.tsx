import React from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { IoBookmark } from "react-icons/io5";
import { JarDrawing } from "../../modules/vocab/JarIcon";
import { useKopilkaSummary } from "./useKopilkaSummary";
import { buttonPrimary, buttonSecondary } from "../../components/ui/buttonStyles";

/** The Dashboard's копилка card: the count, a few recent words, and the way in. */
/**
 * `quiet`: both buttons secondary, for a screen whose one primary action is
 * elsewhere (the hub's Continue; design manifest §5).
 */
const KopilkaCard: React.FC<{ quiet?: boolean }> = ({ quiet = false }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { count, chips, rest, markCount } = useKopilkaSummary();

  return (
    <div className="bg-white rounded-card border border-line p-4 sm:p-6">
      <div className="flex items-center gap-4">
        <JarDrawing fresh={3} className="h-[70px] w-[62px] flex-shrink-0" />
        <div className="min-w-0">
          <p className="m-0 font-mono text-[12px] uppercase tracking-[0.08em] text-dim">{t("kopilka.title")}</p>
          <p className="m-0 text-2xl font-extrabold text-ink">{t("kopilka.words", { count })}</p>
          <p className="m-0 mt-0.5 flex items-center gap-1 text-[13px] text-dim">
            <IoBookmark size={12} aria-hidden="true" />
            {t("kopilka.marks", { count: markCount })}
          </p>
        </div>
      </div>

      {chips.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-1.5">
          {chips.map((p) => (
            <span key={p.key} className="rounded-chip bg-room border border-line px-2 py-1 text-[13px] font-semibold">
              {p.word}
            </span>
          ))}
          {rest > 0 && (
            <span className="rounded-chip bg-room border border-line px-2 py-1 text-[13px] font-semibold text-dim">
              +{rest}
            </span>
          )}
        </div>
      )}

      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <button type="button" onClick={() => navigate("/kopilka")} className={`${buttonSecondary} sm:flex-1`}>
          {t("kopilka.open")}
        </button>
        <button
          type="button"
          onClick={() => navigate("/kopilka#review")}
          disabled={markCount === 0}
          className={`${quiet ? buttonSecondary : buttonPrimary} sm:flex-1`}
        >
          {t("kopilka.repeatMarks")}
        </button>
      </div>
    </div>
  );
};

export default KopilkaCard;
