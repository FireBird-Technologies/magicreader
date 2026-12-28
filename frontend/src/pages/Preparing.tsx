import { ArrowRight, BookOpen, Check, Loader2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { NarratorCard, useCast } from "../components/NarratorCard";
import { api, type Book, type BookSummary, type VoiceLibrary } from "../lib/api";
import { useAuth } from "../lib/auth";

/** Shown right after an upload: the book's progress, step by step, while the reader picks a narrator. */

type StepState = "waiting" | "working" | "done";
type Step = { key: string; title: string; detail?: ReactNode; state: StepState; cheer: string };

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

function StepRow({ step, n }: { step: Step; n: number }) {
  return (
    <li className="relative flex gap-4">
      <span className="relative mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center">
        {step.state === "done" ? (
          <span key="done" className="step-pop flex h-8 w-8 items-center justify-center rounded-full bg-sun text-night shadow-lift">
            <Check size={15} strokeWidth={3} />
            <Burst />
          </span>
        ) : step.state === "working" ? (
          <span className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-dashed border-sun/70">
            <Loader2 size={14} className="animate-spin text-sun" />
          </span>
        ) : (
          <span className="flex h-8 w-8 items-center justify-center rounded-full border border-line/25 font-mono text-xs text-muted">{n}</span>
        )}
      </span>
      <div className="min-w-0 flex-1 pb-6">
        <p className={`font-medium tracking-tight ${step.state === "waiting" ? "text-muted" : ""}`}>{step.title}</p>
        {step.state === "done" && <p className="step-cheer mt-0.5 text-xs font-medium text-cobalt dark:text-sun">{step.cheer}</p>}
        {step.detail && <div className="mt-1.5 text-sm text-muted">{step.detail}</div>}
      </div>
    </li>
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
  const cast = useCast();
  const [book, setBook] = useState<Book | null>(null);
  const [lib, setLib] = useState<VoiceLibrary | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [firstBook, setFirstBook] = useState(false);
  const [surveyOpen, setSurveyOpen] = useState(true);

  const load = useCallback(() => api.get<Book>(`/books/${id}`).then(setBook).catch(() => {}), [id]);
  useEffect(() => {
    load();
    api.get<VoiceLibrary>("/voices").then(setLib).catch(() => {});
    api.get<BookSummary[]>("/books").then((b) => setFirstBook(b.length === 1)).catch(() => {});
  }, [load]);

  const working = !book || book.status === "illustrating" || book.music_status === "pending";
  useEffect(() => {
    if (!working) return;
    const t = setTimeout(load, 1500);
    return () => clearTimeout(t);
  }, [book, working, load]);

  const choose = async (voice_id: string) => {
    setPicked(voice_id);
    if (!lib) return;
    setSaving(true);
    try {
      await api.put("/voices/selection", { voice_id, settings: lib.settings });
      refresh();
    } finally {
      setSaving(false);
    }
  };

  const pages = book?.pages ?? [];
  const firstArt = pages.find((p) => p.image_status === "ready");
  const painted = pages.filter((p) => p.image_status !== "pending").length;
  const anyArtDone = painted > 0;
  const narratorName = cast.find((c) => c.voice_id === picked)?.name;
  const musicStep = book && book.music_status && book.music_status !== "none" && book.music_status !== "failed";

  const steps: Step[] = [
    {
      key: "bound",
      title: "Bound into a book",
      state: book ? "done" : "working",
      cheer: "Your book has a spine!",
      detail: book && `${book.chapters.length} chapters · ${pages.length} pages`,
    },
    {
      key: "theme",
      title: "Finding its theme",
      state: book?.theme ? "done" : "working",
      cheer: "A theme worthy of a cover.",
      detail: book?.theme && <span className="italic">{book.theme}</span>,
    },
    {
      key: "narrator",
      title: "Choose your narrator",
      state: picked ? "done" : "working",
      cheer: narratorName ? `${narratorName} is warming up.` : "Great choice.",
    },
    {
      key: "art",
      title: "Painting the first page",
      state: anyArtDone ? "done" : book?.theme ? "working" : "waiting",
      cheer: "The first page is painted!",
      detail: firstArt?.image_url && <img src={firstArt.image_url} alt="" className="step-pop mt-1 h-20 w-28 rounded-tight object-cover shadow-lift" />,
    },
    ...(musicStep
      ? [{
          key: "music",
          title: "Composing the music theme",
          state: (book.music_status === "ready" ? "done" : "working") as StepState,
          cheer: "The music is ready.",
        }]
      : []),
    {
      key: "all",
      title: "Painting every page",
      state: book && book.status !== "illustrating" ? "done" : anyArtDone ? "working" : "waiting",
      cheer: "Every page is painted. Beautiful.",
      detail: book && book.status === "illustrating" && pages.length > 0 && (
        <span className="flex items-center gap-3">
          <span className="h-1.5 w-40 overflow-hidden rounded-full bg-ink/10">
            <span className="block h-full rounded-full bg-sun transition-all duration-700" style={{ width: `${(painted / pages.length) * 100}%` }} />
          </span>
          <span className="font-mono text-xs">{painted}/{pages.length}</span>
        </span>
      ),
    },
  ];
  const done = steps.filter((s) => s.state === "done").length;

  // remember steps already done on arrival so they do not all celebrate at once on reload
  const seen = useRef<Set<string> | null>(null);
  if (book && lib && !seen.current) seen.current = new Set(steps.filter((s) => s.state === "done").map((s) => s.key));

  const currentVoice = lib?.selected_voice_id;
  const usingOwnVoice = currentVoice && !cast.some((c) => c.voice_id === currentVoice);

  return (
    <div className="mx-auto max-w-6xl px-4 pb-24 pt-10">
      <div className="rise flex flex-wrap items-end justify-between gap-6">
        <div>
          <span className="eyebrow">Your new book</span>
          <h1 className="mt-3 text-4xl font-semibold tracking-[-0.03em]">{book?.title ?? "Opening your book..."}</h1>
          <p className="mt-2 text-muted">
            {done < steps.length ? "The magic is under way. You can start reading at any time." : "Everything is ready."}
          </p>
        </div>
        <Link to={`/book/${id}`} className={`btn-primary ${anyArtDone ? "" : "opacity-80"}`}>
          <BookOpen size={15} /> {anyArtDone ? "Open the book" : "Start reading now"} <ArrowRight size={14} />
        </Link>
      </div>

      <div className="mt-10 grid gap-8 lg:grid-cols-[360px_1fr]">
        <div className="space-y-6">
          <div className="card p-6 shadow-lift">
            <div className="mb-5 flex items-center justify-between">
              <p className="eyebrow">Progress</p>
              <span className="font-mono text-xs text-muted">
                {done}/{steps.length}
              </span>
            </div>
            <ol>
              {steps.map((s, i) => (
                <StepRow key={s.key} n={i + 1} step={seen.current?.has(s.key) && s.state === "done" ? { ...s, cheer: s.cheer } : s} />
              ))}
            </ol>
          </div>
          {firstBook && user && !user.survey_done && surveyOpen && (
            <Survey
              onDone={() => {
                setSurveyOpen(false);
                refresh();
              }}
            />
          )}
        </div>

        <section>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-2xl font-semibold tracking-[-0.02em]">Who should read it to you?</h2>
            {saving && <span className="font-mono text-xs text-muted">Saving...</span>}
          </div>
          <p className="mt-1 text-sm text-muted">Press play on a portrait to hear them. You can change this any time in Voice.</p>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {cast.map((v) => (
              <NarratorCard key={v.voice_id} voice={v} compact selected={picked === v.voice_id} onSelect={() => choose(v.voice_id)} />
            ))}
          </div>
          {usingOwnVoice && (
            <button
              onClick={() => choose(currentVoice)}
              className={`mt-4 w-full rounded-minimal border px-4 py-3 text-left text-sm transition ${
                picked === currentVoice ? "border-sun bg-sun/10" : "border-line/15 hover:border-sun/50"
              }`}
            >
              Keep my current narrator, <b>{user?.voice?.name}</b>
            </button>
          )}
        </section>
      </div>
    </div>
  );
}
