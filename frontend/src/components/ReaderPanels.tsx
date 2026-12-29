import { Check, ChevronDown, Moon, Music, Pause, Play, Type, Volume2, VolumeX, Plus } from "lucide-react";
import { Link } from "react-router-dom";
import { useEffect, useState, type ReactNode } from "react";
import type { Book, HouseVoice, MyVoice } from "../lib/api";
import type { ReaderPrefs } from "../lib/readerPrefs";
import { MUSIC_TRACKS, type BookMusicState } from "./BookMusic";
import { useVoicePreview } from "./NarratorCard";
import { VoiceSwirlIcon } from "./VGIcons";

// ------------------------------------------------------------------ small parts

export function Panel({ title, icon, aside, children, className = "" }: { title: string; icon?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`glass rounded-minimal p-4 shadow-depth ${className}`}>
      <header className="mb-4 flex items-center gap-2">
        {icon && <span className="text-sun">{icon}</span>}
        <h2 className="eyebrow flex-1">{title}</h2>
        {aside}
      </header>
      {children}
    </section>
  );
}

export function Switch({ on, onChange, label, hint }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <button role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex w-full items-start gap-3 py-1.5 text-left">
      <span className="min-w-0 flex-1">
        <span className="block text-sm">{label}</span>
        {hint && <span className="block text-[11px] leading-snug text-muted">{hint}</span>}
      </span>
      <span className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition ${on ? "bg-sun" : "bg-ink/15"}`}>
        <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${on ? "left-[18px]" : "left-0.5"}`} />
      </span>
    </button>
  );
}

