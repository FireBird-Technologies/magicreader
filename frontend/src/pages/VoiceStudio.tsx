import { Check, Lock, Mic, Pause, Play, Plus, Search, Sparkles, Trash2, Upload, Wand2, X } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { UpgradeButton } from "../components/Shell";
import { api, type MyVoice, type PremadeVoice, type VoiceLibrary, type VoiceSettings } from "../lib/api";
import { useAuth } from "../lib/auth";
import { NarratorCard } from "../components/NarratorCard";

type Tab = "library" | "clone" | "design";

/** One shared player so only one preview plays at a time. */
function usePlayer() {
  const audio = useRef(new Audio());
  const [playingKey, setPlayingKey] = useState<string | null>(null);
  useEffect(() => {
    const el = audio.current;
    const done = () => setPlayingKey(null);
    el.addEventListener("ended", done);
    return () => {
      el.removeEventListener("ended", done);
      el.pause();
    };
  }, []);
  const play = async (key: string, src: string | (() => Promise<string>)) => {
    if (playingKey === key) {
      audio.current.pause();
      setPlayingKey(null);
      return;
    }
    setPlayingKey(key);
    audio.current.src = typeof src === "string" ? src : await src();
    await audio.current.play();
  };
  return { play, playingKey };
}

export default function VoiceStudio() {
  const [params] = useSearchParams();
  const [tab, setTab] = useState<Tab>(() => (params.get("make") === "design" ? "design" : params.get("make") === "clone" ? "clone" : "library"));
  const [lib, setLib] = useState<VoiceLibrary | null>(null);
  const [error, setError] = useState("");

  const load = () =>
    api
      .get<VoiceLibrary>("/voices")
      .then(setLib)
      .catch((e) => setError((e as Error).message));

  useEffect(() => {
    load();
  }, []);

  // short names for phones, where all three share one row
  const tabs: { id: Tab; label: string; short: string; icon: ReactNode }[] = [
    { id: "library", label: "Voices & settings", short: "Voices", icon: <Mic size={15} /> },
    { id: "clone", label: "Clone a voice", short: "Clone", icon: <Upload size={15} /> },
    { id: "design", label: "Design a voice", short: "Design", icon: <Wand2 size={15} /> },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 pb-24 pt-12">
      <div className="rise">
        <span className="eyebrow">The narrator</span>
        <h1 className="mt-3 text-4xl font-semibold tracking-[-0.03em] sm:text-5xl">Voice studio</h1>
        <p className="mt-3 text-muted">Choose who narrates your books, and how they sound.</p>
      </div>

      <div className="glass rise mt-8 flex max-w-full rounded-minimal p-1 shadow-depth sm:inline-flex" style={{ ["--d" as string]: "120ms" }}>
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-tight px-2 py-1.5 font-mono text-[10px] font-medium uppercase tracking-[0.1em] transition duration-300 sm:flex-none sm:gap-2 sm:px-3 sm:text-[11px] sm:tracking-[0.14em] ${
              tab === t.id ? "bg-sun text-night shadow-[0_6px_16px_-8px_rgb(201_142_28/0.9)]" : "text-muted hover:text-ink"
            }`}
          >
            {t.icon} <span className="sm:hidden">{t.short}</span>
            <span className="hidden sm:inline">{t.label}</span>
          </button>
        ))}
      </div>

      {error && <p className="mt-6 text-sm text-ember">{error}</p>}
      <div className="mt-8">
        {tab === "library" && (lib ? <LibraryTab lib={lib} reload={load} onCreate={setTab} /> : !error && <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <div key={i} className="placeholder aspect-[4/3]" />)}</div>)}
        {tab === "clone" && <CloneTab onCreated={() => { load(); setTab("library"); }} />}
        {tab === "design" && <DesignTab onCreated={() => { load(); setTab("library"); }} />}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ library + settings

const SLIDERS: { key: keyof VoiceSettings; label: string; hint: string; min: number; max: number; step: number }[] = [
  { key: "stability", label: "Stability", hint: "Lower is more expressive, higher is more consistent", min: 0, max: 1, step: 0.01 },
  { key: "similarity_boost", label: "Similarity", hint: "How closely to match the original voice", min: 0, max: 1, step: 0.01 },
  { key: "style", label: "Style exaggeration", hint: "Amplifies the voice's style; can reduce stability", min: 0, max: 1, step: 0.01 },
  { key: "speed", label: "Speed", hint: "Narration pace", min: 0.7, max: 1.2, step: 0.01 },
];

function LibraryTab({ lib, reload, onCreate }: { lib: VoiceLibrary; reload: () => void; onCreate: (tab: Tab) => void }) {
  const { refresh } = useAuth();
  const [selected, setSelected] = useState(lib.selected_voice_id);
  const [settings, setSettings] = useState<VoiceSettings>(lib.settings);
  const [sample, setSample] = useState("");
  const [saving, setSaving] = useState<"idle" | "saving" | "saved">("idle");
  const [previewing, setPreviewing] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const { play, playingKey } = usePlayer();
  const q = query.trim().toLowerCase();
  const library = lib.premade.filter((v) => !q || `${v.name} ${v.description}`.toLowerCase().includes(q));

  const dirty = selected !== lib.selected_voice_id || JSON.stringify(settings) !== JSON.stringify(lib.settings);

  const save = async () => {
    setSaving("saving");
    setError("");
    try {
      await api.put("/voices/selection", { voice_id: selected, settings });
      setSaving("saved");
      reload();
      refresh(); // the reader shows the narrator's name
      setTimeout(() => setSaving("idle"), 1500);
    } catch (e) {
      setError((e as Error).message);
      setSaving("idle");
    }
  };

  const testVoice = async () => {
    setPreviewing(true);
    setError("");
    try {
      await play("test", async () => {
        const blob = await api.blob("/voices/preview", {
          method: "POST",
          body: JSON.stringify({ voice_id: selected, settings, text: sample || undefined }),
        });
        return URL.createObjectURL(blob);
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPreviewing(false);
    }
  };

  const remove = async (v: MyVoice) => {
    if (!window.confirm(`Delete "${v.name}"? This cannot be undone.`)) return;
    await api.del(`/voices/${v.voice_id}`);
    reload();
  };

  const VoiceRow = ({ id, name, meta, previewUrl, onDelete }: { id: string; name: string; meta: string; previewUrl?: string | null; onDelete?: () => void }) => (
    <div
      onClick={() => setSelected(id)}
      className={`flex cursor-pointer items-center gap-3 rounded-minimal border px-3 py-2.5 transition duration-300 ease-out ${
        selected === id
          ? "border-sun/80 bg-sun/15 shadow-lift -translate-y-0.5"
          : "border-line/15 bg-panel/60 backdrop-blur-[12.5px] hover:-translate-y-0.5 hover:border-sun/50 hover:shadow-depth"
      }`}
    >
      <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${selected === id ? "border-sun bg-sun" : "border-line/40"}`}>
        {selected === id && <Check size={10} className="text-night" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{name}</p>
        <p className="truncate text-xs capitalize text-muted">{meta}</p>
      </div>
      {previewUrl && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            play(id, previewUrl);
          }}
          className="btn-ghost !p-1.5"
          aria-label={`Preview ${name}`}
        >
          {playingKey === id ? <Pause size={14} /> : <Play size={14} />}
        </button>
      )}
      {onDelete && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          className="btn-ghost !p-1.5 hover:!text-ember"
          aria-label={`Delete ${name}`}
        >
          <Trash2 size={14} />
        </button>
      )}
    </div>
  );

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="space-y-8">
        {lib.mine.length > 0 && (
          <section>
            <h2 className="label">Your voices</h2>
            <div className="grid gap-2 sm:grid-cols-2">
              {lib.mine.map((v) => (
                <VoiceRow key={v.voice_id} id={v.voice_id} name={v.name} meta={v.kind} onDelete={() => remove(v)} />
              ))}
            </div>
          </section>
        )}
        {lib.house.length > 0 && (
          <section>
            <h2 className="label">The cast</h2>
            {/* on wide screens the + stands as a slim column beside both rows of the cast */}
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-[repeat(3,minmax(0,1fr))_10.5rem]">
              {lib.house.map((v) => (
                <NarratorCard key={v.voice_id} voice={v} compact selected={selected === v.voice_id} onSelect={() => setSelected(v.voice_id)} />
              ))}
              <CreateTile onDesign={() => onCreate("design")} onClone={() => onCreate("clone")} />
            </div>
          </section>
        )}
        <section>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="label !mb-0">Library voices · {lib.premade.length} characters</h2>
            <label className="relative">
              <Search size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input
                className="input !w-56 !py-1.5 !pl-8 text-sm"
                placeholder="Search: british, female, calm..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
            {library.map((v) => (
              <LibraryCard
                key={v.voice_id}
                voice={v}
                selected={selected === v.voice_id}
                playing={playingKey === v.voice_id}
                onSelect={() => setSelected(v.voice_id)}
                onPlay={() => v.preview_url && play(v.voice_id, v.preview_url)}
              />
            ))}
          </div>
          {q && !library.length && <p className="mt-4 text-sm text-muted">No library voices match "{query}".</p>}
        </section>
      </div>

      <aside className="card h-fit space-y-6 p-6 shadow-lift lg:sticky lg:top-24">
        <h2 className="text-lg font-semibold tracking-tight">Narration settings</h2>
        {!lib.full_settings && (
          <p className="text-xs text-muted">
            Narrating with <span className="font-mono">{lib.tts_model}</span>, which uses stability and similarity only.
          </p>
        )}
        {SLIDERS.filter((s) => lib.full_settings || s.key === "stability" || s.key === "similarity_boost").map((s) => (
          <div key={s.key}>
            <div className="flex items-baseline justify-between">
              <label className="text-sm font-medium">{s.label}</label>
              <span className="font-mono text-xs text-muted">
                {s.key === "speed" ? `${(settings[s.key] as number).toFixed(2)}x` : `${Math.round((settings[s.key] as number) * 100)}%`}
              </span>
            </div>
            <p className="mb-2 text-xs text-muted">{s.hint}</p>
            <input
              type="range"
              min={s.min}
              max={s.max}
              step={s.step}
              value={settings[s.key] as number}
              onChange={(e) => setSettings({ ...settings, [s.key]: Number(e.target.value) })}
            />
          </div>
        ))}
        {lib.full_settings && (
        <label className="flex items-center justify-between text-sm font-medium">
          Speaker boost
          <input
            type="checkbox"
            className="h-4 w-4 accent-[#f4c430]"
            checked={settings.use_speaker_boost}
            onChange={(e) => setSettings({ ...settings, use_speaker_boost: e.target.checked })}
          />
        </label>
        )}

        <div>
          <label className="label">Test line</label>
          <textarea
            className="input min-h-[72px] resize-none"
            placeholder="Once upon a time, in a quiet town by the sea..."
            value={sample}
            maxLength={300}
            onChange={(e) => setSample(e.target.value)}
          />
        </div>

        {error && <p className="text-sm text-ember">{error}</p>}
        <div className="flex gap-2">
          <button className="btn-outline flex-1" onClick={testVoice} disabled={previewing}>
            {playingKey === "test" ? <Pause size={14} /> : <Play size={14} className={previewing ? "opacity-40" : ""} />}
            Test voice
          </button>
          <button className="btn-primary flex-1" onClick={save} disabled={!dirty || saving === "saving"}>
            {saving === "saved" ? <><Check size={14} /> Saved</> : saving === "saving" ? "Saving..." : "Use for my books"}
          </button>
        </div>
      </aside>
    </div>
  );
}

