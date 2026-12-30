import { ArrowLeft } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { api, type Book } from "../lib/api";
import { useTheme } from "../lib/theme";
import { clearSetup, pendingSetup } from "../lib/pendingSetup";

/**
 * Shown the moment the reader finishes setup: nothing but a wide Van Gogh loader. Behind it the
 * server paints (the first page first, often already started during the look step), narrates and
 * composes the music, all at once, and this screen loads the first pictures as they arrive. It
 * stays for at least WAIT_SECS and until the first page's picture is ready and loaded, so the
 * book always opens on a painted page (at most MAX_WAIT_SECS, in case painting is stuck).
 */
const WAIT_SECS = 15;
const MAX_WAIT_SECS = 90;
const PRELOAD = 3; // pictures of the first pages to have loaded before the book opens

export default function Preparing() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [setupDone, setSetupDone] = useState(() => !pendingSetup(id));
  const [error, setError] = useState("");
  const [book, setBook] = useState<Book | null>(null);
  const [timeUp, setTimeUp] = useState(false);
  const [tooLong, setTooLong] = useState(false);
  const [firstLoaded, setFirstLoaded] = useState(false);
  const loaded = useRef(new Set<string>());

  // the setup request started on the last setup step
  useEffect(() => {
    const request = pendingSetup(id);
    if (!request) return;
    let live = true;
    request
      .then(() => live && setSetupDone(true))
      .catch((e: Error) => live && setError(e.message || "Something went wrong"))
      .finally(() => clearSetup(id));
    return () => {
      live = false;
    };
  }, [id]);

  // once it is made, follow the painting and load the first pictures
  useEffect(() => {
    if (!setupDone || error) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = () =>
      api
        .get<Book>(`/books/${id}`)
        .then((b) => {
          if (!live) return;
          setBook(b);
          b.pages.slice(0, PRELOAD).forEach((p, i) => {
            if (p.image_status === "ready" && p.image_url && !loaded.current.has(p.image_url)) {
              loaded.current.add(p.image_url);
              const img = new Image();
              if (i === 0) img.onload = img.onerror = () => live && setFirstLoaded(true);
              img.src = p.image_url;
            }
            // a first page that could not be painted opens as it is, rather than keeping the reader waiting
            if (i === 0 && p.image_status !== "pending" && p.image_status !== "ready") setFirstLoaded(true);
          });
          timer = setTimeout(poll, 1500);
        })
        .catch(() => live && (timer = setTimeout(poll, 3000)));
    poll();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [setupDone, error, id]);

  useEffect(() => {
    const t = setTimeout(() => setTimeUp(true), WAIT_SECS * 1000);
    const cap = setTimeout(() => setTooLong(true), MAX_WAIT_SECS * 1000);
    return () => {
      clearTimeout(t);
      clearTimeout(cap);
    };
  }, []);

  // open the book once the wait is over and its first picture is in (the brush finishes first)
  const ready = timeUp && setupDone && !error && (firstLoaded || tooLong);
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => navigate(`/book/${id}`, { replace: true }), 700);
    return () => clearTimeout(t);
  }, [ready, id, navigate]);

  // arriving here without a setup (a reload, an old link) on a book still in draft: back to setup
  if (book?.status === "draft" && !pendingSetup(id)) return <Navigate to={`/book/${id}/setup`} replace />;

  return (
    <div className="fixed inset-0 z-[70] flex flex-col items-center justify-center gap-8 bg-canvas px-4">
      {error ? (
        <div className="max-w-md text-center text-ink">
          <p className="text-lg font-semibold">The book could not be made</p>
          <p className="mt-2 text-sm text-muted">{error}</p>
          <Link to={`/book/${id}/setup`} className="btn-primary mt-6 inline-flex">
            <ArrowLeft size={15} /> Back to setup
          </Link>
        </div>
      ) : (
        <>
          <VanGoghLoader seconds={WAIT_SECS} done={ready} />
          <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-muted" aria-live="polite">
            Painting your book
          </p>
        </>
      )}
    </div>
  );
}

