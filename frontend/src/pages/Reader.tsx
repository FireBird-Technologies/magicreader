import { ArrowLeft, ChevronLeft, ChevronRight, Clapperboard, Maximize, Minimize, MoreHorizontal, Pause, Play, RefreshCw, Settings2, Share2, SkipForward, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { InkText, useLiveWord, type WordTimings } from "../components/InkText";
import { PageArt } from "../components/PageArt";
import { PageLayout, freeSide } from "../components/PageLayout";
import { PageTurner } from "../components/PageTurner";
import { ShareMenu } from "../components/ShareMenu";
import { SignInDialog } from "../components/SignIn";
import { MusicBar, useBookMusic } from "../components/BookMusic";
import { DownloadMenu } from "../components/DownloadMenu";
import { ContentsPanel, NarrationPanel, TextPanel, type Sleep } from "../components/ReaderPanels";
import { paceFor } from "../lib/pace";
import { FONT, TEXT_SIZE, layoutFor, useReaderPrefs, type ReaderPrefs, usePortrait } from "../lib/readerPrefs";
import { useCast } from "../components/NarratorCard";
import { FEATURED, toBook, type FeaturedBook } from "../featured";
import { VoiceSwirlIcon } from "../components/VGIcons";
import { UpgradeButton } from "../components/Shell";
import { api, ApiError, type Book, type BookSummary, type VoiceLibrary } from "../lib/api";
import { useAuth } from "../lib/auth";

const progressKey = (key: string) => `bookreader_progress_${key}`;
const UP_NEXT_SECS = 8;

/** How fast a page is read: the chosen speed, shaped by the page's tone when that is on. */
const rateFor = (prefs: ReaderPrefs, text: string) =>
  Math.min(2, Math.max(0.5, prefs.speed * (prefs.pace === "tone" ? paceFor(text).rate : 1)));

const clock = (s: number) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "0:00");

type Props = { shared?: boolean; featured?: FeaturedBook };

/** The reader. Keyed by book, so moving on to the next book starts fresh. */
export default function Reader(props: Props) {
  const { id = "", token = "" } = useParams();
  return <ReaderView key={props.featured ? props.featured.slug : props.shared ? token : id} {...props} />;
}

/** With `shared`, it opens a book through its public link: read-only, and narration
 * plays only for pages the owner has already narrated. */
