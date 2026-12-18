import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  TEST_ITEM_GENRES,
  blankTask,
  deleteTestItem,
  saveTestItem,
  setTestItemStatus,
  uploadTestItemAudio,
  type TestItem,
  type TestItemPatch,
  type TestItemProblem,
  type TestItemStatus,
  type TestTask,
} from "../../../services/testBankServices";
import { TEST_LEVELS, type CefrLevel } from "../../../modules/testing/testLevels";
import TaskEditor from "./TaskEditor";

const inputCls =
  "w-full px-2 py-1.5 text-sm text-black border border-gray-300 rounded-[3px] focus:outline-none focus:ring-2 focus:ring-black disabled:bg-gray-100 disabled:text-gray-500";
const btnCls =
  "px-3 py-1.5 text-sm rounded-[3px] border border-gray-300 text-gray-700 hover:bg-gray-100 disabled:opacity-50";
const primaryCls = "px-3 py-1.5 text-sm rounded-[3px] bg-black text-white hover:bg-gray-800 disabled:opacity-50";

type Draft = Required<TestItemPatch>;

const draftOf = (item: TestItem): Draft => ({
  title: item.title,
  level: item.level,
  genre: item.genre,
  topic: item.topic,
  script: item.script,
  tasks: item.tasks,
});

/** Reads an audio file's length in the browser; rejects when it cannot be decoded. */
const measureDuration = (file: File): Promise<number> =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    audio.addEventListener("loadedmetadata", () => {
      URL.revokeObjectURL(url);
      if (Number.isFinite(audio.duration)) resolve(audio.duration);
      else reject(new Error("duration"));
    });
    audio.addEventListener("error", () => {
      URL.revokeObjectURL(url);
      reject(new Error("unreadable"));
    });
    audio.preload = "metadata";
    audio.src = url;
  });

interface Props {
  token: string;
  item: TestItem;
  /** The saved or changed item, to refresh the list and the editor's copy. */
  onItemChange: (item: TestItem) => void;
  onDeleted: () => void;
  onDirtyChange: (dirty: boolean) => void;
}

