// auth/Dashboard/Dashboard.tsx
//
// The Profile page (/dashboard). Growth first: the penguin with his level and
// XP, the study streak with this week's days, the badge shelf, then the
// wardrobe and the way out to settings. What the home hub already shows
// (Kopilka, the wallet, story levels, weeks) is not repeated here.
//
// XP and the level come from ExperienceContext; the badges and the week are
// worked out from the achievement stats and the per-part progress the app
// already loads (modules/profile/profileModel).
import React, { useEffect, useMemo, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../context/AuthContext";
import { usePenguin } from "../../context/PenguinContext";
import { useProfile } from "../../context/ProfileContext";
import { fetchAllDashboardData } from "../../services/dashboardServices";
import { fetchAchievements, type AchievementsResponse } from "../../services/achievementServices";
import { getTotalListeningSeconds } from "../../hooks/useListeningTimer";
import { useListeningTimeSync } from "../../hooks/useListeningTimeSync";
import type { DetailedProgressMap } from "../../types/Dashboard";
import {
  earnedBadges,
  nextBadge,
  partsByDay,
  weekRow,
} from "../../modules/profile/profileModel";
import { usePrefs } from "../../modules/settings/preferences";
import Sheet from "../../components/Sheet/Sheet";
import AchievementsRow from "./AchievementsRow";
import WardrobeDialog from "./WardrobeDialog";
import {
  BadgeShelf,
  ProfileHero,
  QuickStats,
  HelpLinks,
  SettingsLinks,
  StreakCard,
  WardrobeCard,
  XpSheet,
} from "./ProfileCards";
import { useGuide } from "../../components/PenguinGuide/useGuide";
import GuideButton from "../../components/PenguinGuide/GuideButton";
import ProfileGuide from "../../components/PenguinGuide/ProfileGuide";

const readCached = (): DetailedProgressMap | null => {
  try {
    const raw = sessionStorage.getItem("dashboardData");
    return raw ? (JSON.parse(raw).detailedProgress as DetailedProgressMap) : null;
  } catch {
    return null;
  }
};

const Dashboard: React.FC = () => {
  const { t } = useTranslation();
  const { user, loading } = useAuth();
  const { look } = usePenguin();
  const { profile } = useProfile();
  const { dailyGoalParts } = usePrefs();
  const location = useLocation();
  const navigate = useNavigate();

  const [progress, setProgress] = useState<DetailedProgressMap | null>(readCached);
  const [achievements, setAchievements] = useState<AchievementsResponse | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [xpOpen, setXpOpen] = useState(false);
  const [badgesOpen, setBadgesOpen] = useState(false);
  // /dashboard#character (old links) and #wardrobe open the wardrobe at once.
  const [wardrobeOpen, setWardrobeOpen] = useState(
    () =>
      location.hash === "#wardrobe" ||
      location.hash === "#character" ||
      Boolean((location.state as { openWardrobe?: boolean } | null)?.openWardrobe),
  );

  // Asked for once: the browser keeps the state, and a reload would open the wardrobe again.
  const askedForWardrobe = Boolean((location.state as { openWardrobe?: boolean } | null)?.openWardrobe);
  useEffect(() => {
    if (askedForWardrobe) navigate(location.pathname, { replace: true, state: null });
  }, [askedForWardrobe, location.pathname, navigate]);

  useListeningTimeSync(true);

  useEffect(() => {
    if (!user) return;
    const token = localStorage.getItem("token");
    if (!token) {
      setStatsLoading(false);
      return;
    }
    let cancelled = false;
    const load = async () => {
      const [dash, ach] = await Promise.allSettled([fetchAllDashboardData(token), fetchAchievements(token)]);
      if (cancelled) return;
      if (dash.status === "fulfilled") {
        setProgress(dash.value.detailedProgress);
        try {
          sessionStorage.setItem("dashboardData", JSON.stringify(dash.value));
        } catch {
          // a full session store only costs the next visit its instant paint
        }
      }
      if (ach.status === "fulfilled") setAchievements(ach.value);
      setStatsLoading(false);
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [user]);

  const stats = achievements?.stats;
  // Listening time: whichever is further on, this device's timer or the server.
  const listeningSeconds = Math.max(getTotalListeningSeconds(), stats?.listeningSeconds ?? 0);

  const badgeValues = {
    listeningTime: listeningSeconds,
    questionsAnswered: stats?.questionsAnswered ?? 0,
    studyStreak: stats?.longestStreak ?? 0,
    storiesListened: stats?.uniqueStoriesCount ?? 0,
    wordsLearned: stats?.wordsLearned ?? 0,
  };
  const earned = earnedBadges(badgeValues);
  const next = nextBadge(badgeValues);

  const week = useMemo(() => weekRow(partsByDay(progress)), [progress]);

  const guide = useGuide("profile", !statsLoading);

  // Escape closes the sheets (Sheet itself only closes by tap or drag); the
  // wardrobe listens for Escape on its own.
  useEffect(() => {
    if (!xpOpen && !badgesOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setXpOpen(false);
      setBadgesOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [xpOpen, badgesOpen]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-room">
        <div className="text-ink text-xl">{t("dashboard.loading")}</div>
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;

  const name = profile?.nickname || user.email || "";

  return (
    <div className="min-h-screen bg-room pt-(--page-top) pb-28 px-4 sm:px-6">
      <div className="max-w-5xl mx-auto">
        <div className="flex items-center justify-between gap-3 animate-fade-in">
          <h1 className="m-0 text-[28px] sm:text-[32px] font-black tracking-[-0.02em] text-ink">
            {t("profile.title")}
          </h1>
          {(!guide.seen || guide.open) && <GuideButton onClick={guide.show} label={t("profile.guide.again")} />}
        </div>

        <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-start animate-fade-in-delay-1">
          <div className="flex flex-col gap-3.5">
            <ProfileHero
              name={name}
              look={look}
              onOpenXp={() => setXpOpen(true)}
            />
            <StreakCard
              current={stats?.currentStreak ?? 0}
              longest={stats?.longestStreak ?? 0}
              week={week}
              goal={dailyGoalParts}
            />
          </div>
          <div className="flex flex-col gap-3.5">
            <BadgeShelf earned={earned} next={next} onOpenAll={() => setBadgesOpen(true)} />
            <WardrobeCard look={look} onOpen={() => setWardrobeOpen(true)} />
            <QuickStats
              hours={Math.floor(listeningSeconds / 3600)}
              answers={stats?.questionsAnswered ?? 0}
              stories={stats?.uniqueStoriesCount ?? 0}
            />
            <SettingsLinks />
            <HelpLinks />
          </div>
        </div>
      </div>

      {xpOpen && <XpSheet onClose={() => setXpOpen(false)} />}
      {badgesOpen && (
        <Sheet onClose={() => setBadgesOpen(false)} labelledBy="badges-sheet-title" widthClass="sm:max-w-3xl">
          <div className="p-5 overflow-y-auto">
            <h2 id="badges-sheet-title" className="m-0 mb-4 text-[19px] font-black text-ink">
              {t("profile.badges.title")}
            </h2>
            <AchievementsRow />
          </div>
        </Sheet>
      )}
      {wardrobeOpen && <WardrobeDialog onClose={() => setWardrobeOpen(false)} />}
      {guide.open && <ProfileGuide onClose={guide.close} />}
    </div>
  );
};

export default Dashboard;
