import { useState } from "react";
import { pickLayout, type Layout } from "../components/PageLayout";

/** How the reader lays out text: chosen in the reader's "Aa" menu and remembered. */
export type LayoutPref = "auto" | "spread" | "panel" | "veil";
export type ReaderPrefs = {
  layout: LayoutPref;
  size: "s" | "m" | "l";
  font: "sans" | "serif";
  pace: "tone" | "steady";
};

const KEY = "magicreader_text";
const DEFAULTS: ReaderPrefs = { layout: "auto", size: "m", font: "sans", pace: "tone" };

export function useReaderPrefs() {
  const [prefs, setPrefs] = useState<ReaderPrefs>(() => {
    try {
      return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
    } catch {
      return DEFAULTS;
    }
  });
  const update = (patch: Partial<ReaderPrefs>) =>
    setPrefs((p) => {
      const next = { ...p, ...patch };
      localStorage.setItem(KEY, JSON.stringify(next));
      return next;
    });
  return [prefs, update] as const;
}

/** The layout for page i under the chosen preference (auto = random per page, but stable). */
export function layoutFor(pref: LayoutPref, seed: string, i: number): Layout {
  if (pref === "auto") return pickLayout(seed, i);
  if (pref === "panel") return i % 2 ? "bleed-left" : "bleed-right";
  return pref;
}

export const TEXT_SIZE: Record<ReaderPrefs["size"], string> = {
  s: "text-[15.5px] leading-[1.75]",
  m: "text-[17.5px] leading-[1.8]",
  l: "text-[20px] leading-[1.75]",
};

export const FONT: Record<ReaderPrefs["font"], string> = {
  sans: "",
  serif: "font-serif",
};
