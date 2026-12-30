import { ArrowLeft } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { api, type Book } from "../lib/api";
import { clearSetup, pendingSetup } from "../lib/pendingSetup";

/**
 * Shown the moment the reader finishes setup: nothing but a wide Van Gogh loader for WAIT_SECS.
 * Behind it the server paints (the first page first), narrates and composes the music, all at
 * once, and this screen loads the first pictures as they arrive, so the book opens on a painted
 * page. Then it opens the book.
 */
const WAIT_SECS = 15;
const PRELOAD = 3; // pictures of the first pages to have loaded before the book opens

export default function Preparing() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [setupDone, setSetupDone] = useState(() => !pendingSetup(id));
  const [error, setError] = useState("");
  const [book, setBook] = useState<Book | null>(null);
  const [timeUp, setTimeUp] = useState(false);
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
          for (const p of b.pages.slice(0, PRELOAD)) {
            if (p.image_status === "ready" && p.image_url && !loaded.current.has(p.image_url)) {
              loaded.current.add(p.image_url);
              new Image().src = p.image_url;
            }
          }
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
    return () => clearTimeout(t);
  }, []);

  // open the book when the wait is over (and the book exists)
  useEffect(() => {
    if (timeUp && setupDone && !error) navigate(`/book/${id}`, { replace: true });
  }, [timeUp, setupDone, error, id, navigate]);

  // arriving here without a setup (a reload, an old link) on a book still in draft: back to setup
  if (book?.status === "draft" && !pendingSetup(id)) return <Navigate to={`/book/${id}/setup`} replace />;

  return (
    <div className="fixed inset-0 z-[70] flex flex-col items-center justify-center gap-8 bg-[#050b1f] px-4">
      {error ? (
        <div className="max-w-md text-center text-[#f0e8d2]">
          <p className="text-lg font-semibold">The book could not be made</p>
          <p className="mt-2 text-sm text-[#f0e8d2]/70">{error}</p>
          <Link to={`/book/${id}/setup`} className="btn-primary mt-6 inline-flex">
            <ArrowLeft size={15} /> Back to setup
          </Link>
        </div>
      ) : (
        <>
          <VanGoghLoader seconds={WAIT_SECS} />
          <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-[#f0e8d2]/60" aria-live="polite">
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

const ROWS: { y: number; amp: number; len: number; color: string; width: number; flow: number; opacity: number }[] = [
  { y: 34, amp: 10, len: 150, color: "#6fa8dc", width: 5, flow: 3.6, opacity: 0.55 },
  { y: 58, amp: 14, len: 190, color: "#2f63c4", width: 9, flow: 4.4, opacity: 0.9 },
  { y: 86, amp: 12, len: 170, color: "#f0e8d2", width: 3, flow: 3.0, opacity: 0.35 },
  { y: 110, amp: 16, len: 210, color: "#1d4596", width: 10, flow: 5.0, opacity: 0.95 },
  { y: 138, amp: 11, len: 160, color: "#6fa8dc", width: 4, flow: 3.3, opacity: 0.5 },
  { y: 162, amp: 13, len: 200, color: "#2f63c4", width: 8, flow: 4.8, opacity: 0.8 },
];

const STARS = [
  { x: 150, y: 46, r: 5 }, { x: 330, y: 150, r: 4 }, { x: 520, y: 40, r: 6 },
  { x: 700, y: 128, r: 4 }, { x: 880, y: 52, r: 5 }, { x: 1010, y: 150, r: 3.5 },
];

function VanGoghLoader({ seconds }: { seconds: number }) {
  const swirls = useMemo(() => [spiral(420, 96, 3.2, 13), spiral(760, 92, 2.6, 11)], []);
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
          <stop offset="0" stopColor="#0d1c4d" />
          <stop offset="1" stopColor="#0a1330" />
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
            stroke={r.color}
            strokeOpacity={r.opacity}
            strokeWidth={r.width}
            strokeLinecap="round"
            className="vg-flow"
            style={{ ["--flow" as string]: `${r.flow}s`, animationDirection: i % 2 ? "reverse" : "normal" }}
          />
        ))}
        {/* the two great swirls */}
        {swirls.map((d, i) => (
          <g key={i} className="vg-spin" style={{ ["--spin" as string]: `${i ? 18 : 13}s`, animationDirection: i ? "reverse" : "normal" }}>
            <path d={d} fill="none" stroke="#f0e8d2" strokeOpacity="0.55" strokeWidth="4" strokeLinecap="round" />
            <path d={d} fill="none" stroke="#6fa8dc" strokeOpacity="0.8" strokeWidth="2" strokeLinecap="round" transform="translate(3 2)" />
          </g>
        ))}
        {/* stars, each with its halo */}
        {STARS.map((s, i) => (
          <g key={i} className="animate-twinkle" style={{ animationDelay: `${i * 0.45}s`, transformBox: "fill-box", transformOrigin: "center" }}>
            <circle cx={s.x} cy={s.y} r={s.r * 4} fill="url(#vg-glow)" />
            <circle cx={s.x} cy={s.y} r={s.r * 2.2} fill="none" stroke="#f4c430" strokeOpacity="0.5" strokeWidth="1.5" />
            <circle cx={s.x} cy={s.y} r={s.r} fill="#f8dc6b" />
          </g>
        ))}
        {/* the crescent moon */}
        <circle cx="1110" cy="62" r="70" fill="url(#vg-glow)" />
        <circle cx="1110" cy="62" r="30" fill="#f4c430" mask="url(#vg-crescent)" />
      </g>

      {/* the progress: one yellow brush stroke, painted across as the book is made */}
      <path d={wave(214, 7, 145, 0, 24, 1176)} fill="none" stroke="#f0e8d2" strokeOpacity="0.12" strokeWidth="10" strokeLinecap="round" />
      <path
        d={wave(214, 7, 145, 0, 24, 1176)}
        pathLength={1}
        fill="none"
        stroke="#f4c430"
        strokeWidth="10"
        strokeLinecap="round"
        className="vg-brush"
        style={{ ["--paint" as string]: `${seconds}s` }}
      />
    </svg>
  );
}
