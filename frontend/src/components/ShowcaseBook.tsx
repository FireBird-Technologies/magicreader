import { ChevronLeft, ChevronRight, Pause, Play, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { SHOWCASE_BOOK } from "../showcase";
import { paceFor } from "../lib/pace";
import { MusicControl, useBookMusic } from "./BookMusic";
import { useCast } from "./NarratorCard";
import { InkText, useLiveWord } from "./InkText";
import { PageLayout, freeSide, type Layout } from "./PageLayout";
import { PageTurner } from "./PageTurner";
import { VoiceSwirlIcon } from "./VGIcons";

// The sample shows every way words and art can share a page.
const LAYOUTS: Layout[] = ["spread", "bleed-right", "veil", "bleed-left"];

const NARRATOR = {
  name: "Aldous",
  description: "The ancient headmaster",
  accent: "Deep, warm, unhurried",
  model: "Magicreader original voice",
};

/** Painted equaliser bars that dance while the narrator speaks. */
function Speaking({ active }: { active: boolean }) {
  return (
    <span className="flex h-4 items-end gap-[3px]" aria-hidden>
      {[0.5, 0.9, 0.65, 1, 0.55].map((h, i) => (
        <span
          key={i}
          className="w-[3px] rounded-full bg-sun transition-all"
          style={{
            height: active ? `${h * 100}%` : "25%",
            animation: active ? `twinkle ${0.6 + i * 0.13}s ease-in-out ${i * 0.08}s infinite` : "none",
            transformOrigin: "bottom",
          }}
        />
      ))}
    </span>
  );
}

/**
 * The landing page's sample: a real illustrated book (art and narration made with the
 * app's own pipeline). Press Listen and the narrator reads, turning each page.
 */
export function ShowcaseBook() {
  const pages = SHOWCASE_BOOK.pages;
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const audio = useRef<HTMLAudioElement | null>(null);
  const page = pages[index];

  useEffect(() => {
    const el = new Audio();
    el.preload = "auto";
    audio.current = el;
    const onTime = () => setProgress(el.duration ? el.currentTime / el.duration : 0);
    el.addEventListener("timeupdate", onTime);
    return () => {
      el.pause();
      el.removeEventListener("timeupdate", onTime);
    };
  }, []);

  // When a page finishes, turn to the next and keep reading.
  useEffect(() => {
    const el = audio.current;
    if (!el) return;
    const onEnded = () => {
      if (index + 1 < pages.length) {
        setIndex(index + 1);
      } else {
        setPlaying(false);
        setProgress(0);
      }
    };
    el.addEventListener("ended", onEnded);
    return () => el.removeEventListener("ended", onEnded);
  }, [index, pages.length]);

  // Load the page's narration whenever the page changes; play it if we are listening.
  useEffect(() => {
    const el = audio.current;
    if (!el) return;
    el.src = pages[index].audio;
    el.defaultPlaybackRate = el.playbackRate = paceFor(pages[index].text).rate;
    setProgress(0);
    if (playing) el.play().catch(() => setPlaying(false));
    // preload the next illustration so the turn is instant
    if (pages[index + 1]) new Image().src = pages[index + 1].image;
  }, [index]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = () => {
    const el = audio.current;
    if (!el) return;
    if (playing) {
      el.pause();
      setPlaying(false);
    } else {
      if (!el.src.endsWith(page.audio)) {
        el.src = page.audio;
        el.defaultPlaybackRate = el.playbackRate = paceFor(page.text).rate;
      }
      el.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    }
  };

  const go = (i: number) => setIndex(Math.max(0, Math.min(pages.length - 1, i)));
  const inking = playing && !!page.words;
  const liveWord = useLiveWord(audio.current, page.words, inking);
  const music = useBookMusic(SHOWCASE_BOOK.music, playing);
  const portrait = useCast().find((n) => n.slug === SHOWCASE_BOOK.narrator)?.portrait;

  const renderSpread = (i: number, ghost: boolean) => {
    const p = pages[i];
    const lay = LAYOUTS[i % LAYOUTS.length];
    const cs = i === 0 || pages[i - 1].chapter !== p.chapter;
    return (
            <PageLayout
              layout={lay}
              className="md:h-[560px]"
              art={
                <>
                  <img src={p.image} alt={p.prompt} className="absolute inset-0 h-full w-full object-cover" />
                  <div className="pointer-events-none absolute inset-0 shadow-[inset_0_0_0_1px_rgb(244_196_48/0.35),inset_0_0_80px_rgb(0_0_0/0.4)]" />
                  {/* what the model painted from this page */}
                  <div
                    className={`absolute top-3 z-40 w-[min(300px,80%)] translate-y-1 rounded-tight border border-white/15 bg-black/55 p-3 opacity-0 backdrop-blur-[6px] transition duration-500 ease-out group-hover:translate-y-0 group-hover:opacity-100 ${
                      freeSide(lay) === "right" ? "right-3" : "left-3"
                    }`}
                  >
                    <p className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-sun">
                      <Sparkles size={11} /> Painted from this page
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-[#fbf3dc]/90">{p.prompt}</p>
                  </div>
                </>
              }
              footer={
                <>
                  {/* narration progress along the foot of the page */}
                  <div className="relative h-0.5 bg-paper-ink/10">
                    <div className="h-full bg-sun transition-[width] duration-200" style={{ width: `${ghost ? 0 : progress * 100}%` }} />
                  </div>
                  <footer className="flex items-center justify-between px-8 py-3 font-mono text-[10px] uppercase tracking-[0.16em] text-paper-ink/50 sm:px-10">
                    <span>Sample book</span>
                    <span>
                      {i + 1} / {pages.length}
                    </span>
                  </footer>
                </>
              }
            >
              <div className="relative flex-1 px-8 py-9 sm:px-10">
                <p className="eyebrow !text-cobalt dark:!text-sun">{SHOWCASE_BOOK.title}</p>
                {cs && <h3 className="mt-3 text-2xl font-semibold tracking-[-0.02em]">{p.chapter}</h3>}
                <InkText
                  text={p.text}
                  live={ghost ? -1 : liveWord}
                  active={!ghost && inking}
                  dropCap={cs}
                  className="mt-5 text-[16.5px] leading-[1.8] text-paper-ink/90"
                />
              </div>
            </PageLayout>
    );
  };

  return (
    <div className="mx-auto max-w-5xl">
      <div className="relative [perspective:2400px]">
        <div className="pointer-events-none absolute inset-x-[8%] -bottom-8 h-20 rounded-[50%] bg-black/50 blur-3xl" />
        <div
          className="relative overflow-hidden rounded-minimal"
          style={{ boxShadow: "var(--shadow-float), 0 0 0 6px rgb(var(--canvas-2)), 0 0 0 7px rgb(var(--line)/.15)" }}
        >
          <PageTurner index={index} render={renderSpread} />
        </div>
      </div>

      {/* controls + the speaker */}
      <div className="mt-10 grid grid-cols-[minmax(0,1fr)] items-stretch gap-4 md:grid-cols-[minmax(0,1fr)_auto]">
        <div className="card flex items-center gap-4 p-4">
          <span className="relative">
            <span
              className={`absolute -inset-1.5 rounded-full border-2 border-dashed border-sun/50 ${playing ? "animate-swirl [animation-duration:8s]" : ""}`}
            />
            {portrait ? (
              <img src={portrait} alt="Aldous" className="h-12 w-12 rounded-full object-cover ring-1 ring-sky/40" />
            ) : (
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[radial-gradient(circle_at_35%_30%,#2552a6,#0a1a48)] ring-1 ring-sky/40">
                <VoiceSwirlIcon size={28} />
              </span>
            )}
          </span>
          <div className="min-w-0 flex-1">
            <p className="eyebrow">Narrated by</p>
            <p className="mt-0.5 flex items-center gap-2 font-semibold tracking-tight">
              {NARRATOR.name}
              <Speaking active={playing} />
            </p>
            <p className="truncate text-xs text-muted">
              {NARRATOR.description} · {NARRATOR.accent} · {NARRATOR.model}
            </p>
          </div>
          <p className="hidden max-w-[220px] text-xs leading-relaxed text-muted lg:block">
            One of four house narrators. Or design a voice from a sentence, or clone your own.
          </p>
        </div>

        <div className="card flex flex-wrap items-center gap-2 p-3">
          <MusicControl music={music} />
          <button className="btn-outline !px-2.5" onClick={() => go(index - 1)} disabled={index === 0} aria-label="Previous page">
            <ChevronLeft size={16} />
          </button>
          <button className="btn-primary min-w-[120px] !py-2.5" onClick={toggle}>
            {playing ? <Pause size={15} /> : <Play size={15} />}
            {playing ? "Pause" : "Listen"}
          </button>
          <button className="btn-outline !px-2.5" onClick={() => go(index + 1)} disabled={index >= pages.length - 1} aria-label="Next page">
            <ChevronRight size={16} />
          </button>
          <div className="ml-2 flex gap-1.5">
            {pages.map((_, i) => (
              <button
                key={i}
                onClick={() => go(i)}
                aria-label={`Page ${i + 1}`}
                className={`h-1.5 rounded-full transition-all duration-500 ${i === index ? "w-6 bg-sun" : "w-1.5 bg-ink/25 hover:bg-ink/50"}`}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
