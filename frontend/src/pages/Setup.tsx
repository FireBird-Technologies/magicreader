import { ArrowLeft, ArrowRight, Check, Info, Sparkles, Wand2 } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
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

/** A draft as setup sees it: a few numbers and the opening words of each page, for documents of any size. */
type Outline = { id: number; title: string; status: Book["status"]; chapters: string[]; pages: OutlinePage[] };

const swatch = (palette: string[]) => `linear-gradient(120deg, ${(palette.length ? palette : ["#0a1a48", "#2552a6", "#f4c430"]).join(", ")})`;

export default function Setup() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const notes = (useLocation().state as { notes?: UploadNotes } | null)?.notes;
  const { user, refresh } = useAuth();
  const cast = useCast();
  const [book, setBook] = useState<Outline | null>(null);
  const [jump, setJump] = useState<{ index: number; nonce: number } | null>(null);
  const [error, setError] = useState("");
  const [step, setStep] = useState(0);
  const [skipped, setSkipped] = useState<Set<number>>(new Set());
  const [looks, setLooks] = useState<LookOptions | null>(null);
  const [look, setLook] = useState("suggested");
  const [custom, setCustom] = useState("");
  const [voices, setVoices] = useState<VoiceLibrary | null>(null);
  const [voice, setVoice] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [summary, setSummary] = useState<Summary>("none");

  useEffect(() => {
    api.get<Outline>(`/books/${id}/outline`).then(setBook).catch((e) => setError((e as Error).message));
    // the look is suggested from the text while the reader is still choosing pages
    api.get<LookOptions>(`/books/${id}/looks`).then(setLooks).catch(() => {});
    api.get<VoiceLibrary>("/voices").then(setVoices).catch(() => {});
  }, [id]);

  useEffect(() => {
    if (!voice && user?.voice?.voice_id) setVoice(user.voice.voice_id);
  }, [user, voice]);

  const pages = useMemo(() => (book?.pages ?? []).map(([words, chapter_index, text], index) => ({ index, chapter_index, words, text })), [book]);
  const member = !!user?.is_pro;
  // a free book has a few pages: start with the first of them kept, the rest skipped
  const freeCap = member ? Infinity : user?.limits.free_pages ?? 5;
  useEffect(() => {
    if (freeCap < pages.length) setSkipped(new Set(pages.filter((p) => p.index >= freeCap).map((p) => p.index)));
  }, [pages, freeCap]);
  const words = useMemo(() => pages.map((p) => p.words), [pages]);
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

  if (book && book.status !== "draft") return <Navigate to={`/book/${id}`} replace />;
  if (error) return <p className="p-10 text-center text-sm text-ember">{error}</p>;

  const toggle = (indices: number[], skip: boolean) =>
    setSkipped((s) => {
      const n = new Set(s);
      indices.forEach((i) => (skip ? n.add(i) : n.delete(i)));
      return n;
    });

  // Pages outside from..to are skipped; pages brought back inside the range are kept again.
  const trim = (from: number, to: number) =>
    setSkipped((s) => {
      const n = new Set([...s].filter((i) => i >= from && i <= to));
      pages.forEach((p) => (p.index < from || p.index > to) && n.add(p.index));
      return n;
    });

  // the loader opens at once; the request runs behind it (pages/Preparing.tsx waits for it)
  const create = () => {
    setCreating(true);
    setError("");
    const request = api
      .post(`/books/${id}/setup`, {
        keep: pages.filter((p) => !skipped.has(p.index)).map((p) => p.index),
        look: look === "custom" && !custom.trim() ? "suggested" : look,
        custom_style: look === "custom" ? custom : null,
        voice_id: voice,
        summary,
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
            {notes?.pdf_pages_without_text ? (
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
              <button className="btn-ghost text-sm" onClick={() => setSkipped(new Set())}>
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
          <Step title="How should it look?" sub="We suggested a look from your document's theme. Pick it, choose another, or describe your own.">
            <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,2fr)]">
              {/* suggested from the text */}
              <button
                onClick={() => setLook("suggested")}
                className={`relative overflow-hidden rounded-minimal border p-6 text-left transition ${look === "suggested" ? "border-sun ring-2 ring-sun/50" : "border-line/15 hover:border-sun/50"}`}
              >
                <span className="absolute inset-x-0 top-0 h-28 opacity-80" style={{ background: swatch(looks?.suggested.palette ?? []) }} />
                <span className="relative mt-16 inline-flex items-center gap-1.5 rounded-full bg-sun px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-night">
                  <Sparkles size={11} /> Suggested for this book
                </span>
                {looks ? (
                  <>
                    <span className="relative mt-4 block text-xl font-semibold tracking-tight">{looks.suggested.theme}</span>
                    <span className="relative mt-2 block text-sm leading-relaxed text-muted">{looks.suggested.art_style}</span>
                  </>
                ) : (
                  <span className="relative mt-5 block space-y-3">
                    <span className="block text-sm text-muted">Reading your document for its theme</span>
                    <span className="ink-line" />
                  </span>
                )}
              </button>

              <div className="grid gap-3 sm:grid-cols-3">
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
            </div>

            <label
              className={`mt-4 block rounded-minimal border p-4 transition ${look === "custom" ? "border-sun ring-2 ring-sun/50" : "border-line/15"}`}
              onClick={() => setLook("custom")}
            >
              <span className="flex items-center gap-2 text-sm font-medium">
                <Wand2 size={14} className="text-sun" /> Describe your own look
              </span>
              <textarea
                value={custom}
                onChange={(e) => {
                  setCustom(e.target.value);
                  setLook("custom");
                }}
                rows={2}
                maxLength={400}
                placeholder="e.g. moody 1970s film photographs, warm grain, rainy city streets"
                className="input mt-2 resize-none text-sm"
              />
            </label>
          </Step>
        )}

        {step === 2 && (
          <Step title="Who should read it to you?" sub="Press play on a portrait to hear them. You can change the narrator at any time while reading.">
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
            <button className="btn-primary" disabled={creating || !kept} onClick={create}>
              <Sparkles size={15} /> {creating ? "Starting..." : "Create my book"}
            </button>
          )}
        </div>
      </div>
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
