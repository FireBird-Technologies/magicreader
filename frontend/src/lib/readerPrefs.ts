import { useEffect, useState } from "react";
import { pickLayout, type Layout } from "../components/PageLayout";

/** How the reader lays out text and reads aloud: chosen in the reader's panels and remembered. */
export type LayoutPref = "auto" | "spread" | "panel" | "veil";
/** The shape of the open book: a two-page spread, one tall page, or whichever fits the screen */
export type ShapePref = "auto" | "landscape" | "portrait";
export type ReaderPrefs = {
  layout: LayoutPref;
  shape: ShapePref;
  size: "s" | "m" | "l";
  font: "sans" | "serif";
  /** follow the tone of each page (slower when calm, faster in action) or keep one speed */
  pace: "tone" | "steady";
  /** the base reading speed, multiplied by the tone when pace is "tone" */
  speed: number;
  /** carry on to the next page when one is finished */
  autoTurn: boolean;
  /** seconds of quiet between pages */
  gap: number;
  /** light up each word as it is read */
  glow: boolean;
  /** when a book ends, start the next one */
  nextBook: boolean;
  /** how solid the backing behind words laid over the picture is, 0.3 to 1 */
  backdrop: number;
};

const KEY = "magicreader_text";
const DEFAULTS: ReaderPrefs = {
  layout: "auto",
  shape: "auto",
  size: "m",
  font: "sans",
  pace: "tone",
  speed: 1,
  autoTurn: true,
  gap: 0.6,
  glow: true,
  nextBook: true,
  backdrop: 1,
};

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

// one tall page suits phones, narrow windows and screens held upright
const PORTRAIT_SCREEN = "(max-width: 1023px), (orientation: portrait)";

/** Whether the book is shown as one tall page, following the shape preference. */
export function usePortrait(shape: ShapePref) {
  const [screen, setScreen] = useState(() => window.matchMedia(PORTRAIT_SCREEN).matches);
  useEffect(() => {
    const mq = window.matchMedia(PORTRAIT_SCREEN);
    const on = () => setScreen(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return shape === "portrait" || (shape === "auto" && screen);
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

/** The narrator speeds on offer, slowest first. */
export const SPEEDS = [0.75, 0.9, 1, 1.15, 1.3, 1.5];
