import { useMemo, useState } from "react";
import type { BookPage } from "../lib/api";

const FALLBACK = ["#13265a", "#1f4e9c", "#6fa8dc", "#e8d5b5", "#f4c430"];

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

function spiral(cx: number, cy: number, turns: number, r0: number, gap: number) {
  const pts: string[] = [];
  for (let a = 0; a < turns * Math.PI * 2; a += 0.18) {
    const r = r0 + gap * a;
    pts.push(`${(cx + Math.cos(a) * r).toFixed(1)},${(cy + Math.sin(a) * r * 0.82).toFixed(1)}`);
  }
  return `M${pts.join(" L")}`;
}

/** Instant brushwork sketch in the book's palette, shown before (or instead of) the real illustration. */
export function SwirlSketch({ palette, seed }: { palette: string[]; seed: number }) {
  const art = useMemo(() => {
    const r = rng(seed * 97 + 13);
    const c = palette.length >= 3 ? palette : FALLBACK;
    const rows = Array.from({ length: 14 }, (_, i) => {
      const y = 8 + i * 15;
      const amp = 4 + r() * 8;
      const ph = r() * 6;
      let d = `M-10,${y}`;
      for (let x = -10; x <= 410; x += 20) d += ` Q${x + 10},${y + Math.sin(x * 0.03 + ph) * amp} ${x + 20},${y + Math.sin((x + 20) * 0.03 + ph) * amp * 0.6}`;
      return { d, color: c[i % c.length], w: 4 + r() * 4 };
    });
    const swirls = Array.from({ length: 2 }, () => ({
      d: spiral(90 + r() * 220, 50 + r() * 70, 2.4, 3, 4.2 + r() * 2),
      color: c[Math.floor(r() * c.length)],
    }));
    const stars = Array.from({ length: 4 }, () => ({ x: 30 + r() * 340, y: 20 + r() * 110, s: 6 + r() * 10 }));
    return { base: c[0], rows, swirls, stars, ground: c[1 % c.length] };
  }, [palette, seed]);

  return (
    <svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" className="h-full w-full">
      <rect width="400" height="300" fill={art.base} />
      <g fill="none" strokeLinecap="round" opacity="0.85" filter="url(#brush)">
        {art.rows.map((row, i) => (
          <path key={i} d={row.d} stroke={row.color} strokeWidth={row.w} />
        ))}
        {art.swirls.map((s, i) => (
          <path key={i} d={s.d} stroke={s.color} strokeWidth="5" />
        ))}
      </g>
      <defs>
        <radialGradient id={`glow${seed}`}>
          <stop offset="0" stopColor="#fffbe6" />
          <stop offset="0.25" stopColor="#f8e27a" />
          <stop offset="0.55" stopColor="#f4c430" stopOpacity="0.35" />
          <stop offset="1" stopColor="#f4c430" stopOpacity="0" />
        </radialGradient>
      </defs>
      {art.stars.map((s, i) => (
        <g key={i}>
          <circle cx={s.x} cy={s.y} r={s.s * 2.2} fill={`url(#glow${seed})`} />
          <circle cx={s.x} cy={s.y} r={s.s * 1.3} fill="none" stroke="#f8e27a" strokeOpacity="0.45" strokeWidth="1.5" strokeDasharray="3 4" />
        </g>
      ))}
      <path
        d="M0,240 C80,210 150,236 220,222 C300,206 350,230 400,218 L400,300 L0,300Z"
        fill={art.ground}
        opacity="0.9"
        filter="url(#brush-strong)"
      />
      <path d="M62,300 C52,240 56,180 70,120 C80,170 86,240 82,300Z" fill="#0f1d17" opacity="0.85" filter="url(#brush-strong)" />
    </svg>
  );
}

export function PageArt({ page, palette, className = "" }: { page: BookPage; palette: string[]; className?: string }) {
  const [loaded, setLoaded] = useState(false);
  const pending = page.image_status === "pending";
  return (
    <div className={`relative overflow-hidden bg-night ${className}`}>
      <div className={`absolute inset-0 transition-opacity duration-700 ${loaded ? "opacity-0" : "opacity-100"}`}>
        <SwirlSketch palette={palette} seed={page.index + 1} />
        {pending && (
          <>
            <div className="absolute inset-0 overflow-hidden">
              <div className="h-full w-1/3 animate-shimmer bg-gradient-to-r from-transparent via-[#fff3b0]/25 to-transparent" />
            </div>
            <span className="absolute bottom-3 left-3 rounded-full border border-white/15 bg-black/40 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.16em] text-[#fbf3dc] backdrop-blur">
              Painting...
            </span>
          </>
        )}
      </div>
      {page.video_status === "ready" && page.video_url && (
        <video
          key={page.video_url}
          src={page.video_url}
          autoPlay
          muted
          loop
          playsInline
          className="absolute inset-0 z-10 h-full w-full animate-fade-in object-cover"
        />
      )}
      {page.video_status === "pending" && (
        <span className="absolute bottom-3 left-3 z-10 rounded-full border border-white/15 bg-black/50 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.16em] text-[#fbf3dc] backdrop-blur">
          Animating... (a minute or two)
        </span>
      )}
      {page.image_url && (
        <img
          key={page.image_url}
          src={page.image_url}
          alt={page.scene_prompt}
          onLoad={() => setLoaded(true)}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-1000 ${
            loaded ? "opacity-100" : "opacity-0"
          }`}
        />
      )}
      {/* gilded inner frame */}
      <div className="pointer-events-none absolute inset-0 z-20 shadow-[inset_0_0_0_1px_rgb(244_196_48/0.35),inset_0_0_60px_rgb(0_0_0/0.35)]" />
    </div>
  );
}
