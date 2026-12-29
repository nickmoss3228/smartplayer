import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { Economy } from "../../../modules/experience/math";
import { LIMITS, type NumberLimit, type UpdateEconomy } from "./economyForm";
import { Card, NumberField } from "./fields";

const QUIZZES = ["audio", "vocab", "comic"] as const;
const DIFFICULTIES = ["easy", "medium", "hard"] as const;

function Group({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <Card title={title} description={description}>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 items-start">{children}</div>
    </Card>
  );
}

const SettingsForm = ({ economy: e, update }: { economy: Economy; update: UpdateEconomy }) => {
  const { t } = useTranslation("studio");

  const field = (
    name: string,
    value: number,
    limit: NumberLimit,
    set: (draft: Economy, value: number) => void,
    extra: { label?: string; error?: string } = {},
  ) => (
    <NumberField
      name={name}
      label={extra.label ?? t(`economy.fields.${name}`)}
      error={extra.error}
      value={value}
      limit={limit}
      onChange={(next) => update((draft) => set(draft, next))}
    />
  );
  const group = (id: string, children: ReactNode) => (
    <Group title={t(`economy.groups.${id}.title`)} description={t(`economy.groups.${id}.description`)}>
      {children}
    </Group>
  );

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {group("sentence", <>
        {field("shortXp", e.sentenceXp.short, LIMITS.amount, (d, v) => { d.sentenceXp.short = v; })}
        {field("longXp", e.sentenceXp.long, LIMITS.amount, (d, v) => { d.sentenceXp.long = v; })}
        {field("longSeconds", e.longSentenceSeconds, LIMITS.seconds, (d, v) => { d.longSentenceSeconds = v; })}
      </>)}
      {group("multiplier", DIFFICULTIES.map((k) => (
        <NumberField
          key={k}
          name={`multiplier-${k}`}
          label={t(`common.difficulty.${k}`)}
          value={e.multiplier[k]}
          limit={LIMITS.rate}
          onChange={(v) => update((d) => { d.multiplier[k] = v; })}
        />
      )))}
      {group("listens", <>
        {field("fullPayListens", e.fullPayListens, LIMITS.listens, (d, v) => { d.fullPayListens = v; })}
        {field("laterMin", e.laterListenXp.min, LIMITS.amount, (d, v) => { d.laterListenXp.min = v; }, {
          error: e.laterListenXp.min > e.laterListenXp.max ? t("economy.errors.minAboveMax") : undefined,
        })}
        {field("laterMax", e.laterListenXp.max, LIMITS.amount, (d, v) => { d.laterListenXp.max = v; })}
      </>)}
      {group("words", field("wordXp", e.wordXp, LIMITS.amount, (d, v) => { d.wordXp = v; }))}
      {group("quizXp", QUIZZES.map((k) => (
        <NumberField
          key={k}
          name={`quizXp-${k}`}
          label={t(`economy.quiz.${k}`)}
          value={e.quizXp[k]}
          limit={LIMITS.amount}
          onChange={(v) => update((d) => { d.quizXp[k] = v; })}
        />
      )))}
      {group("quizMilk", QUIZZES.map((k) => (
        <NumberField
          key={k}
          name={`quizMilk-${k}`}
          label={t(`economy.quiz.${k}`)}
          value={e.quizMilk[k]}
          limit={LIMITS.amount}
          onChange={(v) => update((d) => { d.quizMilk[k] = v; })}
        />
      )))}
      {group("listenMilk", <>
        {field("listenFirst", e.listenMilk.first, LIMITS.amount, (d, v) => { d.listenMilk.first = v; })}
        {field("listenSecond", e.listenMilk.second, LIMITS.amount, (d, v) => { d.listenMilk.second = v; })}
      </>)}
      {group("recording", <>
        {field("recordingMultiplier", e.recording.xpMultiplier, LIMITS.rate, (d, v) => { d.recording.xpMultiplier = v; })}
        {field("recordingMilk", e.recording.milk, LIMITS.amount, (d, v) => { d.recording.milk = v; })}
      </>)}
      {group("sos", <>
        {field("sosXp", e.sos.xp, LIMITS.amount, (d, v) => { d.sos.xp = v; })}
        {field("sosMilk", e.sos.milk, LIMITS.amount, (d, v) => { d.sos.milk = v; })}
      </>)}
      {group("set", field("setMilk", e.setMilk, LIMITS.amount, (d, v) => { d.setMilk = v; }))}
    </div>
  );
};

export default SettingsForm;