function ReaderView({ shared = false, featured }: Props) {
  const { id = "", token = "" } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const key = featured ? `featured_${featured.slug}` : shared ? token : id;
  const base = shared ? `/shared/${token}` : `/books/${id}`;
  // shared links and Library books are read-only
  const readOnly = shared || !!featured;
  const cast = useCast();
  const [prefs, updatePrefs] = useReaderPrefs();
  const portrait = usePortrait(prefs.shape);
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const { user, refresh } = useAuth();
  const [book, setBook] = useState<Book | null>(null);
  const [loadError, setLoadError] = useState("");
  const [index, setIndex] = useState(() => Number(localStorage.getItem(progressKey(key)) ?? 0));
  const [shareOpen, setShareOpen] = useState(false);

  // full screen: the book and its player fill the screen
  const root = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  useEffect(() => {
    const on = () => setFull(document.fullscreenElement === root.current && !!root.current);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  // in full screen the player tucks itself away after a few quiet seconds, and comes back on any movement
  const [idle, setIdle] = useState(false);
  const [overControls, setOverControls] = useState(false);
  useEffect(() => {
    if (!full) return void setIdle(false);
    let t = 0;
    const wake = () => {
      setIdle(false);
      clearTimeout(t);
      t = window.setTimeout(() => setIdle(true), 3000);
    };
    wake();
    const events = ["mousemove", "pointerdown", "keydown", "touchstart", "wheel"] as const;
    events.forEach((e) => window.addEventListener(e, wake, { passive: true }));
    return () => {
      clearTimeout(t);
      events.forEach((e) => window.removeEventListener(e, wake));
    };
  }, [full]);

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
  const [time, setTime] = useState({ at: 0, of: 0 });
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

  // ---------------------------------------------------------------- the next book
  const [myBooks, setMyBooks] = useState<BookSummary[] | null>(null);
  useEffect(() => {
    if (!readOnly) api.get<BookSummary[]>("/books").then(setMyBooks).catch(() => {});
  }, [readOnly]);
  const nextBook = useMemo(() => {
    if (featured) {
      const b = FEATURED[FEATURED.findIndex((f) => f.slug === featured.slug) + 1];
      return b ? { key: `featured_${b.slug}`, title: b.title, cover: b.cover, path: `/explore/${b.slug}`, audio: b.pages[0].audio, image: b.pages[0].image, own: null } : null;
    }
    if (myBooks) {
      const list = myBooks.filter((b) => b.status !== "failed");
      const b = list[list.findIndex((x) => x.id === Number(id)) + 1];
      return b ? { key: String(b.id), title: b.title, cover: b.cover_url, path: `/book/${b.id}`, audio: null, image: b.cover_url, own: b.id } : null;
    }
    return null;
  }, [featured, myBooks, id]);
  const [upNext, setUpNext] = useState<number | null>(null);
  const prefetchedNext = useRef(false);

  const goNextBook = useCallback(() => {
    if (!nextBook) return;
    localStorage.setItem(progressKey(nextBook.key), "0");
    navigate(nextBook.path, { state: { autoplay: true } });
  }, [navigate, nextBook]);

  useEffect(() => {
    if (upNext === null) return;
    if (upNext <= 0) return goNextBook();
    const t = setTimeout(() => setUpNext((n) => (n === null ? null : n - 1)), 1000);
    return () => clearTimeout(t);
  }, [upNext, goNextBook]);

  // ---------------------------------------------------------------- narration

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

  /** Load what comes next while this page is read: narration for the next two pages,
   * and their pictures and animations, so turning the page never waits. */
  const warmAhead = useCallback(
    (i: number) => {
      for (const n of [i + 1, i + 2]) {
        const p = pagesRef.current[n];
        if (!p) continue;
        fetchAudio(n).catch(() => {});
        if (p.image_url) new Image().src = p.image_url;
        if (p.video_status === "ready" && p.video_url) fetch(p.video_url).catch(() => {});
      }
    },
    [fetchAudio],
  );

  // The opening page's narration loads as soon as the book is open, so the first
  // press of Listen plays at once. Only that page: browsing never spends narration.
  const openingWarmed = useRef(false);
  const pageCount = book?.pages.length ?? 0;
  useEffect(() => {
    if (openingWarmed.current || !pageCount) return;
    const p = pagesRef.current[index];
    if (!p || (!featured && !p.text.trim())) return;
    openingWarmed.current = true;
    fetchAudio(index).catch(() => {});
  }, [pageCount, index, featured, fetchAudio]);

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
      setUpNext(null);
      setIndex(i);
      setPlaying(true);
      setAudioLoading(true);
      try {
        const pending = fetchAudio(i);
        warmAhead(i); // the next pages load alongside this one
        const { url, words } = await pending;
        if (mySession !== session.current) return;
        const el = audio.current;
        el.src = url;
        // the page's pace: the chosen speed, slower for calm passages, faster for action
        el.defaultPlaybackRate = el.playbackRate = rateFor(prefsRef.current, pagesRef.current[i]?.text ?? "");
        el.preservesPitch = true;
        loadedIndex.current = i;
        setTimings({ page: i, words });
        await el.play();
        setAudioLoading(false);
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
    [fetchAudio, shared, stop, warmAhead],
  );

  // ---------------------------------------------------------------- sleep timer
  const [sleep, setSleep] = useState<Sleep>("off");
  const sleepRef = useRef(sleep);
  sleepRef.current = sleep;
  const [sleepLeft, setSleepLeft] = useState<string | null>(null);
  useEffect(() => {
    if (typeof sleep !== "number") return setSleepLeft(null);
    const end = Date.now() + sleep * 60_000;
    const tick = () => {
      const left = (end - Date.now()) / 1000;
      if (left <= 0) {
        stop();
        setSleep("off");
      } else setSleepLeft(clock(left));
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [sleep, stop]);

  // ---------------------------------------------------------------- sign-up prompt for visitors
  // Someone signed out, reading a Library book or a shared link, is asked to make an account once the narrator
  // finishes the first page (or they turn a page by hand, whichever comes first). Narration and music pause; closing
  // the prompt carries on with the next page. Once per book opened. Signing up keeps their place (saved per book).
  const [gate, setGate] = useState<{ resumeAt: number | null } | null>(null);
  const asked = useRef(false);
  const mayAsk = useRef(false);
  mayAsk.current = !user && readOnly && !!book;

  // ---------------------------------------------------------------- end of a page
  useEffect(() => {
    const el = audio.current;
    const onEnded = () => {
      const cur = loadedIndex.current ?? 0;
      const next = cur + 1;
      const pages = pagesRef.current;
      const p = prefsRef.current;
      if (sleepRef.current === "chapter" && (next >= pages.length || pages[next].chapter_index !== pages[cur].chapter_index)) {
        setSleep("off");
        return stop();
      }
      if (mayAsk.current && !asked.current) {
        asked.current = true;
        stop();
        const more = next < pages.length;
        if (more && p.autoTurn) setIndex(next); // turn to the next page behind the prompt
        setGate({ resumeAt: more ? next : null });
        return;
      }
      if (next >= pages.length) {
        stop();
        if (p.nextBook && nextBook) setUpNext(UP_NEXT_SECS);
        return;
      }
      if (!p.autoTurn) return stop();
      // turn the page now; the narrator starts after the chosen pause
      const mine = session.current;
      setIndex(next);
      setTimeout(() => mine === session.current && playFrom(next), p.gap * 1000);
    };
    const onTime = () => setTime({ at: el.currentTime, of: el.duration || 0 });
    el.addEventListener("ended", onEnded);
    el.addEventListener("timeupdate", onTime);
    el.addEventListener("loadedmetadata", onTime);
    return () => {
      el.removeEventListener("ended", onEnded);
      el.removeEventListener("timeupdate", onTime);
      el.removeEventListener("loadedmetadata", onTime);
    };
  }, [playFrom, stop, nextBook]);

  // on the last page, get the next book ready while this one finishes
  useEffect(() => {
    if (!playing || !prefs.nextBook || !nextBook || safeIndex < count - 1 || prefetchedNext.current) return;
    prefetchedNext.current = true;
    if (nextBook.image) new Image().src = nextBook.image;
    if (nextBook.audio) fetch(nextBook.audio).catch(() => {});
    if (nextBook.own) api.blob(`/books/${nextBook.own}/pages/0/audio`).catch(() => {});
  }, [playing, prefs.nextBook, nextBook, safeIndex, count]);

  // pictures for the next pages load even when just reading
  useEffect(() => {
    for (const n of [safeIndex + 1, safeIndex + 2]) {
      const url = pagesRef.current[n]?.image_url;
      if (url) new Image().src = url;
    }
  }, [safeIndex, book]);

  useEffect(() => {
    const el = audio.current;
    const cache = audioCache.current;
    return () => {
      el.pause();
      cache.forEach((p) => p.then((a) => URL.revokeObjectURL(a.url)).catch(() => {}));
    };
  }, []);

  // arriving from the previous book's "up next": carry on reading
  const autoplayed = useRef(false);
  useEffect(() => {
    if (!book || autoplayed.current || !(location.state as { autoplay?: boolean } | null)?.autoplay) return;
    autoplayed.current = true;
    playFrom(0);
  }, [book, location.state, playFrom]);

  const togglePlay = () => {
    if (playing) return stop();
    if (loadedIndex.current === safeIndex && audio.current.src && audio.current.currentTime > 0 && !audio.current.ended) {
      setPlaying(true);
      audio.current.play();
      return;
    }
    playFrom(safeIndex);
  };

  // a page turn by hand also opens the sign-up prompt (see "sign-up prompt for visitors" above)
  const lastIndex = useRef<number | null>(null);
  useEffect(() => {
    if (!book) return; // the saved position arriving with the book is not a page turn
    const prev = lastIndex.current;
    lastIndex.current = safeIndex;
    if (prev === null || safeIndex <= prev || !mayAsk.current || asked.current) return;
    asked.current = true;
    const resume = playing;
    stop();
    setGate({ resumeAt: resume ? safeIndex : null });
  }, [safeIndex, book]);
  const closeGate = () => {
    const at = gate?.resumeAt;
    setGate(null);
    if (at != null) playFrom(at);
  };

  // speed or tone changed: apply it to the page being read
  useEffect(() => {
    const i = loadedIndex.current;
    if (i === null) return;
    audio.current.defaultPlaybackRate = audio.current.playbackRate = rateFor(prefs, pagesRef.current[i]?.text ?? "");
  }, [prefs]);

  // ---------------------------------------------------------------- choosing a narrator
  const [voices, setVoices] = useState<VoiceLibrary | null>(null);
  const [savingVoice, setSavingVoice] = useState(false);
  useEffect(() => {
    if (!readOnly) api.get<VoiceLibrary>("/voices").then(setVoices).catch(() => {});
  }, [readOnly]);
  const pickVoice = async (voice_id: string) => {
    if (!voices || voice_id === voices.selected_voice_id) return;
    setSavingVoice(true);
    try {
      await api.put("/voices/selection", { voice_id, settings: voices.settings });
      setVoices({ ...voices, selected_voice_id: voice_id });
      refresh();
      // narration made with the old voice is dropped; the current page restarts in the new one
      const old = [...audioCache.current.values()];
      audioCache.current.clear();
      old.forEach((p) => p.then((a) => URL.revokeObjectURL(a.url)).catch(() => {}));
      if (playing) playFrom(loadedIndex.current ?? safeIndex);
    } catch (e) {
      setAudioError({ message: (e as Error).message });
    } finally {
      setSavingVoice(false);
    }
  };

  // ---------------------------------------------------------------- navigation
  const go = useCallback(
    (i: number) => {
      if (!count) return;
      const next = Math.max(0, Math.min(count - 1, i));
      setUpNext(null);
      if (playing) playFrom(next);
      else setIndex(next);
    },
    [count, playing, playFrom],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "SELECT") return;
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

  const [moreOpen, setMoreOpen] = useState(false);
  const [confirm, setConfirm] = useState<"page" | "book" | null>(null);
  const moreBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!moreOpen) return;
    const onDown = (e: MouseEvent) => !moreBox.current?.contains(e.target as Node) && setMoreOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMoreOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [moreOpen]);
  const deletePage = async () => {
    if (!book || !page) return;
    setConfirm(null);
    setMoreOpen(false);
    try {
      const updated = await api.del<Book>(`/books/${book.id}/pages/${page.index}`);
      // pages after it moved up, so narration fetched by page number is stale
      stop();
      loadedIndex.current = null;
      const old = [...audioCache.current.values()];
      audioCache.current.clear();
      old.forEach((p) => p.then((a) => URL.revokeObjectURL(a.url)).catch(() => {}));
      setBook(updated);
      setIndex(Math.min(safeIndex, updated.pages.length - 1));
    } catch (e) {
      setArtError({ message: (e as Error).message });
    }
  };
  const deleteBook = async () => {
    if (!book) return;
    await api.del(`/books/${book.id}`).catch(() => {});
    navigate("/library");
  };

  const fixedNarrator = featured ? cast.find((n) => n.slug === featured.narrator) : undefined;
  const ownNarrator = cast.find((n) => n.voice_id === (voices?.selected_voice_id ?? user?.voice?.voice_id));
  const narratorName = fixedNarrator?.name ?? ownNarrator?.name ?? user?.voice?.name ?? "Aldous";
  const narratorPortrait = fixedNarrator?.portrait ?? ownNarrator?.portrait;
  // the music starts on its own, quietly, as the book opens, then plays and pauses with the narration
  // (playing, not audioLoading: it keeps going while the next page loads)
  const music = useBookMusic(book?.music_status === "ready" ? book.music_url : null, playing, key, musicPending, true);
  const inking = prefs.glow && playing && !audioLoading && timings?.page === safeIndex && !!timings.words;
  const liveWord = useLiveWord(audio.current, timings?.page === safeIndex ? timings.words : null, inking);

  // ---------------------------------------------------------------- render
  if (loadError) return <p className="p-10 text-center text-sm text-ember">{loadError}</p>;
  if (book?.status === "draft" && !readOnly) return <Navigate to={`/book/${book.id}/setup`} replace />;
  if (!book || !page) {
    return (
      <div className="mx-auto max-w-[1440px] px-4 pt-6">
        <div className="placeholder h-10 w-72" />
        <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-[264px_minmax(0,1fr)]">
          <div className="placeholder hidden h-72 lg:block" />
          <div className="placeholder h-[min(66vh,680px)]" />
        </div>
      </div>
    );
  }

  const illustrated = book.pages.filter((p) => p.image_status !== "pending").length;
  const showingTime = loadedIndex.current === safeIndex && time.of > 0;
  const notice = audioError ?? artError;
  const overlayBtn =
    "flex items-center gap-1.5 rounded-tight border border-white/15 bg-black/45 px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-[#fbf3dc] backdrop-blur transition hover:bg-black/70";

  const renderSpread = (i: number, ghost: boolean) => {
    const p = book.pages[i];
    const lay = layoutFor(prefs.layout, key, i);
    const cs = i === 0 || book.pages[i - 1].chapter_index !== p.chapter_index;
    return (
      <PageLayout
        layout={lay}
        portrait={portrait}
        className={portrait ? (full ? "h-[calc(100svh-150px)]" : "h-[min(max(30rem,calc(100svh-13rem)),880px)]") : full ? "lg:h-[calc(100vh-150px)]" : "lg:h-[min(66vh,680px)]"}
        art={
          <>
            <PageArt key={`${p.index}-${p.image_url}`} page={p} palette={book.palette} className="h-full w-full" />
            {!ghost && !readOnly && (
              <div className={`absolute top-3 z-40 flex gap-1.5 opacity-0 transition duration-300 group-hover:opacity-100 ${freeSide(lay) === "right" ? "right-3" : "left-3"}`}>
                {p.image_status === "ready" && p.video_status !== "pending" && (
                  <button onClick={animate} title={p.video_status === "ready" ? "Animate again" : "Animate this page"} className={overlayBtn}>
                    <Clapperboard size={13} /> Animate
                  </button>
                )}
                {p.image_status === "moderated" && (
                  <span className={`${overlayBtn} pointer-events-none !normal-case !tracking-normal`}>The image service declined this scene</span>
                )}
                {(p.image_status === "ready" || p.image_status === "failed" || p.image_status === "moderated") && p.video_status !== "pending" && (
                  <button onClick={regenerate} title="Redraw this illustration" className={overlayBtn}>
                    <RefreshCw size={13} />
                  </button>
                )}
              </div>
            )}
          </>
        }
        footer={
          <footer className={`relative flex items-center justify-between gap-3 border-t border-paper-ink/10 py-3 font-mono text-[10px] uppercase tracking-[0.16em] text-paper-ink/50 ${portrait ? "px-5 sm:px-8" : "px-8 sm:px-12"}`}>
            <span className="truncate">{book.title}</span>
            <span>
              {i + 1} / {count}
            </span>
          </footer>
        }
      >
        <div data-lenis-prevent={ghost ? undefined : true} className={`book-scroll relative min-h-0 flex-1 overflow-y-auto ${portrait ? "px-5 py-6 sm:px-8 sm:py-8" : "px-8 py-10 sm:px-12 sm:py-12"}`}>
          {cs && (
            <header className="mb-8">
              {!/^chapter\b/i.test(p.chapter_title) && <p className="eyebrow !text-cobalt dark:!text-sun">Chapter {p.chapter_index + 1}</p>}
              <h2 className={`mt-3 font-semibold leading-tight tracking-[-0.025em] ${portrait ? "text-2xl sm:text-3xl" : "text-3xl"}`}>{p.chapter_title}</h2>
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

  /** The player under the book: turn, play, where you are, who is reading. */
  const player = (
    <div className="glass relative overflow-hidden rounded-minimal shadow-depth">
      {/* how far through this page the narrator is */}
      {audioLoading ? (
        <span className="ink-line absolute inset-x-0 top-0 !h-0.5 !rounded-none" />
      ) : (
        <span className="absolute inset-x-0 top-0 h-0.5 bg-ink/10">
          <span className="block h-full bg-sun transition-[width] duration-300 ease-linear" style={{ width: showingTime ? `${(time.at / time.of) * 100}%` : "0%" }} />
        </span>
      )}
      <div className="flex flex-wrap items-center gap-3 p-2.5">
        <div className="flex items-center gap-1.5">
          <button className="btn-outline !px-2.5" onClick={() => go(safeIndex - 1)} disabled={safeIndex === 0} aria-label="Previous page">
            <ChevronLeft size={16} />
          </button>
          <button className="btn-primary !h-11 !w-11 !justify-center !rounded-full !p-0" onClick={togglePlay} aria-label={playing ? "Pause narration" : "Play narration"}>
            {playing ? <Pause size={18} /> : <Play size={18} className="ml-0.5" />}
          </button>
          <button className="btn-outline !px-2.5" onClick={() => go(safeIndex + 1)} disabled={safeIndex >= count - 1} aria-label="Next page">
            <ChevronRight size={16} />
          </button>
        </div>

        <div className="flex min-w-0 items-center gap-2.5 pr-2">
          <span className="relative shrink-0">
            {narratorPortrait ? (
              <img src={narratorPortrait} alt="" className="h-9 w-9 rounded-full object-cover ring-1 ring-sky/40" />
            ) : (
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[radial-gradient(circle_at_35%_30%,#2552a6,#0a1a48)] ring-1 ring-sky/40">
                <VoiceSwirlIcon size={20} />
              </span>
            )}
            {playing && <span className="absolute -inset-1 animate-swirl rounded-full border-2 border-dashed border-sun/60 [animation-duration:8s]" />}
          </span>
          <span className="min-w-0 leading-tight">
            <span className="block font-mono text-[9px] uppercase tracking-[0.16em] text-muted">{playing ? "Reading now" : "Narrator"}</span>
            <span className="block truncate text-sm font-medium">
              {narratorName}
              <span className="ml-2 font-mono text-[11px] font-normal text-muted">
                {showingTime ? `${clock(time.at)} / ${clock(time.of)}` : ""}
                {prefs.speed !== 1 ? ` · ${prefs.speed}x` : ""}
              </span>
            </span>
          </span>
        </div>

        <div className="flex min-w-[180px] flex-1 items-center gap-3">
          <input type="range" min={0} max={count - 1} value={safeIndex} onChange={(e) => go(Number(e.target.value))} aria-label="Page" />
          <span className="w-14 shrink-0 text-center font-mono text-xs text-muted">
            {safeIndex + 1} / {count}
          </span>
        </div>
      </div>
    </div>
  );

  return (
    <div ref={root} style={{ "--backdrop": prefs.backdrop } as CSSProperties} className={`mx-auto px-4 ${full && idle && playing ? "cursor-none" : ""} ${full ? "flex h-screen max-w-none flex-col justify-center gap-4 overflow-auto bg-canvas px-10 py-6" : "max-w-[1440px] pb-16 pt-6"}`}>
      {gate && (
        <SignInDialog
          start="signup"
          intro="Enjoying it? Make a free account to keep reading, and turn your own documents into books like this one."
          onClose={closeGate}
          onSignedIn={() => setGate(null)}
        />
      )}
      {/* title bar */}
      {!full && (
        <div className="glass rise relative z-30 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-minimal p-2 shadow-depth sm:flex-nowrap sm:gap-3">
          <Link to={featured ? "/explore" : shared ? "/" : "/library"} className="btn-ghost !px-2.5" aria-label={featured ? "Back to the Library" : shared ? "Magicreader home" : "Back to my books"}>
            <ArrowLeft size={16} />
          </Link>
          <div className={`min-w-0 flex-1 ${readOnly ? "" : "basis-[calc(100%-3.5rem)] sm:basis-auto"}`}>
            <h1 className="truncate text-lg font-semibold tracking-tight">{book.title}</h1>
            <p className="truncate font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
              {page.chapter_title}
              {book.theme ? ` · ${book.theme}` : ""}
              {stillDrawing && <span className="text-cobalt dark:text-sun"> · {illustrated} of {count} painted</span>}
            </p>
          </div>
          <div className={`flex items-center gap-1 ${readOnly ? "" : "ml-auto border-t border-line/10 pt-1 sm:ml-0 sm:border-0 sm:pt-0"}`}>
            {!readOnly && (
              <DownloadMenu
                bookId={book.id}
                title={book.title}
                pages={book.pages}
                chapterIndex={page.chapter_index}
                video={book.export_video}
                onVideoStarted={() => setBook({ ...book, export_video: { status: "pending", url: null, progress: 0 } })}
              />
            )}
            {!readOnly && (
              <div className="relative">
                <button className="btn-ghost !px-2.5" onClick={() => setShareOpen((o) => !o)} aria-label="Share" title="Share">
                  <Share2 size={15} />
                </button>
                {shareOpen && (
                  <ShareMenu
                    bookId={book.id}
                    token={book.share_token ?? null}
                    onToken={(share_token) => setBook({ ...book, share_token })}
                    onClose={() => setShareOpen(false)}
                  />
                )}
              </div>
            )}
            {!readOnly && (
              <Link to="/voice" className="btn-ghost !px-2.5" aria-label="Voice studio" title="Voice studio">
                <Settings2 size={15} />
              </Link>
            )}
            {!readOnly && (
              <div ref={moreBox} className="relative">
                <button className="btn-ghost !px-2.5" onClick={() => { setMoreOpen((o) => !o); setConfirm(null); }} aria-label="More" title="More">
                  <MoreHorizontal size={15} />
                </button>
                {moreOpen && (
                  <div className="card !bg-panel absolute right-0 top-full z-50 mt-2 w-64 p-1.5 shadow-float">
                    {confirm ? (
                      <div className="p-2">
                        <p className="text-sm font-medium">{confirm === "page" ? `Delete page ${page.index + 1}?` : `Delete "${book.title}"?`}</p>
                        <p className="mt-1 text-xs text-muted">{confirm === "page" ? "Its words, picture and narration go. The pages after it move up." : "The whole book goes, with its pictures and narration."} This cannot be undone.</p>
                        <div className="mt-3 flex gap-2">
                          <button className="flex-1 rounded-tight bg-ember px-3 py-1.5 text-sm font-medium text-white" onClick={confirm === "page" ? deletePage : deleteBook}>
                            Delete
                          </button>
                          <button className="btn-ghost flex-1 justify-center !py-1.5 text-sm" onClick={() => setConfirm(null)}>
                            Keep
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <button className="flex w-full items-center gap-3 rounded-tight px-3 py-2.5 text-left text-sm transition hover:bg-ink/[0.07] disabled:opacity-40" onClick={() => setConfirm("page")} disabled={count <= 1}>
                          <Trash2 size={15} className="text-muted" /> Delete this page
                        </button>
                        <button className="flex w-full items-center gap-3 rounded-tight px-3 py-2.5 text-left text-sm text-ember transition hover:bg-ember/10" onClick={() => setConfirm("book")}>
                          <Trash2 size={15} /> Delete book
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}
            <button className="btn-ghost !px-2.5" onClick={toggleFull} aria-label={full ? "Exit full screen" : "Full screen"} title={full ? "Exit full screen (F)" : "Full screen (F)"}>
              {full ? <Minimize size={15} /> : <Maximize size={15} />}
            </button>
          </div>
        </div>
      )}

      <div className={full ? "" : "mt-5 grid grid-cols-1 gap-6 lg:grid-cols-[264px_minmax(0,1fr)]"}>
        {/* contents, down the side */}
        {!full && (
          <aside className="order-last self-start lg:sticky lg:top-24 lg:order-none">
            <ContentsPanel book={book} index={safeIndex} onGo={go} playing={playing} />
          </aside>
        )}

        <main className="min-w-0 space-y-5">
          {notice && (
            <div className="notice">
              <span>{notice.message}</span>
              {notice.upgrade && <UpgradeButton />}
            </div>
          )}

          {/* the open book, resting on the table */}
          <div className={`relative [perspective:2200px] ${portrait ? `mx-auto w-full ${full ? "max-w-[min(100%,calc((100svh-150px)*0.72))]" : "max-w-[640px]"}` : ""}`}>
            <div className="pointer-events-none absolute inset-x-[6%] -bottom-6 h-16 rounded-[50%] bg-black/50 blur-2xl" />
            <div
              className="relative overflow-hidden rounded-minimal shadow-float ring-1 ring-black/10"
              style={{ boxShadow: "var(--shadow-float), 0 0 0 6px rgb(var(--canvas-2)), 0 0 0 7px rgb(var(--line)/.15)" }}
            >
              <PageTurner index={safeIndex} render={renderSpread} single={portrait} />
            </div>

            {/* the end of the book: the next one is ready */}
            {upNext !== null && nextBook && (
              <div className="card !bg-panel rise absolute bottom-6 left-1/2 z-50 flex w-[min(92%,440px)] -translate-x-1/2 items-center gap-4 p-3 shadow-float">
                {nextBook.cover && <img src={nextBook.cover} alt="" className="h-16 w-12 shrink-0 rounded-[3px] object-cover" />}
                <div className="min-w-0 flex-1">
                  <p className="eyebrow">Up next in {upNext}s</p>
                  <p className="truncate font-medium">{nextBook.title}</p>
                  <span className="mt-2 block h-1 overflow-hidden rounded-full bg-ink/10">
                    <span className="block h-full bg-sun transition-[width] duration-1000 ease-linear" style={{ width: `${((UP_NEXT_SECS - upNext + 1) / UP_NEXT_SECS) * 100}%` }} />
                  </span>
                </div>
                <button className="btn-primary !px-3" onClick={goNextBook}>
                  <SkipForward size={14} /> Play
                </button>
                <button className="btn-ghost !px-2" onClick={() => setUpNext(null)} aria-label="Stay on this book">
                  <X size={15} />
                </button>
              </div>
            )}
          </div>

          {(() => {
            // tucked away only while it plays, so a paused reader never loses the play button
            const tucked = full && idle && playing && !overControls;
            return (
              // above the panels below, so the music dropdowns open over them
              <div className="relative z-30">
                <div
                  onMouseEnter={() => setOverControls(true)}
                  onMouseLeave={() => setOverControls(false)}
                  aria-hidden={tucked || undefined}
                  className={`space-y-2 pt-3 transition-all duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                    tucked ? "pointer-events-none translate-y-6 opacity-0" : "translate-y-0 opacity-100"
                  }`}
                >
                  {player}
                  <MusicBar music={music} />
                </div>
                {/* while tucked away: just a thin line of where the narrator is */}
                {full && (
                  <span className={`pointer-events-none absolute inset-x-0 top-3 h-0.5 overflow-hidden rounded-full bg-ink/10 transition-opacity duration-700 ${tucked ? "opacity-100" : "opacity-0"}`}>
                    <span className="block h-full bg-sun/80 transition-[width] duration-300 ease-linear" style={{ width: showingTime ? `${(time.at / time.of) * 100}%` : "0%" }} />
                  </span>
                )}
              </div>
            );
          })()}

          {/* settings, below the book */}
          {!full && (
            <div className="grid gap-5 md:grid-cols-2">
              <NarrationPanel
                prefs={prefs}
                update={updatePrefs}
                paceLabel={paceFor(page.text).label}
                narrator={fixedNarrator ? { name: fixedNarrator.name, tagline: fixedNarrator.tagline, portrait: fixedNarrator.portrait } : shared ? undefined : { name: narratorName, portrait: narratorPortrait }}
                cast={!readOnly && voices ? cast : undefined}
                mine={voices?.mine}
                selectedVoice={voices?.selected_voice_id}
                onPickVoice={!readOnly && voices ? pickVoice : undefined}
                savingVoice={savingVoice}
                sleep={sleep}
                onSleep={setSleep}
                sleepLeft={sleepLeft}
              />
              <TextPanel prefs={prefs} update={updatePrefs} />
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
