import { Moon, Sun } from "lucide-react";
import { useTheme } from "../lib/theme";

/** Small night/day switch: a starry track by night, a wheatfield track by day. */
export function ThemeSwitch() {
  const { theme, toggle } = useTheme();
  const dark = theme === "dark";
  return (
    <button
      role="switch"
      aria-checked={dark}
      aria-label={dark ? "Switch to day" : "Switch to night"}
      title={dark ? "Starry night" : "Wheatfield day"}
      onClick={toggle}
      className="relative inline-flex h-6 w-11 shrink-0 items-center overflow-hidden rounded-full border border-line/25 shadow-inner transition-colors"
      style={{
        background: dark
          ? "radial-gradient(circle at 30% 40%, #f4c43066 0 2px, transparent 3px), radial-gradient(circle at 55% 65%, #f4c43055 0 1.5px, transparent 2.5px), linear-gradient(90deg,#0f2a63,#1f4e9c)"
          : "linear-gradient(90deg,#bcd7ea,#f6dc84)",
      }}
    >
      <span
        className={`absolute left-0.5 flex h-5 w-5 items-center justify-center rounded-full shadow-md transition-transform duration-500 ease-out ${
          dark ? "translate-x-5 bg-[#ffe680] text-night" : "bg-[#f4c430] text-night"
        }`}
      >
        {dark ? <Moon size={11} /> : <Sun size={11} />}
      </span>
    </button>
  );
}
