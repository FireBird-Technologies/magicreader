import { useEffect, useRef } from "react";
import { useTheme, type Theme } from "../lib/theme";

/**
 * An original, generative painting in the manner of Van Gogh.
 *
 * Depth comes from separate planes that move at different rates with the pointer
 * and with scroll: the brushstroke sky (canvas) at the back, then the stars and the
 * moon/sun, then distant hills and a village, then a cypress in the foreground.
 */

type Palette = { base: string; fade: string; strokes: string[]; warm: string[] };

const PALETTES: Record<Theme, Palette> = {
  dark: {
    base: "#050b1f",
    fade: "rgba(5,11,31,0.02)",
    strokes: ["#08173f", "#0c2052", "#102a66", "#15347a", "#1c428f", "#2552a6", "#3a6cbd", "#0a1a48", "#06112e"],
    warm: ["#d9b94a", "#f4c430", "#8fb0d8", "#5d86c6"],
  },
  light: {
    base: "#eef0e6",
    fade: "rgba(238,240,230,0.02)",
    strokes: ["#9cc3e2", "#b7d4ea", "#7fb0da", "#d4e4ee", "#a8c9e0", "#c6dceb", "#e7eee9", "#6fa8dc"],
    warm: ["#f6dc84", "#f4c430", "#fbe7a6", "#ffffff"],
  },
};

/* Swirls in the sky: [x, y, radius, strength] as fractions of the canvas size */
const VORTICES: [number, number, number, number][] = [
  [0.52, 0.32, 0.17, 1.25],
  [0.3, 0.22, 0.09, -0.9],
  [0.74, 0.2, 0.07, 0.9],
  [0.16, 0.42, 0.08, 0.8],
];

type Particle = { x: number; y: number; life: number; color: string; width: number };

function SkyCanvas({ theme, density }: { theme: Theme; density: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    const palette = PALETTES[theme];
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let w = 0;
    let h = 0;
    let particles: Particle[] = [];
    let frame = 0;
    let raf = 0;

    const flow = (x: number, y: number, t: number) => {
      // Rolling horizontal current, like the wind across the sky
      let vx = 1;
      let vy = 0.55 * Math.sin(x * 0.0045 + y * 0.006 + t) + 0.25 * Math.sin(y * 0.02 - t * 0.7);
      for (const [fx, fy, fr, s] of VORTICES) {
        const cx = fx * w;
        const cy = fy * h;
        const r = fr * Math.max(w, h);
        const dx = x - cx;
        const dy = y - cy;
        const falloff = Math.exp(-(dx * dx + dy * dy) / (r * r));
        vx += (-dy / r) * s * 2.6 * falloff;
        vy += (dx / r) * s * 2.6 * falloff;
      }
      return Math.atan2(vy, vx);
    };

    const nearSwirl = (x: number, y: number) =>
      VORTICES.some(([fx, fy, fr]) => Math.hypot(x - fx * w, y - fy * h) < fr * Math.max(w, h) * 0.55);

    const spawn = (): Particle => {
      const x = Math.random() * w;
      const y = Math.random() * h;
      const warm = nearSwirl(x, y) && Math.random() < 0.28;
      const list = warm ? palette.warm : palette.strokes;
      return {
        x,
        y,
        life: 40 + Math.random() * 140,
        color: list[Math.floor(Math.random() * list.length)],
        width: (1.6 + Math.random() * 3.2) * dpr,
      };
    };

    const resize = () => {
      w = canvas.clientWidth * dpr;
      h = canvas.clientHeight * dpr;
      canvas.width = w;
      canvas.height = h;
      ctx.fillStyle = palette.base;
      ctx.fillRect(0, 0, w, h);
      ctx.lineCap = "round";
      const count = Math.round(((w * h) / (dpr * dpr) / 1400) * density);
      particles = Array.from({ length: Math.min(count, 1400) }, spawn);
    };

    const step = () => {
      const t = frame * 0.004;
      ctx.fillStyle = palette.fade;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 0.6;
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const a = flow(p.x, p.y, t);
        const nx = p.x + Math.cos(a) * 1.9 * dpr;
        const ny = p.y + Math.sin(a) * 1.9 * dpr;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.width;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(nx, ny);
        ctx.stroke();
        p.x = nx;
        p.y = ny;
        if (--p.life <= 0 || nx < -10 || nx > w + 10 || ny < -10 || ny > h + 10) particles[i] = spawn();
      }
      ctx.globalAlpha = 1;
      frame++;
    };

    const loop = () => {
      if (!document.hidden) step();
      raf = requestAnimationFrame(loop);
    };

    resize();
    if (reduced) {
      for (let i = 0; i < 260; i++) step(); // paint a still frame
    } else {
      for (let i = 0; i < 90; i++) step(); // start with paint already on the canvas
      raf = requestAnimationFrame(loop);
    }
    const ro = new ResizeObserver(() => {
      resize();
      for (let i = 0; i < 90; i++) step();
    });
    ro.observe(canvas);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [theme, density]);

  return <canvas ref={ref} className="absolute inset-0 h-full w-full" />;
}

