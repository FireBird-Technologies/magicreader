import { useEffect, useState } from "react";
import { useTheme } from "../lib/theme";
import { StarryScene } from "./StarryScene";

/**
 * The Van Gogh loader: the landing page's painted sky over the whole screen (StarryScene, night
 * or day with the theme), one brush stroke painted across it, and a line that changes every few
 * seconds. The stroke paints to 90% over `seconds`, then the rest once `done`. Its animation is in
 * index.css (.vg-brush); the brushed edge is the app's #brush filter (BrushDefs).
 */

/** A soft wave from x0 to x1 at height y: the path of the brush stroke. */
function wave(y: number, amp: number, len: number, x0: number, x1: number): string {
  let d = `M${x0},${y}`;
  for (let i = 0, x = x0; x < x1; i++, x += len) {
    const end = Math.min(x + len, x1);
    d += ` Q${(x + end) / 2},${y + (i % 2 ? amp : -amp)} ${end},${y}`;
  }
  return d;
}

const STROKE = wave(24, 7, 150, 18, 1182);

// starts slowly and picks up speed: about a third of the stroke in the first half of the wait
const SLOW_START = "cubic-bezier(0.25, 0.15, 0.65, 0.45)";

export function BrushProgress({ seconds, done, slowStart = false }: { seconds: number; done: boolean; slowStart?: boolean }) {
  const { theme } = useTheme();
  const day = theme === "light";
  return (
    <svg
      viewBox="0 0 1200 48"
      className="w-[min(1000px,88vw)] overflow-visible drop-shadow-[0_0_18px_rgb(244_196_48/0.35)]"
      role="progressbar"
      aria-label="Loading"
      aria-valuemin={0}
      aria-valuemax={seconds}
    >
      <path d={STROKE} fill="none" stroke={day ? "#14214a" : "#f0e8d2"} strokeOpacity={day ? 0.16 : 0.18} strokeWidth="16" strokeLinecap="round" filter="url(#brush)" />
      <path
        d={STROKE}
        pathLength={1}
        fill="none"
        stroke={day ? "#d0950f" : "#f4c430"}
        strokeWidth="16"
        strokeLinecap="round"
        filter="url(#brush)"
        className={`vg-brush ${done ? "done" : ""}`}
        style={{ ["--paint" as string]: `${seconds}s`, ["--paint-ease" as string]: slowStart ? SLOW_START : "linear" }}
      />
    </svg>
  );
}

const PHRASE_SECS = 2.8;

/** The loader over the whole screen: the painted sky, the brush stroke, and the changing line. */
export function VanGoghScreen({ seconds, done, phrases, slowStart = false }: { seconds: number; done: boolean; phrases: string[]; slowStart?: boolean }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setN((i) => (i + 1) % phrases.length), PHRASE_SECS * 1000);
    return () => clearInterval(t);
  }, [phrases.length]);
  return (
    <div className="fixed inset-0 z-[70] isolate flex flex-col items-center justify-center gap-7 overflow-hidden bg-canvas px-4">
      <StarryScene variant="hero" />
      <BrushProgress seconds={seconds} done={done} slowStart={slowStart} />
      <p
        key={n}
        className="animate-fade-in max-w-[90vw] truncate rounded-full bg-canvas/55 px-5 py-2 font-mono text-[11px] uppercase tracking-[0.22em] text-ink/85 backdrop-blur-md"
        aria-live="polite"
      >
        {phrases[n]}
      </p>
    </div>
  );
}
