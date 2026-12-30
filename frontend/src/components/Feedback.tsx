import { Check, MessageSquareHeart, Star, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";

/** "Feedback" in the top bar: opens a small form. Works signed in or not. */
export function FeedbackButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="vg-btn" aria-label="Send feedback" title="Send feedback">
        <MessageSquareHeart size={15} className="vg-btn-icon" /> <span className="hidden md:inline">Feedback</span>
      </button>
      {open && <FeedbackDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function FeedbackDialog({ onClose }: { onClose: () => void }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  useEffect(() => {
    if (!sent) return;
    const t = setTimeout(onClose, 1800);
    return () => clearTimeout(t);
  }, [sent, onClose]);

  const send = async () => {
    if (!message.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      await api.post("/feedback", { message, email: user ? "" : email, page: pathname });
      setSent(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-night/60 p-4 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal aria-label="Send feedback" className="vg-card step-pop w-full max-w-md text-left">
        <div className="relative h-[136px]">
          <PaintedSky />
          <button type="button" className="vg-close" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
          <h2 className="vg-title">{sent ? "Thank you" : "Send feedback"}</h2>
        </div>
        <div className="relative px-6 pb-6 pt-3">
          {sent ? (
            <div className="flex flex-col items-center py-4 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-sun text-night shadow-[0_0_24px_rgb(244_196_48/0.7)]">
                <Check size={22} strokeWidth={3} />
              </span>
              <p className="mt-3 text-sm text-muted">We read every message.</p>
            </div>
          ) : (
            <>
              <p className="text-sm text-muted">An idea, a bug, a book that came out wrong: tell us.</p>
              <textarea
                ref={box}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                onKeyDown={(e) => (e.metaKey || e.ctrlKey) && e.key === "Enter" && send()}
                maxLength={5000}
                rows={5}
                placeholder="What's on your mind?"
                className="input vg-input mt-3 resize-none"
              />
              {!user && (
                <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" maxLength={320} placeholder="Your email, if you'd like a reply (optional)" className="input vg-input mt-2" autoComplete="email" />
              )}
              {error && <p role="alert" className="mt-2 text-sm text-ember">{error}</p>}
              <div className="mt-4 flex items-center justify-end gap-2">
                <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
                <button type="button" className="btn-primary" onClick={send} disabled={!message.trim() || busy}>
                  {busy ? "Sending" : "Send"}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/* ---------- a small Starry Night, painted in SVG for the dialog's header ---------- */

// seeded so the painting is the same every time it opens
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SKY_INKS = ["#1f4e9c", "#2c5cac", "#3a6cc0", "#6fa8dc", "#a9c9e8", "#14306e", "#e9dfa8"];

/** Short curved dabs that follow a wavy wind across the sky, like Van Gogh's impasto. */
const DABS = (() => {
  const r = seeded(11);
  return Array.from({ length: 150 }, () => {
    const x = r() * 420 - 10;
    const y = r() * 118;
    const len = 14 + r() * 26;
    const wind = Math.sin(x / 46 + y / 30) * 7;
    const ink = SKY_INKS[Math.floor(r() * SKY_INKS.length)];
    return {
      d: `M${x.toFixed(1)},${y.toFixed(1)} q${(len / 2).toFixed(1)},${(wind - 4).toFixed(1)} ${len.toFixed(1)},${(wind / 2).toFixed(1)}`,
      ink,
      w: 2.4 + r() * 2.6,
      o: ink === "#e9dfa8" ? 0.55 : 0.75 + r() * 0.25,
    };
  });
})();

/** The great swirl: rings of dashed strokes, each ring turned a little from the last. */
function Vortex({ cx, cy, rings, speed, reverse }: { cx: number; cy: number; rings: number; speed: number; reverse?: boolean }) {
  return (
    <g
      className="motion-safe:animate-swirl"
      style={{ transformOrigin: `${cx}px ${cy}px`, transformBox: "view-box", animationDuration: `${speed}s`, animationDirection: reverse ? "reverse" : "normal" }}
    >
      {Array.from({ length: rings }, (_, i) => {
        const rad = 5 + i * 5.5;
        return (
          <circle
            key={i}
            cx={cx}
            cy={cy}
            r={rad}
            fill="none"
            stroke={i % 3 === 0 ? "#e9dfa8" : i % 2 ? "#a9c9e8" : "#6fa8dc"}
            strokeOpacity={0.85 - i * 0.07}
            strokeWidth={3.2 - i * 0.2}
            strokeLinecap="round"
            strokeDasharray={`${8 + i * 3} ${4 + i}`}
            strokeDashoffset={i * 7}
          />
        );
      })}
    </g>
  );
}

function SkyStar({ x, y, s, delay }: { x: number; y: number; s: number; delay: number }) {
  return (
    <g className="motion-safe:animate-twinkle" style={{ transformOrigin: `${x}px ${y}px`, transformBox: "view-box", animationDelay: `${delay}s` }}>
      <circle cx={x} cy={y} r={s * 2.6} fill="#f4c430" opacity={0.14} />
      <circle cx={x} cy={y} r={s * 1.8} fill="none" stroke="#f4c430" strokeWidth={1.6} strokeDasharray="4 3" opacity={0.6} />
      <circle cx={x} cy={y} r={s * 1.1} fill="none" stroke="#f8e27a" strokeWidth={1.4} opacity={0.8} />
      <circle cx={x} cy={y} r={s * 0.55} fill="#fffbe6" />
    </g>
  );
}

function PaintedSky() {
  return (
    <svg viewBox="0 0 400 136" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full" aria-hidden>
      <defs>
        <linearGradient id="vg-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0a1845" />
          <stop offset="0.55" stopColor="#163a85" />
          <stop offset="1" stopColor="#2a5aa8" />
        </linearGradient>
        <radialGradient id="vg-moon-glow">
          <stop offset="0" stopColor="#fff3b0" stopOpacity="0.95" />
          <stop offset="0.35" stopColor="#f4c430" stopOpacity="0.55" />
          <stop offset="1" stopColor="#f4c430" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="400" height="136" fill="url(#vg-sky)" />

      <g fill="none" strokeLinecap="round" filter="url(#brush)">
        {DABS.map((d, i) => (
          <path key={i} d={d.d} stroke={d.ink} strokeWidth={d.w} strokeOpacity={d.o} />
        ))}
        <Vortex cx={168} cy={50} rings={7} speed={70} />
        <Vortex cx={252} cy={70} rings={4} speed={50} reverse />
      </g>

      <SkyStar x={70} y={26} s={6} delay={0} />
      <SkyStar x={118} y={70} s={4} delay={1.2} />
      <SkyStar x={226} y={24} s={5} delay={2.1} />
      <SkyStar x={296} y={44} s={4.5} delay={0.6} />
      <SkyStar x={208} y={96} s={3.5} delay={1.7} />

      {/* crescent moon with its halo */}
      <g>
        <circle cx={340} cy={34} r={30} fill="url(#vg-moon-glow)" />
        <circle cx={340} cy={34} r={22} fill="none" stroke="#f4c430" strokeWidth={2.4} strokeDasharray="6 4" opacity={0.55} />
        <circle cx={340} cy={34} r={12} fill="#ffe680" />
        <circle cx={346} cy={30} r={11} fill="#0d1f55" />
      </g>

      {/* hills and the village below */}
      <g filter="url(#brush-strong)">
        <path d="M0,112 C60,100 120,108 180,100 C250,92 320,106 400,98 L400,136 L0,136Z" fill="#0b1a45" />
        <path d="M228,104 l7,-7 7,7 v8 h-14z M246,106 l6,-6 6,6 v6 h-12z M262,103 l8,-8 8,8 v9 h-16z" fill="#050c24" />
      </g>
      <g fill="#f4c430">
        {[[232, 106], [250, 108], [267, 106]].map(([x, y]) => (
          <rect key={x} x={x} y={y} width="3" height="3" rx="0.5" />
        ))}
      </g>

      {/* the cypress, a dark flame on the left */}
      <g filter="url(#brush-strong)">
        <path d="M44,4 C36,30 30,54 32,76 C26,98 22,118 20,136 L70,136 C66,118 62,98 58,76 C62,54 54,30 44,4Z" fill="#06140f" />
      </g>
      <g fill="none" strokeLinecap="round" filter="url(#brush)">
        {Array.from({ length: 8 }, (_, i) => {
          const y = 26 + i * 14;
          const s = i % 2 ? 1 : -1;
          return <path key={i} d={`M${36 - i * 0.6},${y + 10} C${44 + s * 10},${y + 2} ${44 - s * 6},${y - 6} ${48 + i * 0.5},${y - 12}`} stroke={i % 3 ? "#13291d" : "#24402b"} strokeWidth={3} />;
        })}
      </g>

      {/* a painted edge where the sky meets the canvas */}
      <path d="M0,128 C50,120 110,134 190,126 C260,119 330,134 400,124 L400,137 L0,137Z" style={{ fill: "rgb(var(--panel))" }} filter="url(#brush)" />
    </svg>
  );
}

type Due = { book_id: number | null; title?: string; cover_url?: string | null; due_in?: number };
const LABELS = ["", "Not for me", "It's okay", "Good", "Really good", "Magical"];

/**
 * Four minutes after a book is made, a small card asks how it came out: 1 to 5 stars and
 * an optional note. Asked once per book; closing it counts as an answer. Signed-in only.
 */
export function RatingPrompt() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const [due, setDue] = useState<Due | null>(null);
  const [show, setShow] = useState(false);
  const [stars, setStars] = useState(0);
  const [hover, setHover] = useState(0);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [thanks, setThanks] = useState(false);

  // look again on every page change, so a book that just finished is noticed
  useEffect(() => {
    if (!user || show) return;
    let alive = true;
    api.get<Due>("/feedback/due").then((d) => alive && setDue(d)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [user, pathname, show]);

  useEffect(() => {
    if (!due?.book_id || show) return;
    const t = setTimeout(() => setShow(true), (due.due_in ?? 0) * 1000);
    return () => clearTimeout(t);
  }, [due, show]);

  if (!user || !show || !due?.book_id) return null;

  const answer = async (rating: number | null) => {
    setBusy(true);
    await api.post("/feedback/rating", { book_id: due.book_id, rating, message: rating ? note : "" }).catch(() => {});
    setBusy(false);
    if (!rating) return finish();
    setThanks(true);
    setTimeout(finish, 1600);
  };
  const finish = () => {
    setShow(false);
    setDue(null);
    setThanks(false);
    setStars(0);
    setNote("");
  };
  const lit = hover || stars;

  return createPortal(
    <div role="dialog" aria-label="Rate your book" className="card !bg-panel rise fixed inset-x-3 bottom-3 z-[90] p-4 shadow-float sm:inset-x-auto sm:bottom-6 sm:right-6 sm:w-[360px]">
      {thanks ? (
        <div className="flex items-center gap-3 py-2">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sun text-night">
            <Check size={18} strokeWidth={3} />
          </span>
          <p className="text-sm font-medium">Thank you! It helps us paint better books.</p>
        </div>
      ) : (
        <>
          <div className="flex items-start gap-3">
            {due.cover_url && <img src={due.cover_url} alt="" className="h-14 w-11 shrink-0 rounded-[3px] object-cover ring-1 ring-black/10" />}
            <div className="min-w-0 flex-1">
              <p className="eyebrow">Your new book</p>
              <p className="mt-0.5 font-semibold leading-snug tracking-tight">How did "{due.title}" turn out?</p>
            </div>
            <button type="button" className="btn-ghost -mr-1.5 -mt-1 !p-1.5" onClick={() => answer(null)} disabled={busy} aria-label="Not now">
              <X size={15} />
            </button>
          </div>
          <div className="mt-3 flex items-center gap-1" onMouseLeave={() => setHover(0)} role="radiogroup" aria-label="Rating">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={stars === n}
                aria-label={`${n} star${n > 1 ? "s" : ""}: ${LABELS[n]}`}
                onMouseEnter={() => setHover(n)}
                onClick={() => setStars(n)}
                className="rounded-full p-1 transition hover:scale-110"
              >
                <Star size={26} className={n <= lit ? "fill-sun text-sun" : "text-line/40"} strokeWidth={1.5} />
              </button>
            ))}
            <span className="ml-2 text-sm text-muted">{LABELS[lit]}</span>
          </div>
          {stars > 0 && (
            <>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={5000}
                rows={2}
                placeholder="Anything to add? (optional)"
                className="input mt-3 resize-none"
                autoFocus
              />
              <div className="mt-3 flex justify-end">
                <button type="button" className="btn-primary" onClick={() => answer(stars)} disabled={busy}>
                  {busy ? "Sending" : "Send rating"}
                </button>
              </div>
            </>
          )}
        </>
      )}
    </div>,
    document.body,
  );
}
