import { useTranslation } from "react-i18next";
import { IoClose } from "react-icons/io5";
import { levelThresholds, type Economy } from "../../../modules/experience/math";
import { useUnlockNames } from "../../../modules/experience/unlocks";
import { LIMITS, MAX_UNLOCKS_PER_LEVEL, UNLOCK_IDS, formatNumber, type UpdateEconomy } from "./economyForm";
import { Card, NameField, NumberField, td, th } from "./fields";

const LevelLadder = ({ economy, update }: { economy: Economy; update: UpdateEconomy }) => {
  const { t, i18n } = useTranslation("studio");
  const unlockName = useUnlockNames();
  const totals = levelThresholds(economy);
  const taken = new Set(economy.levels.flatMap((level) => level.unlocks));
  const free = UNLOCK_IDS.filter((id) => !taken.has(id));

  return (
    <Card title={t("economy.ladder.title")} description={t("economy.ladder.description")}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl mb-4">
        <NameField
          name="newcomer-ru"
          label={t("economy.ladder.newcomerRu")}
          value={economy.newcomer.nameRu}
          onChange={(v) => update((d) => { d.newcomer.nameRu = v; })}
        />
        <NameField
          name="newcomer-en"
          label={t("economy.ladder.newcomerEn")}
          value={economy.newcomer.nameEn}
          onChange={(v) => update((d) => { d.newcomer.nameEn = v; })}
        />
      </div>

      <div className="overflow-x-auto">
        <table aria-label={t("economy.ladder.title")} className="w-full min-w-[820px] border-collapse [&_tr]:border-b [&_tr]:border-gray-100">
          <thead>
            <tr>
              {["level", "xp", "total", "nameRu", "nameEn", "unlocks"].map((column) => (
                <th key={column} scope="col" className={th}>{t(`economy.ladder.${column}`)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {economy.levels.map((level, i) => {
              const n = i + 1;
              return (
                <tr key={n}>
                  <th scope="row" className={`${td} font-semibold text-left`}>{n}</th>
                  <td className={`${td} w-28`}>
                    <NumberField
                      name={`level-${n}-xp`}
                      ariaLabel={t("economy.ladder.xpFor", { level: n })}
                      value={level.xp}
                      limit={LIMITS.levelXp}
                      onChange={(v) => update((d) => { d.levels[i]!.xp = v; })}
                    />
                  </td>
                  <td className={`${td} tabular-nums pt-3.5`}>{formatNumber(totals[i]!, i18n.language)}</td>
                  <td className={`${td} w-44`}>
                    <NameField
                      name={`level-${n}-ru`}
                      ariaLabel={t("economy.ladder.nameRuFor", { level: n })}
                      value={level.nameRu}
                      onChange={(v) => update((d) => { d.levels[i]!.nameRu = v; })}
                    />
                  </td>
                  <td className={`${td} w-44`}>
                    <NameField
                      name={`level-${n}-en`}
                      ariaLabel={t("economy.ladder.nameEnFor", { level: n })}
                      value={level.nameEn}
                      onChange={(v) => update((d) => { d.levels[i]!.nameEn = v; })}
                    />
                  </td>
                  <td className="px-2 py-1.5 text-sm text-black align-top">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {level.unlocks.map((id) => (
                        <span key={id} className="inline-flex items-center gap-1 rounded-[3px] bg-gray-100 pl-2 text-xs">
                          {unlockName(id).name}
                          <button
                            type="button"
                            aria-label={t("economy.ladder.remove", { name: unlockName(id).name, level: n })}
                            onClick={() => update((d) => { d.levels[i]!.unlocks = d.levels[i]!.unlocks.filter((u) => u !== id); })}
                            className="p-1.5 text-gray-500 hover:text-black"
                          >
                            <IoClose aria-hidden="true" />
                          </button>
                        </span>
                      ))}
                      <select
                        aria-label={t("economy.ladder.addFor", { level: n })}
                        value=""
                        disabled={free.length === 0 || level.unlocks.length >= MAX_UNLOCKS_PER_LEVEL}
                        onChange={(e) => {
                          const id = e.target.value;
                          if (id) update((d) => { d.levels[i]!.unlocks.push(id); });
                        }}
                        className="min-h-8 rounded-[3px] border border-gray-300 bg-white px-1 text-xs text-gray-600"
                      >
                        <option value="">{t("economy.ladder.add")}</option>
                        {free.map((id) => (
                          <option key={id} value={id}>{unlockName(id).name}</option>
                        ))}
                      </select>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-sm font-bold text-black" data-testid="ladder-total">
        {t("economy.ladder.grandTotal", {
          level: economy.levels.length,
          xp: formatNumber(totals[totals.length - 1] ?? 0, i18n.language),
        })}
      </p>
    </Card>
  );
};

export default LevelLadder;
