import { ArrowRight, BookOpen } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { api, type Book, type BookSummary } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Quill } from "../components/Quill";

/** Shown once setup is done: one progress bar and Quill the mascot. The painted pages stay hidden until the book is opened.
 *  Most people skipped past it, so it moves on to the book by itself: as soon as the first page's picture is
 *  ready (loaded first, so the book opens on it), and after AUTO_OPEN_SECS at the latest. */

const AUTO_OPEN_SECS = 20;

/** A little burst of stars when a step completes. */
function Burst() {
  return (
    <span className="pointer-events-none absolute inset-0" aria-hidden>
      {Array.from({ length: 8 }, (_, i) => (
        <span
          key={i}
          className="burst-star absolute left-1/2 top-1/2 h-1.5 w-1.5 rounded-full bg-sun"
          style={{ ["--a" as string]: `${i * 45}deg` }}
        />
      ))}
    </span>
  );
}

// ------------------------------------------------------------------ survey

const QUESTIONS = [
  { key: "found_us", q: "How did you find Magicreader?", options: ["Google search", "Social media", "A friend", "YouTube", "An AI assistant"] },
  { key: "creating", q: "What are you hoping to create?", options: ["Stories for children", "My own writing", "Study notes", "Work documents", "Audiobooks for me"] },
  { key: "audience", q: "Who will be listening?", options: ["Just me", "My kids", "My students", "My team or clients", "Readers or fans"] },
] as const;