/** An Archimedean spiral, as an SVG path: the swirls in the sky. */
function spiral(cx: number, cy: number, turns: number, gap: number): string {
  const pts: string[] = [];
  for (let t = 0; t <= turns * Math.PI * 2; t += 0.25) {
    const r = 4 + (gap * t) / (Math.PI * 2);
    pts.push(`${(cx + r * Math.cos(t)).toFixed(1)},${(cy + r * Math.sin(t)).toFixed(1)}`);
  }
  return `M${pts.join(" L")}`;
}

/** A row of sky: a long wave from x0 to x1, like one of The Starry Night's brush strokes. */
function wave(y: number, amp: number, len: number, phase: number, x0 = -40, x1 = 1240): string {
  let d = `M${x0},${y}`;
  for (let i = 0, x = x0; x < x1; i++, x += len) {
    const up = ((i + phase) % 2 === 0 ? -1 : 1) * amp;
    const end = Math.min(x + len, x1);
    d += ` Q${(x + end) / 2},${y + up} ${end},${y}`;
  }
  return d;
}

const ROWS: { y: number; amp: number; len: number; width: number; flow: number }[] = [
  { y: 34, amp: 10, len: 150, width: 5, flow: 3.6 },
  { y: 58, amp: 14, len: 190, width: 9, flow: 4.4 },
  { y: 86, amp: 12, len: 170, width: 3, flow: 3.0 },
  { y: 110, amp: 16, len: 210, width: 10, flow: 5.0 },
  { y: 138, amp: 11, len: 160, width: 4, flow: 3.3 },
  { y: 162, amp: 13, len: 200, width: 8, flow: 4.8 },
];

/** Night: The Starry Night. Day: a bright Provence sky with a swirling sun. */
const PALETTES = {
  dark: {
    sky: ["#0d1c4d", "#0a1330"],
    rows: [["#6fa8dc", 0.55], ["#2f63c4", 0.9], ["#f0e8d2", 0.35], ["#1d4596", 0.95], ["#6fa8dc", 0.5], ["#2f63c4", 0.8]],
    swirl: ["#f0e8d2", 0.55, "#6fa8dc", 0.8],
    star: ["#f8dc6b", "#f4c430", 1],
    track: ["#f0e8d2", 0.12],
    brush: "#f4c430",
  },
  light: {
    sky: ["#7fb6e3", "#cfe5f3"],
    rows: [["#ffffff", 0.75], ["#3f7fc6", 0.85], ["#fff6d8", 0.8], ["#2a62ad", 0.7], ["#ffffff", 0.7], ["#5a97d4", 0.85]],
    swirl: ["#fffaf0", 0.9, "#2f63c4", 0.55],
    star: ["#fff3b0", "#f4c430", 0.7],
    track: ["#14214a", 0.12],
    brush: "#d0950f",
  },
} as const;

const STARS = [
  { x: 150, y: 46, r: 5 }, { x: 330, y: 150, r: 4 }, { x: 520, y: 40, r: 6 },
  { x: 700, y: 128, r: 4 }, { x: 880, y: 52, r: 5 }, { x: 1010, y: 150, r: 3.5 },
];

