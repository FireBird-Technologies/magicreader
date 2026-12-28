import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

const WPM = 150; // a relaxed reading-aloud pace, to show the book like a video's running time

const clock = (words: number) => {
  const s = Math.round((words / WPM) * 60);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
};

type Props = {
  /** Word count of every page, in order. */
  words: number[];
  /** The chapter of every page, in order. */
  chapterOf: number[];
  chapters: string[];
  skipped: Set<number>;
  /** Keep pages from..to (inclusive) and skip everything outside. */
  onRange: (from: number, to: number) => void;
  onJump?: (index: number) => void;
};

/**
 * The whole document laid out like a video editor's timeline: every page is a bar as tall as it is
 * long, and two handles mark where the book starts and ends. Drag them to trim.
 */
export function PageTimeline({ words, chapterOf, chapters, skipped, onRange, onJump }: Props) {
  const track = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<"start" | "end" | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  // while a handle is dragged only the timeline moves; the pages below update on release,
  // so a document of thousands of pages stays smooth
  const [preview, setPreview] = useState<{ from: number; to: number } | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const count = words.length;
  if (!count) return null;

  let keptFrom = 0;
  while (keptFrom < count - 1 && skipped.has(keptFrom)) keptFrom++;
  let keptTo = count - 1;
  while (keptTo > keptFrom && skipped.has(keptTo)) keptTo--;
  const from = preview?.from ?? keptFrom;
  const to = preview?.to ?? keptTo;

  const max = Math.max(...words, 1);

  // a smoothed outline of the document, sampled to at most 120 points
  const samples = Math.min(count, 120);
  const ys = Array.from({ length: samples }, (_, j) => {
    const a = Math.floor((j * count) / samples), b = Math.max(a + 1, Math.floor(((j + 1) * count) / samples));
    const avg = words.slice(a, b).reduce((x, y) => x + y, 0) / (b - a);
    return 92 - (avg / max) * 74;
  });
  const smooth = ys.map((y, j) => (ys[j - 1] ?? y) * 0.25 + y * 0.5 + (ys[j + 1] ?? y) * 0.25);
  const pts = smooth.map((y, j) => [samples === 1 ? 500 : (j / (samples - 1)) * 1000, y] as const);
  let ridge = `M0,${pts[0][1].toFixed(1)}`;
  for (let j = 0; j < pts.length - 1; j++) {
    const [x0, y0] = pts[j], [x1, y1] = pts[j + 1];
    const mx = (x0 + x1) / 2;
    ridge += ` C${mx.toFixed(1)},${y0.toFixed(1)} ${mx.toFixed(1)},${y1.toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)}`;
  }
  if (pts.length === 1) ridge += ` L1000,${pts[0][1].toFixed(1)}`;
  const shape = `${ridge} L1000,100 L0,100 Z`;

  // each chapter's run of pages
  const spans: { chapter: number; start: number; end: number }[] = [];
  chapterOf.forEach((c, i) => {
    const last = spans[spans.length - 1];
    if (last && last.chapter === c) last.end = i + 1;
    else spans.push({ chapter: c, start: i, end: i + 1 });
  });
  const before = (i: number) => words.slice(0, i).reduce((a, b) => a + b, 0);
  // while dragging, count the previewed range as kept (minus pages skipped one by one inside it)
  const keptWords = words.reduce((a, w, i) => (i < from || i > to || (skipped.has(i) && i > keptFrom && i < keptTo) ? a : a + w), 0);
  // pages skipped one by one inside the range, merged into runs so there are few marks to draw
  const runs: [number, number][] = [];
  for (let i = from + 1; i < to; i++) {
    if (!skipped.has(i)) continue;
    const last = runs[runs.length - 1];
    if (last && last[1] === i) last[1] = i + 1;
    else runs.push([i, i + 1]);
  }
  const pct = (i: number) => `${(i / count) * 100}%`;

  const indexAt = (clientX: number) => {
    const r = track.current!.getBoundingClientRect();
    return Math.max(0, Math.min(count - 1, Math.floor(((clientX - r.left) / r.width) * count)));
  };

  const next = (which: "start" | "end", i: number) => (which === "start" ? { from: Math.min(i, to), to } : { from, to: Math.max(i, from) });
  const move = (which: "start" | "end", i: number) => {
    const r = next(which, i);
    onRange(r.from, r.to);
  };

  const grab = (which: "start" | "end") => (e: PointerEvent) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDrag(which);
    setPreview({ from, to });
  };
  const release = () => {
    if (preview && (preview.from !== keptFrom || preview.to !== keptTo)) onRange(preview.from, preview.to);
    setPreview(null);
    setDrag(null);
  };

  const keys = (which: "start" | "end") => (e: KeyboardEvent) => {
    // big documents move in bigger steps: Shift jumps a twentieth of the book
    const step = e.shiftKey || e.key === "PageUp" || e.key === "PageDown" ? Math.max(10, Math.round(count / 20)) : 1;
    const at = which === "start" ? from : to;
    if (e.key === "ArrowLeft" || e.key === "ArrowDown" || e.key === "PageDown") move(which, Math.max(0, at - step));
    else if (e.key === "ArrowRight" || e.key === "ArrowUp" || e.key === "PageUp") move(which, Math.min(count - 1, at + step));
    else if (e.key === "Home") move(which, 0);
    else if (e.key === "End") move(which, count - 1);
    else return;
    e.preventDefault();
  };

  const handle = (which: "start" | "end") => {
    const at = which === "start" ? from : to;
    return (
      <span
        role="slider"
        tabIndex={0}
        aria-label={which === "start" ? "First page" : "Last page"}
        aria-valuemin={1}
        aria-valuemax={count}
        aria-valuenow={at + 1}
        onPointerDown={grab(which)}
        onClick={(e) => e.stopPropagation()}
        onPointerMove={(e) => drag === which && setPreview(next(which, indexAt(e.clientX)))}
        onPointerUp={release}
        onPointerCancel={release}
        onKeyDown={keys(which)}
        className={`absolute -bottom-1 -top-1 z-10 flex w-4 cursor-ew-resize touch-none items-center justify-center bg-sun shadow-depth outline-none transition-[transform] focus-visible:ring-2 focus-visible:ring-ink ${
          which === "start" ? "-translate-x-full rounded-l-md" : "rounded-r-md"
        } ${drag === which ? "scale-y-105" : "hover:scale-y-105"}`}
        style={{ left: which === "start" ? pct(from) : pct(to + 1) }}
      >
        <span className="h-5 w-[3px] rounded-full bg-night/50" />
        {drag === which && (
          <span className="absolute -top-8 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-night px-2 py-0.5 font-mono text-[10px] text-sun">
            Page {at + 1}
          </span>
        )}
      </span>
    );
  };

  return (
    <div className="w-full select-none">
      <div className="mb-2 flex items-baseline justify-between gap-3 font-mono text-[11px] text-muted">
        <span>
          Page {from + 1} · {clock(before(from))}
        </span>
        <span className="text-ink">
          {clock(keptWords)} of reading
          {hover !== null && (
            <span className="text-muted">
              {" "}
              · page {hover + 1}, {chapters[chapterOf[hover]] ?? ""}
            </span>
          )}
        </span>
        <span>
          Page {to + 1} · {clock(before(to + 1))}
        </span>
      </div>

      <div className="px-4">
        <div
          ref={track}
          className="relative h-16 cursor-pointer"
          onPointerLeave={() => setHover(null)}
          onPointerMove={(e) => setHover(indexAt(e.clientX))}
          onClick={(e) => onJump?.(indexAt(e.clientX))}
        >
          {/* the whole document as one flowing shape: taller where there is more to read */}
          <svg viewBox="0 0 1000 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden>
            <defs>
              <linearGradient id="tl-kept" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="rgb(var(--sun))" stopOpacity="0.95" />
                <stop offset="1" stopColor="rgb(var(--sun))" stopOpacity="0.15" />
              </linearGradient>
              <clipPath id="tl-range">
                <rect x={(from / count) * 1000} y="-10" width={((to + 1 - from) / count) * 1000} height="120" />
              </clipPath>
            </defs>
            <path d={shape} fill="rgb(var(--ink) / 0.08)" />
            <path d={shape} fill="url(#tl-kept)" clipPath="url(#tl-range)" className="transition-all duration-200" />
            <path d={ridge} fill="none" stroke="rgb(var(--sun))" strokeWidth="1.5" vectorEffect="non-scaling-stroke" clipPath="url(#tl-range)" />
            <path d={ridge} fill="none" stroke="rgb(var(--ink) / 0.2)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          </svg>

          {/* pages skipped one by one inside the kept span */}
          {runs.map(([a, b]) => (
            <span key={a} className="pointer-events-none absolute bottom-0 h-1.5 min-w-[2px] rounded-full bg-ember/70" style={{ left: pct(a), width: pct(b - a) }} />
          ))}

          {/* where the pointer is */}
          {hover !== null && !drag && (
            <span className="pointer-events-none absolute -top-1 bottom-0 w-px bg-ink/40" style={{ left: pct(hover + 0.5) }}>
              <span className="absolute -top-1 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-ink" />
            </span>
          )}

          {/* the kept span, framed like a video trim */}
          <span
            className="pointer-events-none absolute -bottom-1 -top-1 rounded-sm border-y-2 border-sun/80"
            style={{ left: pct(from), width: pct(to + 1 - from) }}
          />
          {handle("start")}
          {handle("end")}
        </div>

        {/* chapters, as a ribbon under the shape */}
        {/* placed by share of the book, so any number of chapters fits; names only where there is room */}
        <div className="relative mt-2 h-5">
          {spans.map((c) => {
            const inside = c.end > from && c.start <= to;
            const px = width * ((c.end - c.start) / count);
            return (
              <button
                key={`${c.chapter}-${c.start}`}
                onClick={() => onJump?.(c.start)}
                title={`${chapters[c.chapter] ?? `Chapter ${c.chapter + 1}`} · pages ${c.start + 1} to ${c.end}`}
                className={`absolute inset-y-0 truncate text-left text-[10px] leading-5 transition ${px >= 6 ? "rounded-[3px] border-x border-canvas" : ""} ${px >= 48 ? "px-1.5" : ""} ${
                  inside ? "bg-sun/15 text-ink hover:bg-sun/30" : "bg-ink/[0.04] text-muted/60 hover:text-muted"
                }`}
                style={{ left: pct(c.start), width: pct(c.end - c.start) }}
              >
                {px >= 48 ? chapters[c.chapter] ?? "" : ""}
              </button>
            );
          })}
        </div>
      </div>

      <p className="mt-2 text-center text-[11px] text-muted">Drag the handles to choose where the book starts and ends. Click the shape or a chapter to find it below.</p>
    </div>
  );
}
