import { ChevronLeft, ChevronRight, Pause, Play, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { FEATURED, type FeaturedBook } from "../featured";
import { paceFor } from "../lib/pace";
import { useReaderPrefs } from "../lib/readerPrefs";
import { SpeedControl } from "./SpeedControl";
import { MusicControl, useBookMusic } from "./BookMusic";
import { InkText, useLiveWord } from "./InkText";
import { useCast } from "./NarratorCard";
import { PageTurner } from "./PageTurner";
import { SignInDialog } from "./SignIn";

type Phase = "closed" | "opening" | "open";
type Geo = { dx: number; dy: number; s: number };

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The hero: the headline beside one real book from the Library, picked at random on
 * each visit. Press the cover and the headline fades while the book flies to the
 * middle of the hero and opens there as a large spread: the cover swings over to
 * become the first painting, the narrator reads with each word inking in, the book's
 * music plays underneath, and the pages turn by themselves. Once the first page has been
 * read (or turned past), reading pauses and sign-up opens; closing it reads on.
 */
export function HeroBooks({ children }: { children: ReactNode }) {
  const [book] = useState(() => FEATURED[Math.floor(Math.random() * FEATURED.length)]);
  const [open, setOpen] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const cast = useCast();
  const narrator = book.narrator === "headmaster" ? "Aldous" : cast.find((n) => n.slug === book.narrator)?.name;

  return (
    <div
      ref={stage}
      className="relative z-10 mx-auto grid w-full max-w-6xl flex-1 items-center gap-16 px-4 pb-36 pt-6 [--pw:clamp(140px,40vw,210px)] lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-8 lg:pb-32 lg:[--pw:clamp(190px,19vw,260px)]"
    >
      <div className={`relative transition duration-700 ${open ? "pointer-events-none scale-95 opacity-0" : "opacity-100"}`} aria-hidden={open}>
        {children}
      </div>
      <div className={`justify-self-center transition-transform duration-700 ${open ? "" : "lg:rotate-2"}`}>
        <HeroBook book={book} narrator={narrator} stage={stage} onOpen={() => setOpen(true)} onClose={() => setOpen(false)} />
      </div>
    </div>
  );
}

function HeroBook({
  book,
  narrator,
  stage,
  onOpen,
  onClose,
}: {
  book: FeaturedBook;
  narrator?: string;
  stage: RefObject<HTMLDivElement>;
  onOpen: () => void;
  onClose: () => void;
}) {
  const pages = book.pages;
  const [phase, setPhase] = useState<Phase>("closed");
  const [geo, setGeo] = useState<Geo>({ dx: 0, dy: 0, s: 1 });
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const audio = useRef<HTMLAudioElement | null>(null);
  // the narrator speed, shared with the reader's (it is the same setting)
  const [prefs, updatePrefs] = useReaderPrefs();
  const speed = prefs.speed;
  // sign-up after the first page: asked once per opening of the book
  const [gate, setGate] = useState(false);
  const asked = useRef(false);
  const box = useRef<HTMLDivElement>(null);
  const page = pages[index];
  const coverOpen = phase !== "closed";
  const shown = phase === "open";

  useEffect(() => {
    const el = new Audio();
    el.preload = "none";
    audio.current = el;
    const onTime = () => setProgress(el.duration ? el.currentTime / el.duration : 0);
    el.addEventListener("timeupdate", onTime);
    return () => {
      el.pause();
      el.removeEventListener("timeupdate", onTime);
    };
  }, []);

  // when a page has been read, turn to the next and keep reading
  useEffect(() => {
    const el = audio.current;
    if (!el) return;
    const onEnded = () => {
      if (index === 0 && !asked.current && pages.length > 1) {
        asked.current = true;
        setPlaying(false); // the music fades out with it
        setIndex(1);
        setGate(true);
        return;
      }
      if (index + 1 < pages.length) setIndex(index + 1);
      else {
        setPlaying(false);
        setProgress(0);
      }
    };
    el.addEventListener("ended", onEnded);
    return () => el.removeEventListener("ended", onEnded);
  }, [index, pages.length]);

  const load = (i: number) => {
    const el = audio.current!;
    el.src = pages[i].audio;
    el.defaultPlaybackRate = el.playbackRate = paceFor(pages[i].text).rate * speed;
    setProgress(0);
  };

  // a new page: load its narration, and keep playing if we were
  useEffect(() => {
    const el = audio.current;
    if (!el || phase === "closed") return;
    if (!el.src.endsWith(pages[index].audio)) load(index);
    if (playing) el.play().catch(() => setPlaying(false));
    if (pages[index + 1]) new Image().src = pages[index + 1].image;
  }, [index]); // eslint-disable-line react-hooks/exhaustive-deps

  // stop reading when the hero scrolls out of view, so it never talks over the page
  useEffect(() => {
    const node = stage.current;
    if (!node) return;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting && audio.current && !audio.current.paused) {
        audio.current.pause();
        setPlaying(false);
      }
    });
    io.observe(node);
    return () => io.disconnect();
  }, [stage]);

  /** Where the open spread goes: the middle of the hero's visible part, as large as fits. */
  const measure = useCallback(() => {
    const b = box.current?.getBoundingClientRect();
    const st = stage.current?.getBoundingClientRect();
    if (!b || !st) return;
    const pw = b.width;
    const top = Math.max(st.top, 72);
    // the feature cards below overlap the hero's last ~80px
    const bottom = Math.min(st.bottom - 96, window.innerHeight - 16);
    const availW = Math.min(st.width - 32, 1180);
    const availH = bottom - top - 86; // room for the controls under the book
    const s = Math.max(1, Math.min(availW / (2 * pw), availH / (1.42 * pw)));
    const cx = st.left + st.width / 2;
    const cy = top + (bottom - top - 70) / 2;
    setGeo({ dx: cx - b.left, dy: cy - (b.top + b.height / 2), s });
  }, [stage]);

  useEffect(() => {
    if (!coverOpen) return;
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [coverOpen, measure]);

  const music = useBookMusic(book.music, playing, `hero-${book.slug}`);

  // a new speed applies to the page being read at once
  useEffect(() => {
    const el = audio.current;
    if (el && el.src) el.defaultPlaybackRate = el.playbackRate = paceFor(pages[index].text).rate * speed;
  }, [speed]); // only when the speed changes

  const play = () => {
    const el = audio.current!;
    if (!el.src.endsWith(page.audio)) load(index);
    el.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    music.start();
  };
  const pause = () => {
    audio.current?.pause();
    setPlaying(false);
  };

  const open = () => {
    if (phase !== "closed") return;
    measure();
    asked.current = false;
    setIndex(0);
    load(0);
    setPhase(reducedMotion() ? "open" : "opening");
    onOpen();
    // the press is the gesture browsers need before sound may play: start voice and music now
    audio.current!.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    music.start();
  };
  const close = () => {
    pause();
    setIndex(0);
    setPhase("closed");
    onClose();
  };

  const go = (i: number) => {
    const to = Math.max(0, Math.min(pages.length - 1, i));
    if (to > index && !asked.current) {
      // turned past the first page by hand: the same sign-up stop
      asked.current = true;
      pause();
      setIndex(to);
      setGate(true);
      return;
    }
    setIndex(to);
  };
  // closing the sign-up reads on from the page the book is on
  const closeGate = () => {
    setGate(false);
    play();
  };

  const inking = playing && !!page.words;
  const liveWord = useLiveWord(audio.current, page.words, inking);

  // sizes in units of the page width, so the book scales as one piece
  const u = (k: number) => `calc(var(--pw) * ${k})`;

  const renderSpread = (i: number, ghost: boolean) => {
    const p = pages[i];
    const chapterStart = i === 0 || pages[i - 1].chapter !== p.chapter;
    return (
      <div className="grid grid-cols-2" style={{ width: u(2), height: u(1.42) }}>
        <div className="relative overflow-hidden bg-[#0a1845]">
          <img src={p.image} alt={p.prompt} className="absolute inset-0 h-full w-full object-cover" draggable={false} />
          <div className="pointer-events-none absolute inset-0 shadow-[inset_0_0_40px_rgb(0_0_0/0.45)]" />
          <div className="pointer-events-none absolute inset-y-0 right-0 w-[12%] bg-gradient-to-l from-black/40 to-transparent" />
        </div>
        <div className="relative flex flex-col overflow-hidden bg-paper text-paper-ink">
          <div className="pointer-events-none absolute inset-y-0 left-0 w-[12%] bg-gradient-to-r from-black/25 to-transparent" />
          <div className="relative flex-1 overflow-hidden px-[9%] pt-[10%]">
            <p className="font-mono uppercase tracking-[0.16em] text-cobalt dark:text-sun" style={{ fontSize: u(0.032) }}>
              {book.title}
            </p>
            {chapterStart && (
              <h3 className="font-semibold leading-tight tracking-tight" style={{ fontSize: u(0.062), marginTop: u(0.025) }}>
                {p.chapter}
              </h3>
            )}
            <InkText
              text={p.text}
              live={ghost ? -1 : liveWord}
              active={!ghost && inking}
              className="font-serif leading-[1.6] text-paper-ink/90"
            />
          </div>
          <div className="relative h-[2px] bg-paper-ink/10">
            <div className="h-full bg-sun transition-[width] duration-200" style={{ width: `${ghost || i !== index ? 0 : progress * 100}%` }} />
          </div>
          <p className="px-[9%] py-[4%] text-right font-mono text-paper-ink/50" style={{ fontSize: u(0.03) }}>
            {i + 1} / {pages.length}
          </p>
        </div>
      </div>
    );
  };

  return (
    <div ref={box} className={`relative ${coverOpen ? "z-30" : "z-0"}`} style={{ width: u(1), height: u(1.42) }}>
      {gate && (
        <SignInDialog
          start="signup"
          intro="Enjoying it? Make a free account to keep reading, and turn your own documents into books like this one."
          onClose={closeGate}
          onSignedIn={() => setGate(false)}
        />
      )}
      {/* the whole book: a spread whose right half sits on this box while closed */}
      <div
        className="absolute top-0 transition-transform duration-[1100ms] ease-[cubic-bezier(.45,.05,.25,1)] [perspective:2200px] motion-reduce:transition-none"
        style={{ left: u(-1), width: u(2), height: u(1.42), transform: coverOpen ? `translate(${geo.dx}px, ${geo.dy}px) scale(${geo.s})` : "none" }}
      >
        <div className="pointer-events-none absolute inset-x-[6%] -bottom-[6%] h-[10%] rounded-[50%] bg-black/55 blur-2xl" />
        {/* edges of the leaves, behind the right-hand page */}
        <div
          className="pointer-events-none absolute -right-[1.2%] bottom-[-1%] top-[1%] w-1/2 rounded-r-[4px]"
          style={{ background: "repeating-linear-gradient(90deg, #efe4c4 0 1px, #c9b98f 1px 2px)", boxShadow: "0 18px 40px -16px rgb(0 0 0 / 0.7)" }}
        />
        {/* the spread; its left half stays hidden until the cover has swung across */}
        <div
          className="relative overflow-hidden rounded-[3px]"
          style={{ clipPath: shown ? "none" : "inset(0 0 0 50%)", boxShadow: "0 0 0 1px rgb(244 196 48 / 0.3)", fontSize: u(0.047) }}
        >
          <PageTurner index={index} render={renderSpread} single={false} />
          <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-black/30" />
        </div>

        {/* the cover, hinged on the spine */}
        <button
          type="button"
          onClick={open}
          disabled={coverOpen}
          aria-label={`Open ${book.title} and listen`}
          onTransitionEnd={(e) => e.propertyName === "transform" && e.target === e.currentTarget && phase === "opening" && setPhase("open")}
          className="group absolute inset-y-0 right-0 w-1/2 origin-left transition-transform duration-[1100ms] ease-[cubic-bezier(.45,.05,.25,1)] [transform-style:preserve-3d] motion-reduce:transition-none enabled:hover:[transform:rotateY(-16deg)]"
          style={{ transform: coverOpen ? "rotateY(-180deg)" : undefined, visibility: shown ? "hidden" : "visible" }}
        >
          <span className="absolute inset-0 overflow-hidden rounded-l-[2px] rounded-r-[5px] [backface-visibility:hidden]" style={{ boxShadow: "0 24px 50px -18px rgb(0 0 0 / 0.85)" }}>
            <img src={book.cover} alt="" className="absolute inset-0 h-full w-full object-cover" draggable={false} />
            <span className="absolute inset-0 bg-gradient-to-b from-[#0a1845]/75 via-transparent to-[#0a1845]/85" />
            <span className="absolute inset-y-0 left-0 w-[9%] bg-gradient-to-r from-black/55 via-black/20 to-transparent" />
            <span className="absolute inset-[6%] rounded-[2px] border border-[#f4c430]/60" />
            <span
              className="absolute inset-x-[12%] top-[11%] text-center font-serif font-semibold italic leading-tight text-[#f6efd6] [text-shadow:0_2px_10px_rgb(5_12_38/0.95)]"
              style={{ fontSize: u(0.11) }}
            >
              {book.title}
            </span>
            <span className="absolute inset-x-0 bottom-[10%] flex flex-col items-center" style={{ gap: u(0.04) }}>
              <span
                className="flex items-center justify-center rounded-full bg-sun text-night shadow-[0_0_24px_rgb(244_196_48/0.75)] transition group-hover:scale-110"
                style={{ width: u(0.2), height: u(0.2) }}
              >
                <Play size={18} className="ml-0.5" fill="currentColor" />
              </span>
              <span className="font-mono uppercase tracking-[0.2em] text-[#f6efd6]/85" style={{ fontSize: u(0.042) }}>
                {narrator ? `Open · read by ${narrator}` : "Open & listen"}
              </span>
            </span>
          </span>
          {/* back: the first painting, so it lands as the left page */}
          <span className="absolute inset-0 overflow-hidden rounded-l-[3px] [backface-visibility:hidden] [transform:rotateY(180deg)]">
            <img src={pages[0].image} alt="" className="absolute inset-0 h-full w-full object-cover" draggable={false} />
            <span className="absolute inset-0 shadow-[inset_0_0_40px_rgb(0_0_0/0.45)]" />
          </span>
        </button>

        {/* controls under the open book, kept at their own size whatever the book's scale */}
        <div
          className={`absolute left-1/2 origin-top transition-opacity duration-500 ${coverOpen ? "opacity-100" : "pointer-events-none opacity-0"}`}
          style={{ top: `calc(100% + ${20 / geo.s}px)`, transform: `translateX(-50%) scale(${1 / geo.s})` }}
          aria-hidden={!coverOpen}
        >
          <div className="flex items-center gap-1.5 whitespace-nowrap rounded-full border border-line/15 bg-panel/80 p-1.5 shadow-lift backdrop-blur-md">
            <button className="btn-ghost !rounded-full !p-2" onClick={() => go(index - 1)} disabled={index === 0} aria-label="Previous page" tabIndex={coverOpen ? 0 : -1}>
              <ChevronLeft size={16} />
            </button>
            <button className="btn-primary !rounded-full !px-4 !py-2" onClick={playing ? pause : play} tabIndex={coverOpen ? 0 : -1}>
              {playing ? <Pause size={14} /> : <Play size={14} />}
              {playing ? "Pause" : "Listen"}
            </button>
            <button className="btn-ghost !rounded-full !p-2" onClick={() => go(index + 1)} disabled={index >= pages.length - 1} aria-label="Next page" tabIndex={coverOpen ? 0 : -1}>
              <ChevronRight size={16} />
            </button>
            <span className="mx-1 hidden gap-1 sm:flex">
              {pages.map((_, i) => (
                <span key={i} className={`h-1.5 rounded-full transition-all duration-500 ${i === index ? "w-5 bg-sun" : "w-1.5 bg-ink/25"}`} />
              ))}
            </span>
            <SpeedControl speed={speed} onChange={(s) => updatePrefs({ speed: s })} className="btn-ghost !rounded-full !px-2.5 !py-2" />
            <MusicControl music={music} />
            <button className="btn-ghost !rounded-full !p-2" onClick={close} aria-label="Close the book" tabIndex={coverOpen ? 0 : -1}>
              <X size={15} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
