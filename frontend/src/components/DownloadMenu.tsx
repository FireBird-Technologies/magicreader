import { BookDown, ChevronRight, Download, FileText, Film, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { api, ApiError, type BookPage } from "../lib/api";
import { UpgradeButton } from "./Shell";

export type ExportVideo = { status: "none" | "pending" | "ready" | "failed"; url: string | null; progress: number };
type Scope = "all" | "chapter" | "pick";
type Format = "epub" | "pdf" | "video";

/**
 * Download the book, or just some of its scenes, as an EPUB or PDF, or make a narrated MP4.
 * The menu lists the formats; picking one opens a popup with all of its options.
 */
export function DownloadMenu({
  bookId,
  title,
  pages,
  chapterIndex,
  video,
  onVideoStarted,
}: {
  bookId: number;
  title: string;
  pages: BookPage[];
  chapterIndex: number;
  video?: ExportVideo;
  onVideoStarted: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [format, setFormat] = useState<Format | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ message: string; upgrade?: boolean } | null>(null);
  const [scope, setScope] = useState<Scope>("all");
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);
  useEffect(() => {
    if (!format) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && setFormat(null);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [format, busy]);

  const choose = (f: Format) => {
    setOpen(false);
    setError(null);
    setFormat(f);
  };

  const chosen = useMemo(() => {
    if (scope === "all") return null; // the whole book
    if (scope === "chapter") return pages.filter((p) => p.chapter_index === chapterIndex).map((p) => p.index);
    return [...picked].sort((a, b) => a - b);
  }, [scope, pages, chapterIndex, picked]);
  const count = chosen ? chosen.length : pages.length;
  const nothing = count === 0;

  const file = async (fmt: "epub" | "pdf") => {
    setBusy(fmt);
    setError(null);
    try {
      const blob = await api.blob(`/books/${bookId}/export/${fmt}${chosen ? `?pages=${chosen.join(",")}` : ""}`);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${title.replace(/[^\w\- ]+/g, "").trim() || "book"}${chosen ? " (selection)" : ""}.${fmt}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } catch (e) {
      setError({ message: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };

  const makeVideo = async () => {
    setBusy("video");
    setError(null);
    try {
      await api.post(`/books/${bookId}/export/video`, { pages: chosen });
      onVideoStarted();
    } catch (e) {
      const err = e as ApiError;
      setError({ message: err.message, upgrade: err.status === 402 });
    } finally {
      setBusy(null);
    }
  };

  const toggle = (i: number) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(i)) n.delete(i);
      else n.add(i);
      return n;
    });

  const tab = (s: Scope, label: string) => (
    <button
      onClick={() => setScope(s)}
      className={`flex-1 rounded-[3px] px-2 py-1.5 text-xs font-medium transition ${scope === s ? "bg-sun text-night shadow-depth" : "text-muted hover:text-ink"}`}
    >
      {label}
    </button>
  );

  const FORMATS: Record<Format, { icon: ReactNode; name: string; hint: string; about: string }> = {
    epub: {
      icon: <BookDown size={18} className="text-sun" />,
      name: "EPUB",
      hint: "For e-readers and Apple Books",
      about: "A reflowable e-book with every picture, for Kindle, Kobo, Apple Books and other e-readers.",
    },
    pdf: {
      icon: <FileText size={18} className="text-sun" />,
      name: "PDF",
      hint: "Illustrated spreads, ready to print",
      about: "Each page laid out as an illustrated spread, ready to print or share.",
    },
    video: {
      icon: <Film size={18} className="text-sun" />,
      name: "Video (MP4)",
      hint: video?.status === "pending" ? `Being made · ${video.progress}%` : "Narrated, with its music",
      about: "Your book as a narrated film, with its pictures and music theme. It takes a few minutes; you can keep reading meanwhile.",
    },
  };

  const scenes = (
    <div>
      <p className="eyebrow mb-2">Scenes to include</p>
      <div className="flex gap-1 rounded-tight bg-ink/[0.06] p-1">
        {tab("all", "Whole book")}
        {tab("chapter", "This chapter")}
        {tab("pick", "Pick scenes")}
      </div>
      {scope === "pick" && (
        <div className="mt-3">
          <div className="mb-1.5 flex items-center justify-between text-[11px] text-muted">
            <span>{picked.size} picked</span>
            <span className="flex gap-3">
              <button className="hover:text-ink" onClick={() => setPicked(new Set(pages.map((p) => p.index)))}>
                All
              </button>
              <button className="hover:text-ink" onClick={() => setPicked(new Set())}>
                None
              </button>
            </span>
          </div>
          <div data-lenis-prevent className="grid max-h-64 grid-cols-4 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-5">
            {pages.map((p) => {
              const on = picked.has(p.index);
              return (
                <button
                  key={p.index}
                  onClick={() => toggle(p.index)}
                  title={p.text.slice(0, 120)}
                  className={`relative aspect-[4/3] overflow-hidden rounded-[3px] ring-2 transition ${on ? "ring-sun" : "ring-transparent opacity-60 hover:opacity-100"}`}
                >
                  {p.image_url ? <img src={p.image_url} alt="" loading="lazy" className="h-full w-full object-cover" /> : <span className="block h-full w-full bg-ink/10" />}
                  <span className="absolute bottom-0.5 left-0.5 rounded-[2px] bg-black/60 px-1 font-mono text-[9px] text-white">{p.index + 1}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
      <p className="mt-2 text-[11px] text-muted">{nothing ? "Pick at least one scene." : `${count} ${count === 1 ? "page" : "pages"} will be included.`}</p>
    </div>
  );

  const action = (() => {
    if (format === "epub" || format === "pdf")
      return (
        <button className="btn-primary w-full justify-center" onClick={() => file(format)} disabled={!!busy || nothing}>
          <Download size={15} /> {busy === format ? (format === "epub" ? "Binding your EPUB..." : "Laying out your PDF...") : `Download ${FORMATS[format].name}`}
        </button>
      );
    if (video?.status === "pending")
      return (
        <div>
          <p className="text-sm font-medium">Making the video · {video.progress}%</p>
          <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-ink/10">
            <span className="block h-full rounded-full bg-sun transition-all duration-700" style={{ width: `${Math.max(video.progress, 3)}%` }} />
          </span>
          <p className="mt-2 text-xs text-muted">Keep reading; it will be here when it is done.</p>
        </div>
      );
    return (
      <div className="space-y-2">
        {video?.status === "ready" && video.url && (
          <a className="btn-outline w-full justify-center" href={video.url} download target="_blank" rel="noopener noreferrer">
            <Download size={15} /> Download the last video
          </a>
        )}
        <button className="btn-primary w-full justify-center" onClick={makeVideo} disabled={!!busy || nothing}>
          <Film size={15} /> {busy === "video" ? "Starting..." : video?.status === "ready" ? "Make a new video" : video?.status === "failed" ? "Try the video again" : "Make the video"}
        </button>
      </div>
    );
  })();

  return (
    <div ref={box} className="relative">
      <button className="btn-ghost relative !px-2.5" onClick={() => setOpen((o) => !o)} aria-label="Download" title="Download">
        <Download size={15} />
        {video?.status === "pending" && <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-sun" />}
      </button>
      {open && (
        <div className="card !bg-panel absolute right-0 top-full z-50 mt-2 w-[300px] p-1.5 shadow-float">
          <p className="eyebrow px-3 pb-1 pt-2">Download as</p>
          {(Object.keys(FORMATS) as Format[]).map((f) => (
            <button key={f} className="flex w-full items-center gap-3 rounded-tight px-3 py-2.5 text-left transition hover:bg-ink/[0.07]" onClick={() => choose(f)}>
              {FORMATS[f].icon}
              <span className="flex-1">
                <span className="block text-sm font-medium">{FORMATS[f].name}</span>
                <span className="block text-xs text-muted">{FORMATS[f].hint}</span>
              </span>
              <ChevronRight size={14} className="text-muted" />
            </button>
          ))}
        </div>
      )}

      {format &&
        createPortal(
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-night/60 p-4 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && !busy && setFormat(null)}>
            <div role="dialog" aria-modal aria-label={`Download as ${FORMATS[format].name}`} className="card !bg-panel step-pop w-full max-w-lg p-6 shadow-float">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sun/15">{FORMATS[format].icon}</span>
                <div className="min-w-0 flex-1">
                  <h2 className="text-lg font-semibold tracking-tight">Download as {FORMATS[format].name}</h2>
                  <p className="mt-0.5 text-sm text-muted">{FORMATS[format].about}</p>
                </div>
                <button className="btn-ghost !p-1.5" onClick={() => setFormat(null)} disabled={!!busy} aria-label="Close">
                  <X size={16} />
                </button>
              </div>
              {/* the other formats, one click away */}
              <div className="mt-4 flex gap-1 rounded-tight bg-ink/[0.06] p-1">
                {(Object.keys(FORMATS) as Format[]).map((f) => (
                  <button
                    key={f}
                    onClick={() => !busy && setFormat(f)}
                    className={`flex-1 rounded-[3px] px-2 py-1.5 text-xs font-medium transition ${format === f ? "bg-panel text-ink shadow-depth" : "text-muted hover:text-ink"}`}
                  >
                    {FORMATS[f].name}
                  </button>
                ))}
              </div>
              <div className="mt-5">{scenes}</div>
              <div className="mt-5">{action}</div>
              {error && (
                <div className="mt-3 space-y-2 text-xs text-ember">
                  <p>{error.message}</p>
                  {error.upgrade && <UpgradeButton />}
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
