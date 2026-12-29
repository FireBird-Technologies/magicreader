import { ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { api } from "../lib/api";

/** One page of the outline: [word count, chapter index, opening words]. */
export type OutlinePage = [number, number, string];

const PER_GROUP = 30; // page cards shown at once
const ROW = 52; // chapter row height, for the windowed list
const OVERSCAN = 6;

type Hit = { index: number; before: string; match: string; after: string };

/**
 * Pick pages from a document of any size. Only what is on screen is drawn: a windowed list of
 * chapters, the chosen chapter's pages thirty at a time, and search across the full text.
 * Click a page to skip it, Shift-click to skip a run, or type ranges like "12, 40-55".
 */
export function PagePicker({
  bookId,
  pages,
  chapters,
  skipped,
  onChange,
  jump,
}: {
  bookId: number;
  pages: OutlinePage[];
  chapters: string[];
  skipped: Set<number>;
  /** Skip (or keep) these page indices. */
  onChange: (indices: number[], skip: boolean) => void;
  /** Show this page; the nonce lets the same page be asked for twice. */
  jump: { index: number; nonce: number } | null;
}) {
  // the pages of every chapter, in order
  const byChapter = useMemo(() => {
    const m = new Map<number, number[]>();
    pages.forEach(([, c], i) => (m.get(c) ?? m.set(c, []).get(c)!).push(i));
    return [...m.entries()].sort((a, b) => a[1][0] - b[1][0]);
  }, [pages]);
  const keptIn = (list: number[]) => list.reduce((n, i) => (skipped.has(i) ? n : n + 1), 0);

  const [row, setRow] = useState(0); // which chapter is open
  const [group, setGroup] = useState(0); // which thirty of its pages
  const [flash, setFlash] = useState<number | null>(null);
  const anchor = useRef<number | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const [scroll, setScroll] = useState(0);
  const [height, setHeight] = useState(480);

  const open = byChapter[Math.min(row, byChapter.length - 1)];
  const openPages = open?.[1] ?? [];
  const groups = Math.max(1, Math.ceil(openPages.length / PER_GROUP));
  const shown = openPages.slice(group * PER_GROUP, (group + 1) * PER_GROUP);

  const show = (index: number) => {
    const r = byChapter.findIndex(([c]) => c === pages[index]?.[1]);
    if (r < 0) return;
    setRow(r);
    setGroup(Math.floor(byChapter[r][1].indexOf(index) / PER_GROUP));
    setFlash(index);
    // bring the chapter row into view in the list
    const el = list.current;
    if (el && (r * ROW < el.scrollTop || (r + 1) * ROW > el.scrollTop + el.clientHeight)) el.scrollTop = r * ROW - el.clientHeight / 3;
  };
  useEffect(() => {
    if (jump) show(jump.index);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jump]);
  useEffect(() => {
    if (flash === null) return;
    const t = setTimeout(() => setFlash(null), 1600);
    return () => clearTimeout(t);
  }, [flash]);

  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setHeight(el.clientHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // click: skip or keep one page. Shift-click: the same for every page since the last one clicked
  const clickPage = (i: number, e: MouseEvent) => {
    const skip = !skipped.has(i);
    if (e.shiftKey && anchor.current !== null) {
      const [a, b] = [Math.min(anchor.current, i), Math.max(anchor.current, i)];
      onChange(Array.from({ length: b - a + 1 }, (_, k) => a + k), skip);
    } else onChange([i], skip);
    anchor.current = i;
  };

  const first = Math.max(0, Math.floor(scroll / ROW) - OVERSCAN);
  const last = Math.min(byChapter.length, Math.ceil((scroll + height) / ROW) + OVERSCAN);

  return (
    <div>
      <Tools count={pages.length} onRanges={onChange} onJump={show} bookId={bookId} skipped={skipped} />

      <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
        {/* chapters: only the rows in view are drawn */}
        <div className="glass rounded-minimal p-1.5">
          <div ref={list} onScroll={(e) => setScroll(e.currentTarget.scrollTop)} className="book-scroll relative h-[min(60vh,560px)] overflow-y-auto">
            <div style={{ height: byChapter.length * ROW }} className="relative">
              {byChapter.slice(first, last).map(([c, idx], k) => {
                const r = first + k;
                const kept = keptIn(idx);
                const selected = r === row;
                return (
                  <button
                    key={c}
                    onClick={() => {
                      setRow(r);
                      setGroup(0);
                    }}
                    className={`absolute inset-x-0 flex items-center gap-3 rounded-tight px-3 text-left transition ${selected ? "bg-sun/15" : "hover:bg-ink/[0.05]"}`}
                    style={{ top: r * ROW, height: ROW - 4 }}
                  >
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate text-sm ${kept ? "" : "text-muted line-through decoration-ink/30"}`}>{chapters[c] ?? `Chapter ${c + 1}`}</span>
                      <span className="block font-mono text-[10px] text-muted">
                        {kept === idx.length ? `${idx.length} ${idx.length === 1 ? "page" : "pages"}` : `${kept} of ${idx.length} kept`}
                      </span>
                    </span>
                    {/* a thin bar of how much of the chapter is kept */}
                    <span className="h-1 w-10 shrink-0 overflow-hidden rounded-full bg-ink/10">
                      <span className="block h-full bg-sun" style={{ width: `${(kept / idx.length) * 100}%` }} />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* the open chapter's pages, thirty at a time */}
        <div className="min-w-0">
          {open && (
            <header className="mb-3 flex flex-wrap items-center gap-3">
              <h3 className="min-w-0 flex-1 truncate font-semibold tracking-tight">{chapters[open[0]] ?? `Chapter ${open[0] + 1}`}</h3>
              <button className="btn-ghost !py-1 text-xs" onClick={() => onChange(openPages, keptIn(openPages) > 0)}>
                {keptIn(openPages) > 0 ? "Skip chapter" : "Keep chapter"}
              </button>
              {groups > 1 && (
                <span className="flex items-center gap-1 font-mono text-[11px] text-muted">
                  <button className="btn-ghost !p-1" disabled={group === 0} onClick={() => setGroup(group - 1)} aria-label="Earlier pages">
                    <ChevronLeft size={14} />
                  </button>
                  pages {shown[0] + 1} to {shown[shown.length - 1] + 1}
                  <button className="btn-ghost !p-1" disabled={group >= groups - 1} onClick={() => setGroup(group + 1)} aria-label="Later pages">
                    <ChevronRight size={14} />
                  </button>
                </span>
              )}
            </header>
          )}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {shown.map((i) => {
              const [words, , text] = pages[i];
              const off = skipped.has(i);
              return (
                <button
                  key={i}
                  onClick={(e) => clickPage(i, e)}
                  className={`group rounded-minimal border p-4 text-left transition duration-300 ${
                    flash === i ? "border-sun ring-2 ring-sun/60" : off ? "border-line/10 bg-transparent opacity-45" : "border-line/15 bg-panel/60 hover:-translate-y-0.5 hover:border-sun/50"
                  }`}
                >
                  <span className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
                    <span>
                      Page {i + 1} · {words} words
                    </span>
                    <span className={off ? "text-ember" : "text-sun opacity-0 transition group-hover:opacity-100"}>{off ? "Skipped" : "Skip"}</span>
                  </span>
                  <span className={`mt-2 line-clamp-3 block text-sm leading-relaxed ${off ? "line-through decoration-ink/30" : ""}`}>{text}</span>
                </button>
              );
            })}
          </div>
          <p className="mt-3 text-[11px] text-muted">Click a page to skip it. Shift-click another to skip every page in between.</p>
        </div>
      </div>
    </div>
  );
}

/** "3, 10-20, 40" (page numbers from 1) into page indices. */
function parseRanges(text: string, count: number): number[] {
  const out = new Set<number>();
  for (const part of text.split(/[,\s]+/)) {
    const m = part.match(/^(\d+)(?:-(\d+))?$/);
    if (!m) continue;
    const a = Math.max(1, Number(m[1])), b = Math.min(count, Number(m[2] ?? m[1]));
    for (let n = Math.min(a, b); n <= Math.max(a, b) && n <= count; n++) out.add(n - 1);
  }
  return [...out];
}

function Tools({
  count,
  onRanges,
  onJump,
  bookId,
  skipped,
}: {
  count: number;
  onRanges: (indices: number[], skip: boolean) => void;
  onJump: (index: number) => void;
  bookId: number;
  skipped: Set<number>;
}) {
  const [ranges, setRanges] = useState("");
  const [goto, setGoto] = useState("");
  const [q, setQ] = useState("");
  const [result, setResult] = useState<{ total: number; hits: Hit[] } | null>(null);
  const picked = parseRanges(ranges, count);

  // search the full text, a moment after typing stops
  useEffect(() => {
    if (q.trim().length < 2) return setResult(null);
    const t = setTimeout(() => {
      api
        .get<{ total: number; hits: Hit[] }>(`/books/${bookId}/search?q=${encodeURIComponent(q.trim())}`)
        .then(setResult)
        .catch(() => setResult(null));
    }, 300);
    return () => clearTimeout(t);
  }, [q, bookId]);

  return (
    <div className="flex flex-wrap items-start gap-3">
      <div className="flex min-w-[260px] flex-1 items-center gap-2">
        <input value={ranges} onChange={(e) => setRanges(e.target.value)} placeholder="Pages, like 12, 40-55" className="input !py-1.5 text-sm" aria-label="Page numbers or ranges" />
        <button className="btn-ghost !py-1.5 text-sm" disabled={!picked.length} onClick={() => (onRanges(picked, true), setRanges(""))}>
          Skip {picked.length || ""}
        </button>
        <button className="btn-ghost !py-1.5 text-sm" disabled={!picked.length} onClick={() => (onRanges(picked, false), setRanges(""))}>
          Keep
        </button>
      </div>

      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const n = Number(goto);
          if (n >= 1 && n <= count) onJump(n - 1);
        }}
      >
        <input value={goto} onChange={(e) => setGoto(e.target.value.replace(/\D/g, ""))} placeholder={`Page 1 to ${count}`} inputMode="numeric" className="input !w-32 !py-1.5 text-sm" aria-label="Go to page" />
        <button className="btn-ghost !py-1.5 text-sm">Go</button>
      </form>

      <div className="relative min-w-[240px] flex-1">
        <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find words in the document" className="input !py-1.5 !pl-8 text-sm" aria-label="Search the document" />
        {q && (
          <button className="absolute right-2 top-1/2 -translate-y-1/2 text-muted hover:text-ink" onClick={() => setQ("")} aria-label="Clear search">
            <X size={14} />
          </button>
        )}
        {result && (
          <div className="card !bg-panel absolute inset-x-0 top-full z-30 mt-2 max-h-80 overflow-y-auto p-1.5 shadow-float">
            <p className="px-2 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
              {result.total ? `${result.total} ${result.total === 1 ? "page" : "pages"}${result.total > result.hits.length ? `, first ${result.hits.length} shown` : ""}` : "No pages match"}
            </p>
            {result.hits.map((h) => (
              <div key={h.index} className="flex items-start gap-2 rounded-tight px-2 py-1.5 hover:bg-ink/[0.05]">
                <button className="min-w-0 flex-1 text-left text-xs leading-relaxed" onClick={() => onJump(h.index)}>
                  <span className="mr-2 font-mono text-[10px] text-sun">p.{h.index + 1}</span>
                  <span className="text-muted">{h.before}</span>
                  <mark className="rounded bg-sun/30 px-0.5 text-ink">{h.match}</mark>
                  <span className="text-muted">{h.after}</span>
                </button>
                <button className="btn-ghost !px-2 !py-0.5 text-[11px]" onClick={() => onRanges([h.index], !skipped.has(h.index))}>
                  {skipped.has(h.index) ? "Keep" : "Skip"}
                </button>
              </div>
            ))}
            {result.hits.length > 1 && (
              <button
                className="btn-ghost mt-1 w-full justify-center !py-1 text-xs"
                onClick={() => onRanges(result.hits.map((h) => h.index), true)}
              >
                Skip these {result.hits.length}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
