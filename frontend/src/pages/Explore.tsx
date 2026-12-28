import { Music } from "lucide-react";
import { Link, Navigate, useParams } from "react-router-dom";
import { NarratorCard, useCast } from "../components/NarratorCard";
import { Tilt } from "../components/Tilt";
import { Volume } from "../components/Volume";
import { FEATURED, featuredBySlug } from "../featured";
import Reader from "./Reader";

/** The public Library: illustrated, narrated books anyone can open, and the cast who read them. */
export default function Explore() {
  const cast = useCast();
  return (
    <div className="mx-auto max-w-6xl px-4 pb-24 pt-12">
      <div className="rise">
        <span className="eyebrow">The Library</span>
        <h1 className="mt-3 text-4xl font-semibold tracking-[-0.03em] sm:text-5xl">Books to open tonight</h1>
        <p className="mt-3 max-w-xl text-muted">
          Each one painted page by page, read aloud by one of our narrators, with its own music theme. Pick a cover.
        </p>
      </div>

      <div className="mt-12 grid grid-cols-2 gap-x-8 gap-y-14 sm:grid-cols-4">
        {FEATURED.map((b, i) => {
          const narrator = cast.find((n) => n.slug === b.narrator);
          return (
            <Link key={b.slug} to={`/explore/${b.slug}`} className="rise group block" style={{ ["--d" as string]: `${i * 90}ms` }}>
              <Tilt max={10}>
                <Volume
                  book={{
                    title: b.title,
                    palette: [],
                    cover_url: b.cover,
                    page_count: b.pages.length,
                    illustrated: b.pages.length,
                    status: "ready",
                    chapters: [...new Set(b.pages.map((p) => p.chapter))],
                  }}
                />
              </Tilt>
              <p className="mt-5 text-xs leading-relaxed text-muted">{b.theme}</p>
              <div className="mt-2 flex items-center gap-2 text-xs">
                {narrator?.portrait && <img src={narrator.portrait} alt="" className="h-6 w-6 rounded-full object-cover ring-1 ring-sky/40" />}
                <span className="text-ink/80">Read by {narrator?.name ?? "a house narrator"}</span>
                <Music size={12} className="ml-auto text-sun" aria-label="Has a music theme" />
              </div>
            </Link>
          );
        })}
      </div>

      <section className="mt-28">
        <span className="eyebrow">The cast</span>
        <h2 className="mt-3 text-3xl font-semibold tracking-[-0.03em]">Meet the narrators</h2>
        <p className="mt-2 max-w-xl text-muted">Press play on a portrait to hear them. Any of them can read your books.</p>
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {cast.map((v) => (
            <NarratorCard key={v.voice_id} voice={v} />
          ))}
        </div>
      </section>
    </div>
  );
}

/** One Library book in the reader. */
export function FeaturedReader() {
  const { slug = "" } = useParams();
  const book = featuredBySlug(slug);
  if (!book) return <Navigate to="/explore" replace />;
  return <Reader key={slug} featured={book} />;
}