const ItemEditor = ({ token, item, onItemChange, onDeleted, onDirtyChange }: Props) => {
  const { t } = useTranslation("studio");
  const [draft, setDraft] = useState<Draft>(() => draftOf(item));
  const [busy, setBusy] = useState<"" | "save" | "upload" | "status" | "delete">("");
  const [error, setError] = useState("");
  const [notReady, setNotReady] = useState<TestItemProblem[]>([]);
  const [saved, setSaved] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const readOnly = item.status !== "draft";
  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(draftOf(item)), [draft, item]);

  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);

  // Closing the browser tab with unsaved edits asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const levelKinds = TEST_LEVELS.find((l) => l.id === draft.level)?.tasks ?? [];

  const describe = (p: TestItemProblem) => {
    const params = { ...(p.params ?? {}) };
    if (typeof params.kind === "string") params.kind = t(`testBank.kind.${params.kind}`, { defaultValue: params.kind });
    return t(`testBank.problems.${p.code}`, params);
  };

  const run = async (kind: typeof busy, fn: () => Promise<void>) => {
    setBusy(kind);
    setError("");
    setNotReady([]);
    setSaved(false);
    try {
      await fn();
    } catch (err) {
      console.error(err);
      const problems = (err as { problems?: TestItemProblem[] }).problems;
      if (problems?.length) setNotReady(problems);
      else setError(err instanceof Error && err.message ? err.message : t("testBank.actionError"));
    } finally {
      setBusy("");
    }
  };

  const handleSave = () =>
    run("save", async () => {
      const next = await saveTestItem(token, item.id, draft);
      setDraft(draftOf(next));
      onItemChange(next);
      setSaved(true);
    });

  const handleStatus = (status: TestItemStatus, confirmKey?: string) => {
    if (confirmKey && !window.confirm(t(confirmKey))) return;
    if (dirty && !window.confirm(t("testBank.unsavedConfirm"))) return;
    void run("status", async () => {
      const next = await setTestItemStatus(token, item.id, status);
      setDraft(draftOf(next));
      onItemChange(next);
    });
  };

  const handleDelete = () => {
    if (!window.confirm(t("testBank.actions.deleteConfirm"))) return;
    void run("delete", async () => {
      await deleteTestItem(token, item.id);
      onDirtyChange(false);
      onDeleted();
    });
  };

  const handleFile = (file: File | undefined) => {
    if (!file) return;
    void run("upload", async () => {
      let seconds: number;
      try {
        seconds = await measureDuration(file);
      } catch {
        throw new Error(t("testBank.audio.unreadable"));
      }
      // Only the audio fields change; unsaved edits in the draft stay as they are.
      onItemChange(await uploadTestItemAudio(token, item.id, file, seconds));
    });
  };

  const setTask = (i: number, task: TestTask) =>
    setDraft((d) => ({ ...d, tasks: d.tasks.map((x, j) => (j === i ? task : x)) }));
  const removeTask = (i: number) => {
    if (!window.confirm(t("testBank.tasks.removeConfirm"))) return;
    setDraft((d) => ({ ...d, tasks: d.tasks.filter((_, j) => j !== i) }));
  };

  const field = (label: string, control: ReactNode) => (
    <label className="block">
      <span className="block text-xs text-gray-500 mb-0.5">{label}</span>
      {control}
    </label>
  );

  const canDelete = item.status === "draft" && item.approvedAt === null;
  const approveBlocked = dirty || item.problems.length > 0;

  return (
    <div className="bg-white rounded-[3px] shadow border border-gray-200 p-4 space-y-4">
      {readOnly && (
        <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-[3px] p-2">
          {t("testBank.readOnlyNote")}
        </p>
      )}

      <div className="grid sm:grid-cols-2 gap-3">
        <div className="sm:col-span-2">
          {field(
            t("testBank.fields.title"),
            <input
              type="text"
              value={draft.title}
              disabled={readOnly}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              className={inputCls}
            />,
          )}
        </div>
        {field(
          t("testBank.fields.level"),
          <select
            value={draft.level}
            disabled={readOnly}
            onChange={(e) => setDraft({ ...draft, level: e.target.value as CefrLevel })}
            className={inputCls}
          >
            {TEST_LEVELS.map((l) => (
              <option key={l.id} value={l.id}>
                {t(`testBank.levels.${l.id}`)}
              </option>
            ))}
          </select>,
        )}
        {field(
          t("testBank.fields.genre"),
          <select
            value={draft.genre}
            disabled={readOnly}
            onChange={(e) => setDraft({ ...draft, genre: e.target.value as Draft["genre"] })}
            className={inputCls}
          >
            {TEST_ITEM_GENRES.map((g) => (
              <option key={g} value={g}>
                {t(`testBank.genre.${g}`)}
              </option>
            ))}
          </select>,
        )}
        <div className="sm:col-span-2">
          {field(
            t("testBank.fields.topic"),
            <input
              type="text"
              value={draft.topic}
              disabled={readOnly}
              onChange={(e) => setDraft({ ...draft, topic: e.target.value })}
              className={inputCls}
            />,
          )}
        </div>
        <div className="sm:col-span-2">
          {field(
            t("testBank.fields.script"),
            <textarea
              value={draft.script}
              disabled={readOnly}
              rows={6}
              onChange={(e) => setDraft({ ...draft, script: e.target.value })}
              className={inputCls}
            />,
          )}
        </div>
      </div>

      <section>
        <h3 className="text-sm font-bold text-black mb-2">{t("testBank.audio.title")}</h3>
        {item.audioUrl ? (
          <audio ref={audioRef} controls src={item.audioUrl} className="w-full mb-2" />
        ) : (
          <p className="text-sm text-gray-500 mb-2">{t("testBank.audio.none")}</p>
        )}
        {!readOnly && (
          <label className="block text-sm text-gray-600">
            <span className="block text-xs text-gray-500 mb-0.5">{t("testBank.audio.file")}</span>
            <input
              type="file"
              accept="audio/*"
              disabled={busy === "upload"}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                handleFile(file);
              }}
            />
          </label>
        )}
        {busy === "upload" && <p className="text-sm text-gray-500 mt-1">{t("testBank.audio.uploading")}</p>}
      </section>

      <section>
        <h3 className="text-sm font-bold text-black mb-2">{t("testBank.tasks.title")}</h3>
        {draft.tasks.length === 0 && <p className="text-sm text-gray-500 mb-2">{t("testBank.tasks.empty")}</p>}
        <div className="space-y-3 mb-3">
          {draft.tasks.map((task, i) => (
            <TaskEditor
              key={task.id}
              task={task}
              index={i}
              readOnly={readOnly}
              // Problems describe the saved item, so they only line up with the tasks while nothing is unsaved.
              problems={dirty ? [] : item.problems.filter((p) => p.task === i)}
              audioRef={audioRef}
              hasAudio={Boolean(item.audioUrl)}
              describe={describe}
              onChange={(next) => setTask(i, next)}
              onRemove={() => removeTask(i)}
            />
          ))}
        </div>
        {!readOnly && (
          <div className="flex flex-wrap gap-2">
            {levelKinds.map((kind) => (
              <button
                key={kind}
                type="button"
                className={btnCls}
                onClick={() => setDraft((d) => ({ ...d, tasks: [...d.tasks, blankTask(kind)] }))}
              >
                {t("testBank.tasks.add", { kind: t(`testBank.kind.${kind}`) })}
              </button>
            ))}
          </div>
        )}
      </section>

      <section>
        <h3 className="text-sm font-bold text-black mb-2">{t("testBank.problemsTitle")}</h3>
        {item.problems.length === 0 ? (
          <p className="text-sm text-green-700">{t("testBank.ready")}</p>
        ) : (
          <ul className="text-sm text-red-600 list-disc pl-5">
            {item.problems.map((p, i) => (
              <li key={i}>
                {p.task !== null && `${p.task + 1}. `}
                {describe(p)}
              </li>
            ))}
          </ul>
        )}
      </section>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {notReady.length > 0 && (
        <div className="text-sm text-red-600">
          <p>{t("testBank.actions.notReady")}</p>
          <ul className="list-disc pl-5">
            {notReady.map((p, i) => (
              <li key={i}>{describe(p)}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-gray-200">
        {!readOnly && (
          <button type="button" className={primaryCls} disabled={!dirty || busy !== ""} onClick={handleSave}>
            {busy === "save" ? t("testBank.saving") : t("testBank.save")}
          </button>
        )}
        {dirty && <span className="text-xs text-amber-700">{t("testBank.unsaved")}</span>}
        {saved && !dirty && <span className="text-xs text-green-700">{t("testBank.saved")}</span>}
        <span className="flex-1" />

        {item.status === "draft" && (
          <>
            <button
              type="button"
              className={primaryCls}
              disabled={busy !== "" || approveBlocked}
              title={approveBlocked ? t("testBank.actions.approveBlocked") : undefined}
              onClick={() => handleStatus("approved")}
            >
              {t("testBank.actions.approve")}
            </button>
            <button
              type="button"
              className={btnCls}
              disabled={busy !== ""}
              onClick={() => handleStatus("retired", "testBank.actions.retireConfirm")}
            >
              {t("testBank.actions.retire")}
            </button>
          </>
        )}
        {item.status === "approved" && (
          <>
            <button
              type="button"
              className={btnCls}
              disabled={busy !== ""}
              onClick={() => handleStatus("draft", "testBank.actions.draftConfirm")}
            >
              {t("testBank.actions.returnToDraft")}
            </button>
            <button
              type="button"
              className={btnCls}
              disabled={busy !== ""}
              onClick={() => handleStatus("retired", "testBank.actions.retireConfirm")}
            >
              {t("testBank.actions.retire")}
            </button>
          </>
        )}
        {item.status === "retired" && (
          <button type="button" className={btnCls} disabled={busy !== ""} onClick={() => handleStatus("draft")}>
            {t("testBank.actions.returnToDraft")}
          </button>
        )}
        {canDelete && (
          <button
            type="button"
            className="px-3 py-1.5 text-sm rounded-[3px] border border-red-300 text-red-600 hover:bg-red-50 disabled:opacity-50"
            disabled={busy !== ""}
            onClick={handleDelete}
          >
            {t("testBank.actions.delete")}
          </button>
        )}
      </div>
    </div>
  );
};

export default ItemEditor;