function Star({ x, y, size, delay }: { x: string; y: string; size: number; delay: number }) {
  return (
    <span
      className="absolute -translate-x-1/2 -translate-y-1/2"
      style={{ left: x, top: y, width: size, height: size }}
    >
      <span
        className="absolute inset-0 animate-twinkle rounded-full"
        style={{
          animationDelay: `${delay}s`,
          background:
            "radial-gradient(circle, #fffbe6 0 9%, #f8e27a 16%, rgba(244,196,48,.55) 28%, rgba(244,196,48,.14) 48%, transparent 68%)",
        }}
      />
      <span
        className="absolute inset-[18%] animate-swirl rounded-full border-2 border-dashed border-[#f4c430]/50"
        style={{ animationDuration: `${30 + delay * 8}s` }}
      />
      <span className="absolute inset-[30%] rounded-full border border-[#fff3b0]/40" />
    </span>
  );
}

function Moon({ day }: { day: boolean }) {
  return (
    <span className="absolute right-[9%] top-[14%] h-36 w-36 -translate-y-1/2 sm:h-48 sm:w-48">
      <span
        className="absolute inset-0 rounded-full"
        style={{
          background: day
            ? "radial-gradient(circle, #fff7cf 0 18%, #f8d659 28%, rgba(244,196,48,.55) 40%, rgba(244,196,48,.15) 58%, transparent 72%)"
            : "radial-gradient(circle, rgba(255,240,170,.95) 0 20%, rgba(244,196,48,.6) 30%, rgba(244,196,48,.18) 50%, transparent 70%)",
        }}
      />
      <span className="absolute inset-[12%] animate-swirl rounded-full border-[3px] border-dashed border-[#f4c430]/45" />
      <span className="absolute inset-[4%] animate-swirl rounded-full border-2 border-dotted border-[#f8e27a]/35 [animation-direction:reverse] [animation-duration:60s]" />
      {!day && (
        // crescent: a disc with a night-coloured disc bitten out of it
        <span className="absolute inset-[34%] overflow-hidden rounded-full bg-[#ffe680] shadow-[0_0_30px_#f4c430]">
          <span className="absolute -right-[30%] -top-[12%] h-full w-full rounded-full bg-[#0a1845]" />
        </span>
      )}
    </span>
  );
}

function Hills({ day }: { day: boolean }) {
  const far = day ? "#6f93c4" : "#0b1a45";
  const near = day ? "#2f5596" : "#071436";
  const field = day ? "#1a3270" : "#040c26";
  return (
    <svg viewBox="0 0 1440 360" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-[38%] w-full">
      <g filter="url(#brush-strong)">
        <path d="M0,170 C160,120 300,150 430,118 C580,82 690,140 820,120 C980,95 1110,60 1260,92 C1350,110 1400,104 1440,98 L1440,360 L0,360Z" fill={far} />
        <path d="M0,230 C200,190 330,226 520,200 C700,176 820,232 1010,206 C1180,184 1300,214 1440,196 L1440,360 L0,360Z" fill={near} />
        {/* village roofs and lit windows */}
        <g fill={day ? "#0e1d4a" : "#050c24"}>
          <path d="M610,214 l22,-20 22,20 v26 h-44z M668,218 l18,-16 18,16 v22 h-36z M716,210 l24,-22 24,22 v30 h-48z M782,220 l18,-15 18,15 v20 h-36z" />
          <path d="M748,188 l6,-70 6,70z" />
        </g>
        <g fill="#f4c430">
          {[[624, 222], [640, 222], [680, 226], [728, 220], [750, 222], [794, 228]].map(([x, y]) => (
            <rect key={`${x}`} x={x} y={y} width="6" height="7" rx="1" opacity={day ? 0.5 : 0.95} />
          ))}
        </g>
        <path d="M0,290 C240,262 420,300 700,280 C960,262 1200,296 1440,276 L1440,360 L0,360Z" fill={field} />
      </g>
    </svg>
  );
}

function Cypress({ day }: { day: boolean }) {
  const dark = day ? "#1e3424" : "#04100d";
  const mid = day ? "#2f4a2a" : "#0d2019";
  const hi = day ? "#55763d" : "#1a3626";
  return (
    <svg viewBox="0 0 200 700" className="absolute bottom-0 left-[2%] h-[86%] w-auto sm:left-[6%]">
      <g filter="url(#brush-strong)">
        <path d="M100,8 C78,90 60,170 66,250 C52,330 34,420 44,520 C40,590 30,650 26,700 L176,700 C168,640 160,580 158,520 C170,420 150,330 138,250 C146,170 124,90 100,8Z" fill={dark} />
      </g>
      <g fill="none" strokeLinecap="round" filter="url(#brush)">
        {Array.from({ length: 16 }, (_, i) => {
          const y = 80 + i * 38;
          const s = i % 2 ? 1 : -1;
          return (
            <path
              key={i}
              d={`M${100 - 22 - i * 1.6},${y + 30} C${100 + s * 30},${y + 6} ${100 - s * 20},${y - 20} ${100 + 10 + i},${y - 34}`}
              stroke={i % 3 ? mid : hi}
              strokeWidth={7}
            />
          );
        })}
      </g>
    </svg>
  );
}

