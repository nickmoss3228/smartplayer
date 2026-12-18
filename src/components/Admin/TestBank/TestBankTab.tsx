import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { IoArrowBack } from "react-icons/io5";
import {
  createTestItem,
  fetchTestItem,
  fetchTestItems,
  type TestItem,
  type TestItemCount,
  type TestItemStatus,
  type TestItemSummary,
} from "../../../services/testBankServices";
import { TEST_LEVELS, type CefrLevel } from "../../../modules/testing/testLevels";
import ItemEditor from "./ItemEditor";

const STATUSES: TestItemStatus[] = ["draft", "approved", "retired"];
const selectCls = "px-2 py-1.5 text-sm text-black border border-gray-300 rounded-[3px] bg-white";
const badgeCls: Record<TestItemStatus, string> = {
  draft: "bg-gray-200 text-gray-700",
  approved: "bg-green-100 text-green-800",
  retired: "bg-amber-100 text-amber-800",
};

const mmss = (seconds: number) => {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

const TestBankTab = ({ token }: { token: string }) => {
  const { t } = useTranslation("studio");
  const [levelFilter, setLevelFilter] = useState<CefrLevel | "">("");
  const [statusFilter, setStatusFilter] = useState<TestItemStatus | "">("");
  const [items, setItems] = useState<TestItemSummary[]>([]);
  const [counts, setCounts] = useState<TestItemCount[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<TestItem | null>(null);
  const [creating, setCreating] = useState(false);
  const [newLevel, setNewLevel] = useState<CefrLevel>("A1");
  const dirtyRef = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchTestItems(token, {
        level: levelFilter || undefined,
        status: statusFilter || undefined,
      });
      setItems(data.items);
      setCounts(data.counts);
      setError("");
    } catch (err) {
      console.error(err);
      setError(t("testBank.loadError"));
    } finally {
      setLoading(false);
    }
  }, [token, levelFilter, statusFilter, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const confirmLeave = () => !dirtyRef.current || window.confirm(t("testBank.unsavedConfirm"));

  const open = async (id: string) => {
    if (selected?.id === id || !confirmLeave()) return;
    try {
      const item = await fetchTestItem(token, id);
      dirtyRef.current = false;
      setSelected(item);
      setError("");
    } catch (err) {
      console.error(err);
      setError(err instanceof Error && err.message ? err.message : t("testBank.loadError"));
    }
  };

  const close = () => {
    if (!confirmLeave()) return;
    dirtyRef.current = false;
    setSelected(null);
  };

  const create = async () => {
    if (!confirmLeave()) return;
    try {
      const item = await createTestItem(token, { level: newLevel });
      dirtyRef.current = false;
      setCreating(false);
      setSelected(item);
      setError("");
      void load();
    } catch (err) {
      console.error(err);
      setError(err instanceof Error && err.message ? err.message : t("testBank.actionError"));
    }
  };

  const countOf = (level: CefrLevel, status: TestItemStatus) =>
    counts.find((c) => c.level === level && c.status === status)?.count ?? 0;

  return (
    <div>
      <div className="mb-4">
        <h2 className="text-lg font-bold text-black">{t("testBank.title")}</h2>
        <p className="text-sm text-gray-500">{t("testBank.intro")}</p>
      </div>

      {error && <p className="text-red-600 mb-3">{error}</p>}

      <div className={`grid gap-6 ${selected ? "lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]" : ""}`}>
        {/* On a narrow screen the editor replaces the list; "Back to the list" returns. */}
        <div className={selected ? "hidden lg:block" : ""}>
          <table className="text-sm bg-white border border-gray-200 rounded-[3px] mb-4">
            <caption className="sr-only">{t("testBank.countsTitle")}</caption>
            <thead>
              <tr className="text-gray-500 text-xs">
                <th className="px-3 py-1 text-left">{t("testBank.countsLevel")}</th>
                {STATUSES.map((s) => (
                  <th key={s} className="px-3 py-1 text-right">
                    {t(`testBank.status.${s}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {TEST_LEVELS.map((l) => (
                <tr key={l.id} className="border-t border-gray-100">
                  <td className="px-3 py-1 font-semibold">{t(`testBank.levels.${l.id}`)}</td>
                  {STATUSES.map((s) => (
                    <td key={s} className="px-3 py-1 text-right">
                      {countOf(l.id, s)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>

          <div className="flex flex-wrap items-center gap-2 mb-3">
            <select
              aria-label={t("testBank.filters.level")}
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value as CefrLevel | "")}
              className={selectCls}
            >
              <option value="">
                {t("testBank.filters.level")}: {t("testBank.all")}
              </option>
              {TEST_LEVELS.map((l) => (
                <option key={l.id} value={l.id}>
                  {t(`testBank.levels.${l.id}`)}
                </option>
              ))}
            </select>
            <select
              aria-label={t("testBank.filters.status")}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as TestItemStatus | "")}
              className={selectCls}
            >
              <option value="">
                {t("testBank.filters.status")}: {t("testBank.all")}
              </option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {t(`testBank.status.${s}`)}
                </option>
              ))}
            </select>
            <span className="flex-1" />
            {creating ? (
              <>
                <select
                  aria-label={t("testBank.newItemLevel")}
                  value={newLevel}
                  onChange={(e) => setNewLevel(e.target.value as CefrLevel)}
                  className={selectCls}
                >
                  {TEST_LEVELS.map((l) => (
                    <option key={l.id} value={l.id}>
                      {t(`testBank.levels.${l.id}`)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => void create()}
                  className="px-3 py-1.5 text-sm rounded-[3px] bg-black text-white hover:bg-gray-800"
                >
                  {t("testBank.create")}
                </button>
                <button
                  type="button"
                  onClick={() => setCreating(false)}
                  className="px-3 py-1.5 text-sm rounded-[3px] text-gray-600 hover:bg-gray-200"
                >
                  {t("testBank.cancel")}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setCreating(true)}
                className="px-3 py-1.5 text-sm rounded-[3px] bg-black text-white hover:bg-gray-800"
              >
                {t("testBank.newItem")}
              </button>
            )}
          </div>

          {loading && <p className="text-gray-500">{t("testBank.loading")}</p>}
          {!loading && items.length === 0 && !error && <p className="text-gray-500">{t("testBank.empty")}</p>}

          <div className="space-y-2">
            {items.map((it) => (
              <button
                key={it.id}
                type="button"
                onClick={() => void open(it.id)}
                className={`w-full text-left bg-white rounded-[3px] border p-3 hover:border-gray-400 ${
                  selected?.id === it.id ? "border-black" : "border-gray-200"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-black truncate">{it.title || t("testBank.untitled")}</span>
                  <span className={`text-xs px-2 py-0.5 rounded-[3px] shrink-0 ${badgeCls[it.status]}`}>
                    {t(`testBank.status.${it.status}`)}
                  </span>
                </div>
                <p className="text-xs text-gray-500 mt-0.5">
                  {t(`testBank.levels.${it.level}`)} · {t(`testBank.genre.${it.genre}`)} ·{" "}
                  {it.hasAudio && it.durationSeconds !== null ? mmss(it.durationSeconds) : t("testBank.noAudio")} ·{" "}
                  {t("testBank.tasksShort", { count: it.taskCount })}
                  {it.status === "draft" && ` · ${t("testBank.problemsShort", { count: it.problemCount })}`}
                </p>
              </button>
            ))}
          </div>
        </div>

        {selected && (
          <div>
            <button
              type="button"
              onClick={close}
              className="flex items-center gap-1 text-sm text-gray-600 hover:text-black mb-2 lg:hidden"
            >
              <IoArrowBack /> {t("testBank.backToList")}
            </button>
            <ItemEditor
              key={selected.id}
              token={token}
              item={selected}
              onItemChange={(item) => {
                setSelected(item);
                void load();
              }}
              onDeleted={() => {
                setSelected(null);
                void load();
              }}
              onDirtyChange={(d) => {
                dirtyRef.current = d;
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
};

export default TestBankTab;