function VanGoghLoader({ seconds, done }: { seconds: number; done: boolean }) {
  const swirls = useMemo(() => [spiral(420, 96, 3.2, 13), spiral(760, 92, 2.6, 11)], []);
  const sunSwirl = useMemo(() => spiral(1110, 62, 2.2, 14), []);
  const { theme } = useTheme();
  const day = theme === "light";
  const c = PALETTES[day ? "light" : "dark"];
  return (
    <svg
      viewBox="0 0 1200 230"
      className="w-[min(1200px,94vw)] overflow-visible"
      role="progressbar"
      aria-label="Painting your book"
      aria-valuemin={0}
      aria-valuemax={seconds}
    >
      <defs>
        <linearGradient id="vg-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={c.sky[0]} />
          <stop offset="1" stopColor={c.sky[1]} />
        </linearGradient>
        <radialGradient id="vg-glow">
          <stop offset="0" stopColor="#f4c430" stopOpacity="0.55" />
          <stop offset="1" stopColor="#f4c430" stopOpacity="0" />
        </radialGradient>
        {/* the crescent: a disc with a smaller one cut out of it */}
        <mask id="vg-crescent">
          <circle cx="1110" cy="62" r="30" fill="#fff" />
          <circle cx="1122" cy="54" r="26" fill="#000" />
        </mask>
        <clipPath id="vg-band">
          <rect x="0" y="0" width="1200" height="196" rx="22" />
        </clipPath>
      </defs>

      <g clipPath="url(#vg-band)">
        <rect width="1200" height="196" fill="url(#vg-sky)" />
        {/* the flowing sky */}
        {ROWS.map((r, i) => (
          <path
            key={i}
            d={wave(r.y, r.amp, r.len, i % 2)}
            fill="none"
            stroke={c.rows[i][0]}
            strokeOpacity={c.rows[i][1]}
            strokeWidth={r.width}
            strokeLinecap="round"
            className="vg-flow"
            style={{ ["--flow" as string]: `${r.flow}s`, animationDirection: i % 2 ? "reverse" : "normal" }}
          />
        ))}
        {/* the two great swirls */}
        {swirls.map((d, i) => (
          <g key={i} className="vg-spin" style={{ ["--spin" as string]: `${i ? 18 : 13}s`, animationDirection: i ? "reverse" : "normal" }}>
            <path d={d} fill="none" stroke={c.swirl[0]} strokeOpacity={c.swirl[1]} strokeWidth="4" strokeLinecap="round" />
            <path d={d} fill="none" stroke={c.swirl[2]} strokeOpacity={c.swirl[3]} strokeWidth="2" strokeLinecap="round" transform="translate(3 2)" />
          </g>
        ))}
        {/* stars, each with its halo */}
        {STARS.map((s, i) => (
          <g key={i} className="animate-twinkle" opacity={c.star[2]} style={{ animationDelay: `${i * 0.45}s`, transformBox: "fill-box", transformOrigin: "center" }}>
            <circle cx={s.x} cy={s.y} r={s.r * 4} fill="url(#vg-glow)" />
            <circle cx={s.x} cy={s.y} r={s.r * 2.2} fill="none" stroke={c.star[1]} strokeOpacity="0.5" strokeWidth="1.5" />
            <circle cx={s.x} cy={s.y} r={s.r} fill={c.star[0]} />
          </g>
        ))}
        {day ? (
          <>
            {/* the sun, with a swirl turning around it */}
            <circle cx="1110" cy="62" r="80" fill="url(#vg-glow)" />
            <g className="vg-spin" style={{ ["--spin" as string]: "16s" }}>
              <path d={sunSwirl} fill="none" stroke="#f4c430" strokeOpacity="0.75" strokeWidth="4" strokeLinecap="round" />
            </g>
            <circle cx="1110" cy="62" r="24" fill="#f4c430" />
            <circle cx="1110" cy="62" r="24" fill="none" stroke="#fff6d8" strokeOpacity="0.8" strokeWidth="3" />
          </>
        ) : (
          <>
            {/* the crescent moon */}
            <circle cx="1110" cy="62" r="70" fill="url(#vg-glow)" />
            <circle cx="1110" cy="62" r="30" fill="#f4c430" mask="url(#vg-crescent)" />
          </>
        )}
      </g>

      {/* the progress: one yellow brush stroke, painted across as the book is made */}
      <path d={wave(214, 7, 145, 0, 24, 1176)} fill="none" stroke={c.track[0]} strokeOpacity={c.track[1]} strokeWidth="10" strokeLinecap="round" />
      <path
        d={wave(214, 7, 145, 0, 24, 1176)}
        pathLength={1}
        fill="none"
        stroke={c.brush}
        strokeWidth="10"
        strokeLinecap="round"
        className={`vg-brush ${done ? "done" : ""}`}
        style={{ ["--paint" as string]: `${seconds}s` }}
      />
    </svg>
  );
}