// ------------------------------------------------------------------ library cards

/** The + after the cast: make a narrator of your own, by description or from your voice. */
function CreateTile({ onDesign, onClone }: { onDesign: () => void; onClone: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative flex min-h-[14rem] flex-col items-center justify-center gap-3 rounded-minimal border-2 border-dashed border-sun/45 bg-sun/[0.05] p-5 text-center transition hover:border-sun hover:bg-sun/[0.08] xl:col-start-4 xl:row-span-2 xl:row-start-1 xl:px-3">
      {open ? (
        <>
          <button type="button" className="btn-ghost absolute right-2 top-2 !p-1.5" onClick={() => setOpen(false)} aria-label="Close">
            <X size={14} />
          </button>
          <p className="text-sm font-semibold">Your own narrator</p>
          <div className="flex w-full max-w-[220px] flex-col gap-2">
            <button className="btn-primary !px-2 !py-2 text-xs sm:text-sm xl:text-xs" onClick={onDesign}>
              <Sparkles size={13} /> Design a voice
            </button>
            <button className="btn-outline !px-2 !py-2 text-xs sm:text-sm xl:text-xs" onClick={onClone}>
              <Mic size={13} /> Clone yourself
            </button>
          </div>
          <p className="text-[11px] leading-snug text-muted">Describe a voice in a sentence, or record yours.</p>
        </>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="group flex h-full w-full flex-col items-center justify-center gap-3" aria-label="Make your own narrator">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-sun text-night shadow-lift transition group-hover:scale-105">
            <Plus size={30} strokeWidth={2.5} />
          </span>
          <span className="text-sm font-semibold">Make a narrator</span>
        </button>
      )}
    </div>
  );
}

