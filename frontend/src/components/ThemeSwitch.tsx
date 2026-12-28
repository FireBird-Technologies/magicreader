import { Moon, Sun } from "lucide-react";
import { useTheme } from "../lib/theme";

export function ThemeSwitch() {
  const { theme, toggle } = useTheme();
  const dark = theme === "dark";
  return (
    <button
      role="switch"
      aria-checked={dark}
      aria-label="Dark mode"
      onClick={toggle}
      className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-zinc-200 bg-zinc-100 transition dark:border-zinc-700 dark:bg-zinc-800"
    >
      <span
        className={`absolute left-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-white shadow-sm transition-transform dark:bg-zinc-950 ${
          dark ? "translate-x-5" : ""
        }`}
      >
        {dark ? <Moon size={11} /> : <Sun size={11} className="text-amber-500" />}
      </span>
    </button>
  );
}
