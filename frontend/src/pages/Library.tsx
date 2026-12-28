import { Loader2, Trash2, Upload } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { UpgradeButton } from "../components/Shell";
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
      navigate(`/book/${book.id}`);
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
    <div className="mx-auto max-w-6xl px-4 py-10">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Your books</h1>
          <p className="mt-1 text-sm text-zinc-500">Upload a document and start reading straight away. Illustrations fill in as you go.</p>
        </div>
      </div>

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
        className={`mt-8 flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed px-6 py-14 text-center transition ${
          dragging
            ? "border-zinc-900 bg-zinc-50 dark:border-white dark:bg-zinc-900"
            : "border-zinc-300 hover:border-zinc-400 hover:bg-zinc-50/60 dark:border-zinc-700 dark:hover:border-zinc-600 dark:hover:bg-zinc-900/40"
        }`}
      >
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
          <>
            <Loader2 className="animate-spin text-zinc-400" />
            <p className="mt-4 font-medium">Binding "{uploading}"...</p>
            <p className="mt-1 text-sm text-zinc-500">Splitting it into chapters and pages</p>
          </>
        ) : (
          <>
            <span className="flex h-11 w-11 items-center justify-center rounded-full border border-zinc-200 dark:border-zinc-700">
              <Upload size={18} />
            </span>
            <p className="mt-4 font-medium">Drop a document, or click to choose one</p>
            <p className="mt-1 text-sm text-zinc-500">PDF, DOCX, TXT or Markdown</p>
            {atLimit && <p className="mt-3 text-xs text-amber-600 dark:text-amber-400">Free plan: {user?.limits.free_book_limit} book. Upgrade for unlimited books.</p>}
          </>
        )}
      </div>

      {error && (
        <div className="mt-4 flex items-center justify-between gap-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          <span>{error.message}</span>
          {error.upgrade && <UpgradeButton />}
        </div>
      )}

      <div className="mt-10 grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-4">
        {books === null &&
          Array.from({ length: 4 }, (_, i) => <div key={i} className="aspect-[3/4] animate-pulse rounded-xl bg-zinc-100 dark:bg-zinc-900" />)}
        {books?.map((b) => {
          const progress = b.page_count ? Math.round((b.illustrated / b.page_count) * 100) : 0;
          return (
            <div key={b.id} className="group relative">
              <Link to={`/book/${b.id}`} className="block">
                <div
                  className="relative aspect-[3/4] overflow-hidden rounded-xl border border-zinc-200 shadow-sm transition group-hover:-translate-y-0.5 group-hover:shadow-md dark:border-zinc-800"
                  style={{
                    background: `linear-gradient(160deg, ${b.palette[0] ?? "#27272a"}, ${b.palette[2] ?? "#52525b"})`,
                  }}
                >
                  {b.cover_url && <img src={b.cover_url} alt="" className="absolute inset-0 h-full w-full object-cover animate-fade-in" />}
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-4 pt-12">
                    <h3 className="line-clamp-3 font-semibold leading-snug text-white">{b.title}</h3>
                    <p className="mt-1 text-xs text-white/70">
                      {b.page_count} pages · {b.chapters.length} chapters
                    </p>
                  </div>
                  {b.status === "illustrating" && (
                    <div className="absolute inset-x-0 top-0 h-1 bg-black/20">
                      <div className="h-full bg-white transition-all" style={{ width: `${progress}%` }} />
                    </div>
                  )}
                </div>
              </Link>
              <button
                onClick={() => remove(b.id)}
                aria-label="Delete book"
                className="absolute right-2 top-3 rounded-md bg-black/40 p-1.5 text-white opacity-0 backdrop-blur transition hover:bg-black/60 group-hover:opacity-100"
              >
                <Trash2 size={14} />
              </button>
            </div>
          );
        })}
      </div>
      {books?.length === 0 && <p className="mt-2 text-center text-sm text-zinc-500">No books yet.</p>}
    </div>
  );
}