/** A library voice as a character: portrait, name, what they sound like. */
function LibraryCard({ voice, selected, playing, onSelect, onPlay }: { voice: PremadeVoice; selected: boolean; playing: boolean; onSelect: () => void; onPlay: () => void }) {
  const [name, tagline] = voice.name.split(" - ");
  const tags = voice.description.split(", ").filter((t) => t && t !== "en").slice(0, 3);
  return (
    <div
      onClick={onSelect}
      className={`group relative aspect-[3/4] cursor-pointer overflow-hidden rounded-minimal border transition duration-300 ${
        selected ? "border-sun ring-2 ring-sun/60 -translate-y-0.5 shadow-lift" : "border-line/15 hover:-translate-y-0.5 hover:border-sun/50 hover:shadow-depth"
      }`}
    >
      {voice.portrait ? (
        <img src={voice.portrait} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover transition duration-700 group-hover:scale-105" />
      ) : (
        <span className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-cobalt/40 to-night text-4xl font-semibold text-sun/70">{name[0]}</span>
      )}
      <span className="absolute inset-0 bg-gradient-to-t from-night via-night/40 to-transparent" />
      {voice.preview_url && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onPlay();
          }}
          className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-full bg-night/70 text-sun ring-1 ring-sun/40 backdrop-blur transition hover:scale-110"
          aria-label={`Preview ${name}`}
        >
          {playing ? <Pause size={14} /> : <Play size={14} className="ml-0.5" />}
        </button>
      )}
      {selected && (
        <span className="absolute left-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-sun text-night">
          <Check size={13} strokeWidth={3} />
        </span>
      )}
      <span className="absolute inset-x-0 bottom-0 p-3 text-white">
        <span className="block font-semibold tracking-tight">{name}</span>
        {tagline && <span className="block truncate text-[11px] text-white/75">{tagline}</span>}
        <span className="mt-1.5 flex flex-wrap gap-1">
          {tags.map((t) => (
            <span key={t} className="rounded-full bg-white/15 px-1.5 py-0.5 text-[9px] capitalize backdrop-blur">
              {t.replace(/_/g, " ")}
            </span>
          ))}
        </span>
      </span>
    </div>
  );
}

