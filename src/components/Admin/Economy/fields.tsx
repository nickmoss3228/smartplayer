import { useId, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { MAX_NAME_LENGTH, nameProblem, numberProblem, type NumberLimit } from "./economyForm";

const inputClass = (invalid: boolean) =>
  `w-full min-h-10 rounded-[3px] border px-2 text-sm text-black bg-white focus:outline-none focus:ring-2 focus:ring-black disabled:bg-gray-100 ${
    invalid ? "border-red-600" : "border-gray-300"
  }`;

export function Card({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="min-w-0 bg-white rounded-[3px] border border-gray-200 p-4">
      <h3 className="text-sm font-bold text-black">{title}</h3>
      {description && <p className="mt-0.5 max-w-3xl text-xs text-gray-500">{description}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** A number input. With `label` it is shown above the field, else `ariaLabel` names it. */
export function NumberField({ label, ariaLabel, name, hint, value, limit, error, onChange }: {
  label?: string;
  ariaLabel?: string;
  name: string;
  hint?: string;
  value: number;
  limit: NumberLimit;
  /** A problem that involves more than this one field. */
  error?: string;
  onChange: (value: number) => void;
}) {
  const { t } = useTranslation("studio");
  const id = useId();
  const problem = numberProblem(value, limit);
  const message = problem ? t(`economy.errors.${problem}`, { min: limit.min, max: limit.max }) : error;
  return (
    <div className="min-w-0">
      {label && <label htmlFor={id} className="block text-xs font-semibold text-black mb-1">{label}</label>}
      <input
        id={id}
        name={name}
        type="number"
        inputMode={limit.step === 1 ? "numeric" : "decimal"}
        aria-label={ariaLabel}
        aria-invalid={!!message}
        aria-describedby={message ? `${id}-error` : undefined}
        min={limit.min}
        max={limit.max}
        step={limit.step}
        value={Number.isFinite(value) ? value : ""}
        onChange={(e) => onChange(e.target.value === "" ? NaN : Number(e.target.value))}
        className={inputClass(!!message)}
      />
      {hint && <p className="mt-1 text-xs text-gray-500">{hint}</p>}
      {message && <p id={`${id}-error`} className="mt-1 text-xs text-red-600">{message}</p>}
    </div>
  );
}

export function NameField({ label, ariaLabel, name, value, onChange }: {
  label?: string;
  ariaLabel?: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation("studio");
  const id = useId();
  const invalid = nameProblem(value);
  return (
    <div className="min-w-0">
      {label && <label htmlFor={id} className="block text-xs font-semibold text-black mb-1">{label}</label>}
      <input
        id={id}
        name={name}
        type="text"
        aria-label={ariaLabel}
        aria-invalid={invalid}
        aria-describedby={invalid ? `${id}-error` : undefined}
        maxLength={MAX_NAME_LENGTH}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={inputClass(invalid)}
      />
      {invalid && <p id={`${id}-error`} className="mt-1 text-xs text-red-600">{t("economy.errors.name", { max: MAX_NAME_LENGTH })}</p>}
    </div>
  );
}

export const th = "px-2 py-1.5 text-left text-xs font-semibold text-gray-500 whitespace-nowrap";
export const td = "px-2 py-1.5 text-sm text-black align-top whitespace-nowrap";

export function Table({ caption, formula, children }: { caption: string; formula: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <h4 className="text-xs font-bold text-black">{caption}</h4>
      <p className="mb-1 text-xs text-gray-500">{formula}</p>
      <div className="overflow-x-auto">
        <table aria-label={caption} className="w-full border-collapse [&_tr]:border-b [&_tr]:border-gray-100">
          {children}
        </table>
      </div>
    </div>
  );
}
