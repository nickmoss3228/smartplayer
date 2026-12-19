// pages/Settings.tsx
//
// /settings: what a learner can change. Goal, player defaults and the app's
// own switches are per-device (modules/settings/preferences.ts); the account
// rows act on the server through the same modals the dashboard used.
import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  IoChevronBack,
  IoChevronForward,
  IoCreateOutline,
  IoKeyOutline,
  IoLogOutOutline,
  IoMailOutline,
  IoRefreshOutline,
} from "react-icons/io5";
import type { IconType } from "react-icons";
import { useAuth } from "../context/AuthContext";
import { useProfile } from "../context/ProfileContext";
import { useAppDispatch } from "../hooks/hooks";
import { setPlaybackRate } from "../store/playerslice";
import { restartOnboarding } from "../services/onboardingServices";
import { setLanguage } from "../i18n";
import ChangePasswordModal from "../auth/Dashboard/ChangePasswordModal";
import NicknameModal from "../auth/Dashboard/NicknameModal";
import DeleteAccountSheet from "../components/Settings/DeleteAccountSheet";
import {
  DAILY_GOAL_OPTIONS,
  PLAYBACK_RATE_OPTIONS,
  REPEAT_COUNT_OPTIONS,
  resetGuides,
  setPrefs,
  usePrefs,
} from "../modules/settings/preferences";

/** Settings → «Удалить аккаунт» (DELETE /api/user/account). Off switch kept for a quick roll-back. */
export const DELETE_ACCOUNT_ENABLED = true;

const LANGUAGES = [
  { code: "ru", label: "Русский" },
  { code: "en", label: "English" },
] as const;

const SectionLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <h2 className="m-0 mb-2 px-1 text-[12px] font-bold uppercase tracking-wider text-dim">{children}</h2>
);

const Card: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="bg-white border-2 border-ink rounded-[18px] overflow-hidden divide-y-2 divide-ink/10">
    {children}
  </div>
);

const Row: React.FC<{ title: string; hint?: string; children: React.ReactNode }> = ({ title, hint, children }) => (
  <div className="px-4 py-3.5 flex flex-col gap-2.5">
    <div className="min-w-0">
      <p className="m-0 text-[15px] font-bold text-ink">{title}</p>
      {hint && <p className="m-0 mt-0.5 text-[13px] leading-snug text-dim">{hint}</p>}
    </div>
    {children}
  </div>
);

function Chips<T extends string | number>({
  label,
  options,
  value,
  onPick,
  format,
}: {
  label: string;
  options: readonly T[];
  value: T;
  onPick: (v: T) => void;
  format: (v: T) => string;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = o === value;
        return (
          <button
            key={String(o)}
            type="button"
            aria-pressed={on}
            onClick={() => onPick(o)}
            className={`h-9 px-3 rounded-[10px] border-2 border-ink text-[14px] font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal ${
              on ? "bg-ink text-white" : "bg-white text-ink hover:bg-room"
            }`}
          >
            {format(o)}
          </button>
        );
      })}
    </div>
  );
}