// ------------------------------------------------------------------ pro gate

function ProGate({ children, what }: { children: ReactNode; what: string }) {
  const { user } = useAuth();
  if (user?.is_pro) return <>{children}</>;
  return (
    <div className="card flex max-w-xl flex-col items-start gap-4 p-7 shadow-lift">
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-cobalt/20 ring-1 ring-sky/50 dark:bg-cobalt/35">
        <Lock size={16} />
      </span>
      <div>
        <h2 className="font-medium">{what} is part of the paid package</h2>
        <p className="mt-1 text-sm text-muted">Upgrade to create custom narrators for your books.</p>
      </div>
      <UpgradeButton />
    </div>
  );
}

// ------------------------------------------------------------------ clone

function CloneTab({ onCreated }: { onCreated: () => void }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [denoise, setDenoise] = useState(true);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);

  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.append("name", name);
      form.append("description", description);
      form.append("remove_background_noise", String(denoise));
      form.append("consent", String(consent));
      files.forEach((f) => form.append("files", f));
      await api.post("/voices/clone", form);
      onCreated();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ProGate what="Voice cloning">
      <div className="grid max-w-3xl gap-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label">Voice name</label>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="My narrator" maxLength={100} />
          </div>
          <div>
            <label className="label">Description (optional)</label>
            <input className="input" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Warm, calm, British" />
          </div>
        </div>

        <div>
          <label className="label">Audio samples</label>
          <div
            onClick={() => input.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              setFiles([...files, ...Array.from(e.dataTransfer.files)].slice(0, 25));
            }}
            className="flex cursor-pointer flex-col items-center rounded-minimal border-2 border-dashed border-line/25 bg-panel/60 px-6 py-10 text-center shadow-depth backdrop-blur-[12.5px] transition duration-500 hover:-translate-y-0.5 hover:border-sun/60"
          >
            <input
              ref={input}
              type="file"
              accept="audio/*"
              multiple
              className="hidden"
              onChange={(e) => {
                setFiles([...files, ...Array.from(e.target.files ?? [])].slice(0, 25));
                e.target.value = "";
              }}
            />
            <Upload size={18} className="text-muted" />
            <p className="mt-3 text-sm font-medium">Add clear recordings of one speaker</p>
            <p className="mt-1 text-xs text-muted">1 to 3 minutes total works best. MP3, WAV or M4A, up to 10 MB each.</p>
          </div>
          {files.length > 0 && (
            <ul className="mt-3 space-y-1.5">
              {files.map((f, i) => (
                <li key={i} className="flex items-center justify-between rounded-tight bg-panel/70 px-3 py-1.5 text-sm backdrop-blur-[2px]">
                  <span className="truncate">{f.name}</span>
                  <button className="btn-ghost !p-1" onClick={() => setFiles(files.filter((_, j) => j !== i))} aria-label="Remove sample">
                    <Trash2 size={13} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <label className="flex items-center gap-3 text-sm">
          <input type="checkbox" className="h-4 w-4 accent-[#f4c430]" checked={denoise} onChange={(e) => setDenoise(e.target.checked)} />
          Remove background noise
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#f4c430]" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          <span className="text-muted">
            This is my own voice, or I have the speaker's permission to clone it.
          </span>
        </label>

        {error && <p className="text-sm text-ember">{error}</p>}
        <div>
          <button className="btn-primary" onClick={submit} disabled={busy || !name.trim() || !files.length || !consent}>
            <Mic size={14} className={busy ? "opacity-40" : ""} />
            {busy ? "Cloning..." : "Clone voice"}
          </button>
        </div>
      </div>
    </ProGate>
  );
}

// ------------------------------------------------------------------ design

const IDEAS = [
  "A gentle grandmother with a soft Irish lilt, reading a bedtime story by the fire",
  "A deep, gravelly male narrator for a noir detective novel, slow and deliberate",
  "A bright, upbeat young woman with an American accent, perfect for non-fiction",
];

function DesignTab({ onCreated }: { onCreated: () => void }) {
  const [description, setDescription] = useState("");
  const [previews, setPreviews] = useState<{ generated_voice_id: string; audio: string }[]>([]);
  const [chosen, setChosen] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState<"idle" | "generating" | "saving">("idle");
  const [error, setError] = useState("");
  const { play, playingKey } = usePlayer();

  const generate = async () => {
    setBusy("generating");
    setError("");
    setPreviews([]);
    setChosen(null);
    try {
      const res = await api.post<{ previews: { generated_voice_id: string; audio: string }[] }>("/voices/design", { description });
      setPreviews(res.previews);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("idle");
    }
  };

  const save = async () => {
    if (!chosen) return;
    setBusy("saving");
    setError("");
    try {
      await api.post("/voices/design/save", { name, description, generated_voice_id: chosen });
      onCreated();
    } catch (e) {
      setError((e as Error).message);
      setBusy("idle");
    }
  };

  return (
    <ProGate what="Voice design">
      <div className="grid max-w-3xl gap-6">
        <div>
          <label className="label">Describe the voice</label>
          <textarea
            className="input min-h-[110px] resize-none"
            value={description}
            maxLength={1000}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Age, accent, tone, pace and the kind of story it should tell..."
          />
          <div className="mt-2 flex flex-wrap gap-2">
            {IDEAS.map((idea) => (
              <button key={idea} onClick={() => setDescription(idea)} className="rounded-full border border-line/20 bg-panel/50 px-3 py-1 text-xs text-muted backdrop-blur-[2px] transition hover:border-sun/60 hover:text-ink">
                {idea.slice(0, 42)}...
              </button>
            ))}
          </div>
        </div>
        <div>
          <button className="btn-primary" onClick={generate} disabled={busy !== "idle" || description.trim().length < 20}>
            <Wand2 size={14} className={busy === "generating" ? "opacity-40" : ""} />
            {busy === "generating" ? "Generating previews..." : "Generate previews"}
          </button>
        </div>

        {previews.length > 0 && (
          <div className="space-y-4">
            <label className="label">Pick the one you like</label>
            <div className="grid gap-2 sm:grid-cols-3">
              {previews.map((p, i) => (
                <div
                  key={p.generated_voice_id}
                  onClick={() => setChosen(p.generated_voice_id)}
                  className={`flex cursor-pointer items-center gap-3 rounded-minimal border px-3 py-3 transition duration-300 ${
                    chosen === p.generated_voice_id ? "border-sun/80 bg-sun/15 shadow-lift -translate-y-0.5" : "border-zinc-200 dark:border-zinc-800"
                  }`}
                >
                  <button
                    className="btn-outline !p-2"
                    onClick={(e) => {
                      e.stopPropagation();
                      play(p.generated_voice_id, p.audio);
                    }}
                    aria-label={`Play option ${i + 1}`}
                  >
                    {playingKey === p.generated_voice_id ? <Pause size={14} /> : <Play size={14} />}
                  </button>
                  <span className="text-sm font-medium">Option {i + 1}</span>
                  {chosen === p.generated_voice_id && <Check size={14} className="ml-auto" />}
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <input className="input max-w-xs" placeholder="Name this voice" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} />
              <button className="btn-primary" onClick={save} disabled={!chosen || !name.trim() || busy !== "idle"}>
                {busy === "saving" ? "Saving..." : "Save voice"}
              </button>
            </div>
          </div>
        )}
        {error && <p className="text-sm text-ember">{error}</p>}
      </div>
    </ProGate>
  );
}
