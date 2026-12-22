import React from "react";

interface ToggleSwitchProps {
  checked: boolean;
  onChange: () => void;
  /** What it turns on, for screen readers: nothing is written beside it. */
  label: string;
}

/** The player's green switch. A real button: it takes the keyboard. */
export const ToggleSwitch: React.FC<ToggleSwitchProps> = ({ checked, onChange, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    onClick={onChange}
    className="flex h-11 w-11 cursor-pointer select-none items-center justify-center rounded-tile focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
  >
    <span
      aria-hidden="true"
      className={`relative h-[20px] w-[36px] rounded-full transition-colors duration-300 ease-in-out ${
        checked ? "bg-[#05df3bff]" : "bg-white/30"
      }`}
    >
      <span
        className={`absolute left-[2px] top-[2.5px] h-[15px] w-[15px] rounded-full bg-white shadow-md transition-transform duration-300 ease-in-out ${
          checked ? "translate-x-[17px]" : "translate-x-0"
        }`}
      />
    </span>
  </button>
);
