import { ArrowLeft, ChevronLeft, ChevronRight, List, Loader2, Pause, Play, RefreshCw, Settings2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { PageArt } from "../components/PageArt";
import { UpgradeButton } from "../components/Shell";
import { api, ApiError, type Book } from "../lib/api";
import { useAuth } from "../lib/auth";

const progressKey = (id: string) => `folio_progress_${id}`;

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
  useEffect(() => {
    if (!stillDrawing) return;
    const timer = setTimeout(load, 1500);
    return () => clearTimeout(timer);
  }, [book, stillDrawing, load]);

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

  // ---------------------------------------------------------------- render
  if (loadError) return <p className="p-10 text-center text-sm text-red-500">{loadError}</p>;
  if (!book || !page) {
    return (
      <div className="flex h-[70vh] items-center justify-center">
        <Loader2 className="animate-spin text-zinc-400" />
      </div>
    );
  }

  const chapterStart = safeIndex === 0 || book.pages[safeIndex - 1].chapter_index !== page.chapter_index;
  const chapterFirstPage = (ci: number) => book.pages.find((p) => p.chapter_index === ci)?.index ?? 0;
  const illustrated = book.pages.filter((p) => p.image_status !== "pending").length;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-3">
        <Link to="/library" className="btn-ghost !px-2" aria-label="Back to library">
          <ArrowLeft size={16} />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-semibold tracking-tight">{book.title}</h1>
          <p className="truncate text-xs text-zinc-500">
            {page.chapter_title}
            {stillDrawing && (
              <span className="ml-2 inline-flex items-center gap-1">
                · <Loader2 size={10} className="animate-spin" /> illustrating {illustrated}/{count}
              </span>
            )}
          </p>
        </div>

        <div className="relative">
          <button className="btn-outline" onClick={() => setTocOpen((o) => !o)}>
            <List size={15} /> Chapters
          </button>
          {tocOpen && (
            <div className="card absolute right-0 top-full z-20 mt-2 max-h-80 w-72 overflow-y-auto p-1 shadow-lg">
              {book.chapters.map((title, ci) => (
                <button
                  key={ci}
                  onClick={() => {
                    go(chapterFirstPage(ci));
                    setTocOpen(false);
                  }}
                  className={`block w-full truncate rounded-md px-3 py-2 text-left text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800 ${
                    ci === page.chapter_index ? "font-medium" : "text-zinc-500"
                  }`}
                >
                  <span className="mr-2 font-mono text-xs text-zinc-400">{String(ci + 1).padStart(2, "0")}</span>
                  {title}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-zinc-200 p-1 dark:border-zinc-800">
          <button className="btn-primary !px-3 !py-1.5" onClick={togglePlay} aria-label={playing ? "Pause narration" : "Play narration"}>
            {audioLoading ? <Loader2 size={15} className="animate-spin" /> : playing ? <Pause size={15} /> : <Play size={15} />}
            {playing ? "Pause" : "Listen"}
          </button>
          <Link to="/voice" className="btn-ghost !px-2 !py-1.5" aria-label="Voice settings" title="Voice settings">
            <Settings2 size={15} />
          </Link>
        </div>
      </div>

      {audioError && (
        <div className="mt-4 flex items-center justify-between gap-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
          <span>{audioError.message}</span>
          {audioError.upgrade && <UpgradeButton />}
        </div>
      )}

      {/* the spread */}
      <div className="mt-6 overflow-hidden rounded-2xl border border-zinc-200 shadow-[0_20px_60px_-30px_rgba(0,0,0,0.35)] dark:border-zinc-800">
        <div key={safeIndex} className="grid animate-page-in lg:h-[min(76vh,700px)] lg:grid-cols-2">
          <div className="group relative aspect-[4/3] lg:aspect-auto">
            <PageArt key={`${page.index}-${page.image_url}`} page={page} palette={book.palette} className="h-full w-full" />
            {(page.image_status === "ready" || page.image_status === "failed") && (
              <button
                onClick={regenerate}
                title="Redraw this illustration"
                className="absolute right-3 top-3 rounded-md bg-black/40 p-1.5 text-white opacity-0 backdrop-blur transition hover:bg-black/60 group-hover:opacity-100"
              >
                <RefreshCw size={14} />
              </button>
            )}
          </div>

          <article className="relative flex flex-col bg-paper-light dark:bg-paper-dark lg:border-l lg:border-zinc-200 lg:dark:border-zinc-800">
            <div className="pointer-events-none absolute inset-y-0 left-0 hidden w-8 bg-gradient-to-r from-black/[0.06] to-transparent lg:block" />
            <div className="flex-1 overflow-y-auto px-8 py-10 sm:px-12">
              {chapterStart && (
                <header className="mb-8">
                  <p className="font-mono text-xs uppercase tracking-[0.2em] text-zinc-400">
                    Chapter {page.chapter_index + 1}
                  </p>
                  <h2 className="mt-2 text-2xl font-semibold tracking-tight">{page.chapter_title}</h2>
                </header>
              )}
              <div className="space-y-5 text-[17px] leading-[1.75] text-zinc-800 dark:text-zinc-300">
                {page.text.split("\n\n").map((para, i) => (
                  <p key={i} className={i === 0 && chapterStart ? "first-letter:float-left first-letter:mr-2 first-letter:text-5xl first-letter:font-semibold first-letter:leading-[0.9]" : ""}>
                    {para}
                  </p>
                ))}
              </div>
            </div>
            <footer className="flex items-center justify-between border-t border-zinc-200/70 px-8 py-3 font-mono text-xs text-zinc-400 dark:border-zinc-800 sm:px-12">
              <span>{book.title}</span>
              <span>
                {safeIndex + 1} / {count}
              </span>
            </footer>
          </article>
        </div>
      </div>

      {/* page controls */}
      <div className="mt-5 flex items-center gap-4">
        <button className="btn-outline" onClick={() => go(safeIndex - 1)} disabled={safeIndex === 0} aria-label="Previous page">
          <ChevronLeft size={16} />
        </button>
        <input
          type="range"
          min={0}
          max={count - 1}
          value={safeIndex}
          onChange={(e) => go(Number(e.target.value))}
          aria-label="Page"
        />
        <button className="btn-outline" onClick={() => go(safeIndex + 1)} disabled={safeIndex >= count - 1} aria-label="Next page">
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}
