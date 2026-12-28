import { BookDown, Download, FileText, Film, Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "../lib/api";
import { UpgradeButton } from "./Shell";

export type ExportVideo = { status: "none" | "pending" | "ready" | "failed"; url: string | null; progress: number };

/** Download the book as an EPUB or PDF, or make a narrated MP4 of it. */
export function DownloadMenu({
  bookId,
  title,
  video,
  onVideoStarted,
}: {
  bookId: string;
  title: string;
  video?: ExportVideo;
  onVideoStarted: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ message: string; upgrade?: boolean } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const file = async (fmt: "epub" | "pdf") => {
    setBusy(fmt);
    setError(null);
    try {
      const blob = await api.blob(`/books/${bookId}/export/${fmt}`);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${title.replace(/[^\w\- ]+/g, "").trim() || "book"}.${fmt}`;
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
      await api.post(`/books/${bookId}/export/video`);
      onVideoStarted();
    } catch (e) {
      const err = e as ApiError;
      setError({ message: err.message, upgrade: err.status === 402 });
    } finally {
      setBusy(null);
    }
  };

  const row = "flex w-full items-center gap-3 rounded-tight px-3 py-2.5 text-left transition hover:bg-ink/[0.07] disabled:opacity-50";
  return (
    <div ref={box} className="relative">
      <button className="btn-ghost !px-2.5" onClick={() => setOpen((o) => !o)} aria-label="Download" title="Download">
        {video?.status === "pending" ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
      </button>
      {open && (
        <div className="card absolute right-0 top-full z-50 mt-2 w-72 p-1.5 shadow-float">
          <button className={row} onClick={() => file("epub")} disabled={!!busy}>
            {busy === "epub" ? <Loader2 size={16} className="animate-spin" /> : <BookDown size={16} className="text-sun" />}
            <span>
              <span className="block text-sm font-medium">EPUB</span>
              <span className="block text-xs text-muted">For e-readers and Apple Books</span>
            </span>
          </button>
          <button className={row} onClick={() => file("pdf")} disabled={!!busy}>
            {busy === "pdf" ? <Loader2 size={16} className="animate-spin" /> : <FileText size={16} className="text-sun" />}
            <span>
              <span className="block text-sm font-medium">PDF</span>
              <span className="block text-xs text-muted">Illustrated spreads, ready to print</span>
            </span>
          </button>
          <div className="my-1 border-t border-line/10" />
          {video?.status === "ready" && video.url ? (
            <a className={row} href={video.url} download target="_blank" rel="noopener noreferrer">
              <Film size={16} className="text-sun" />
              <span className="flex-1">
                <span className="block text-sm font-medium">Video (MP4)</span>
                <span className="block text-xs text-muted">Narrated, with the music theme</span>
              </span>
            </a>
          ) : video?.status === "pending" ? (
            <div className="px-3 py-2.5">
              <p className="flex items-center gap-2 text-sm font-medium">
                <Loader2 size={14} className="animate-spin text-sun" /> Making the video... {video.progress}%
              </p>
              <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-ink/10">
                <span className="block h-full rounded-full bg-sun transition-all duration-700" style={{ width: `${video.progress}%` }} />
              </span>
              <p className="mt-2 text-xs text-muted">You can keep reading; it will be here when it is done.</p>
            </div>
          ) : (
            <button className={row} onClick={makeVideo} disabled={!!busy}>
              {busy === "video" ? <Loader2 size={16} className="animate-spin" /> : <Film size={16} className="text-sun" />}
              <span>
                <span className="block text-sm font-medium">{video?.status === "failed" ? "Try the video again" : "Make a video (MP4)"}</span>
                <span className="block text-xs text-muted">Every page narrated, with its music. Takes a few minutes.</span>
              </span>
            </button>
          )}
          {video?.status === "ready" && (
            <button className={`${row} !py-1.5 text-xs text-muted`} onClick={makeVideo} disabled={!!busy}>
              Make the video again
            </button>
          )}
          {error && (
            <div className="space-y-2 px-3 py-2 text-xs text-ember">
              <p>{error.message}</p>
              {error.upgrade && <UpgradeButton />}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
