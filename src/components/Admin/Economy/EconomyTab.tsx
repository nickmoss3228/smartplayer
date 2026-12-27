import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { IoCheckmarkCircle } from "react-icons/io5";
import type { AdminEconomyResponse, EconomyPart } from "@api/economy";
import type { Economy } from "../../../modules/experience/math";
import { fetchAdminEconomy, fetchEconomyParts, saveAdminEconomy } from "../../../services/adminServices";
import { isValid, sameValue, type UpdateEconomy } from "./economyForm";
import { Card } from "./fields";
import LevelLadder from "./LevelLadder";
import PartMathsTables from "./PartMathsTables";
import RewardMaths from "./RewardMaths";
import SettingsForm from "./SettingsForm";

const button =
  "min-h-10 rounded-[3px] border border-gray-300 bg-white px-3 text-sm font-semibold text-black hover:border-black disabled:opacity-45 disabled:cursor-not-allowed";

const EconomyTab = ({ token }: { token: string }) => {
  const { t, i18n } = useTranslation("studio");
  const [data, setData] = useState<AdminEconomyResponse | null>(null);
  const [draft, setDraft] = useState<Economy | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [parts, setParts] = useState<EconomyPart[] | null>(null);
  const [partsFailed, setPartsFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState("");

  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      const next = await fetchAdminEconomy(token);
      setData(next);
      setDraft(next.economy);
    } catch (err) {
      console.error(err);
      setLoadFailed(true);
    }
  }, [token]);

  const loadParts = useCallback(async () => {
    setPartsFailed(false);
    try {
      setParts(await fetchEconomyParts(token));
    } catch (err) {
      console.error(err);
      setPartsFailed(true);
    }
  }, [token]);

  useEffect(() => {
    load();
    loadParts();
  }, [load, loadParts]);

  const dirty = !!data && !!draft && !sameValue(draft, data.economy);
  const valid = !!draft && isValid(draft);

  // Closing the browser tab with unsaved edits asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const update: UpdateEconomy = (change) => {
    setSaved(false);
    setSaveError("");
    setDraft((current) => {
      if (!current) return current;
      const next = structuredClone(current);
      change(next);
      return next;
    });
  };

  const replaceDraft = (economy: Economy) => {
    setSaved(false);
    setSaveError("");
    setDraft(structuredClone(economy));
  };

  const handleSave = async () => {
    if (!draft) return;
    setSaving(true);
    setSaved(false);
    setSaveError("");
    try {
      const next = await saveAdminEconomy(token, draft);
      setData(next);
      setDraft(next.economy);
      setSaved(true);
    } catch (err) {
      console.error(err);
      setSaveError(err instanceof Error && err.message ? err.message : t("economy.saveError"));
    } finally {
      setSaving(false);
    }
  };

  if (loadFailed) {
    return (
      <div className="space-y-2">
        <p role="alert" className="text-red-600">{t("economy.loadError")}</p>
        <button type="button" onClick={load} className={button}>{t("economy.retry")}</button>
      </div>
    );
  }
  if (!data || !draft) return <p className="text-gray-500">{t("common.loading")}</p>;

  const savedBy = data.updatedAt
    ? t("economy.lastSaved", {
        date: new Date(data.updatedAt).toLocaleString(i18n.language),
        name: data.updatedBy ?? t("economy.unknownAdmin"),
      })
    : t("economy.neverSaved");
  const status = saveError
    || (saving && t("common.saving"))
    || (!valid && t("economy.invalid"))
    || (dirty && t("common.unsaved"))
    || (saved && t("common.saved"))
    || t("common.noChanges");

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-black">{t("economy.title")}</h2>
        <p className="text-xs text-gray-500">{savedBy}</p>
      </div>

      <div className="sm:sticky sm:top-16 z-10 flex flex-wrap items-center justify-between gap-3 rounded-[3px] border border-gray-200 bg-white p-3">
        <p
          role="status"
          className={`flex items-center gap-1.5 text-sm ${saveError || !valid ? "text-red-600" : dirty ? "font-semibold text-amber-800" : "text-gray-500"}`}
        >
          {saved && !dirty && <IoCheckmarkCircle aria-hidden="true" className="text-emerald-700" />}
          {status}
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} disabled={saving} onClick={() => replaceDraft(data.defaults)}>
            {t("economy.reset")}
          </button>
          <button type="button" className={button} disabled={saving || !dirty} onClick={() => replaceDraft(data.economy)}>
            {t("economy.discard")}
          </button>
          <button
            type="button"
            className="min-h-10 rounded-[3px] bg-black px-4 text-sm font-semibold text-white hover:bg-gray-800 disabled:opacity-45 disabled:cursor-not-allowed"
            disabled={saving || !dirty || !valid}
            onClick={handleSave}
          >
            {saving ? t("common.saving") : t("common.saveChanges")}
          </button>
        </div>
      </div>

      <fieldset disabled={saving} className="min-w-0 space-y-4">
        <SettingsForm economy={draft} update={update} />
        <LevelLadder economy={draft} update={update} />
      </fieldset>

      <Card title={t("economy.maths.title")} description={t("economy.maths.description")}>
        <RewardMaths economy={draft} />
      </Card>

      <Card title={t("economy.parts.title")} description={t("economy.parts.description")}>
        {partsFailed ? (
          <div className="space-y-2">
            <p role="alert" className="text-sm text-red-600">{t("economy.parts.loadError")}</p>
            <button type="button" onClick={loadParts} className={button}>{t("economy.retry")}</button>
          </div>
        ) : parts ? (
          <PartMathsTables economy={draft} parts={parts} />
        ) : (
          <p className="text-sm text-gray-500">{t("common.loading")}</p>
        )}
      </Card>
    </div>
  );
};

export default EconomyTab;
