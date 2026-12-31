import { ArrowLeft, ArrowRight, Check, Info, Paintbrush } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode, useRef } from "react";
import { Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { NarratorCard, useCast } from "../components/NarratorCard";
import { PagePicker, type OutlinePage } from "../components/PagePicker";
import { PageTimeline } from "../components/PageTimeline";
import { UpgradeButton } from "../components/Shell";
import { api, type Book, type LookOptions, type UploadNotes, type VoiceLibrary } from "../lib/api";
import { startSetup } from "../lib/pendingSetup";
import { useAuth } from "../lib/auth";

/**
 * After an upload, the book is made one choice at a time:
 * which pages to keep, how it should look, and who reads it. Nothing is painted until the end.
 */

const STEPS = ["Pages", "Look", "Narrator"] as const;
const SHORT_PAGE = 40; // words: contents pages, copyright notices and the like

/** How hard the kept pages are condensed before painting; folds must match SUMMARIES on the server. */
const SUMMARIES = [
  { id: "none", name: "Full text", hint: "Every word, as written", fold: 1 },
  { id: "light", name: "Light", hint: "Every page stays a scene, told more briefly", fold: 1 },
  { id: "medium", name: "Medium", hint: "The key scenes, about half the pages", fold: 2 },
  { id: "strong", name: "Strong", hint: "Just the story, about a quarter of the pages", fold: 4 },
] as const;
type Summary = (typeof SUMMARIES)[number]["id"];

/** What the book can be translated into before it is read aloud; must match LANGUAGES on the server. */
const LANGUAGES = [
  "Arabic", "Chinese", "Dutch", "English", "French", "German", "Greek", "Hindi", "Indonesian", "Italian",
  "Japanese", "Korean", "Polish", "Portuguese", "Russian", "Spanish", "Swedish", "Turkish", "Ukrainian", "Urdu",
] as const;

/** A draft as setup sees it: a few numbers and the opening words of each page, for documents of any size. */
// ocr: the pictures in a PDF still being read on the server, first pages first (pages are added as they are read)
type Reading = { status: "running" | "done" | "failed"; done: number; total: number; notes?: UploadNotes };
type Outline = { id: number; title: string; status: Book["status"]; chapters: string[]; pages: OutlinePage[]; ocr?: Reading | null };

const swatch = (palette: string[]) => `linear-gradient(120deg, ${(palette.length ? palette : ["#0a1a48", "#2552a6", "#f4c430"]).join(", ")})`;

export default function Setup() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const uploadNotes = (useLocation().state as { notes?: UploadNotes } | null)?.notes;
  const { user, refresh } = useAuth();
  const cast = useCast();
  const [book, setBook] = useState<Outline | null>(null);
  const [jump, setJump] = useState<{ index: number; nonce: number } | null>(null);
  const [error, setError] = useState("");
  const [step, setStep] = useState(0);
  const [skipped, setSkipped] = useState<Set<number>>(new Set());
  // the free plan's page limit: shown when a change would keep more pages than it allows
  const [limitPop, setLimitPop] = useState(false);
  const [looks, setLooks] = useState<LookOptions | null>(null);
  const [look, setLook] = useState("starry"); // a preset id: the first, Starry night oil, unless another is picked
  const [voices, setVoices] = useState<VoiceLibrary | null>(null);
  const [voice, setVoice] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const reading = book?.ocr?.status === "running" ? book.ocr : null;
  const notes = book?.ocr?.notes ? { ...uploadNotes, ...book.ocr.notes } as UploadNotes : uploadNotes;
  const [summary, setSummary] = useState<Summary>("none");
  const [language, setLanguage] = useState(""); // "": the book's own language

  useEffect(() => {
    api.get<Outline>(`/books/${id}/outline`).then(setBook).catch((e) => setError((e as Error).message));
    // the presets; asking for them also starts the server reading the book for its story and characters
    api.get<LookOptions>(`/books/${id}/looks`).then(setLooks).catch(() => {});
    api.get<VoiceLibrary>("/voices").then(setVoices).catch(() => {});
  }, [id]);

  // while the server reads the pictures, fetch the outline again now and then: new pages appear as they are read
  useEffect(() => {
    if (!reading) return;
    const t = setTimeout(() => api.get<Outline>(`/books/${id}/outline`).then(setBook).catch(() => {}), 2500);
    return () => clearTimeout(t);
  }, [reading, book, id]);
  // pages chosen to skip that no longer exist (the pages were rebuilt with more text) are forgotten
  useEffect(() => {
    const n = book?.pages.length ?? 0;
    setSkipped((s) => (Array.from(s).some((i) => i >= n) ? new Set(Array.from(s).filter((i) => i < n)) : s));
  }, [book?.pages.length]);

  useEffect(() => {
    if (!voice && user?.voice?.voice_id) setVoice(user.voice.voice_id);
  }, [user, voice]);

  const pages = useMemo(() => (book?.pages ?? []).map(([words, chapter_index, text], index) => ({ index, chapter_index, words, text })), [book]);
  const member = !!user?.is_pro;
  // A free book has a few pages, any the reader likes: it starts with the first of them kept. Only when
  // more are kept than allowed (the first load, or new pages from a PDF still being read) is it trimmed,
  // keeping the earliest of the pages the reader has kept, so their own choice survives a refresh.
  const freeCap = member ? Infinity : user?.limits.free_pages ?? 5;
  useEffect(() => {
    if (member) return;
    setSkipped((s) => {
      const keptNow = pages.filter((p) => !s.has(p.index));
      if (keptNow.length <= freeCap) return s;
      const keep = new Set(keptNow.slice(0, freeCap).map((p) => p.index));
      return new Set(pages.filter((p) => !keep.has(p.index)).map((p) => p.index));
    });
  }, [pages, freeCap, member]);
  const words = useMemo(() => pages.map((p) => p.words), [pages]);
  // The page picker and the timeline may hold on to an older copy of the handlers below, so these read
  // the current selection from here rather than from the render they were made in.
  const latest = useRef({ skipped, pages, member, freeCap });
  latest.current = { skipped, pages, member, freeCap };
  const kept = pages.length - skipped.size;
  const maxPages = notes?.max_pages ?? 300;
  // pages left once summarized: runs of kept pages folded together, never across chapters
  const fold = SUMMARIES.find((s) => s.id === summary)!.fold;
  const final = useMemo(() => {
    let n = 0, run = 0, chapter = -1;
    for (const p of pages) {
      if (skipped.has(p.index)) continue;
      if (p.chapter_index !== chapter || run === fold) {
        n++;
        run = 0;
        chapter = p.chapter_index;
      }
      run++;
    }
    return n;
  }, [pages, skipped, fold]);

  // While the reader looks at the looks, the server paints their first page in the one picked
  // (each look once), so the book's first picture is ready, or nearly, by the time setup is done.
  // A short pause first, so clicking through the looks does not start a painting for each.
  const firstKept = pages.find((p) => !skipped.has(p.index))?.index;
  useEffect(() => {
    if (step !== 1 || firstKept === undefined || !looks?.presets.some((l) => l.id === look)) return;
    const t = setTimeout(() => api.post(`/books/${id}/preview`, { look, page: firstKept }).catch(() => {}), 700);
    return () => clearTimeout(t);
  }, [step, look, firstKept, looks, id]);

  if (book && book.status !== "draft") return <Navigate to={`/book/${id}`} replace />;
  if (error) return <p className="p-10 text-center text-sm text-ember">{error}</p>;

  // Every change to the pages kept goes through here: on the free plan, one that would keep more
  // than it allows is not made, and the limit is explained instead.
  const choose = (next: Set<number>) => {
    const { pages, member, freeCap } = latest.current;
    if (!member && pages.length - next.size > freeCap) return setLimitPop(true);
    setSkipped(next);
  };

  const toggle = (indices: number[], skip: boolean) => {
    const n = new Set(latest.current.skipped);
    indices.forEach((i) => (skip ? n.add(i) : n.delete(i)));
    choose(n);
  };

  // Pages outside from..to are skipped; pages the range newly covers (it was widened) are kept again,
  // while pages skipped by hand inside the old range stay skipped.
  const trim = (from: number, to: number) => {
    const { skipped: was, pages } = latest.current;
    const keptNow = pages.filter((p) => !was.has(p.index)).map((p) => p.index);
    const [oldFrom, oldTo] = keptNow.length ? [keptNow[0], keptNow[keptNow.length - 1]] : [from, to];
    const n = new Set([...was].filter((i) => i >= from && i <= to && i >= oldFrom && i <= oldTo));
    pages.forEach((p) => (p.index < from || p.index > to) && n.add(p.index));
    choose(n);
  };

  // the loader opens at once; the request runs behind it (pages/Preparing.tsx waits for it)
  const create = () => {
    setCreating(true);
    setError("");
    const request = api
      .post(`/books/${id}/setup`, {
        keep: pages.filter((p) => !skipped.has(p.index)).map((p) => p.index),
        look,
        voice_id: voice,
        summary,
        language: language || null,
      })
      .then(() => refresh());
    startSetup(id, request);
    navigate(`/book/${id}/preparing`);
  };

  const canNext = step === 0 ? kept > 0 && final <= maxPages : true;

  return (
    <div className="mx-auto max-w-6xl px-4 pb-32 pt-10">
      {/* where we are */}
      <div className="rise flex flex-wrap items-end justify-between gap-6">
        <div className="min-w-0">
          <span className="eyebrow">New book</span>
          <h1 className="mt-3 truncate text-4xl font-semibold tracking-[-0.03em]">{book?.title ?? "\u00a0"}</h1>
        </div>
        <ol className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.14em] sm:gap-2">
          <li className="flex items-center gap-2 text-muted">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-sun text-night">
              <Check size={12} strokeWidth={3} />
            </span>
            <span className="hidden sm:inline">Upload</span>
          </li>
          {STEPS.map((s, i) => (
            <li key={s} className="flex items-center gap-1.5 sm:gap-2">
              <span className="h-px w-3 bg-line/25 sm:w-6" />
              <button
                onClick={() => i < step && setStep(i)}
                className={`flex items-center gap-2 ${i === step ? "text-ink" : i < step ? "text-muted hover:text-ink" : "text-muted/60"}`}
              >
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-full ${
                    i < step ? "bg-sun text-night" : i === step ? "ring-2 ring-sun text-sun" : "ring-1 ring-line/25"
                  }`}
                >
                  {i < step ? <Check size={12} strokeWidth={3} /> : i + 1}
                </span>
                {/* on a phone only the current step is named */}
                <span className={i === step ? "" : "hidden sm:inline"}>{s}</span>
              </button>
            </li>
          ))}
        </ol>
      </div>

      <div key={step} className="animate-fade-in mt-10">
        {step === 0 && (
          <Step
            title="Which pages should be in the book?"
            sub="Skip anything you don't want illustrated or read aloud, like a contents page, notes or an index. Click a page to skip it."
          >
            {reading && (
              <div className="notice mb-6 !flex-col !items-stretch !gap-0">
                <p className="flex items-start gap-2">
                  <Info size={15} className="mt-0.5 shrink-0" />
                  <span>
                    Reading the pictures in your PDF: {reading.done} of {reading.total}. The first pages are read first, and new pages
                    appear here as they are read.
                  </span>
                </p>
                <span className="mt-3 block h-1.5 overflow-hidden rounded-full bg-ink/10">
                  <span className="block h-full rounded-full bg-sun transition-all duration-700" style={{ width: `${Math.round((reading.done / Math.max(reading.total, 1)) * 100)}%` }} />
                </span>
              </div>
            )}
            {!reading && notes?.pdf_pages_without_text ? (
              <p className="notice mb-6 flex items-start gap-2">
                <Info size={15} className="mt-0.5 shrink-0" />
                <span>
                  {notes.pdf_pages_without_text} of the {notes.pdf_pages} PDF pages are pictures with no readable text in them, so they
                  could not be turned into pages.
                </span>
              </p>
            ) : null}
            {notes?.pdf_pages_read_from_pictures ? (
              <p className="notice mb-6 flex items-start gap-2">
                <Info size={15} className="mt-0.5 shrink-0" />
                <span>
                  Text on {notes.pdf_pages_read_from_pictures} of the {notes.pdf_pages} PDF pages was read from pictures or scans. Skim
                  those pages for any misread words.
                </span>
              </p>
            ) : null}

            <div className="glass sticky top-20 z-20 mb-6 flex flex-wrap items-center gap-3 rounded-minimal p-3 shadow-depth">
              <span className="font-medium">
                Keeping {kept} of {pages.length} pages
                {summary !== "none" && kept > 0 && <span className="text-muted"> · {final} once summarized</span>}
              </span>
              {final > maxPages &&
                (member ? (
                  <span className="text-sm text-ember">
                    A book can have up to {maxPages}. Skip {final - maxPages} more, or summarize more strongly.
                  </span>
                ) : (
                  <span className="flex flex-wrap items-center gap-3 text-sm text-ember">
                    Free books have up to {maxPages} pages. Skip {final - maxPages} more, or
                    <UpgradeButton className="!py-1 text-xs" />
                  </span>
                ))}
              <span className="flex-1" />
              <button className="btn-ghost text-sm" onClick={() => choose(new Set())}>
                Keep all
              </button>
              <button className="btn-ghost text-sm" onClick={() => toggle(pages.filter((_, i) => words[i] < SHORT_PAGE).map((p) => p.index), true)}>
                Skip short pages
              </button>
              {book && (
                <div className="basis-full pt-3">
                  <PageTimeline
                    words={words}
                    chapterOf={pages.map((p) => p.chapter_index)}
                    chapters={book.chapters}
                    skipped={skipped}
                    onRange={trim}
                    onJump={(i) => setJump({ index: i, nonce: Date.now() })}
                  />
                </div>
              )}
              {/* summarize: retell the kept pages in fewer words before they are painted */}
              <div className="basis-full border-t border-line/10 pt-3">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <span className="eyebrow">Summarize</span>
                  <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Summarize">
                    {SUMMARIES.map((o) => (
                      <button
                        key={o.id}
                        role="radio"
                        aria-checked={summary === o.id}
                        title={o.hint}
                        onClick={() => setSummary(o.id)}
                        disabled={!member && o.id !== "none"}
                        className={`rounded-full border px-3 py-1 text-sm transition disabled:cursor-not-allowed disabled:opacity-40 ${summary === o.id ? "border-sun bg-sun/15 text-ink" : "border-line/20 text-muted hover:border-sun/50 hover:text-ink"}`}
                      >
                        {o.name}
                      </button>
                    ))}
                  </div>
                  <span className="text-xs text-muted">
                    {member ? SUMMARIES.find((o) => o.id === summary)!.hint : "Summarizing is part of Magicreader Unlimited."}
                  </span>
                </div>
              </div>
            </div>

            {book ? (
              <PagePicker bookId={book.id} pages={book.pages} chapters={book.chapters} skipped={skipped} onChange={toggle} jump={jump} />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <div key={i} className="placeholder h-32" />)}</div>
            )}
          </Step>
        )}

        {step === 1 && (
          <Step title="How should it look?" sub="Pick a look for the pictures. Every page of the book is painted in it.">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {(looks?.presets ?? []).map((l) => (
                <button
                  key={l.id}
                  onClick={() => setLook(l.id)}
                  className={`overflow-hidden rounded-minimal border text-left transition ${look === l.id ? "border-sun ring-2 ring-sun/50" : "border-line/15 hover:-translate-y-0.5 hover:border-sun/50"}`}
                >
                  <span className="relative block aspect-[4/3] overflow-hidden" style={{ background: swatch(l.palette) }}>
                    {l.image && (
                      <img
                        src={l.image}
                        alt=""
                        loading="lazy"
                        className="h-full w-full object-cover transition duration-500 hover:scale-105"
                        onError={(e) => (e.currentTarget.style.display = "none")}
                      />
                    )}
                  </span>
                  <span className="block p-3">
                    <span className="block text-sm font-medium">{l.name}</span>
                    <span className="block text-[11px] leading-snug text-muted">{l.hint}</span>
                  </span>
                </button>
              ))}
              {!looks && Array.from({ length: 9 }, (_, i) => <div key={i} className="placeholder aspect-[4/3]" />)}
            </div>
          </Step>
        )}

        {step === 2 && (
          <Step title="Who should read it to you?" sub="Press play on a portrait to hear them. You can change the narrator at any time while reading.">
            <div className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-2">
              <label htmlFor="language" className="eyebrow">Language</label>
              <select
                id="language"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="cursor-pointer rounded-full border border-sun bg-sun px-4 py-1.5 text-sm font-medium text-night shadow-lift transition hover:brightness-105 focus:outline-none focus:ring-2 focus:ring-sun/60 focus:ring-offset-2 focus:ring-offset-canvas"
              >
                <option value="" className="bg-panel text-ink">Same as the book</option>
                {LANGUAGES.map((l) => (
                  <option key={l} value={l} className="bg-panel text-ink">{l}</option>
                ))}
              </select>
              <span className="text-xs text-muted">
                {language ? `The pages are translated into ${language}, and the narrator reads them in ${language}.` : "Read in the language it was written in."}
              </span>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {cast.length
                ? cast.map((v) => <NarratorCard key={v.voice_id} voice={v} selected={voice === v.voice_id} onSelect={() => setVoice(v.voice_id)} />)
                : Array.from({ length: 6 }, (_, i) => <div key={i} className="placeholder aspect-[4/5]" />)}
            </div>
            {voices && voices.mine.length > 0 && (
              <div className="mt-6">
                <p className="eyebrow mb-3">Your own voices</p>
                <div className="flex flex-wrap gap-2">
                  {voices.mine.map((m) => (
                    <button
                      key={m.voice_id}
                      onClick={() => setVoice(m.voice_id)}
                      className={`rounded-full border px-4 py-2 text-sm transition ${voice === m.voice_id ? "border-sun bg-sun/15" : "border-line/20 hover:border-sun/50"}`}
                    >
                      {m.name} <span className="text-muted">· {m.kind}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </Step>
        )}
      </div>

      {/* moving between the steps */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line/10 bg-canvas/85 backdrop-blur-[12px]">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <button className="btn-ghost" onClick={() => (step ? setStep(step - 1) : navigate("/library"))}>
            <ArrowLeft size={15} /> {step ? "Back" : "My books"}
          </button>
          <span className="flex-1 text-center text-sm text-ember">{error}</span>
          {step < STEPS.length - 1 ? (
            <button className="btn-primary" disabled={!canNext} onClick={() => setStep(step + 1)}>
              Next: {STEPS[step + 1]} <ArrowRight size={15} />
            </button>
          ) : (
            <button className="btn-primary" disabled={creating || !kept || !!reading} onClick={create}>
              <Paintbrush size={15} />{" "}
              {reading ? `Reading pictures ${reading.done} of ${reading.total}...` : creating ? "Starting..." : "Create my book"}
            </button>
          )}
        </div>
      </div>
      {limitPop && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-night/60 p-4 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && setLimitPop(false)}>
          <div role="alertdialog" aria-modal aria-labelledby="limit-title" className="card !bg-panel step-pop w-full max-w-sm p-6 text-center shadow-float">
            <p id="limit-title" className="text-lg font-semibold">Only {freeCap} pages in the free version</p>
            <p className="mt-2 text-sm text-muted">
              Keep any {freeCap} pages you like: skip one to choose another. Magicreader Unlimited makes books of up to {user?.limits.max_pages ?? 300} pages.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              <UpgradeButton />
              <button className="btn-ghost" onClick={() => setLimitPop(false)} autoFocus>
                OK
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Step({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  return (
    <>
      <h2 className="text-2xl font-semibold tracking-[-0.02em]">{title}</h2>
      <p className="mb-6 mt-1 max-w-2xl text-sm text-muted">{sub}</p>
      {children}
    </>
  );
}