type Variant = "hero" | "ambient";

/** Pointer and scroll drive CSS variables; each plane multiplies them by its own depth. */
function useParallax(ref: React.RefObject<HTMLDivElement>) {
  useEffect(() => {
    const el = ref.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let tx = 0, ty = 0, x = 0, y = 0, raf = 0;
    const onMove = (e: PointerEvent) => {
      tx = e.clientX / window.innerWidth - 0.5;
      ty = e.clientY / window.innerHeight - 0.5;
    };
    const tick = () => {
      x += (tx - x) * 0.05;
      y += (ty - y) * 0.05;
      el.style.setProperty("--mx", x.toFixed(4));
      el.style.setProperty("--my", y.toFixed(4));
      el.style.setProperty("--sy", String(window.scrollY));
      raf = requestAnimationFrame(tick);
    };
    window.addEventListener("pointermove", onMove);
    raf = requestAnimationFrame(tick);
    return () => {
      window.removeEventListener("pointermove", onMove);
      cancelAnimationFrame(raf);
    };
  }, [ref]);
}

const plane = (depth: number, scroll: number): React.CSSProperties => ({
  transform: `translate3d(calc(var(--mx, 0) * ${depth}px), calc(var(--my, 0) * ${depth * 0.6}px + var(--sy, 0) * ${scroll}px), 0) scale(${1 + depth / 900})`,
  willChange: "transform",
});

export function StarryScene({ variant = "hero" }: { variant?: Variant }) {
  const { theme } = useTheme();
  const ref = useRef<HTMLDivElement>(null);
  useParallax(ref);
  const day = theme === "light";
  const hero = variant === "hero";

  return (
    <div ref={ref} aria-hidden className={`${hero ? "absolute" : "fixed"} inset-0 -z-10 overflow-hidden bg-canvas`}>
      <div className="absolute -inset-8" style={plane(12, hero ? -0.08 : -0.03)}>
        <SkyCanvas theme={theme} density={hero ? 1 : 0.55} />
      </div>
      <div className="absolute inset-0" style={plane(26, hero ? -0.16 : -0.05)}>
        <Moon day={day} />
        {!day &&
          [
            ["14%", "18%", 46, 0], ["30%", "10%", 34, 1.2], ["44%", "24%", 28, 2.1], ["62%", "12%", 40, 0.6],
            ["22%", "34%", 24, 1.7], ["70%", "34%", 30, 2.6], ["86%", "38%", 22, 0.9], ["52%", "42%", 18, 3.1],
          ].map(([x, y, s, d]) => <Star key={`${x}${y}`} x={x as string} y={y as string} size={(s as number) * (hero ? 1.6 : 1.1)} delay={d as number} />)}
      </div>
      {hero && (
        <>
          <div className="absolute inset-0" style={plane(40, -0.26)}>
            <Hills day={day} />
          </div>
          <div className="absolute inset-0" style={plane(70, -0.4)}>
            <Cypress day={day} />
          </div>
        </>
      )}
      {/* vignette and a scrim so text stays readable over the paint */}
      <div className="absolute inset-0 bg-[radial-gradient(120%_90%_at_50%_40%,transparent_35%,rgb(0_0_10/0.5))]" />
      {!hero && <div className="absolute inset-0 bg-gradient-to-b from-canvas/40 via-canvas/80 to-canvas/95" />}
    </div>
  );
}

/** SVG filters shared by the whole app: uneven brushed edges. */
export function BrushDefs() {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden>
      <defs>
        <filter id="brush" x="-5%" y="-20%" width="110%" height="140%">
          <feTurbulence type="fractalNoise" baseFrequency="0.035 0.09" numOctaves="2" seed="3" />
          <feDisplacementMap in="SourceGraphic" scale="4" />
        </filter>
        {/* tiny version for icons: wobbly, hand-brushed line edges */}
        <filter id="brush-icon" x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="5" />
          <feDisplacementMap in="SourceGraphic" scale="1.3" />
        </filter>
        <filter id="brush-strong" x="-5%" y="-10%" width="110%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="0.02 0.06" numOctaves="3" seed="8" />
          <feDisplacementMap in="SourceGraphic" scale="12" />
        </filter>
      </defs>
    </svg>
  );
}
