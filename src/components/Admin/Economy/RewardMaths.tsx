import { useTranslation } from "react-i18next";
import {
  listeningXp,
  partMaths,
  recordingXp,
  scaled,
  type Economy,
  type EconomyDifficulty,
  type Repeats,
} from "../../../modules/experience/math";
import { formatNumber } from "./economyForm";
import { Table, td, th } from "./fields";

const DIFFICULTIES: readonly EconomyDifficulty[] = ["easy", "medium", "hard"];
const REPEATS: readonly Repeats[] = [1, 2, 3];
const LENGTHS = ["short", "long"] as const;
const LEAST = () => 0;
const MOST = () => 1 - Number.EPSILON;
const NO_QUIZZES = { audio: false, vocab: false, comic: false };

/** One sentence of one length, as partMaths sees it, so the length rule plays no part. */
const oneSentence = (e: Economy, difficulty: EconomyDifficulty, length: "short" | "long") =>
  partMaths(e, {
    difficulty,
    short: length === "short" ? 1 : 0,
    long: length === "long" ? 1 : 0,
    quizzes: NO_QUIZZES,
  });

const RewardMaths = ({ economy: e }: { economy: Economy }) => {
  const { t, i18n } = useTranslation("studio");
  const n = (value: number) => formatNumber(value, i18n.language);
  const range = (min: number, max: number) => (min === max ? n(min) : `${n(min)}–${n(max)}`);

  const later = (difficulty: EconomyDifficulty, repeats: Repeats) => {
    const at = (random: () => number) =>
      listeningXp(e, { difficulty, seconds: e.longSentenceSeconds, repeats, fullPay: false }, random);
    return range(at(LEAST), at(MOST));
  };
  const laterRecording = (difficulty: EconomyDifficulty) => {
    const at = (random: () => number) =>
      recordingXp(e, { difficulty, seconds: e.longSentenceSeconds, fullPay: false }, random);
    return range(at(LEAST), at(MOST));
  };

  const head = (first: string) => (
    <thead>
      <tr>
        <th scope="col" className={th}>{first}</th>
        {DIFFICULTIES.map((d) => (
          <th key={d} scope="col" className={th}>{t(`common.difficulty.${d}`)}</th>
        ))}
      </tr>
    </thead>
  );
  const row = (key: string, label: string, value: (d: EconomyDifficulty) => string) => (
    <tr key={key} data-row={key}>
      <th scope="row" className={`${td} text-left font-normal`}>{label}</th>
      {DIFFICULTIES.map((d) => (
        <td key={d} className={`${td} tabular-nums`}>{value(d)}</td>
      ))}
    </tr>
  );
  const fixed = (key: string, label: string, amount: number) =>
    row(key, label, (d) => n(scaled(e, amount, d)));

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Table caption={t("economy.maths.sentence.title")} formula={t("economy.maths.sentence.formula")}>
        {head(t("economy.maths.sentence.column"))}
        <tbody>
          {LENGTHS.flatMap((length) =>
            REPEATS.map((r) =>
              row(`${length}-${r}`, t(`economy.maths.sentence.${length}`, { repeats: r }), (d) =>
                n(oneSentence(e, d, length).listen[r]),
              ),
            ),
          )}
        </tbody>
      </Table>

      <div className="space-y-5 min-w-0">
        <Table caption={t("economy.maths.later.title")} formula={t("economy.maths.later.formula", { listens: n(e.fullPayListens) })}>
          {head(t("economy.maths.later.column"))}
          <tbody>
            {REPEATS.map((r) => row(`later-${r}`, t("economy.maths.later.row", { repeats: r }), (d) => later(d, r)))}
          </tbody>
        </Table>

        <Table caption={t("economy.maths.recording.title")} formula={t("economy.maths.recording.formula", { listens: n(e.fullPayListens) })}>
          {head(t("economy.maths.recording.column"))}
          <tbody>
            {LENGTHS.map((length) =>
              row(`recording-${length}`, t(`economy.maths.recording.${length}`), (d) => n(oneSentence(e, d, length).recording)),
            )}
            {row("recording-later", t("economy.maths.recording.later"), laterRecording)}
          </tbody>
        </Table>
      </div>

      <Table caption={t("economy.maths.fixedXp.title")} formula={t("economy.maths.fixedXp.formula")}>
        {head(t("economy.maths.reward"))}
        <tbody>
          {(["audio", "vocab", "comic"] as const).map((k) =>
            fixed(`xp-${k}`, t(`economy.quiz.${k}`), e.quizXp[k]),
          )}
          {fixed("xp-sos", t("economy.fields.sosXp"), e.sos.xp)}
          {row("xp-word", t("economy.maths.fixedXp.word"), () => n(e.wordXp))}
        </tbody>
      </Table>

      <Table caption={t("economy.maths.fixedMilk.title")} formula={t("economy.maths.fixedMilk.formula")}>
        {head(t("economy.maths.reward"))}
        <tbody>
          {(["audio", "vocab", "comic"] as const).map((k) =>
            fixed(`milk-${k}`, t(`economy.quiz.${k}`), e.quizMilk[k]),
          )}
          {fixed("milk-first", t("economy.fields.listenFirst"), e.listenMilk.first)}
          {fixed("milk-second", t("economy.fields.listenSecond"), e.listenMilk.second)}
          {fixed("milk-recording", t("economy.fields.recordingMilk"), e.recording.milk)}
          {fixed("milk-sos", t("economy.fields.sosMilk"), e.sos.milk)}
          {fixed("milk-set", t("economy.fields.setMilk"), e.setMilk)}
        </tbody>
      </Table>
    </div>
  );
};

export default RewardMaths;
