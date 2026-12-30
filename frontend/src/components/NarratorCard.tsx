import { Check, Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { HouseVoice } from "../lib/api";
import { api } from "../lib/api";
// The house narrators, built in so the cast always shows, even before (or without) the API. A copy of the public
// fields of backend/app/narrators.json; the API's answer, when it comes, updates it.
import builtIn from "../narrators.json";

let castRequest: Promise<HouseVoice[]> | null = null;

function shuffle<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// a fresh order on each visit (Fisher-Yates), kept for the rest of it
const order = shuffle((builtIn as HouseVoice[]).map((v) => v.voice_id));
const inOrder = (voices: HouseVoice[]) =>
  [...voices].sort((a, b) => (order.indexOf(a.voice_id) + 1 || 99) - (order.indexOf(b.voice_id) + 1 || 99));
let latest: HouseVoice[] = inOrder(builtIn as HouseVoice[]);

/** The house narrators: shown at once from the built-in list, then refreshed from the API (once per page load). */
export function useCast() {
  const [cast, setCast] = useState<HouseVoice[]>(latest);
  useEffect(() => {
    castRequest ??= api.get<HouseVoice[]>("/voices/narrators").then((voices) => {
      if (voices.length) latest = inOrder(voices);
      return latest;
    }).catch(() => {
      castRequest = null; // try again on the next page that needs it
      return latest;
    });
    castRequest.then(setCast);
  }, []);
  return cast;
}

let current: HTMLAudioElement | null = null;

/** Plays one narrator's sample at a time across the whole page. */
function usePreview(url: string) {
  const [playing, setPlaying] = useState(false);
  const el = useRef<HTMLAudioElement | null>(null);
  useEffect(() => () => el.current?.pause(), []);
  const toggle = () => {
    if (!el.current) {
      el.current = new Audio(url);
      el.current.addEventListener("ended", () => setPlaying(false));
      el.current.addEventListener("pause", () => setPlaying(false));
      el.current.addEventListener("play", () => setPlaying(true));
    }
    if (playing) return el.current.pause();
    if (current && current !== el.current) current.pause();
    current = el.current;
    el.current.currentTime = 0;
    el.current.play().catch(() => {});
  };
  return { playing, toggle };
}

/** Samples for a row of voices: one plays at a time, `playing` names whose. */
export function useVoicePreview() {
  const [playing, setPlaying] = useState<string | null>(null);
  const el = useRef<HTMLAudioElement | null>(null);
  useEffect(() => () => el.current?.pause(), []);
  const toggle = (id: string, url: string) => {
    if (playing === id) {
      el.current?.pause();
      return setPlaying(null);
    }
    el.current?.pause();
    if (current) current.pause();
    const a = new Audio(url);
    a.addEventListener("ended", () => setPlaying(null));
    el.current = current = a;
    a.play().then(() => setPlaying(id)).catch(() => setPlaying(null));
  };
  return { playing, toggle };
}

/**
 * A voice actor: painted portrait, persona, the books they suit and a sample.
 * With onSelect it becomes a choice (selected shows a gold ring).
 */
export function NarratorCard({
  voice,
  selected,
  onSelect,
  compact,
}: {
  voice: HouseVoice;
  selected?: boolean;
  onSelect?: () => void;
  compact?: boolean;
}) {
  const { playing, toggle } = usePreview(voice.preview_url);
  const Tag = onSelect ? "button" : "div";
  return (
    <Tag
      onClick={onSelect}
      className={`group relative flex h-full flex-col overflow-hidden rounded-minimal border text-left transition duration-500 ease-out ${
        selected
          ? "border-sun shadow-lift ring-2 ring-sun/60 -translate-y-1"
          : "border-line/15 shadow-depth hover:-translate-y-1 hover:border-sun/50 hover:shadow-lift"
      } bg-panel/70 backdrop-blur-[12.5px]`}
    >
      <div className={`relative overflow-hidden ${compact ? "aspect-[4/3]" : "aspect-[4/5]"}`}>
        {voice.portrait && (
          <img
            src={voice.portrait}
            alt={`${voice.name}, ${voice.tagline}`}
            loading="lazy"
            className="absolute inset-0 h-full w-full object-cover saturate-[.85] transition duration-700 ease-out group-hover:scale-[1.04] group-hover:saturate-[1.1]"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#050b1f] via-[#050b1f]/20 to-transparent" />
        <span
          role="button"
          tabIndex={0}
          onClick={(e) => {
            e.stopPropagation();
            toggle();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              e.stopPropagation();
              toggle();
            }
          }}
          aria-label={`${playing ? "Stop" : "Hear"} ${voice.name}`}
          className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-black/50 text-[#fbf3dc] ring-1 ring-white/20 backdrop-blur transition hover:bg-sun hover:text-night"
        >
          {playing ? <Pause size={14} /> : <Play size={14} className="translate-x-px" />}
        </span>
        {playing && <span className="absolute right-2 top-2 h-11 w-11 animate-swirl rounded-full border-2 border-dashed border-sun/70 [animation-duration:6s]" />}
        {selected && (
          <span className="absolute left-3 top-3 flex h-7 w-7 items-center justify-center rounded-full bg-sun text-night shadow-lift">
            <Check size={14} />
          </span>
        )}
        <div className={`absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#030818] via-[#030818]/85 to-transparent text-[#fbf3dc] ${compact ? "px-3 pb-3 pt-8" : "p-4 pt-10"}`}>
          <p className={`font-mono uppercase text-sun ${compact ? "truncate text-[9px] tracking-[0.12em]" : "text-[10px] tracking-[0.16em]"}`}>{voice.tagline}</p>
          <p className="mt-1 text-xl font-semibold tracking-tight">{voice.name}</p>
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        {!compact && <p className="text-sm leading-relaxed text-muted">{voice.persona}</p>}
        <div className="mt-auto flex flex-wrap gap-1.5">
          {(compact ? voice.traits : voice.best_for)?.map((t) => (
            <span key={t} className="rounded-full border border-line/15 px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] text-muted">
              {t}
            </span>
          ))}
        </div>
      </div>
    </Tag>
  );
}
