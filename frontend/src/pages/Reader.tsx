import { ArrowLeft, ChevronLeft, ChevronRight, Clapperboard, List, Loader2, Maximize, Minimize, Pause, Play, RefreshCw, Settings2, Share2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { InkText, useLiveWord, type WordTimings } from "../components/InkText";
import { PageArt } from "../components/PageArt";
import { PageLayout, freeSide } from "../components/PageLayout";
import { PageTurner } from "../components/PageTurner";
import { ShareMenu } from "../components/ShareMenu";
import { MusicControl, useBookMusic } from "../components/BookMusic";
import { DownloadMenu } from "../components/DownloadMenu";
import { TextMenu } from "../components/TextMenu";
import { paceFor } from "../lib/pace";
import { FONT, TEXT_SIZE, layoutFor, useReaderPrefs } from "../lib/readerPrefs";
import { useCast } from "../components/NarratorCard";
import { toBook, type FeaturedBook } from "../featured";
import { VoiceSwirlIcon } from "../components/VGIcons";
import { UpgradeButton } from "../components/Shell";
import { api, ApiError, type Book } from "../lib/api";
import { useAuth } from "../lib/auth";

const progressKey = (key: string) => `bookreader_progress_${key}`;

/** The reader. With `shared`, it opens a book through its public link: read-only,
 * and narration plays only for pages the owner has already narrated. */
export default function Reader({ shared = false, featured }: { shared?: boolean; featured?: FeaturedBook }) {
  const { id = "", token = "" } = useParams();
  const key = featured ? `featured_${featured.slug}` : shared ? token : id;
  const base = shared ? `/shared/${token}` : `/books/${id}`;
  // shared links and Library books are read-only
  const readOnly = shared || !!featured;
  const cast = useCast();
  const [prefs, updatePrefs] = useReaderPrefs();
  const paceOn = useRef(prefs.pace === "tone");
  paceOn.current = prefs.pace === "tone";
  const { user } = useAuth();
  const [book, setBook] = useState<Book | null>(null);
  const [loadError, setLoadError] = useState("");
  const [index, setIndex] = useState(() => Number(localStorage.getItem(progressKey(key)) ?? 0));
  const [tocOpen, setTocOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);

  // full screen: the whole reader (toolbar, book and controls) fills the screen
  const root = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  useEffect(() => {
    const on = () => setFull(document.fullscreenElement === root.current && !!root.current);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  const toggleFull = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else root.current?.requestFullscreen().catch(() => {});
  };

  const [playing, setPlaying] = useState(false);
  const [audioLoading, setAudioLoading] = useState(false);
  const [audioError, setAudioError] = useState<{ message: string; upgrade?: boolean } | null>(null);
  const audio = useRef<HTMLAudioElement>(new Audio());
  const audioCache = useRef(new Map<number, Promise<{ url: string; words: WordTimings | null }>>());
  const [timings, setTimings] = useState<{ page: number; words: WordTimings | null } | null>(null);
  const loadedIndex = useRef<number | null>(null);
  const session = useRef(0);

  // ---------------------------------------------------------------- book data
  const load = useCallback(
    () =>
      featured
        ? Promise.resolve(setBook(toBook(featured)))
        : api
            .get<Book>(base)
            .then((b) => setBook(b))
            .catch((e) => setLoadError((e as Error).message)),
    [base, featured],
  );

  useEffect(() => {
    load();
  }, [load]);

  const stillDrawing = book && (book.status === "illustrating" || book.pages.some((p) => p.image_status === "pending"));
  const stillAnimating = book?.pages.some((p) => p.video_status === "pending");
  const musicPending = book?.music_status === "pending";
  const exportPending = book?.export_video?.status === "pending";
  const pagesRef = useRef(book?.pages ?? []);
  pagesRef.current = book?.pages ?? [];
  useEffect(() => {
    if (!stillDrawing && !stillAnimating && !musicPending && !exportPending) return;
    // Videos take minutes, so poll slower when only they are pending.
    const timer = setTimeout(load, stillDrawing ? 1500 : 6000);
    return () => clearTimeout(timer);
  }, [book, stillDrawing, stillAnimating, musicPending, exportPending, load]);

  const count = book?.pages.length ?? 0;
  const safeIndex = Math.min(index, Math.max(count - 1, 0));
  const page = book?.pages[safeIndex];

  useEffect(() => {
    localStorage.setItem(progressKey(key), String(safeIndex));
  }, [key, safeIndex]);

  // ---------------------------------------------------------------- narration
  const freeLimit = readOnly || user?.is_pro ? Infinity : user?.limits.free_audio_pages ?? 5;

  const fetchAudio = useCallback(
    (i: number) => {
      let pending = audioCache.current.get(i);
      if (!pending) {
        pending = (featured
          ? fetch(featured.pages[i].audio).then(async (r) => ({ url: URL.createObjectURL(await r.blob()), words: featured.pages[i].words ?? null }))
          : null) ?? api.blob(`${base}/pages/${i}/audio`).then(async (b) => {
          const url = URL.createObjectURL(b);
          // word timings for the ink effect; narration still plays without them
          const words = await api
            .get<{ words: WordTimings | null }>(`${base}/pages/${i}/audio/timing`)
            .then((r) => r.words)
            .catch(() => null);
          return { url, words };
        });
        pending.catch(() => audioCache.current.delete(i));
        audioCache.current.set(i, pending);
      }
      return pending;
    },
    [base, featured],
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
        const { url, words } = await fetchAudio(i);
        if (mySession !== session.current) return;
        audio.current.src = url;
        // the page's pace: slower for calm or sad passages, faster for action
        const rate = paceOn.current ? paceFor(pagesRef.current[i]?.text ?? "").rate : 1;
        audio.current.defaultPlaybackRate = rate;
        audio.current.playbackRate = rate;
        audio.current.preservesPitch = true;
        loadedIndex.current = i;
        setTimings({ page: i, words });
        await audio.current.play();
        setAudioLoading(false);
        if (i + 1 < count && i + 1 < freeLimit) fetchAudio(i + 1).catch(() => {});
      } catch (e) {
        if (mySession !== session.current) return;
        const err = e as ApiError;
        stop();
        setAudioError({
          message: shared && err.status === 404 ? "The owner has not narrated this page yet, so it can only be read." : err.message || "Could not play narration",
          upgrade: !shared && err.status === 402,
        });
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
      cache.forEach((p) => p.then((a) => URL.revokeObjectURL(a.url)).catch(() => {}));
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

  useEffect(() => {
    const i = loadedIndex.current;
    if (i === null) return;
    const rate = prefs.pace === "tone" ? paceFor(pagesRef.current[i]?.text ?? "").rate : 1;
    audio.current.defaultPlaybackRate = rate;
    audio.current.playbackRate = rate;
  }, [prefs.pace]);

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
      if (e.key === "f" || e.key === "F") toggleFull();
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

  const narrator = featured ? cast.find((n) => n.slug === featured.narrator) : undefined;
  const music = useBookMusic(book?.music_status === "ready" ? book.music_url : null, playing && !audioLoading);
  const inking = playing && !audioLoading && timings?.page === safeIndex && !!timings.words;
  const liveWord = useLiveWord(audio.current, timings?.page === safeIndex ? timings.words : null, inking);

  // ---------------------------------------------------------------- render
  if (loadError) return <p className="p-10 text-center text-sm text-ember">{loadError}</p>;
  if (!book || !page) {
    return (
      <div className="flex h-[70vh] items-center justify-center">
        <Loader2 className="animate-spin text-sun" />
      </div>
    );
  }

  const chapterFirstPage = (ci: number) => book.pages.find((p) => p.chapter_index === ci)?.index ?? 0;
  const illustrated = book.pages.filter((p) => p.image_status !== "pending").length;
  const overlayBtn =
    "flex items-center gap-1.5 rounded-tight border border-white/15 bg-black/45 px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-[#fbf3dc] backdrop-blur transition hover:bg-black/70";

  const renderSpread = (i: number, ghost: boolean) => {
    const p = book.pages[i];
    const lay = layoutFor(prefs.layout, key, i);
    const cs = i === 0 || book.pages[i - 1].chapter_index !== p.chapter_index;
    return (
            <PageLayout
              layout={lay}
              className={full ? "lg:h-[calc(100vh-200px)]" : "lg:h-[min(76vh,700px)]"}
              art={
                <>
                  <PageArt key={`${p.index}-${p.image_url}`} page={p} palette={book.palette} className="h-full w-full" />
                  {!ghost && !readOnly && (
                  <div
                    className={`absolute top-3 z-40 flex gap-1.5 opacity-0 transition duration-300 group-hover:opacity-100 ${
                      freeSide(lay) === "right" ? "right-3" : "left-3"
                    }`}
                  >
                    {p.image_status === "ready" && p.video_status !== "pending" && (
                      <button onClick={animate} title={p.video_status === "ready" ? "Animate again" : "Animate this page"} className={overlayBtn}>
                        <Clapperboard size={13} /> Animate
                      </button>
                    )}
                    {(p.image_status === "ready" || p.image_status === "failed") && p.video_status !== "pending" && (
                      <button onClick={regenerate} title="Redraw this illustration" className={overlayBtn}>
                        <RefreshCw size={13} />
                      </button>
                    )}
                  </div>
                  )}
                </>
              }
              footer={
                <footer className="relative flex items-center justify-between border-t border-paper-ink/10 px-8 py-3 font-mono text-[10px] uppercase tracking-[0.16em] text-paper-ink/50 sm:px-12">
                  <span className="truncate">{book.title}</span>
                  <span>
                    {i + 1} / {count}
                  </span>
                </footer>
              }
            >
              <div data-lenis-prevent={ghost ? undefined : true} className="relative min-h-0 flex-1 overflow-y-auto px-8 py-10 sm:px-12 sm:py-12">
                {cs && (
                  <header className="mb-8">
                    {!/^chapter\b/i.test(p.chapter_title) && <p className="eyebrow !text-cobalt dark:!text-sun">Chapter {p.chapter_index + 1}</p>}
                    <h2 className="mt-3 text-3xl font-semibold leading-tight tracking-[-0.025em]">{p.chapter_title}</h2>
                    <svg viewBox="0 0 200 12" className="mt-4 h-3 w-40" aria-hidden>
                      <path d="M2,8 C40,2 70,11 110,6 C140,3 170,9 198,5" fill="none" stroke="rgb(var(--sun))" strokeWidth="3" strokeLinecap="round" filter="url(#brush)" />
                    </svg>
                  </header>
                )}
                <InkText
                  text={p.text}
                  live={ghost ? -1 : liveWord}
                  active={!ghost && inking}
                  dropCap={cs}
                  className={`space-y-5 text-paper-ink/90 ${TEXT_SIZE[prefs.size]} ${FONT[prefs.font]}`}
                />
              </div>
            </PageLayout>
    );
  };

  return (
    <div
      ref={root}
      className={`mx-auto px-4 ${full ? "flex h-screen max-w-none flex-col justify-center overflow-auto bg-canvas px-10 py-6" : "max-w-6xl pb-16 pt-8"}`}
    >
      {/* toolbar, floating glass */}
      <div className="glass rise relative z-30 flex flex-wrap items-center gap-3 rounded-minimal p-2 shadow-depth">
        <Link to={featured ? "/explore" : shared ? "/" : "/library"} className="btn-ghost !px-2.5" aria-label={featured ? "Back to the Library" : shared ? "Magicreader home" : "Back to my books"}>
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
        {featured && narrator && (
          <span className="hidden items-center gap-2.5 rounded-minimal border border-line/15 bg-canvas/40 py-1 pl-1 pr-3 md:flex">
            <img src={narrator.portrait} alt="" className={`h-8 w-8 rounded-full object-cover ring-1 ring-sky/40 ${playing ? "ring-2 ring-sun" : ""}`} />
            <span className="leading-tight">
              <span className="block font-mono text-[9px] uppercase tracking-[0.16em] text-muted">{playing ? "Reading now" : "Narrated by"}</span>
              <span className="block text-sm font-medium">{narrator.name}</span>
            </span>
          </span>
        )}
        {!readOnly && (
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
            <span className="block text-sm font-medium">{user?.voice?.name ?? "Aldous"}</span>
          </span>
        </Link>
        )}

        <div className="flex items-center gap-1">
          <button className="btn-primary !px-4" onClick={togglePlay} aria-label={playing ? "Pause narration" : "Play narration"}>
            {audioLoading ? <Loader2 size={15} className="animate-spin" /> : playing ? <Pause size={15} /> : <Play size={15} />}
            {playing ? "Pause" : "Listen"}
          </button>
          <MusicControl music={music} />
          <TextMenu prefs={prefs} update={updatePrefs} paceLabel={paceFor(page.text).label} />
          {!readOnly && (
            <DownloadMenu
              bookId={book.id}
              title={book.title}
              video={book.export_video}
              onVideoStarted={() => setBook({ ...book, export_video: { status: "pending", url: null, progress: 0 } })}
            />
          )}
          {!readOnly && (
            <Link to="/voice" className="btn-ghost !px-2.5" aria-label="Voice settings" title="Voice settings">
              <Settings2 size={15} />
            </Link>
          )}
          {!readOnly && (
            <div className="relative">
              <button className="btn-ghost !px-2.5" onClick={() => setShareOpen((o) => !o)} aria-label="Share" title="Share">
                <Share2 size={15} />
              </button>
              {shareOpen && (
                <ShareMenu
                  bookId={book.id}
                  title={book.title}
                  token={book.share_token ?? null}
                  onToken={(share_token) => setBook({ ...book, share_token })}
                  onClose={() => setShareOpen(false)}
                />
              )}
            </div>
          )}
          <button className="btn-ghost !px-2.5" onClick={toggleFull} aria-label={full ? "Exit full screen" : "Full screen"} title={full ? "Exit full screen (F)" : "Full screen (F)"}>
            {full ? <Minimize size={15} /> : <Maximize size={15} />}
          </button>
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
          <PageTurner index={safeIndex} render={renderSpread} />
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
