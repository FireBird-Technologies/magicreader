import { Loader2, Trash2, Upload } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { UpgradeButton } from "../components/Shell";
import { Tilt } from "../components/Tilt";
import { Volume } from "../components/Volume";
import { api, ApiError, type Book, type BookSummary } from "../lib/api";
import { useAuth } from "../lib/auth";

const ACCEPT = ".pdf,.docx,.txt,.md,.markdown";

export default function Library() {
  const { user, refresh } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [books, setBooks] = useState<BookSummary[] | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState<string | null>(null);
  const [error, setError] = useState<{ message: string; upgrade?: boolean } | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const load = useCallback(() => api.get<BookSummary[]>("/books").then(setBooks), []);

  useEffect(() => {
    load();
  }, [load]);

  // Returning from Stripe: the webhook may land a moment later, so re-check a few times.
  useEffect(() => {
    if (params.get("checkout") !== "success") return;
    let tries = 0;
    const timer = setInterval(() => {
      refresh();
      if (++tries >= 5) clearInterval(timer);
    }, 1500);
    setParams({}, { replace: true });
    return () => clearInterval(timer);
  }, [params, refresh, setParams]);

  // Keep the illustration progress of fresh books moving.
  useEffect(() => {
    if (!books?.some((b) => b.status === "illustrating")) return;
    const timer = setTimeout(load, 2500);
    return () => clearTimeout(timer);
  }, [books, load]);

  const upload = async (file: File) => {
    setError(null);
    setUploading(file.name);
    try {
      const form = new FormData();
      form.append("file", file);
      const book = await api.post<Book>("/books", form);
      navigate(`/book/${book.id}/preparing`);
    } catch (e) {
      const err = e as ApiError;
      setError({ message: err.message, upgrade: err.status === 402 });
      setUploading(null);
    }
  };

  const remove = async (id: string) => {
    if (!window.confirm("Delete this book?")) return;
    await api.del(`/books/${id}`);
    load();
  };

  const atLimit = !user?.is_pro && (books?.length ?? 0) >= (user?.limits.free_book_limit ?? 1);

  return (
    <div className="mx-auto max-w-6xl px-4 pb-24 pt-12">
      <div className="rise">
        <span className="eyebrow">Your shelf</span>
        <h1 className="mt-3 text-4xl font-semibold tracking-[-0.03em] sm:text-5xl">Books</h1>
        <p className="mt-3 max-w-lg text-muted">Upload a document and start reading straight away. The illustrations paint themselves in as you go.</p>
      </div>

      {/* the empty canvas on the easel */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const file = e.dataTransfer.files[0];
          if (file && !uploading) upload(file);
        }}
        onClick={() => !uploading && input.current?.click()}
        className={`rise group relative mt-10 cursor-pointer overflow-hidden rounded-minimal border-2 border-dashed px-6 py-16 text-center shadow-depth backdrop-blur-[12.5px] transition duration-500 ease-out ${
          dragging ? "scale-[1.01] border-sun bg-sun/15" : "border-line/25 bg-panel/60 hover:-translate-y-0.5 hover:border-sun/60 hover:shadow-lift"
        }`}
        style={{ ["--d" as string]: "120ms" }}
      >
        <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-[radial-gradient(circle,rgb(var(--sky)/0.35),transparent_65%)] transition-transform duration-700 group-hover:scale-125" />
        <input
          ref={input}
          type="file"
          accept={ACCEPT}
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) upload(file);
            e.target.value = "";
          }}
        />
        {uploading ? (
          <div className="relative">
            <Loader2 className="mx-auto animate-spin text-sun" />
            <p className="mt-4 font-medium">Binding "{uploading}"...</p>
            <p className="mt-1 text-sm text-muted">Splitting it into chapters and pages</p>
          </div>
        ) : (
          <div className="relative">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-cobalt/20 text-ink ring-1 ring-sky/50 dark:bg-cobalt/35 transition duration-500 group-hover:scale-110">
              <Upload size={18} />
            </span>
            <p className="mt-5 text-lg font-medium tracking-tight">Drop a document, or click to choose one</p>
            <p className="eyebrow mt-2">PDF · DOCX · TXT · Markdown</p>
            {atLimit && (
              <p className="mt-4 text-xs text-cobalt dark:text-sun">
                Free plan: {user?.limits.free_book_limit} book. Upgrade for unlimited books.
              </p>
            )}
          </div>
        )}
      </div>

      {error && (
        <div className="notice-error mt-4">
          <span>{error.message}</span>
          {error.upgrade && <UpgradeButton />}
        </div>
      )}

      <div className="mt-14 grid grid-cols-2 gap-x-8 gap-y-12 sm:grid-cols-3 lg:grid-cols-4">
        {books === null &&
          Array.from({ length: 4 }, (_, i) => <div key={i} className="aspect-[3/4] animate-pulse rounded-minimal bg-ink/10" />)}
        {books?.map((b, i) => (
          <div key={b.id} className="rise relative" style={{ ["--d" as string]: `${Math.min(i, 8) * 70}ms` }}>
            <Tilt max={10} className="group">
              <Link to={`/book/${b.id}`} className="block">
                <Volume book={b} />
              </Link>
            </Tilt>
            <button
              onClick={() => remove(b.id)}
              aria-label="Delete book"
              className="absolute right-3 top-3 z-10 rounded-tight bg-black/45 p-1.5 text-white opacity-0 backdrop-blur transition hover:bg-ember [div:hover>&]:opacity-100"
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </div>
      {books?.length === 0 && <p className="mt-2 text-center text-sm text-muted">No books on the shelf yet.</p>}
    </div>
  );
}
