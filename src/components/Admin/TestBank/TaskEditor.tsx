import type { RefObject } from "react";
import { useTranslation } from "react-i18next";
import { IoTrashOutline, IoPlayOutline } from "react-icons/io5";
import type { TestTask, TestItemProblem } from "../../../services/testBankServices";

const inputCls =
  "w-full px-2 py-1.5 text-sm text-black border border-gray-300 rounded-[3px] focus:outline-none focus:ring-2 focus:ring-black disabled:bg-gray-100 disabled:text-gray-500";
const btnCls =
  "px-2.5 py-1 text-xs rounded-[3px] border border-gray-300 text-gray-700 hover:bg-gray-100 disabled:opacity-50";

interface Props {
  task: TestTask;
  index: number;
  readOnly: boolean;
  problems: TestItemProblem[];
  audioRef: RefObject<HTMLAudioElement | null>;
  hasAudio: boolean;
  /** Translates a problem; supplied by the editor so both places word it the same. */
  describe: (p: TestItemProblem) => string;
  onChange: (task: TestTask) => void;
  onRemove: () => void;
}

const num = (v: string) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : 0;
};

const TaskEditor = ({ task, index, readOnly, problems, audioRef, hasAudio, describe, onChange, onRemove }: Props) => {
  const { t } = useTranslation("studio");

  const setOption = (i: number, value: string) => {
    if (task.kind === "dictation") return;
    onChange({ ...task, options: task.options.map((o, j) => (j === i ? value : o)) });
  };

  const renderOptions = (labelKey: "testBank.tasks.option" | "testBank.tasks.meaning") =>
    task.kind !== "dictation" && (
      <div className="space-y-2">
        {task.options.map((opt, i) => (
          <div key={i} className="flex items-center gap-2">
            <input
              type="radio"
              name={`answer-${task.id}`}
              checked={task.answer === i}
              disabled={readOnly}
              onChange={() => onChange({ ...task, answer: i })}
              title={t("testBank.tasks.correct")}
              aria-label={t("testBank.tasks.correct")}
            />
            <input
              type="text"
              value={opt}
              disabled={readOnly}
              onChange={(e) => setOption(i, e.target.value)}
              placeholder={t(labelKey, { n: i + 1 })}
              className={inputCls}
            />
          </div>
        ))}
      </div>
    );

  const setFromPlayer = (field: "start" | "end") => {
    const audio = audioRef.current;
    if (!audio || task.kind !== "dictation") return;
    onChange({ ...task, [field]: Math.round(audio.currentTime * 10) / 10 });
  };

  const playClip = () => {
    const audio = audioRef.current;
    if (!audio || task.kind !== "dictation") return;
    const { start, end } = task;
    const onTime = () => {
      if (audio.currentTime >= end) audio.pause();
    };
    const stop = () => audio.removeEventListener("timeupdate", onTime);
    audio.addEventListener("timeupdate", onTime);
    audio.addEventListener("pause", stop, { once: true });
    audio.currentTime = start;
    void audio.play();
  };

  return (
    <div className="border border-gray-200 rounded-[3px] p-3 bg-gray-50">
      <div className="flex items-center justify-between mb-2">
        <span className="text-sm font-semibold text-black">
          {index + 1}. {t(`testBank.kind.${task.kind}`)}
        </span>
        {!readOnly && (
          <button
            type="button"
            onClick={onRemove}
            className="text-red-500 hover:text-red-700"
            title={t("testBank.tasks.remove")}
            aria-label={t("testBank.tasks.remove")}
          >
            <IoTrashOutline />
          </button>
        )}
      </div>

      {task.kind === "quiz" && (
        <div className="space-y-2">
          <label className="block text-xs text-gray-500">{t("testBank.tasks.question")}</label>
          <input
            type="text"
            value={task.question}
            disabled={readOnly}
            onChange={(e) => onChange({ ...task, question: e.target.value })}
            className={inputCls}
          />
          {renderOptions("testBank.tasks.option")}
        </div>
      )}

      {task.kind === "gapFill" && (
        <div className="space-y-2">
          <label className="block text-xs text-gray-500">
            {t("testBank.tasks.sentence")} ({t("testBank.tasks.sentenceHint")})
          </label>
          <input
            type="text"
            value={task.sentence}
            disabled={readOnly}
            onChange={(e) => onChange({ ...task, sentence: e.target.value })}
            className={inputCls}
          />
          {renderOptions("testBank.tasks.option")}
        </div>
      )}

      {task.kind === "words" && (
        <div className="space-y-2">
          <label className="block text-xs text-gray-500">{t("testBank.tasks.phrase")}</label>
          <input
            type="text"
            value={task.phrase}
            disabled={readOnly}
            onChange={(e) => onChange({ ...task, phrase: e.target.value })}
            className={inputCls}
          />
          {renderOptions("testBank.tasks.meaning")}
        </div>
      )}

      {task.kind === "dictation" && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-end gap-3">
            {(["start", "end"] as const).map((field) => (
              <div key={field} className="w-40">
                <label className="block text-xs text-gray-500">{t(`testBank.tasks.${field}`)}</label>
                <input
                  type="number"
                  step={0.1}
                  min={0}
                  value={task[field]}
                  disabled={readOnly}
                  onChange={(e) => onChange({ ...task, [field]: num(e.target.value) })}
                  className={inputCls}
                />
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => setFromPlayer(field)}
                    disabled={!hasAudio}
                    className={`${btnCls} mt-1`}
                  >
                    {t(field === "start" ? "testBank.tasks.setStart" : "testBank.tasks.setEnd")}
                  </button>
                )}
              </div>
            ))}
            <button type="button" onClick={playClip} disabled={!hasAudio} className={`${btnCls} flex items-center gap-1`}>
              <IoPlayOutline /> {t("testBank.tasks.playClip")}
            </button>
            {!hasAudio && <span className="text-xs text-gray-500">{t("testBank.tasks.noAudioForClip")}</span>}
          </div>
          <label className="block text-xs text-gray-500">{t("testBank.tasks.dictationAnswer")}</label>
          <textarea
            value={task.answer}
            disabled={readOnly}
            rows={2}
            onChange={(e) => onChange({ ...task, answer: e.target.value })}
            className={inputCls}
          />
        </div>
      )}

      {problems.length > 0 && (
        <ul className="mt-2 text-xs text-red-600 list-disc pl-4">
          {problems.map((p, i) => (
            <li key={i}>{describe(p)}</li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default TaskEditor;
