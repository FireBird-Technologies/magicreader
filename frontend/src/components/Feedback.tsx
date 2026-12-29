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
      <button type="button" onClick={() => setOpen(true)} className="btn-ghost !px-2.5 !py-1.5 text-sm" aria-label="Send feedback" title="Send feedback">
        <MessageSquareHeart size={15} /> <span className="hidden md:inline">Feedback</span>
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
      <div role="dialog" aria-modal aria-label="Send feedback" className="card !bg-panel step-pop w-full max-w-md p-6 text-left shadow-float">
        {sent ? (
          <div className="flex flex-col items-center py-6 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-sun text-night">
              <Check size={22} strokeWidth={3} />
            </span>
            <p className="mt-4 text-lg font-semibold tracking-tight">Thank you</p>
            <p className="mt-1 text-sm text-muted">We read every message.</p>
          </div>
        ) : (
          <>
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-semibold tracking-tight">Send feedback</h2>
                <p className="mt-0.5 text-sm text-muted">An idea, a bug, a book that came out wrong: tell us.</p>
              </div>
              <button type="button" className="btn-ghost -mr-2 !p-1.5" onClick={onClose} aria-label="Close">
                <X size={16} />
              </button>
            </div>
            <textarea
              ref={box}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              onKeyDown={(e) => (e.metaKey || e.ctrlKey) && e.key === "Enter" && send()}
              maxLength={5000}
              rows={5}
              placeholder="What's on your mind?"
              className="input mt-4 resize-none"
            />
            {!user && (
              <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" maxLength={320} placeholder="Your email, if you'd like a reply (optional)" className="input mt-2" autoComplete="email" />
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
    </div>,
    document.body,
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
