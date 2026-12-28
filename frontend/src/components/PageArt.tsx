import { useMemo, useState } from "react";
import type { BookPage } from "../lib/api";

const FALLBACK = ["#1f2a44", "#e8d5b5", "#c8553d", "#588b8b", "#f2c14e"];

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

/** Instant artwork drawn from the book's palette: shown before (or instead of) the AI image. */
function GeneratedArt({ palette, seed }: { palette: string[]; seed: number }) {
  const shapes = useMemo(() => {
    const r = rng(seed + 7);
    const colors = palette.length >= 3 ? palette : FALLBACK;
    const hills = Array.from({ length: 3 }, (_, i) => {
      const base = 210 + i * 30;
      const pts = Array.from({ length: 6 }, (_, k) => `${k * 80},${base - r() * 70}`).join(" ");
      return { d: `M0,300 L${pts} L400,${base - r() * 40} L400,300 Z`, fill: colors[(i + 2) % colors.length] };
    });
    return {
      sky: colors[0],
      glow: colors[1 % colors.length],
      sun: { cx: 60 + r() * 280, cy: 60 + r() * 70, r: 22 + r() * 26, fill: colors[4 % colors.length] },
      hills,
    };
  }, [palette, seed]);

  return (
    <svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" className="h-full w-full">
      <defs>
        <linearGradient id={`sky${seed}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={shapes.sky} />
          <stop offset="1" stopColor={shapes.glow} />
        </linearGradient>
      </defs>
      <rect width="400" height="300" fill={`url(#sky${seed})`} />
      <circle {...shapes.sun} opacity="0.9" />
      {shapes.hills.map((h, i) => (
        <path key={i} d={h.d} fill={h.fill} opacity={0.75 + i * 0.1} />
      ))}
    </svg>
  );
}

export function PageArt({ page, palette, className = "" }: { page: BookPage; palette: string[]; className?: string }) {
  const [loaded, setLoaded] = useState(false);
  const pending = page.image_status === "pending";
  return (
    <div className={`relative overflow-hidden bg-zinc-100 dark:bg-zinc-900 ${className}`}>
      <div className={`absolute inset-0 transition-opacity duration-500 ${loaded ? "opacity-0" : "opacity-100"}`}>
        <GeneratedArt palette={palette} seed={page.index + 1} />
        {pending && (
          <>
            <div className="absolute inset-0 overflow-hidden">
              <div className="h-full w-1/2 animate-shimmer bg-gradient-to-r from-transparent via-white/25 to-transparent" />
            </div>
            <span className="absolute bottom-3 left-3 rounded-full bg-black/40 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur">
              Illustrating...
            </span>
          </>
        )}
      </div>
      {page.image_url && (
        <img
          key={page.image_url}
          src={page.image_url}
          alt={page.scene_prompt}
          onLoad={() => setLoaded(true)}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ${
            loaded ? "opacity-100" : "opacity-0"
          }`}
        />
      )}
    </div>
  );
}
