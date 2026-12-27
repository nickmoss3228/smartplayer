import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import type { EconomyPart } from "@api/economy";
import {
  levelThresholds,
  partMaths,
  scaled,
  sentenceBase,
  sentenceSeconds,
  type Economy,
} from "../../../modules/experience/math";
import { formatNumber } from "./economyForm";
import { Table, td, th } from "./fields";

const ALL = "all";
const storyKey = (part: EconomyPart) => `${part.difficulty}/${part.storyId}`;
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

function countSentences(e: Economy, part: EconomyPart) {
  // The last sentence ends with the audio, whose length is not known here.
  const seconds = part.markerCount === 0 ? sentenceSeconds([], null) : [...part.sentenceSeconds, Infinity];
  if (!Number.isFinite(e.longSentenceSeconds)) return { short: NaN, long: NaN };
  const flags: Economy = { ...e, sentenceXp: { short: 0, long: 1 } };
  const long = sum(seconds.map((s) => sentenceBase(flags, s)));
  return { short: seconds.length - long, long };
}

const PartMathsTables = ({ economy: e, parts }: { economy: Economy; parts: EconomyPart[] }) => {
  const { t, i18n } = useTranslation("studio");
  const id = useId();
  const [choice, setChoice] = useState<string | null>(null);
  const n = (value: number) => formatNumber(value, i18n.language);

  const stories = new Map<string, EconomyPart[]>();
  for (const part of parts) stories.set(storyKey(part), [...(stories.get(storyKey(part)) ?? []), part]);
  if (stories.size === 0) return <p className="text-sm text-gray-500">{t("economy.parts.none")}</p>;

  const selected = choice ?? [...stories.keys()][0]!;
  const shown = [...stories].filter(([key]) => selected === ALL || key === selected);
  const totals = levelThresholds(e);
  const goal = totals[totals.length - 1] ?? 0;
  const toGoal = (xp: number) => (xp > 0 ? n(Math.ceil(goal / xp)) : "—");
  const title = (list: EconomyPart[]) =>
    `${list[0]!.title} (${t(`common.difficulty.${list[0]!.difficulty}`)})`;

  return (
    <div className="space-y-4 min-w-0">
      <div className="max-w-md">
        <label htmlFor={id} className="block text-xs font-semibold text-black mb-1">{t("economy.parts.story")}</label>
        <select
          id={id}
          value={selected}
          onChange={(event) => setChoice(event.target.value)}
          className="w-full min-h-10 rounded-[3px] border border-gray-300 bg-white px-2 text-sm text-black"
        >
          <option value={ALL}>{t("economy.parts.all")}</option>
          {[...stories].map(([key, list]) => (
            <option key={key} value={key}>{title(list)}</option>
          ))}
        </select>
      </div>
      <p className="max-w-3xl text-xs text-gray-500">{t("economy.parts.note")}</p>

      {shown.map(([key, list]) => {
        const rows = list.map((part) => {
          const count = countSentences(e, part);
          return { part, ...count, maths: partMaths(e, { difficulty: part.difficulty, ...count, quizzes: part.quizzes }) };
        });
        const storyXp = sum(rows.map((r) => r.maths.mostXp));
        const setMilk = scaled(e, e.setMilk, list[0]!.difficulty);
        const storyMilk = sum(rows.map((r) => r.maths.mostMilk)) + setMilk;
        return (
          <div key={key}>
            <Table caption={title(list)} formula={t("economy.parts.formula", { listens: n(e.fullPayListens) })}>
              <thead>
                <tr>
                  {["part", "sentences", "x1", "x2", "x3", "mostXp", "mostMilk", "partsToTop"].map((column) => (
                    <th key={column} scope="col" className={th}>{t(`economy.parts.columns.${column}`)}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {rows.map(({ part, short, long, maths }) => (
                  <tr key={part.partNumber}>
                    <th scope="row" className={`${td} text-left font-normal`}>{part.partNumber}</th>
                    <td className={td}>
                      {t("economy.parts.count", { short: n(short), long: n(long) })}
                      {part.markerCount === 0 && (
                        <span className="block text-xs font-semibold text-amber-800">{t("economy.parts.noMarkers")}</span>
                      )}
                    </td>
                    <td className={td}>{n(maths.listen[1])}</td>
                    <td className={td}>{n(maths.listen[2])}</td>
                    <td className={td}>{n(maths.listen[3])}</td>
                    <td className={td}>{n(maths.mostXp)}</td>
                    <td className={td}>{n(maths.mostMilk)}</td>
                    <td className={td}>{toGoal(maths.mostXp)}</td>
                  </tr>
                ))}
                <tr className="font-bold">
                  <th scope="row" className={`${td} text-left`}>{t("economy.parts.total")}</th>
                  <td className={td}>
                    {t("economy.parts.count", { short: n(sum(rows.map((r) => r.short))), long: n(sum(rows.map((r) => r.long))) })}
                  </td>
                  {([1, 2, 3] as const).map((r) => (
                    <td key={r} className={td}>{n(sum(rows.map((row) => row.maths.listen[r])))}</td>
                  ))}
                  <td className={td}>{n(storyXp)}</td>
                  <td className={td}>{n(storyMilk)}</td>
                  <td className={td} />
                </tr>
              </tbody>
            </Table>
            <p className="mt-1 text-xs text-gray-600">
              {t("economy.parts.storySummary", { setMilk: n(setMilk), goal: n(goal), stories: toGoal(storyXp) })}
            </p>
          </div>
        );
      })}
    </div>
  );
};

export default PartMathsTables;
