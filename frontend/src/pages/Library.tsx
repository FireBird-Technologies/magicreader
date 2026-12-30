import { Plus, Trash2, Upload } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { PlanOffer } from "../components/PlanOffer";
import { UpgradeButton } from "../components/Shell";
import { Tilt } from "../components/Tilt";
import { Volume } from "../components/Volume";
import { VanGoghScreen } from "../components/VanGoghLoader";
import { api, ApiError, type Book, type BookSummary, type UploadNotes } from "../lib/api";
import { useAuth } from "../lib/auth";

const ACCEPT = ".pdf,.docx,.txt,.md,.markdown,.vtt,.srt";

export default function Library() {
  const { user, refresh } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [books, setBooks] = useState<BookSummary[] | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState<string | null>(null);
  // the Van Gogh loader while a document is opened: about how long it takes, and when it is done
  const [uploadSecs, setUploadSecs] = useState(8);
  const [opened, setOpened] = useState(false);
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
    setOpened(false);
    // a PDF may have pictures to read with OCR, so it can take longer
    const mb = file.size / 1024 / 1024;
    setUploadSecs(Math.min(60, Math.round(5 + mb * (file.name.toLowerCase().endsWith(".pdf") ? 3 : 1))));
    setUploading(file.name);
    try {
      const form = new FormData();
      form.append("file", file);
      const book = await api.post<Book & { notes: UploadNotes }>("/books", form);
      // the brush finishes its stroke, then on to setup
      setOpened(true);
      await new Promise((r) => setTimeout(r, 650));
      navigate(`/book/${book.id}/setup`, { state: { notes: book.notes } });
    } catch (e) {
      const err = e as ApiError;
      setError({ message: err.message, upgrade: err.status === 402 });
      setUploading(null);
    }
  };

  const [confirming, setConfirming] = useState<number | null>(null);
  const remove = async (id: number) => {
    setConfirming(null);
    setBooks((b) => b?.filter((x) => x.id !== id) ?? null);
    await api.del(`/books/${id}`).catch(() => {});
    load();
  };

  // the big upload area is only for someone with no books yet
  const firstBook = books !== null && books.length === 0;
  // the free plan makes one book; after that, choosing a file would only end in an error
  const atLimit = !user?.is_pro && (books?.length ?? 0) >= (user?.limits.free_book_limit ?? 1);
  const choose = () => (atLimit ? setError({ message: "The free plan makes one book. Get Unlimited to make as many as you like.", upgrade: true }) : input.current?.click());

  return (
    <div className="mx-auto max-w-6xl px-4 pb-24 pt-12">
      <div className="rise flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="eyebrow">Your shelf</span>
          <h1 className="mt-3 text-4xl font-semibold tracking-[-0.03em] sm:text-5xl">Books</h1>
          {firstBook && <p className="mt-3 max-w-lg text-muted">Upload a document, choose its pages, its look and its narrator, and it becomes an illustrated book.</p>}
        </div>
        {!firstBook && books && (
          <button className="btn-primary" disabled={!!uploading} onClick={choose}>
            <Plus size={16} /> {uploading ? "Opening your document..." : "New book"}
          </button>
        )}
      </div>
      {uploading && (
        <VanGoghScreen
          seconds={uploadSecs}
          done={opened}
          phrases={[`Opening "${uploading}"`, "Finding the chapters", "Reading every page", "Adding magic", "Almost ready"]}
        />
      )}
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

      {/* the empty canvas on the easel: only before the first book */}
      {firstBook && (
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
        onClick={() => !uploading && choose()}
        className={`rise group relative mt-10 cursor-pointer overflow-hidden rounded-minimal border-2 border-dashed px-6 py-16 text-center shadow-depth backdrop-blur-[12.5px] transition duration-500 ease-out ${
          dragging ? "scale-[1.01] border-sun bg-sun/15" : "border-line/25 bg-panel/60 hover:-translate-y-0.5 hover:border-sun/60 hover:shadow-lift"
        }`}
        style={{ ["--d" as string]: "120ms" }}
      >
        <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-[radial-gradient(circle,rgb(var(--sky)/0.35),transparent_65%)] transition-transform duration-700 group-hover:scale-125" />
        <div className="relative">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-cobalt/20 text-ink ring-1 ring-sky/50 dark:bg-cobalt/35 transition duration-500 group-hover:scale-110">
            <Upload size={18} />
          </span>
          <p className="mt-5 text-lg font-medium tracking-tight">Drop a document, or click to choose one</p>
          <p className="eyebrow mt-2">PDF · DOCX · TXT · Markdown · Zoom transcripts (VTT, SRT)</p>
          {!user?.is_pro && <p className="mt-4 text-xs text-cobalt dark:text-sun">Free plan: one book of up to {user?.limits.free_pages} pages.</p>}
        </div>
      </div>
      )}

      {error && (
        <div className="notice-error mt-4">
          <span>{error.message}</span>
          {error.upgrade && <UpgradeButton />}
        </div>
      )}

      {/* once the free book is made, what Unlimited adds */}
      {atLimit && <PlanOffer className="rise mt-8" />}

      <div className="mt-14 grid grid-cols-2 gap-x-8 gap-y-12 sm:grid-cols-3 lg:grid-cols-4">
        {books === null && Array.from({ length: 4 }, (_, i) => <div key={i} className="placeholder aspect-[3/4]" />)}
        {books?.map((b, i) => (
          <div key={b.id} className="rise relative" style={{ ["--d" as string]: `${Math.min(i, 8) * 70}ms` }}>
            <Tilt max={10} className="group">
              <Link to={b.status === "draft" ? `/book/${b.id}/setup` : `/book/${b.id}`} className="block">
                <Volume book={b} />
              </Link>
            </Tilt>
            {b.status === "draft" && (
              <span className="pointer-events-none absolute left-2 top-2 z-10 whitespace-nowrap rounded-full bg-sun px-2 py-1 font-mono text-[9px] uppercase tracking-[0.1em] text-night sm:left-3 sm:top-3 sm:px-2.5 sm:text-[10px] sm:tracking-[0.14em]">
                <span className="sm:hidden">Set up</span>
                <span className="hidden sm:inline">Finish setting up</span>
              </span>
            )}
            {confirming === b.id ? (
              <div className="absolute inset-x-3 top-3 z-20 flex items-center gap-2 rounded-tight bg-black/75 p-2 text-sm text-white backdrop-blur">
                <span className="flex-1 pl-1">Delete this book?</span>
                <button className="rounded-tight bg-ember px-2.5 py-1 text-xs font-medium" onClick={() => remove(b.id)}>
                  Delete
                </button>
                <button className="rounded-tight px-2 py-1 text-xs text-white/75 hover:text-white" onClick={() => setConfirming(null)}>
                  Keep
                </button>
              </div>
            ) : (
              <button
                onClick={() => setConfirming(b.id)}
                aria-label="Delete book"
                className="absolute right-3 top-3 z-10 rounded-tight bg-black/45 p-1.5 text-white opacity-0 backdrop-blur transition hover:bg-ember [div:hover>&]:opacity-100"
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
