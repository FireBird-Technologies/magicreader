import type { BookSummary } from "../lib/api";
import { SwirlSketch } from "./PageArt";

const FALLBACK = ["#0a1a48", "#15347a", "#3a6cbd", "#e8d5b5", "#f4c430"];

export type VolumeBook = Pick<BookSummary, "title" | "palette" | "cover_url" | "page_count" | "illustrated" | "status" | "chapters">;

/** A book as an object: cover, spine shading, and a block of page edges behind it. */
export function Volume({ book }: { book: VolumeBook }) {
  const progress = book.page_count ? Math.round((book.illustrated / book.page_count) * 100) : 0;
  const [a, b, c] = [book.palette[0] ?? "#13265a", book.palette[2] ?? "#1f4e9c", book.palette[4] ?? "#f4c430"];
  return (
    <div
      className="relative aspect-[3/4] rounded-r-minimal rounded-l-tight transition-shadow duration-500"
      style={{
        // stacked page edges give the cover its thickness
        boxShadow:
          "5px 5px 0 -1px rgb(var(--paper)), 6px 6px 0 -1px rgb(var(--line)/.18), 9px 9px 0 -2px rgb(var(--paper)), 10px 10px 0 -2px rgb(var(--line)/.15), var(--shadow-lift)",
      }}
    >
      <div
        className="absolute inset-0 overflow-hidden rounded-r-minimal rounded-l-tight"
        style={{ background: `radial-gradient(120% 80% at 70% 20%, ${c}55, transparent 50%), linear-gradient(160deg, ${a}, ${b})` }}
      >
        {!book.cover_url && (
          // no illustration yet: a painted cover from the book's own palette
          <div className="absolute inset-0 saturate-[.85] transition duration-700 ease-out group-hover:scale-[1.04] group-hover:saturate-[1.15]">
            <SwirlSketch palette={book.palette.length >= 3 ? book.palette : FALLBACK} seed={book.title.length * 7 + 3} />
          </div>
        )}
        {book.cover_url && (
          <img
            src={book.cover_url}
            alt=""
            className="absolute inset-0 h-full w-full animate-fade-in object-cover saturate-[.7] transition duration-700 ease-out group-hover:scale-[1.04] group-hover:saturate-[1.15]"
          />
        )}
        {/* spine fold and binding light */}
        <div className="absolute inset-y-0 left-0 w-5 bg-gradient-to-r from-black/45 via-white/10 to-transparent" />
        <div className="absolute inset-y-0 left-5 w-px bg-black/20" />
        {/* glass caption, like a label pasted on the cover */}
        <div
          className="absolute inset-x-2 bottom-2 rounded-tight border border-white/15 bg-black/35 p-3 backdrop-blur-[3px] transition-transform duration-500 ease-out group-hover:-translate-y-1"
          style={{ transform: "translateZ(24px)" }}
        >
          <h3 className="line-clamp-2 text-[15px] font-semibold leading-snug text-[#fbf3dc]">{book.title}</h3>
          <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.14em] text-[#fbf3dc]/70">
            {book.page_count} pages · {book.chapters.length} ch
          </p>
        </div>
        {book.status === "illustrating" && book.page_count > 0 && (
          <div className="absolute inset-x-0 top-0 h-1 bg-black/25">
            <div className="h-full bg-sun shadow-[0_0_12px_#f4c430] transition-all duration-700" style={{ width: `${progress}%` }} />
          </div>
        )}
      </div>
    </div>
  );
}