const SwitchRow: React.FC<{
  title: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}> = ({ title, hint, checked, onChange }) => (
  <div className="px-4 py-3.5 flex items-center gap-3">
    <div className="flex-1 min-w-0">
      <p className="m-0 text-[15px] font-bold text-ink">{title}</p>
      {hint && <p className="m-0 mt-0.5 text-[13px] leading-snug text-dim">{hint}</p>}
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={title}
      onClick={() => onChange(!checked)}
      className={`relative w-12 h-7 flex-shrink-0 rounded-full border-2 border-ink transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal ${
        checked ? "bg-ink" : "bg-white"
      }`}
    >
      <span
        aria-hidden="true"
        className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full transition-transform ${
          checked ? "translate-x-5 bg-white" : "translate-x-0 bg-ink"
        }`}
      />
    </button>
  </div>
);

const ActionRow: React.FC<{
  icon: IconType;
  title: string;
  hint?: string;
  onClick?: () => void;
  danger?: boolean;
  disabled?: boolean;
  hasPopup?: boolean;
  chevron?: boolean;
}> = ({ icon: Icon, title, hint, onClick, danger = false, disabled = false, hasPopup = false, chevron = true }) => {
  const body = (
    <>
      <span
        className={`w-9 h-9 rounded-[10px] flex items-center justify-center flex-shrink-0 bg-room ${
          danger ? "text-signal-ink" : "text-ink"
        }`}
      >
        <Icon size={18} aria-hidden="true" />
      </span>
      <span className="flex-1 min-w-0">
        <span className={`block text-[15px] font-bold ${danger ? "text-signal-ink" : "text-ink"}`}>{title}</span>
        {hint && <span className="block text-[13px] leading-snug text-dim mt-0.5 break-words">{hint}</span>}
      </span>
      {onClick && chevron && !danger && (
        <IoChevronForward size={16} aria-hidden="true" className="text-muted flex-shrink-0" />
      )}
    </>
  );
  const cls = "w-full min-h-[56px] flex items-center gap-3 px-4 py-2.5 text-left bg-white";
  if (!onClick) return <div className={cls}>{body}</div>;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-haspopup={hasPopup ? "dialog" : undefined}
      className={`${cls} hover:bg-room/70 active:bg-room transition-colors disabled:opacity-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-signal`}
    >
      {body}
    </button>
  );
};

const Settings: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const { signOut, updateUser } = useAuth();
  const { profile, setProfileDirect } = useProfile();
  const prefs = usePrefs();

  const [passwordOpen, setPasswordOpen] = useState(false);
  const [nicknameOpen, setNicknameOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [introBusy, setIntroBusy] = useState(false);
  const [introError, setIntroError] = useState(false);
  const [guidesReset, setGuidesReset] = useState(false);
  const resetTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (resetTimer.current) window.clearTimeout(resetTimer.current);
    },
    [],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPasswordOpen(false);
        setNicknameOpen(false);
        setDeleteOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // /settings#account (the profile's «Аккаунт» row): the router doesn't scroll to hashes.
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: "start" });
  }, [hash]);

  const lang = i18n.language?.startsWith("en") ? "en" : "ru";

  // Same as the dashboard's "take the intro again".
  const handleRestartIntro = async () => {
    setIntroBusy(true);
    setIntroError(false);
    try {
      await restartOnboarding();
      updateUser({ onboardedAt: null, englishLevel: null, listeningExperience: null });
      navigate("/welcome", { state: { returnTo: "/levels" } });
    } catch {
      setIntroError(true);
      setIntroBusy(false);
    }
  };

  const handleResetGuides = () => {
    resetGuides();
    setGuidesReset(true);
    if (resetTimer.current) window.clearTimeout(resetTimer.current);
    resetTimer.current = window.setTimeout(() => setGuidesReset(false), 3000);
  };

  const handleSpeed = (rate: (typeof PLAYBACK_RATE_OPTIONS)[number]) => {
    setPrefs({ playbackRate: rate });
    // The player's store was filled when the app started; keep it in step.
    dispatch(setPlaybackRate(rate));
  };

  return (
    <div className="min-h-screen bg-room pt-16 pb-16 px-4">
      <div className="max-w-xl mx-auto flex flex-col gap-6">
        <div className="flex items-center gap-2">
          <Link
            to="/dashboard"
            aria-label={t("settings.back")}
            className="w-11 h-11 -ml-2 flex items-center justify-center rounded-[12px] text-ink hover:bg-white focus-visible:outline-2 focus-visible:outline-signal"
          >
            <IoChevronBack size={24} aria-hidden="true" />
          </Link>
          <h1 className="m-0 text-2xl font-extrabold tracking-tight text-ink">{t("settings.title")}</h1>
        </div>

        <section aria-label={t("settings.goal.title")}>
          <SectionLabel>{t("settings.goal.title")}</SectionLabel>
          <Card>
            <Row title={t("settings.goal.daily")} hint={t("settings.goal.dailyHint")}>
              <Chips
                label={t("settings.goal.daily")}
                options={DAILY_GOAL_OPTIONS}
                value={prefs.dailyGoalParts}
                onPick={(v) => setPrefs({ dailyGoalParts: v })}
                format={(v) => t("settings.goal.parts", { count: v })}
              />
            </Row>
          </Card>
        </section>

        <section aria-label={t("settings.player.title")}>
          <SectionLabel>{t("settings.player.title")}</SectionLabel>
          <Card>
            <Row title={t("settings.player.speed")}>
              <Chips
                label={t("settings.player.speed")}
                options={PLAYBACK_RATE_OPTIONS}
                value={prefs.playbackRate}
                onPick={handleSpeed}
                format={(v) => `${v}x`}
              />
            </Row>
            <Row title={t("settings.player.repeat")} hint={t("settings.player.repeatHint")}>
              <Chips
                label={t("settings.player.repeat")}
                options={REPEAT_COUNT_OPTIONS}
                value={prefs.repeatCount}
                onPick={(v) => setPrefs({ repeatCount: v })}
                format={(v) => `x${v}`}
              />
            </Row>
          </Card>
        </section>

        <section aria-label={t("settings.app.title")}>
          <SectionLabel>{t("settings.app.title")}</SectionLabel>
          <Card>
            <Row title={t("settings.app.language")}>
              <Chips
                label={t("settings.app.language")}
                options={LANGUAGES.map((l) => l.code)}
                value={lang}
                onPick={(code) => void setLanguage(code)}
                format={(code) => LANGUAGES.find((l) => l.code === code)?.label ?? code}
              />
            </Row>
            <SwitchRow
              title={t("settings.app.sounds")}
              checked={prefs.penguinSounds}
              onChange={(v) => setPrefs({ penguinSounds: v })}
            />
            <div className="px-4 py-3.5 flex items-center gap-3">
              <div className="flex-1 min-w-0">
                <p className="m-0 text-[15px] font-bold text-ink">{t("settings.app.guides")}</p>
                <p className="m-0 mt-0.5 text-[13px] leading-snug text-dim" role="status">
                  {guidesReset ? t("settings.app.guidesDone") : t("settings.app.guidesHint")}
                </p>
              </div>
              <button
                type="button"
                onClick={handleResetGuides}
                className="h-9 px-3 flex-shrink-0 rounded-[10px] border-2 border-ink bg-white text-[14px] font-bold text-ink hover:bg-room focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
              >
                {t("settings.app.guidesButton")}
              </button>
            </div>
            <SwitchRow
              title={t("settings.app.motion")}
              hint={t("settings.app.motionHint")}
              checked={prefs.reduceMotion}
              onChange={(v) => setPrefs({ reduceMotion: v })}
            />
          </Card>
        </section>

        <section id="account" className="scroll-mt-24" aria-label={t("settings.account.title")}>
          <SectionLabel>{t("settings.account.title")}</SectionLabel>
          <Card>
            {profile && (
              <ActionRow
                icon={IoCreateOutline}
                title={t("settings.account.name")}
                hint={profile.nickname}
                hasPopup
                onClick={() => setNicknameOpen(true)}
              />
            )}
            {profile && (
              <ActionRow icon={IoMailOutline} title={t("settings.account.email")} hint={profile.email} />
            )}
            <ActionRow
              icon={IoKeyOutline}
              title={t("settings.account.password")}
              hasPopup
              onClick={() => setPasswordOpen(true)}
            />
            <ActionRow
              icon={IoRefreshOutline}
              title={t("settings.account.intro")}
              disabled={introBusy}
              onClick={handleRestartIntro}
            />
            <ActionRow icon={IoLogOutOutline} title={t("settings.account.signOut")} danger onClick={signOut} />
          </Card>
          {introError && (
            <p role="alert" className="m-0 mt-2 px-1 text-[13px] text-signal-ink">
              {t("settings.account.introError")}
            </p>
          )}
          {DELETE_ACCOUNT_ENABLED && (
            <button
              type="button"
              onClick={() => setDeleteOpen(true)}
              aria-haspopup="dialog"
              className="mt-4 px-1 min-h-11 text-[14px] font-bold text-signal-ink hover:underline focus-visible:outline-2 focus-visible:outline-signal"
            >
              {t("settings.account.delete")}
            </button>
          )}
        </section>
      </div>

      {passwordOpen && (
        <ChangePasswordModal
          passwordChangedAt={profile?.passwordChangedAt}
          onChanged={(passwordChangedAt) => {
            if (profile) setProfileDirect({ ...profile, passwordChangedAt });
          }}
          onClose={() => setPasswordOpen(false)}
        />
      )}
      {nicknameOpen && profile && (
        <NicknameModal profile={profile} onSaved={setProfileDirect} onClose={() => setNicknameOpen(false)} />
      )}
      {deleteOpen && <DeleteAccountSheet onClose={() => setDeleteOpen(false)} />}
    </div>
  );
};

export default Settings;
