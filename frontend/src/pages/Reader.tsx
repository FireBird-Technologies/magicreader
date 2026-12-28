import { ArrowLeft, ChevronLeft, ChevronRight, Clapperboard, List, Loader2, Pause, Play, RefreshCw, Settings2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { PageArt } from "../components/PageArt";
import { VoiceSwirlIcon } from "../components/VGIcons";
import { UpgradeButton } from "../components/Shell";
import { api, ApiError, type Book } from "../lib/api";
import { useAuth } from "../lib/auth";

const progressKey = (id: string) => `bookreader_progress_${id}`;

export default function Reader() {
  const { id = "" } = useParams();
  const { user } = useAuth();
  const [book, setBook] = useState<Book | null>(null);
  const [loadError, setLoadError] = useState("");
  const [index, setIndex] = useState(() => Number(localStorage.getItem(progressKey(id)) ?? 0));
  const [tocOpen, setTocOpen] = useState(false);

  const [playing, setPlaying] = useState(false);
  const [audioLoading, setAudioLoading] = useState(false);
  const [audioError, setAudioError] = useState<{ message: string; upgrade?: boolean } | null>(null);
  const audio = useRef<HTMLAudioElement>(new Audio());
  const audioCache = useRef(new Map<number, Promise<string>>());
  const loadedIndex = useRef<number | null>(null);
  const session = useRef(0);

  // ---------------------------------------------------------------- book data
  const load = useCallback(
    () =>
      api
        .get<Book>(`/books/${id}`)
        .then((b) => setBook(b))
        .catch((e) => setLoadError((e as Error).message)),
    [id],
  );

  useEffect(() => {
    load();
  }, [load]);

  const stillDrawing = book && (book.status === "illustrating" || book.pages.some((p) => p.image_status === "pending"));
  const stillAnimating = book?.pages.some((p) => p.video_status === "pending");
  useEffect(() => {
    if (!stillDrawing && !stillAnimating) return;
    // Videos take minutes, so poll slower when only they are pending.
    const timer = setTimeout(load, stillDrawing ? 1500 : 6000);
    return () => clearTimeout(timer);
  }, [book, stillDrawing, stillAnimating, load]);

  const count = book?.pages.length ?? 0;
  const safeIndex = Math.min(index, Math.max(count - 1, 0));
  const page = book?.pages[safeIndex];

  useEffect(() => {
    localStorage.setItem(progressKey(id), String(safeIndex));
  }, [id, safeIndex]);

  // ---------------------------------------------------------------- narration
  const freeLimit = user?.is_pro ? Infinity : user?.limits.free_audio_pages ?? 5;

  const fetchAudio = useCallback(
    (i: number) => {
      let pending = audioCache.current.get(i);
      if (!pending) {
        pending = api.blob(`/books/${id}/pages/${i}/audio`).then((b) => URL.createObjectURL(b));
        pending.catch(() => audioCache.current.delete(i));
        audioCache.current.set(i, pending);
      }
      return pending;
    },
    [id],
  );

  const stop = useCallback(() => {
    session.current++;
    audio.current.pause();
    setPlaying(false);
    setAudioLoading(false);
  }, []);

  const playFrom = useCallback(
    async (i: number) => {
      const mySession = ++session.current;
      setAudioError(null);
      setIndex(i);
      if (i >= freeLimit) {
        stop();
        setAudioError({ message: `The free plan narrates the first ${freeLimit} pages of each book.`, upgrade: true });
        return;
      }
      setPlaying(true);
      setAudioLoading(true);
      try {
        const url = await fetchAudio(i);
        if (mySession !== session.current) return;
        audio.current.src = url;
        loadedIndex.current = i;
        await audio.current.play();
        setAudioLoading(false);
        if (i + 1 < count && i + 1 < freeLimit) fetchAudio(i + 1).catch(() => {});
      } catch (e) {
        if (mySession !== session.current) return;
        const err = e as ApiError;
        stop();
        setAudioError({ message: err.message || "Could not play narration", upgrade: err.status === 402 });
      }
    },
    [count, fetchAudio, freeLimit, stop],
  );

  useEffect(() => {
    const el = audio.current;
    const onEnded = () => {
      const next = (loadedIndex.current ?? 0) + 1;
      if (next < count) playFrom(next);
      else stop();
    };
    el.addEventListener("ended", onEnded);
    return () => el.removeEventListener("ended", onEnded);
  }, [count, playFrom, stop]);

  useEffect(() => {
    const el = audio.current;
    const cache = audioCache.current;
    return () => {
      el.pause();
      cache.forEach((p) => p.then(URL.revokeObjectURL).catch(() => {}));
    };
  }, []);

  const togglePlay = () => {
    if (playing) return stop();
    if (loadedIndex.current === safeIndex && audio.current.src && audio.current.currentTime > 0 && !audio.current.ended) {
      setPlaying(true);
      audio.current.play();
      return;
    }
    playFrom(safeIndex);
  };

  // ---------------------------------------------------------------- navigation
  const go = useCallback(
    (i: number) => {
      if (!count) return;
      const next = Math.max(0, Math.min(count - 1, i));
      if (playing) playFrom(next);
      else setIndex(next);
    },
    [count, playing, playFrom],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === "INPUT") return;
      if (e.key === "ArrowRight") go(safeIndex + 1);
      if (e.key === "ArrowLeft") go(safeIndex - 1);
      if (e.key === " ") {
        e.preventDefault();
        togglePlay();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const regenerate = async () => {
    if (!book || !page) return;
    await api.post(`/books/${book.id}/pages/${page.index}/regenerate`);
    setBook({
      ...book,
      pages: book.pages.map((p) => (p.index === page.index ? { ...p, image_status: "pending" } : p)),
    });
  };

  const [artError, setArtError] = useState<{ message: string; upgrade?: boolean } | null>(null);
  const animate = async () => {
    if (!book || !page) return;
    setArtError(null);
    try {
      await api.post(`/books/${book.id}/pages/${page.index}/animate`);
      setBook({
        ...book,
        pages: book.pages.map((p) => (p.index === page.index ? { ...p, video_status: "pending" } : p)),
      });
    } catch (e) {
      const err = e as ApiError;
      setArtError({ message: err.message, upgrade: err.status === 402 });
    }
  };

  // ---------------------------------------------------------------- render
  if (loadError) return <p className="p-10 text-center text-sm text-ember">{loadError}</p>;
  if (!book || !page) {
    return (
      <div className="flex h-[70vh] items-center justify-center">
        <Loader2 className="animate-spin text-sun" />
      </div>
    );
  }

  const chapterStart = safeIndex === 0 || book.pages[safeIndex - 1].chapter_index !== page.chapter_index;
  const chapterFirstPage = (ci: number) => book.pages.find((p) => p.chapter_index === ci)?.index ?? 0;
  const illustrated = book.pages.filter((p) => p.image_status !== "pending").length;
  const overlayBtn =
    "flex items-center gap-1.5 rounded-tight border border-white/15 bg-black/45 px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-[#fbf3dc] backdrop-blur transition hover:bg-black/70";

  return (
    <div className="mx-auto max-w-6xl px-4 pb-16 pt-8">
      {/* toolbar, floating glass */}
      <div className="glass rise relative z-30 flex flex-wrap items-center gap-3 rounded-minimal p-2 shadow-depth">
        <Link to="/library" className="btn-ghost !px-2.5" aria-label="Back to library">
          <ArrowLeft size={16} />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-semibold tracking-tight">{book.title}</h1>
          <p className="truncate font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
            {page.chapter_title}
            {stillDrawing && (
              <span className="ml-2 inline-flex items-center gap-1 text-cobalt dark:text-sun">
                · <Loader2 size={10} className="animate-spin" /> painting {illustrated}/{count}
              </span>
            )}
          </p>
        </div>

        <div className="relative">
          <button className="btn-outline" onClick={() => setTocOpen((o) => !o)}>
            <List size={15} /> Chapters
          </button>
          {tocOpen && (
            <div data-lenis-prevent className="card absolute right-0 top-full z-40 mt-2 max-h-80 w-72 overflow-y-auto p-1 shadow-float">
              {book.chapters.map((title, ci) => (
                <button
                  key={ci}
                  onClick={() => {
                    go(chapterFirstPage(ci));
                    setTocOpen(false);
                  }}
                  className={`block w-full truncate rounded-tight px-3 py-2 text-left text-sm transition hover:bg-ink/[0.07] ${
                    ci === page.chapter_index ? "font-medium text-ink" : "text-muted"
                  }`}
                >
                  <span className="mr-2 font-mono text-xs text-sun">{String(ci + 1).padStart(2, "0")}</span>
                  {title}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* who is reading */}
        <Link
          to="/voice"
          title="Change narrator"
          className="group hidden items-center gap-2.5 rounded-minimal border border-line/15 bg-canvas/40 py-1 pl-1 pr-3 transition hover:border-sun/50 md:flex"
        >
          <span className="relative flex h-8 w-8 items-center justify-center rounded-full bg-[radial-gradient(circle_at_35%_30%,#2552a6,#0a1a48)] ring-1 ring-sky/40">
            {playing && <span className="absolute -inset-1 animate-swirl rounded-full border-2 border-dashed border-sun/60 [animation-duration:8s]" />}
            <VoiceSwirlIcon size={20} />
          </span>
          <span className="leading-tight">
            <span className="block font-mono text-[9px] uppercase tracking-[0.16em] text-muted">{playing ? "Reading now" : "Narrator"}</span>
            <span className="block text-sm font-medium">{user?.voice?.name ?? "George"}</span>
          </span>
        </Link>

        <div className="flex items-center gap-1">
          <button className="btn-primary !px-4" onClick={togglePlay} aria-label={playing ? "Pause narration" : "Play narration"}>
            {audioLoading ? <Loader2 size={15} className="animate-spin" /> : playing ? <Pause size={15} /> : <Play size={15} />}
            {playing ? "Pause" : "Listen"}
          </button>
          <Link to="/voice" className="btn-ghost !px-2.5" aria-label="Voice settings" title="Voice settings">
            <Settings2 size={15} />
          </Link>
        </div>
      </div>

      {audioError && (
        <div className="notice mt-4">
          <span>{audioError.message}</span>
          {audioError.upgrade && <UpgradeButton />}
        </div>
      )}

      {artError && (
        <div className="notice mt-4">
          <span>{artError.message}</span>
          {artError.upgrade && <UpgradeButton />}
        </div>
      )}

      {/* the open book, resting on the table */}
      <div className="relative mt-8 [perspective:2200px]">
        {/* contact shadow under the book */}
        <div className="pointer-events-none absolute inset-x-[6%] -bottom-6 h-16 rounded-[50%] bg-black/50 blur-2xl" />
        <div
          className="relative overflow-hidden rounded-minimal shadow-float ring-1 ring-black/10"
          style={{ boxShadow: "var(--shadow-float), 0 0 0 6px rgb(var(--canvas-2)), 0 0 0 7px rgb(var(--line)/.15)" }}
        >
          <div key={safeIndex} className="grid origin-left animate-page-in lg:h-[min(76vh,700px)] lg:grid-cols-2">
            <div className="group relative aspect-[4/3] lg:aspect-auto">
              <PageArt key={`${page.index}-${page.image_url}`} page={page} palette={book.palette} className="h-full w-full" />
              <div className="absolute right-3 top-3 z-30 flex gap-1.5 opacity-0 transition duration-300 group-hover:opacity-100">
                {page.image_status === "ready" && page.video_status !== "pending" && (
                  <button onClick={animate} title={page.video_status === "ready" ? "Animate again" : "Animate this page"} className={overlayBtn}>
                    <Clapperboard size={13} /> Animate
                  </button>
                )}
                {(page.image_status === "ready" || page.image_status === "failed") && page.video_status !== "pending" && (
                  <button onClick={regenerate} title="Redraw this illustration" className={overlayBtn}>
                    <RefreshCw size={13} />
                  </button>
                )}
              </div>
              {/* the gutter: the page curves down into the binding */}
              <div className="pointer-events-none absolute inset-y-0 right-0 z-20 hidden w-16 bg-gradient-to-l from-black/45 to-transparent lg:block" />
            </div>

            <article
              className="relative flex flex-col bg-paper text-paper-ink"
              style={{
                backgroundImage:
                  "radial-gradient(120% 100% at 0% 50%, rgb(0 0 0 / .10), transparent 30%), radial-gradient(80% 60% at 100% 0%, rgb(var(--sun) / .10), transparent 60%)",
              }}
            >
              <div className="pointer-events-none absolute inset-y-0 left-0 hidden w-10 bg-gradient-to-r from-black/25 to-transparent lg:block" />
              <div data-lenis-prevent className="relative flex-1 overflow-y-auto px-8 py-10 sm:px-14 sm:py-14">
                {chapterStart && (
                  <header className="mb-9">
                    {!/^chapter\b/i.test(page.chapter_title) && <p className="eyebrow !text-cobalt dark:!text-sun">Chapter {page.chapter_index + 1}</p>}
                    <h2 className="mt-3 text-3xl font-semibold leading-tight tracking-[-0.025em]">{page.chapter_title}</h2>
                    <svg viewBox="0 0 200 12" className="mt-4 h-3 w-40" aria-hidden>
                      <path d="M2,8 C40,2 70,11 110,6 C140,3 170,9 198,5" fill="none" stroke="rgb(var(--sun))" strokeWidth="3" strokeLinecap="round" filter="url(#brush)" />
                    </svg>
                  </header>
                )}
                <div className="space-y-5 text-[17.5px] leading-[1.8] text-paper-ink/90">
                  {page.text.split("\n\n").map((para, i) => (
                    <p
                      key={i}
                      className={
                        i === 0 && chapterStart
                          ? "first-letter:float-left first-letter:mr-3 first-letter:mt-1 first-letter:text-6xl first-letter:font-semibold first-letter:leading-[0.8] first-letter:text-cobalt dark:first-letter:text-sun"
                          : ""
                      }
                    >
                      {para}
                    </p>
                  ))}
                </div>
              </div>
              <footer className="relative flex items-center justify-between border-t border-paper-ink/10 px-8 py-3 font-mono text-[10px] uppercase tracking-[0.16em] text-paper-ink/50 sm:px-14">
                <span className="truncate">{book.title}</span>
                <span>
                  {safeIndex + 1} / {count}
                </span>
              </footer>
              {/* page corner, lifted */}
              <div className="pointer-events-none absolute bottom-0 right-0 h-10 w-10 bg-[linear-gradient(135deg,transparent_50%,rgb(0_0_0/0.12)_50%,rgb(var(--canvas-2))_62%)] shadow-[-3px_-3px_8px_rgb(0_0_0/0.12)]" />
            </article>
          </div>
        </div>
      </div>

      {/* page controls */}
      <div className="glass mt-10 flex items-center gap-4 rounded-minimal p-2 shadow-depth">
        <button className="btn-outline" onClick={() => go(safeIndex - 1)} disabled={safeIndex === 0} aria-label="Previous page">
          <ChevronLeft size={16} />
        </button>
        <input type="range" min={0} max={count - 1} value={safeIndex} onChange={(e) => go(Number(e.target.value))} aria-label="Page" />
        <span className="w-20 shrink-0 text-center font-mono text-xs text-muted">
          {safeIndex + 1} / {count}
        </span>
        <button className="btn-outline" onClick={() => go(safeIndex + 1)} disabled={safeIndex >= count - 1} aria-label="Next page">
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}
