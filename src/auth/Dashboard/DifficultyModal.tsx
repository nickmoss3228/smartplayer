// components/Dashboard/DifficultyModal.tsx
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  IoClose,
  IoCheckmark,
  IoPlay,
  IoLockClosedOutline,
  IoChevronDown,
} from "react-icons/io5";
import { DifficultyOverview, LevelStatus } from "../../types/Dashboard";
import {
  getDifficultyIcon,
  getDifficultyTheme,
  getLevelStatus,
} from "./dashboardModule";
import Sheet from "../../components/Sheet/Sheet";
import { overviewTitle } from "../../modules/hub/hubData";
import { useAppLocale, useStoryGroupsWithStatus, type DifficultySlug } from "../../types/storyGroups";
import StoryThumb from "./StoryThumb";

interface DifficultyModalProps {
  difficulty: string;
  overview: DifficultyOverview;
  onClose: () => void;
}

const DifficultyModal: React.FC<DifficultyModalProps> = ({
  difficulty,
  overview,
  onClose,
}) => {
  const { t } = useTranslation();
  const locale = useAppLocale();
  const [expandedStory, setExpandedStory] = useState<string | null>(
    // Auto-expand if there's only one story
    overview.stories.length === 1 ? overview.stories[0].storyId : null
  );

  const theme = getDifficultyTheme(difficulty);
  const DifficultyIcon = getDifficultyIcon(difficulty);
  // The Stories page's own list (cached there), for each story's cover and
  // reader-facing title.
  const { stories: groups } = useStoryGroupsWithStatus(difficulty as DifficultySlug);
  const groupFor = (storyId: string) => groups.find((g) => g.slug === storyId);

  const getStatusStyle = (status: LevelStatus): string => {
    switch (status) {
      case "completed":
        return `${theme.bg} text-white`;
      case "current":
        return "bg-white text-black ring-2 ring-black/70 ring-offset-2";
      case "available":
        return "bg-black/[0.04] text-black/70 hover:bg-black/[0.08]";
      case "locked":
      default:
        return "bg-black/[0.03] text-black/25 cursor-not-allowed";
    }
  };

  const renderStatusIcon = (status: LevelStatus) => {
    switch (status) {
      case "completed": return <IoCheckmark size={14} />;
      case "current":   return <IoPlay size={12} />;
      case "locked":    return <IoLockClosedOutline size={12} />;
      default:          return null;
    }
  };

  const overallPct =
    overview.total > 0
      ? Math.round((overview.completed / overview.total) * 100)
      : 0;

  return (
    <Sheet onClose={onClose} labelledBy="difficulty-modal-title" widthClass="max-w-lg">
      {/* Modal Header */}
      <div className="p-5 flex items-center justify-between flex-shrink-0 border-b border-line">
        <div className="flex items-center gap-3 min-w-0">
          <div className={`w-11 h-11 rounded-[3px] ${theme.soft} flex items-center justify-center flex-shrink-0`}>
            <DifficultyIcon className={theme.text} size={22} />
          </div>
          <div className="min-w-0">
            <h2 id="difficulty-modal-title" className="text-lg font-bold text-black capitalize truncate">
              {t(`dashboard.difficulty.${difficulty}`)}
            </h2>
            <p className="text-xs text-black/40">
              {t("dashboard.home.partsOf", { completed: overview.completed, count: overview.total })}
            </p>
          </div>
        </div>
        <button
          onClick={onClose}
          className="w-9 h-9 flex-shrink-0 flex items-center justify-center rounded-full bg-black/[0.04] hover:bg-black/10 transition-colors active:scale-90 duration-150"
          aria-label={t("dashboard.difficultyModal.close")}
        >
          <IoClose size={18} className="text-black/60" />
        </button>
      </div>

      {/* Overall progress bar */}
      <div className="px-5 pt-4 pb-2 flex-shrink-0">
        <div className="w-full h-2.5 rounded-full overflow-hidden bg-black/[0.06]">
          <div
            className={`h-full ${theme.bg} transition-all duration-700 ease-out rounded-full`}
            style={{ width: `${overallPct}%` }}
          />
        </div>
      </div>

      {/* Stories list */}
      <div className="overflow-y-auto flex-1 p-5 space-y-3">
        {overview.stories.length === 0 ? (
          <p className="text-center text-black/30 text-sm py-8">
            {t("dashboard.modal.noStories")}
          </p>
        ) : (
          overview.stories.map((story, storyIndex) => {
            const storyPct =
              story.totalParts > 0
                ? Math.round(
                    (story.completedParts.length / story.totalParts) * 100
                  )
                : 0;
            const isExpanded = expandedStory === story.storyId;

            return (
              <div
                key={story.storyId}
                className="rounded-[3px] overflow-hidden bg-black/[0.02] border border-line animate-fade-in"
                style={{ animationDelay: `${storyIndex * 60}ms`, animationFillMode: "backwards" }}
              >
                {/* Story header — click to expand/collapse */}
                <button
                  className="w-full flex items-center gap-3 p-4 hover:bg-black/[0.03] transition-colors text-left"
                  onClick={() =>
                    setExpandedStory(isExpanded ? null : story.storyId)
                  }
                >
                  <StoryThumb
                    slug={story.storyId}
                    group={groupFor(story.storyId)}
                    softClass={theme.soft}
                    textClass={theme.text}
                  />
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-black/85 truncate text-sm">
                      {groupFor(story.storyId)?.title ?? overviewTitle(story, locale)}
                    </p>
                    <p className="text-[12px] text-black/50 mt-0.5">
                      {t("dashboard.home.partsOf", { completed: story.completedParts.length, count: story.totalParts })}
                    </p>
                    {/* Mini bar */}
                    <div className="w-full h-1.5 rounded-full overflow-hidden bg-black/[0.06] mt-2">
                      <div
                        className={`h-full ${theme.bg} rounded-full transition-all duration-500`}
                        style={{ width: `${storyPct}%` }}
                      />
                    </div>
                  </div>
                  <IoChevronDown
                    size={16}
                    className={`text-black/30 ml-1 flex-shrink-0 transition-transform duration-300 ${isExpanded ? "rotate-180" : ""}`}
                  />
                </button>

                {/* Parts grid — shown when expanded */}
                {isExpanded && (
                  <div className="px-4 pb-4 pt-1 animate-fade-in">
                    <p className="font-mono text-[12px] uppercase tracking-[0.08em] text-black/30 mb-3">
                      {t("dashboard.modal.storyParts")}
                    </p>
                    <div className="grid grid-cols-5 gap-2">
                      {Array.from(
                        { length: story.totalParts },
                        (_, index) => {
                          const partNumber = index + 1;
                          const status = getLevelStatus(
                            partNumber,
                            story.completedParts,
                            story.currentPart
                          );

                          return (
                            <div
                              key={partNumber}
                              className={`
                                aspect-square rounded-[3px] flex flex-col items-center justify-center gap-0.5
                                text-sm font-bold transition-all duration-200
                                ${getStatusStyle(status)}
                                ${status !== "locked" ? "cursor-pointer active:scale-90 hover:scale-105" : ""}
                              `}
                              title={`${t("dashboard.modal.part")} ${partNumber} — ${t(`dashboard.status.${status}`)}`}
                            >
                              <span className="text-[12px] opacity-60">
                                {partNumber}
                              </span>
                              {renderStatusIcon(status)}
                            </div>
                          );
                        }
                      )}
                    </div>

                    {/* Legend */}
                    <div className="mt-4 flex flex-wrap gap-3 text-[12px] text-black/40">
                      {(
                        [
                          { status: "completed" as LevelStatus, label: t("dashboard.status.completed") },
                          { status: "current"   as LevelStatus, label: t("dashboard.status.current")   },
                          { status: "available" as LevelStatus, label: t("dashboard.status.available") },
                          { status: "locked"    as LevelStatus, label: t("dashboard.status.locked")    },
                        ]
                      ).map(({ status, label }) => (
                        <div key={status} className="flex items-center gap-1.5">
                          <div
                            className={`w-2.5 h-2.5 rounded-full ${
                              status === "completed"
                                ? theme.bg
                                : status === "current"
                                ? "bg-white ring-2 ring-black/60"
                                : status === "available"
                                ? "bg-black/15"
                                : "bg-black/5"
                            }`}
                          />
                          <span>{label}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </Sheet>
  );
};

export default DifficultyModal;
