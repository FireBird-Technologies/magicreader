import { useSyncExternalStore } from "react";

export type Theme = "light" | "dark";

// One shared store so every component (switch, Google button, ...) sees the same theme.
const listeners = new Set<() => void>();
const current = (): Theme => (document.documentElement.classList.contains("dark") ? "dark" : "light");

function setTheme(theme: Theme) {
  document.documentElement.classList.toggle("dark", theme === "dark");
  localStorage.setItem("theme", theme);
  listeners.forEach((l) => l());
}

export function useTheme() {
  const theme = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    current,
  );
  return { theme, toggle: () => setTheme(theme === "dark" ? "light" : "dark") };
}
