import { Check, ChevronDown, Music, Volume1, Volume2, VolumeX } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";

// Music on or off. Remembered per book only for the reader's own books (rememberOff): on the landing
// page and the Library, turning it off lasts while the book is open, and it plays again next time.
const PREF = (key: string) => `magicreader_music_${key}`;
const VOLUME = "magicreader_music_volume";
const TRACK = (key: string) => `magicreader_music_track_${key}`;

/** Music starts quietly, at 15% of the narrator's volume (the voice always plays at full). */
export const MUSIC_LEVEL = 0.15;

export type MusicTrack = { id: string; name: string; mood: string; url: string };

/** Themes anyone can pick for any book, besides the book's own composed theme. */
export const MUSIC_TRACKS: MusicTrack[] = [
  { id: "starlit", name: "Starlit hush", mood: "Celesta and harp, dreamy", url: "/showcase/music.mp3" },
  { id: "sunlit", name: "Sunlit morning", mood: "Guitar and piano, hopeful", url: "/featured/sunflowers-for-theo/music.mp3" },
  { id: "midnight", name: "Midnight road", mood: "Muted trumpet, brushed drums", url: "/featured/the-cypress-road/music.mp3" },
  { id: "storm", name: "Storm in the wheat", mood: "Fiddle and accordion, playful", url: "/featured/wheat-and-wind/music.mp3" },
];

/**
 * Music under the narration. The book's own theme plays by default, or one of
 * MUSIC_TRACKS (the choice is kept per book). The volume is a share of the voice's
 * volume. With autoplay it starts as the book opens; browsers may hold sound back
 * until the first click or key press, and then it starts on that.
 * Once the narration has been played, the music follows it: it plays while the
 * narrator reads and fades out and pauses when the narration is paused or stopped.
 */
export function useBookMusic(bookUrl: string | null | undefined, narrating: boolean, key = "default", bookPending = false, autoplay = false, rememberOff = false) {
  const saved = () => !rememberOff || localStorage.getItem(PREF(key)) !== "off";
  const [on, setOn] = useState(saved);
  // another book: its own setting
  useEffect(() => setOn(saved()), [key]); // only when the book changes
  const [volume, setVolumeState] = useState(() => {
    const v = Number(localStorage.getItem(VOLUME));
    return localStorage.getItem(VOLUME) !== null && v >= 0 && v <= 1 ? v : MUSIC_LEVEL;
  });
  const [track, setTrackState] = useState<string>(() => localStorage.getItem(TRACK(key)) ?? "book");
  const [started, setStarted] = useState(autoplay);
  // true once the narration has played: from then on the music follows play and pause
  const [narrated, setNarrated] = useState(false);
  const el = useRef<HTMLAudioElement | null>(null);
  const target = useRef(volume);
  target.current = volume;

  // "book" falls back to the first theme when a book has no music of its own (and none coming)
  const chosen = track === "book" && !bookUrl && !bookPending ? MUSIC_TRACKS[0].id : track;
  const url = chosen === "book" ? bookUrl ?? null : MUSIC_TRACKS.find((t) => t.id === chosen)?.url ?? null;

  useEffect(() => {
    if (!url) return;
    const a = new Audio(url);
    a.loop = true;
    a.volume = 0;
    a.preload = "auto";
    el.current = a;
    return () => {
      // stop it for good: no source left, so nothing can start it again
      a.pause();
      a.removeAttribute("src");
      a.load();
      el.current = null;
    };
  }, [url]);

  useEffect(() => {
    if (!narrating) return;
    setStarted(true);
    setNarrated(true);
  }, [narrating]);

  const playing = on && started && (!narrated || narrating);

  useEffect(() => {
    const a = el.current;
    if (!a) return;
    if (!playing) {
      // paused or turned off: a short fade, then pause
      if (a.paused) return;
      const fade = setInterval(() => {
        a.volume = Math.max(0, a.volume - 0.02);
        if (a.volume <= 0) {
          clearInterval(fade);
          a.pause();
        }
      }, 30);
      return () => clearInterval(fade);
    }
    // This run ends when the music is switched, turned off or closed. A play() still
    // pending then fails, and must not leave a retry behind that restarts this track.
    let live = true;
    const retry = () => {
      if (live && el.current === a) a.play().catch(() => {});
    };
    // browsers may hold sound back until the first click or key press: start then
    a.play().catch((err: DOMException) => {
      if (!live || err?.name !== "NotAllowedError") return;
      window.addEventListener("pointerdown", retry, { once: true });
      window.addEventListener("keydown", retry, { once: true });
    });
    // ease toward the chosen level, and keep following the slider
    const step = setInterval(() => {
      const d = target.current - a.volume;
      // a slow swell in, so it never arrives loudly
      a.volume = Math.abs(d) < 0.005 ? target.current : Math.min(1, Math.max(0, a.volume + Math.sign(d) * Math.min(Math.abs(d), 0.004)));
    }, 50);
    return () => {
      live = false;
      clearInterval(step);
      window.removeEventListener("pointerdown", retry);
      window.removeEventListener("keydown", retry);
    };
  }, [playing, url]);

  /** Start the music now, inside a click, so the browser lets it play (it swells in from silence). */
  const start = () => {
    setStarted(true);
    const a = el.current;
    if (a && on) a.play().catch(() => {});
  };
  const toggle = () => {
    setStarted(true);
    setOn((v) => {
      if (rememberOff) localStorage.setItem(PREF(key), v ? "off" : "on");
      return !v;
    });
  };
  const setVolume = (v: number) => {
    setStarted(true);
    localStorage.setItem(VOLUME, String(v));
    setVolumeState(v);
  };
  const setTrack = (id: string) => {
    setStarted(true);
    if (!on) {
      setOn(true);
      if (rememberOff) localStorage.setItem(PREF(key), "on");
    }
    localStorage.setItem(TRACK(key), id);
    setTrackState(id);
  };

  return {
    start,
    available: !!url || bookPending,
    on: playing && !!url,
    enabled: on,
    toggle,
    volume,
    setVolume,
    track: chosen,
    setTrack,
    hasBookTheme: !!bookUrl,
    bookPending,
  };
}