function Survey({ onDone }: { onDone: () => void }) {
  const [i, setI] = useState(0);
  const [other, setOther] = useState("");
  const [thanks, setThanks] = useState(false);
  const q = QUESTIONS[i];

  const answer = (value: string) => {
    api.post("/me/survey", { [q.key]: value }).catch(() => {});
    setOther("");
    setThanks(true);
    setTimeout(() => {
      setThanks(false);
      if (i + 1 < QUESTIONS.length) setI(i + 1);
      else onDone();
    }, 900);
  };

  return (
    <div className="card relative overflow-hidden p-5">
      <div className="flex items-center justify-between">
        <p className="eyebrow">While you wait · {i + 1} of {QUESTIONS.length}</p>
        <button className="text-xs text-muted hover:text-ink" onClick={onDone}>
          Skip
        </button>
      </div>
      <div className="mt-1 flex gap-1">
        {QUESTIONS.map((_, k) => (
          <span key={k} className={`h-1 flex-1 rounded-full transition-colors duration-500 ${k < i || (k === i && thanks) ? "bg-sun" : "bg-ink/15"}`} />
        ))}
      </div>
      {thanks ? (
        <p key={`t${i}`} className="step-cheer relative mt-6 py-6 text-center font-medium">
          <Burst />
          {i + 1 < QUESTIONS.length ? "Thank you! One more..." : "Thank you, that really helps."}
        </p>
      ) : (
        <div key={i} className="animate-fade-in">
          <p className="mt-4 font-semibold tracking-tight">{q.q}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {q.options.map((o) => (
              <button
                key={o}
                onClick={() => answer(o)}
                className="rounded-full border border-line/20 px-3 py-1.5 text-sm transition hover:-translate-y-0.5 hover:border-sun hover:bg-sun/15"
              >
                {o}
              </button>
            ))}
          </div>
          <form
            className="mt-3 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (other.trim()) answer(other.trim());
            }}
          >
            <input className="input !py-1.5 text-sm" placeholder="Something else..." value={other} maxLength={200} onChange={(e) => setOther(e.target.value)} />
            <button className="btn-outline !py-1.5 text-sm" disabled={!other.trim()}>
              Send
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ page

export default function Preparing() {
  const { id = "" } = useParams();
  const { user, refresh } = useAuth();
  const [book, setBook] = useState<Book | null>(null);
  const [firstBook, setFirstBook] = useState(false);
  const [surveyOpen, setSurveyOpen] = useState(true);
  const navigate = useNavigate();
  const [left, setLeft] = useState(AUTO_OPEN_SECS);

  const load = useCallback(() => api.get<Book>(`/books/${id}`).then(setBook).catch(() => {}), [id]);
  useEffect(() => {
    load();
    api.get<BookSummary[]>("/books").then((b) => setFirstBook(b.length === 1)).catch(() => {});
  }, [load]);

  const working = !book || book.status === "illustrating" || book.music_status === "pending";
  useEffect(() => {
    if (!working) return;
    const t = setTimeout(load, 2000);
    return () => clearTimeout(t);
  }, [book, working, load]);

  // on to the book by itself: once the first picture is ready, or when the countdown ends
  const first = book?.pages?.[0];
  const firstReady = !!first && first.image_status !== "pending";
  useEffect(() => {
    if (left <= 0) return void navigate(`/book/${id}`, { replace: true });
    const t = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [left, id, navigate]);
  useEffect(() => {
    if (!firstReady) return;
    let live = true;
    const go = () => live && navigate(`/book/${id}`, { replace: true });
    // load the picture before opening, so the book opens on it instead of a blank page
    const url = first?.image_status === "ready" ? first.image_url : null;
    if (url) {
      const img = new Image();
      img.onload = img.onerror = () => setTimeout(go, 800);
      img.src = url;
    } else setTimeout(go, 800);
    return () => {
      live = false;
    };
  }, [firstReady]); // only when the first picture arrives

  if (book?.status === "draft") return <Navigate to={`/book/${id}/setup`} replace />;

  const pages = book?.pages ?? [];
  const painted = pages.filter((p) => p.image_status !== "pending").length;
  const done = !!book && book.status !== "illustrating";
  const pct = pages.length ? Math.round((painted / pages.length) * 100) : 0;
  const status = !book
    ? "\u00a0"
    : done
      ? "Every page is painted."
      : painted === 0
        ? `Setting up ${book.theme ? `"${book.theme}"` : "your book"} and painting the first page`
        : `Painting page ${Math.min(painted + 1, pages.length)} of ${pages.length}`;

  return (
    <div className="mx-auto max-w-6xl px-4 pb-24 pt-10">
      <div className="rise flex flex-wrap items-end justify-between gap-6">
        <div className="min-w-0">
          <span className="eyebrow">Your new book</span>
          <h1 className="mt-3 truncate text-4xl font-semibold tracking-[-0.03em]">{book?.title ?? "\u00a0"}</h1>
          <p className="mt-2 text-muted">A little magic is going into every page. You can start reading now.</p>
        </div>
        <Link to={`/book/${id}`} className="btn-primary">
          <BookOpen size={15} /> Open the book <ArrowRight size={14} />
        </Link>
      </div>

      <div className="mt-10 grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section className="card p-6 shadow-lift">
          <div className="flex items-baseline justify-between gap-4">
            <p key={done ? "done" : "work"} className={`relative font-medium ${done ? "step-cheer" : ""}`}>
              {done && <Burst />}
              {status}
            </p>
            <span className="font-mono text-xs text-muted">{pct}%</span>
          </div>
          <span className="mt-3 block h-1.5 overflow-hidden rounded-full bg-ink/10">
            <span className="block h-full rounded-full bg-sun transition-all duration-1000 ease-out" style={{ width: `${Math.max(pct, book ? 3 : 0)}%` }} />
          </span>
          {book?.music_status === "pending" && <p className="mt-2 text-xs text-muted">Its music theme is being composed too.</p>}

          <Quill done={done} />

          {/* the way in, right where Quill is talking: larger and lit once the book is finished */}
          <div className="mt-6 flex flex-col items-center gap-2">
            <Link
              to={`/book/${id}`}
              className={`btn-primary transition-all duration-500 ${done ? "step-cheer !px-8 !py-4 text-lg shadow-[0_0_48px_rgb(var(--sun)/0.5)]" : "!px-6 !py-3"}`}
            >
              <BookOpen size={done ? 20 : 16} /> {done ? "Open your book" : "Start reading now"} <ArrowRight size={done ? 18 : 15} />
            </Link>
            <span className="text-xs text-muted">{done ? "Press Listen and the narrator begins." : "Pictures fill in behind the words as you read."}</span>
            <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted" aria-live="polite">
              {done || firstReady ? "Opening your book..." : `Opening your book in ${Math.max(left, 0)}s`}
            </span>
          </div>
        </section>

        <aside className="space-y-6">
          {firstBook && user && !user.survey_done && surveyOpen ? (
            <Survey
              onDone={() => {
                setSurveyOpen(false);
                refresh();
              }}
            />
          ) : (
            <div className="card p-5 text-sm text-muted">
              <p className="font-medium text-ink">While you wait</p>
              <p className="mt-2">Open the book and press Listen: the narration starts straight away, and pictures fill in behind the words.</p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