export function Segmented<T extends string | number>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="flex gap-1 rounded-tight bg-ink/[0.06] p-1">
      {options.map((o) => (
        <button
          key={String(o.value)}
          onClick={() => onChange(o.value)}
          className={`flex-1 rounded-[3px] px-1.5 py-1.5 text-xs font-medium transition ${value === o.value ? "bg-sun text-night shadow-depth" : "text-muted hover:text-ink"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <div>
    <p className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-muted">{label}</p>
    {children}
  </div>
);

// ------------------------------------------------------------------ contents

/** The side column: chapters, each with its pages, and how far the reader has got. */
export function ContentsPanel({ book, index, onGo, playing }: { book: Book; index: number; onGo: (i: number) => void; playing: boolean }) {
  const current = book.pages[index]?.chapter_index ?? 0;
  const [open, setOpen] = useState<Set<number>>(() => new Set([current]));
  useEffect(() => setOpen((o) => (o.has(current) ? o : new Set(o).add(current))), [current]);
  const pct = Math.round(((index + 1) / Math.max(book.pages.length, 1)) * 100);

  return (
    <Panel title="Contents" aside={<span className="font-mono text-[10px] text-muted">{pct}%</span>}>
      <span className="mb-4 block h-1 overflow-hidden rounded-full bg-ink/10">
        <span className="block h-full rounded-full bg-sun transition-all duration-500" style={{ width: `${pct}%` }} />
      </span>
      <nav data-lenis-prevent className="-mx-1 max-h-[calc(100vh-260px)] space-y-0.5 overflow-y-auto pr-1">
        {book.chapters.map((title, ci) => {
          const pages = book.pages.filter((p) => p.chapter_index === ci);
          const isOpen = open.has(ci);
          const done = pages.length > 0 && pages[pages.length - 1].index < index;
          return (
            <div key={ci}>
              <button
                onClick={() => {
                  setOpen((o) => {
                    const n = new Set(o);
                    if (n.has(ci)) n.delete(ci);
                    else n.add(ci);
                    return n;
                  });
                  if (ci !== current && pages[0]) onGo(pages[0].index);
                }}
                className={`flex w-full items-center gap-2 rounded-tight px-2 py-2 text-left text-sm transition hover:bg-ink/[0.07] ${ci === current ? "font-medium text-ink" : "text-muted"}`}
              >
                <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[9px] ${done ? "bg-sun text-night" : ci === current ? "ring-1 ring-sun text-sun" : "ring-1 ring-line/25"}`}>
                  {done ? <Check size={11} /> : ci + 1}
                </span>
                <span className="min-w-0 flex-1 truncate">{title}</span>
                <ChevronDown size={13} className={`shrink-0 transition ${isOpen ? "rotate-180" : ""}`} />
              </button>
              {isOpen && (
                <div className="mb-1 ml-[18px] space-y-0.5 border-l border-line/15 pl-2">
                  {pages.map((p) => (
                    <button
                      key={p.index}
                      onClick={() => onGo(p.index)}
                      className={`flex w-full items-center gap-2.5 rounded-tight p-1 text-left transition hover:bg-ink/[0.07] ${p.index === index ? "bg-sun/10" : ""}`}
                    >
                      <span className="relative h-8 w-12 shrink-0 overflow-hidden rounded-[3px] bg-ink/10">
                        {p.image_url && <img src={p.image_url} alt="" loading="lazy" className="h-full w-full object-cover" />}
                        {p.index === index && playing && (
                          <span className="absolute inset-0 flex items-center justify-center bg-black/40">
                            <Volume2 size={12} className="text-sun" />
                          </span>
                        )}
                      </span>
                      <span className={`min-w-0 flex-1 truncate text-xs ${p.index === index ? "text-ink" : "text-muted"}`}>
                        <span className="mr-1.5 font-mono text-[10px] text-sun">{p.index + 1}</span>
                        {p.text.slice(0, 60)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </nav>
    </Panel>
  );
}

// ------------------------------------------------------------------ narration

const SPEEDS = [0.75, 0.9, 1, 1.15, 1.3, 1.5];
export type Sleep = "off" | "chapter" | 15 | 30;

export function NarrationPanel({
  prefs,
  update,
  paceLabel,
  narrator,
  cast,
  mine,
  selectedVoice,
  onPickVoice,
  savingVoice,
  sleep,
  onSleep,
  sleepLeft,
}: {
  prefs: ReaderPrefs;
  update: (p: Partial<ReaderPrefs>) => void;
  paceLabel: string;
  /** a fixed narrator (Library books and shared links show who reads, without a choice) */
  narrator?: { name: string; tagline?: string; portrait?: string };
  cast?: HouseVoice[];
  mine?: MyVoice[];
  selectedVoice?: string;
  onPickVoice?: (voiceId: string) => void;
  savingVoice?: boolean;
  sleep: Sleep;
  onSleep: (s: Sleep) => void;
  sleepLeft: string | null;
}) {
  const preview = useVoicePreview();
  return (
    <Panel title="Narration" icon={<VoiceSwirlIcon size={16} />} aside={savingVoice ? <span className="text-[11px] text-muted">Saving</span> : undefined}>
      <div className="space-y-4">
        {onPickVoice && cast ? (
          <Field label="Narrator">
            <div className="grid grid-cols-4 gap-2">
              {cast.map((v) => {
                const sel = v.voice_id === selectedVoice;
                return (
                  <div key={v.voice_id} className="relative">
                    <button
                      onClick={() => onPickVoice(v.voice_id)}
                      title={`${v.name}, ${v.tagline}`}
                      className={`block w-full overflow-hidden rounded-tight ring-2 transition ${sel ? "ring-sun" : "ring-transparent hover:ring-sun/40"}`}
                    >
                      {v.portrait ? <img src={v.portrait} alt="" className="aspect-[3/4] w-full object-cover" /> : <span className="block aspect-[3/4] bg-ink/10" />}
                      <span className="block truncate bg-black/50 px-1 py-0.5 text-center text-[11px] text-[#fbf3dc]">{v.name}</span>
                    </button>
                    <button
                      onClick={() => preview.toggle(v.voice_id, v.preview_url)}
                      aria-label={`Hear ${v.name}`}
                      className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/55 text-[#fbf3dc] backdrop-blur"
                    >
                      {preview.playing === v.voice_id ? <Pause size={10} /> : <Play size={10} />}
                    </button>
                  </div>
                );
              })}
              <Link
                to="/voice?make=design"
                title="Make your own narrator"
                aria-label="Make your own narrator"
                className="flex aspect-[3/4] flex-col items-center justify-center gap-1.5 rounded-tight border-2 border-dashed border-sun/45 text-sun transition hover:border-sun hover:bg-sun/[0.08]"
              >
                <Plus size={22} strokeWidth={2.5} />
                <span className="text-[10px] font-medium text-muted">Your own</span>
              </Link>
            </div>
            {mine && mine.length > 0 && (
              <select
                value={mine.some((m) => m.voice_id === selectedVoice) ? selectedVoice : ""}
                onChange={(e) => e.target.value && onPickVoice(e.target.value)}
                className="mt-2 w-full rounded-tight border border-line/15 bg-canvas/60 px-2 py-1.5 text-sm"
              >
                <option value="">Or one of your own voices...</option>
                {mine.map((m) => (
                  <option key={m.voice_id} value={m.voice_id}>
                    {m.name} ({m.kind})
                  </option>
                ))}
              </select>
            )}
          </Field>
        ) : (
          narrator && (
            <div className="flex items-center gap-3">
              {narrator.portrait ? (
                <img src={narrator.portrait} alt="" className="h-11 w-11 rounded-full object-cover ring-1 ring-sky/40" />
              ) : (
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[radial-gradient(circle_at_35%_30%,#2552a6,#0a1a48)]">
                  <VoiceSwirlIcon size={24} />
                </span>
              )}
              <span className="leading-tight">
                <span className="block font-medium">{narrator.name}</span>
                {narrator.tagline && <span className="block text-xs text-muted">{narrator.tagline}</span>}
              </span>
            </div>
          )
        )}

        <Field label="Speed">
          <Segmented options={SPEEDS.map((s) => ({ value: s, label: `${s}x` }))} value={prefs.speed} onChange={(speed) => update({ speed })} />
        </Field>

        <div className="divide-y divide-line/10">
          <Switch
            on={prefs.pace === "tone"}
            onChange={(v) => update({ pace: v ? "tone" : "steady" })}
            label="Match the tone"
            hint={prefs.pace === "tone" ? `Slower when calm, faster in action. This page: ${paceLabel}.` : "One speed for every page."}
          />
          <Switch on={prefs.glow} onChange={(glow) => update({ glow })} label="Light up each word" hint="The ink glows as it is read." />
          <Switch on={prefs.autoTurn} onChange={(autoTurn) => update({ autoTurn })} label="Turn pages by itself" hint="Keep reading to the end of the book." />
          <Switch on={prefs.nextBook} onChange={(nextBook) => update({ nextBook })} label="Then start the next book" hint="Loaded while the last page is read." />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Pause between pages">
            <Segmented
              options={[
                { value: 0, label: "None" },
                { value: 0.6, label: "Short" },
                { value: 2, label: "Long" },
              ]}
              value={prefs.gap}
              onChange={(gap) => update({ gap })}
            />
          </Field>
          <Field label={sleepLeft ? `Sleep timer · ${sleepLeft}` : "Sleep timer"}>
            <select
              value={String(sleep)}
              onChange={(e) => onSleep((["off", "chapter"].includes(e.target.value) ? e.target.value : Number(e.target.value)) as Sleep)}
              className="w-full rounded-tight border border-line/15 bg-canvas/60 px-2 py-1.5 text-xs"
            >
              <option value="off">Off</option>
              <option value="chapter">End of chapter</option>
              <option value="15">15 minutes</option>
              <option value="30">30 minutes</option>
            </select>
          </Field>
        </div>
        {sleep !== "off" && (
          <p className="flex items-center gap-1.5 text-[11px] text-muted">
            <Moon size={11} className="text-sun" /> The narrator will stop {sleep === "chapter" ? "when this chapter ends" : `in ${sleepLeft ?? `${sleep} min`}`}.
          </p>
        )}
      </div>
    </Panel>
  );
}

// ------------------------------------------------------------------ music

export function MusicPanel({ music }: { music: BookMusicState }) {
  const tracks = [
    ...(music.hasBookTheme || music.bookPending ? [{ id: "book", name: "This book's theme", mood: music.bookPending ? "Being composed..." : "Composed for this book" }] : []),
    ...MUSIC_TRACKS,
  ];
  return (
    <Panel
      title="Music"
      icon={<Music size={15} />}
      aside={
        <button onClick={music.toggle} className="btn-ghost !px-2 !py-1 text-xs" aria-label={music.enabled ? "Turn the music off" : "Turn the music on"}>
          {music.enabled ? <Volume2 size={14} className="text-sun" /> : <VolumeX size={14} />}
          {music.enabled ? "On" : "Off"}
        </button>
      }
    >
      <div className={`space-y-4 transition ${music.enabled ? "" : "opacity-50"}`}>
        <Field label={`Volume · ${Math.round(music.volume * 100)}% of the voice`}>
          <div className="flex items-center gap-3">
            <VolumeX size={13} className="shrink-0 text-muted" />
            <input type="range" min={0} max={100} value={Math.round(music.volume * 100)} onChange={(e) => music.setVolume(Number(e.target.value) / 100)} aria-label="Music volume" />
            <Volume2 size={13} className="shrink-0 text-muted" />
          </div>
        </Field>
        <Field label="Theme">
          <div className="space-y-1">
            {tracks.map((t) => {
              const sel = music.track === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => music.setTrack(t.id)}
                  className={`flex w-full items-center gap-3 rounded-tight border px-3 py-2 text-left transition ${sel ? "border-sun bg-sun/10" : "border-transparent hover:bg-ink/[0.06]"}`}
                >
                  <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${sel ? "bg-sun text-night" : "bg-ink/10 text-muted"}`}>
                    {sel && music.on ? <Volume2 size={13} /> : <Music size={13} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{t.name}</span>
                    <span className="block truncate text-[11px] text-muted">{t.mood}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </Field>
      </div>
    </Panel>
  );
}

// ------------------------------------------------------------------ text and layout

const LAYOUTS: { value: ReaderPrefs["layout"]; label: string; short: string; hint: string }[] = [
  { value: "auto", short: "Mix", label: "Surprise me", hint: "A new arrangement each page" },
  { value: "spread", short: "Split", label: "Side by side", hint: "Picture and words" },
  { value: "panel", short: "Float", label: "Floating page", hint: "Words on parchment" },
  { value: "veil", short: "Overlay", label: "On the picture", hint: "Written onto the art" },
];

export function TextPanel({ prefs, update }: { prefs: ReaderPrefs; update: (p: Partial<ReaderPrefs>) => void }) {
  return (
    <Panel title="Text and layout" icon={<Type size={15} />}>
      <div className="space-y-4">
        <Field label="Layout">
          <div className="flex gap-1.5">
            {LAYOUTS.map((o) => (
              <button
                key={o.value}
                onClick={() => update({ layout: o.value })}
                title={`${o.label}: ${o.hint}`}
                aria-label={o.label}
                aria-pressed={prefs.layout === o.value}
                className={`flex-1 rounded-tight border p-1.5 transition ${prefs.layout === o.value ? "border-sun bg-sun/10" : "border-line/15 hover:border-sun/50"}`}
              >
                <LayoutGlyph layout={o.value} />
                <span className="mt-1 block truncate text-center text-[10px] font-medium">{o.short}</span>
              </button>
            ))}
          </div>
        </Field>
        <Field label="Page shape">
          <Segmented
            options={[
              { value: "auto", label: "Auto" },
              { value: "landscape", label: "Landscape" },
              { value: "portrait", label: "Portrait" },
            ]}
            value={prefs.shape}
            onChange={(shape) => update({ shape })}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Text size">
            <Segmented
              options={[
                { value: "s", label: "S" },
                { value: "m", label: "M" },
                { value: "l", label: "L" },
              ]}
              value={prefs.size}
              onChange={(size) => update({ size })}
            />
          </Field>
          <Field label="Typeface">
            <Segmented
              options={[
                { value: "sans", label: "Modern" },
                { value: "serif", label: "Classic" },
              ]}
              value={prefs.font}
              onChange={(font) => update({ font })}
            />
          </Field>
        </div>
        <Field label={`Backdrop behind the words · ${Math.round(prefs.backdrop * 100)}%`}>
          {/* only the overlay layouts lay words over the picture */}
          <div className={`flex items-center gap-3 transition ${prefs.layout === "spread" ? "opacity-50" : ""}`}>
            <span className="shrink-0 text-[11px] text-muted">Sheer</span>
            <input
              type="range"
              min={30}
              max={100}
              value={Math.round(prefs.backdrop * 100)}
              onChange={(e) => update({ backdrop: Number(e.target.value) / 100 })}
              aria-label="Backdrop behind the words"
            />
            <span className="shrink-0 text-[11px] text-muted">Solid</span>
          </div>
          <p className="mt-1.5 text-[11px] text-muted">
            {prefs.layout === "spread" ? "For the Float and Overlay layouts, where words sit on the picture." : "Lower it to see more of the picture through the words."}
          </p>
        </Field>
      </div>
    </Panel>
  );
}

/** A tiny drawing of each layout: picture in blue, words as lines. */
function LayoutGlyph({ layout }: { layout: ReaderPrefs["layout"] }) {
  const lines = (x: number, y: number, w: number, c = "rgb(var(--ink)/.45)") => (
    <g stroke={c} strokeWidth="1.6" strokeLinecap="round">
      {[0, 5, 10, 15].map((d, i) => (
        <line key={d} x1={x} y1={y + d} x2={x + (i === 3 ? w * 0.6 : w)} y2={y + d} />
      ))}
    </g>
  );
  return (
    <svg viewBox="0 0 64 36" className="h-5 w-full" aria-hidden>
      <rect width="64" height="36" rx="3" fill="rgb(var(--ink)/.06)" />
      {layout === "spread" && (
        <>
          <rect width="32" height="36" rx="3" fill="#2552a6" />
          {lines(37, 10, 22)}
        </>
      )}
      {layout === "panel" && (
        <>
          <rect width="64" height="36" rx="3" fill="#2552a6" />
          <rect x="34" y="5" width="25" height="26" rx="2" fill="#f4ecd8" />
          {lines(38, 11, 17, "rgba(30,30,50,.5)")}
        </>
      )}
      {layout === "veil" && (
        <>
          <rect width="64" height="36" rx="3" fill="#2552a6" />
          <rect width="34" height="36" rx="3" fill="rgba(5,10,30,.55)" />
          {lines(6, 10, 22, "rgba(251,243,220,.8)")}
        </>
      )}
      {layout === "auto" && (
        <>
          <rect width="20" height="36" rx="3" fill="#2552a6" />
          <rect x="44" width="20" height="36" rx="3" fill="#2552a6" opacity=".6" />
          {lines(24, 10, 16)}
        </>
      )}
    </svg>
  );
}
