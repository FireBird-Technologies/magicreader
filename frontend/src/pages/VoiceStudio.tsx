import { Check, Loader2, Lock, Mic, Pause, Play, Trash2, Upload, Wand2 } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { UpgradeButton } from "../components/Shell";
import { api, type MyVoice, type VoiceLibrary, type VoiceSettings } from "../lib/api";
import { useAuth } from "../lib/auth";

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
  const [tab, setTab] = useState<Tab>("library");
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

  const tabs: { id: Tab; label: string; icon: ReactNode }[] = [
    { id: "library", label: "Voices & settings", icon: <Mic size={15} /> },
    { id: "clone", label: "Clone a voice", icon: <Upload size={15} /> },
    { id: "design", label: "Design a voice", icon: <Wand2 size={15} /> },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">Voice studio</h1>
      <p className="mt-1 text-sm text-zinc-500">Choose who narrates your books, and how they sound.</p>

      <div className="mt-8 inline-flex rounded-lg border border-zinc-200 p-1 dark:border-zinc-800">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex items-center gap-2 rounded-md px-3 py-1.5 text-sm transition ${
              tab === t.id ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900" : "text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
            }`}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {error && <p className="mt-6 text-sm text-red-500">{error}</p>}
      <div className="mt-8">
        {tab === "library" && (lib ? <LibraryTab lib={lib} reload={load} /> : !error && <Loader2 className="animate-spin text-zinc-400" />)}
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

function LibraryTab({ lib, reload }: { lib: VoiceLibrary; reload: () => void }) {
  const [selected, setSelected] = useState(lib.selected_voice_id);
  const [settings, setSettings] = useState<VoiceSettings>(lib.settings);
  const [sample, setSample] = useState("");
  const [saving, setSaving] = useState<"idle" | "saving" | "saved">("idle");
  const [previewing, setPreviewing] = useState(false);
  const [error, setError] = useState("");
  const { play, playingKey } = usePlayer();

  const dirty = selected !== lib.selected_voice_id || JSON.stringify(settings) !== JSON.stringify(lib.settings);

  const save = async () => {
    setSaving("saving");
    setError("");
    try {
      await api.put("/voices/selection", { voice_id: selected, settings });
      setSaving("saved");
      reload();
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
      className={`flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 transition ${
        selected === id
          ? "border-zinc-900 bg-zinc-50 dark:border-white dark:bg-zinc-900"
          : "border-zinc-200 hover:border-zinc-300 dark:border-zinc-800 dark:hover:border-zinc-700"
      }`}
    >
      <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${selected === id ? "border-zinc-900 bg-zinc-900 dark:border-white dark:bg-white" : "border-zinc-300 dark:border-zinc-600"}`}>
        {selected === id && <Check size={10} className="text-white dark:text-zinc-900" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{name}</p>
        <p className="truncate text-xs capitalize text-zinc-500">{meta}</p>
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
          className="btn-ghost !p-1.5 hover:!text-red-500"
          aria-label={`Delete ${name}`}
        >
          <Trash2 size={14} />
        </button>
      )}
    </div>
  );

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_380px]">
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
        <section>
          <h2 className="label">Library voices</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {lib.premade.map((v) => (
              <VoiceRow key={v.voice_id} id={v.voice_id} name={v.name} meta={v.description} previewUrl={v.preview_url} />
            ))}
          </div>
        </section>
      </div>

      <aside className="card h-fit space-y-6 p-5 lg:sticky lg:top-20">
        <h2 className="font-medium">Narration settings</h2>
        {SLIDERS.map((s) => (
          <div key={s.key}>
            <div className="flex items-baseline justify-between">
              <label className="text-sm font-medium">{s.label}</label>
              <span className="font-mono text-xs text-zinc-500">
                {s.key === "speed" ? `${(settings[s.key] as number).toFixed(2)}x` : `${Math.round((settings[s.key] as number) * 100)}%`}
              </span>
            </div>
            <p className="mb-2 text-xs text-zinc-500">{s.hint}</p>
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
        <label className="flex items-center justify-between text-sm font-medium">
          Speaker boost
          <input
            type="checkbox"
            className="h-4 w-4 accent-zinc-900 dark:accent-white"
            checked={settings.use_speaker_boost}
            onChange={(e) => setSettings({ ...settings, use_speaker_boost: e.target.checked })}
          />
        </label>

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

        {error && <p className="text-sm text-red-500">{error}</p>}
        <div className="flex gap-2">
          <button className="btn-outline flex-1" onClick={testVoice} disabled={previewing}>
            {previewing ? <Loader2 size={14} className="animate-spin" /> : playingKey === "test" ? <Pause size={14} /> : <Play size={14} />}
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

// ------------------------------------------------------------------ pro gate

function ProGate({ children, what }: { children: ReactNode; what: string }) {
  const { user } = useAuth();
  if (user?.is_pro) return <>{children}</>;
  return (
    <div className="card flex max-w-xl flex-col items-start gap-4 p-6">
      <span className="flex h-10 w-10 items-center justify-center rounded-full border border-zinc-200 dark:border-zinc-700">
        <Lock size={16} />
      </span>
      <div>
        <h2 className="font-medium">{what} is part of the paid package</h2>
        <p className="mt-1 text-sm text-zinc-500">Upgrade to create custom narrators for your books.</p>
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
            className="flex cursor-pointer flex-col items-center rounded-xl border border-dashed border-zinc-300 px-6 py-10 text-center transition hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900/50"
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
            <Upload size={18} className="text-zinc-400" />
            <p className="mt-3 text-sm font-medium">Add clear recordings of one speaker</p>
            <p className="mt-1 text-xs text-zinc-500">1 to 3 minutes total works best. MP3, WAV or M4A, up to 10 MB each.</p>
          </div>
          {files.length > 0 && (
            <ul className="mt-3 space-y-1.5">
              {files.map((f, i) => (
                <li key={i} className="flex items-center justify-between rounded-md bg-zinc-50 px-3 py-1.5 text-sm dark:bg-zinc-900">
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
          <input type="checkbox" className="h-4 w-4 accent-zinc-900 dark:accent-white" checked={denoise} onChange={(e) => setDenoise(e.target.checked)} />
          Remove background noise
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-zinc-900 dark:accent-white" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          <span className="text-zinc-600 dark:text-zinc-400">
            This is my own voice, or I have the speaker's permission to clone it.
          </span>
        </label>

        {error && <p className="text-sm text-red-500">{error}</p>}
        <div>
          <button className="btn-primary" onClick={submit} disabled={busy || !name.trim() || !files.length || !consent}>
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Mic size={14} />}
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
              <button key={idea} onClick={() => setDescription(idea)} className="rounded-full border border-zinc-200 px-3 py-1 text-xs text-zinc-500 transition hover:text-zinc-900 dark:border-zinc-800 dark:hover:text-white">
                {idea.slice(0, 42)}...
              </button>
            ))}
          </div>
        </div>
        <div>
          <button className="btn-primary" onClick={generate} disabled={busy !== "idle" || description.trim().length < 20}>
            {busy === "generating" ? <Loader2 size={14} className="animate-spin" /> : <Wand2 size={14} />}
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
                  className={`flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-3 transition ${
                    chosen === p.generated_voice_id ? "border-zinc-900 bg-zinc-50 dark:border-white dark:bg-zinc-900" : "border-zinc-200 dark:border-zinc-800"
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
        {error && <p className="text-sm text-red-500">{error}</p>}
      </div>
    </ProGate>
  );
}
