import { Check, Copy, Facebook, Link2, Mail, MessageCircle, Send, Twitter } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";

/**
 * Share a book: turn on a public read-only link, then copy it or send it on.
 * Anyone with the link can read the book; they can listen only to pages the owner
 * has already narrated. Turning the link off makes the old URL stop working.
 */
export function ShareMenu({
  bookId,
  title,
  token,
  onToken,
  onClose,
}: {
  bookId: string;
  title: string;
  token: string | null;
  onToken: (token: string | null) => void;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const url = token ? `${window.location.origin}/s/${token}` : "";
  const text = `Read "${title}", an illustrated book on Magicreader`;

  useEffect(() => {
    const onDown = (e: MouseEvent) => !box.current?.contains(e.target as Node) && onClose();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const setShared = async (on: boolean) => {
    setBusy(true);
    setError("");
    try {
      const r = on
        ? await api.post<{ share_token: string }>(`/books/${bookId}/share`)
        : await api.del<{ share_token: null }>(`/books/${bookId}/share`);
      onToken(r.share_token);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const enc = encodeURIComponent;
  const targets = [
    { label: "X", icon: Twitter, href: `https://twitter.com/intent/tweet?text=${enc(text)}&url=${enc(url)}` },
    { label: "WhatsApp", icon: MessageCircle, href: `https://wa.me/?text=${enc(`${text} ${url}`)}` },
    { label: "Facebook", icon: Facebook, href: `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}` },
    { label: "Email", icon: Mail, href: `mailto:?subject=${enc(title)}&body=${enc(`${text}\n\n${url}`)}` },
  ];

  return (
    <div ref={box} className="card absolute right-0 top-full z-50 mt-2 w-80 space-y-4 p-4 shadow-float">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold tracking-tight">Share this book</p>
          <p className="mt-0.5 text-xs text-muted">
            {token ? "Anyone with the link can read it." : "Create a link anyone can read, no sign-in needed."}
          </p>
        </div>
        <button
          role="switch"
          aria-checked={!!token}
          aria-label="Public link"
          disabled={busy}
          onClick={() => setShared(!token)}
          className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition ${token ? "bg-sun" : "bg-ink/20"}`}
        >
          <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${token ? "left-[18px]" : "left-0.5"}`} />
        </button>
      </div>

      {token ? (
        <>
          <div className="flex items-center gap-2 rounded-tight border border-line/15 bg-canvas/50 p-1.5 pl-2.5">
            <Link2 size={13} className="shrink-0 text-muted" />
            <input readOnly value={url} onFocus={(e) => e.target.select()} className="min-w-0 flex-1 bg-transparent font-mono text-[11px] outline-none" />
            <button className="btn-primary !px-2.5 !py-1.5 text-xs" onClick={copy}>
              {copied ? <Check size={13} /> : <Copy size={13} />}
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {targets.map(({ label, icon: Icon, href }) => (
              <a
                key={label}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="flex flex-col items-center gap-1.5 rounded-tight border border-line/15 py-2.5 text-[11px] text-muted transition hover:border-sun/50 hover:text-ink"
              >
                <Icon size={16} />
                {label}
              </a>
            ))}
          </div>
          {"share" in navigator && (
            <button className="btn-outline w-full justify-center text-sm" onClick={() => navigator.share({ title, text, url }).catch(() => {})}>
              <Send size={14} /> More ways to share
            </button>
          )}
          <p className="text-[11px] leading-relaxed text-muted">
            Readers can listen to pages you have already narrated. Turn the switch off to stop the link working.
          </p>
        </>
      ) : (
        <button className="btn-primary w-full justify-center" disabled={busy} onClick={() => setShared(true)}>
          <Link2 size={14} /> {busy ? "Creating link..." : "Create share link"}
        </button>
      )}
      {error && <p className="text-xs text-ember">{error}</p>}
    </div>
  );
}