export type BookMusicState = ReturnType<typeof useBookMusic>;

/** A compact control: turns the music on or off. */
export function MusicControl({ music }: { music: BookMusicState }) {
  if (!music.available) return null;
  return (
    <button
      className={`btn-ghost !px-2.5 ${music.on ? "text-sun" : ""}`}
      onClick={music.toggle}
      aria-label={music.enabled ? "Turn the music off" : "Turn the music on"}
      title={music.enabled ? `Music on (${Math.round(music.volume * 100)}% of the voice)` : "Music off"}
    >
      {music.enabled ? <Music size={15} /> : <VolumeX size={15} />}
    </button>
  );
}

/** A small dropdown that closes on an outside click or Escape. */
function Dropdown({ label, children, width = "w-64", disabled }: { label: ReactNode; children: (close: () => void) => ReactNode; width?: string; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  return (
    <div ref={box} className="relative">
      <button
        className={`flex items-center gap-2 rounded-tight border px-3 py-1.5 text-sm transition ${open ? "border-sun bg-sun/10" : "border-line/20 hover:border-sun/50"} disabled:opacity-50`}
        onClick={() => setOpen((o) => !o)}
        disabled={disabled}
        aria-expanded={open}
      >
        {label}
        <ChevronDown size={13} className={`text-muted transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <div className={`card !bg-panel absolute bottom-full left-0 z-50 mb-2 p-1.5 shadow-float sm:bottom-auto sm:top-full sm:mb-0 sm:mt-2 ${width}`}>{children(() => setOpen(false))}</div>}
    </div>
  );
}

/** The music bar under the narration player: pick the theme, set its volume, or turn it off. */
export function MusicBar({ music }: { music: BookMusicState }) {
  if (!music.available) return null;
  const tracks = [
    ...(music.hasBookTheme || music.bookPending ? [{ id: "book", name: "This book's theme", mood: music.bookPending ? "Being composed..." : "Composed for this book" }] : []),
    ...MUSIC_TRACKS,
  ];
  const current = tracks.find((t) => t.id === music.track) ?? tracks[0];
  const pct = Math.round(music.volume * 100);
  const VolIcon = !music.enabled || pct === 0 ? VolumeX : pct < 40 ? Volume1 : Volume2;

  return (
    <div className="glass flex flex-wrap items-center gap-2 rounded-minimal px-2.5 py-2 shadow-depth">
      <button
        className={`flex h-9 w-9 items-center justify-center rounded-full transition ${music.on ? "bg-sun/15 text-sun" : "text-muted hover:text-ink"}`}
        onClick={music.toggle}
        aria-label={music.enabled ? "Turn the music off" : "Turn the music on"}
        title={music.enabled ? "Music on" : "Music off"}
      >
        {music.enabled ? <Music size={16} className={music.on ? "animate-pulse" : ""} /> : <VolumeX size={16} />}
      </button>
      <span className="mr-1 font-mono text-[9px] uppercase tracking-[0.16em] text-muted">Music</span>

      <Dropdown
        label={
          <span className="max-w-[12rem] truncate">
            <span className="text-muted">Theme · </span>
            {current?.name}
          </span>
        }
      >
        {(close) =>
          tracks.map((t) => {
            const sel = music.track === t.id;
            return (
              <button
                key={t.id}
                onClick={() => {
                  music.setTrack(t.id);
                  close();
                }}
                className={`flex w-full items-center gap-3 rounded-tight px-3 py-2 text-left transition ${sel ? "bg-sun/10" : "hover:bg-ink/[0.06]"}`}
              >
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${sel ? "bg-sun text-night" : "bg-ink/10 text-muted"}`}>
                  {sel ? <Check size={13} strokeWidth={3} /> : <Music size={13} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{t.name}</span>
                  <span className="block truncate text-[11px] text-muted">{t.mood}</span>
                </span>
              </button>
            );
          })
        }
      </Dropdown>

      <Dropdown
        width="w-72"
        disabled={!music.enabled}
        label={
          <span className="flex items-center gap-1.5">
            <VolIcon size={14} className="text-muted" />
            {pct}%
          </span>
        }
      >
        {() => (
          <div className="p-3">
            <p className="mb-3 text-xs text-muted">Music volume, as a share of the narrator's voice</p>
            <div className="flex items-center gap-3">
              <VolumeX size={13} className="shrink-0 text-muted" />
              <input type="range" min={0} max={100} value={pct} onChange={(e) => music.setVolume(Number(e.target.value) / 100)} aria-label="Music volume" />
              <Volume2 size={13} className="shrink-0 text-muted" />
            </div>
            <div className="mt-3 flex gap-1.5">
              {[5, 15, 30, 50].map((v) => (
                <button
                  key={v}
                  onClick={() => music.setVolume(v / 100)}
                  className={`flex-1 rounded-full border px-2 py-1 text-xs transition ${pct === v ? "border-sun bg-sun/15" : "border-line/20 hover:border-sun/50"}`}
                >
                  {v === 5 ? "Whisper" : v === 15 ? "Soft" : v === 30 ? "Present" : "Bold"}
                </button>
              ))}
            </div>
          </div>
        )}
      </Dropdown>
    </div>
  );
}
