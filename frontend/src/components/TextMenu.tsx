import { Type } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ReaderPrefs } from "../lib/readerPrefs";

type Option<K extends keyof ReaderPrefs> = { value: ReaderPrefs[K]; label: string; hint?: string };

const LAYOUTS: Option<"layout">[] = [
  { value: "auto", label: "Surprise me", hint: "A different arrangement on every page" },
  { value: "spread", label: "Side by side", hint: "Picture left, words right" },
  { value: "panel", label: "Floating page", hint: "Full picture, words on parchment" },
  { value: "veil", label: "On the picture", hint: "Words written onto the art" },
];
const SIZES: Option<"size">[] = [
  { value: "s", label: "S" },
  { value: "m", label: "M" },
  { value: "l", label: "L" },
];
const FONTS: Option<"font">[] = [
  { value: "sans", label: "Modern" },
  { value: "serif", label: "Classic" },
];
const PACES: Option<"pace">[] = [
  { value: "tone", label: "Match the tone", hint: "Slower for calm, faster for action" },
  { value: "steady", label: "Steady", hint: "The same speed throughout" },
];

function Segmented<K extends keyof ReaderPrefs>({
  options,
  value,
  onChange,
}: {
  options: Option<K>[];
  value: ReaderPrefs[K];
  onChange: (v: ReaderPrefs[K]) => void;
}) {
  return (
    <div className="flex gap-1 rounded-tight bg-ink/[0.06] p-1">
      {options.map((o) => (
        <button
          key={String(o.value)}
          onClick={() => onChange(o.value)}
          className={`flex-1 rounded-[3px] px-2 py-1.5 text-xs font-medium transition ${
            value === o.value ? "bg-sun text-night shadow-depth" : "text-muted hover:text-ink"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** The reader's text settings: layout, size, typeface and narration pace. */
export function TextMenu({
  prefs,
  update,
  paceLabel,
}: {
  prefs: ReaderPrefs;
  update: (p: Partial<ReaderPrefs>) => void;
  paceLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button className="btn-ghost !px-2.5" onClick={() => setOpen((o) => !o)} aria-label="Text and layout" title="Text and layout">
        <Type size={15} />
      </button>
      {open && (
        <div className="card absolute right-0 top-full z-50 mt-2 w-80 space-y-5 p-4 shadow-float">
          <div>
            <p className="eyebrow mb-2">Layout</p>
            <div className="grid grid-cols-2 gap-2">
              {LAYOUTS.map((o) => (
                <button
                  key={o.value}
                  onClick={() => update({ layout: o.value })}
                  className={`rounded-tight border p-2.5 text-left transition ${
                    prefs.layout === o.value ? "border-sun bg-sun/10" : "border-line/15 hover:border-sun/50"
                  }`}
                >
                  <span className="block text-sm font-medium">{o.label}</span>
                  <span className="mt-0.5 block text-[11px] leading-snug text-muted">{o.hint}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="eyebrow mb-2">Text size</p>
              <Segmented options={SIZES} value={prefs.size} onChange={(size) => update({ size })} />
            </div>
            <div>
              <p className="eyebrow mb-2">Typeface</p>
              <Segmented options={FONTS} value={prefs.font} onChange={(font) => update({ font })} />
            </div>
          </div>
          <div>
            <p className="eyebrow mb-2">Narration pace</p>
            <Segmented options={PACES} value={prefs.pace} onChange={(pace) => update({ pace })} />
            <p className="mt-2 text-[11px] text-muted">
              {prefs.pace === "tone" ? `This page reads as: ${paceLabel ?? "Natural"}.` : "Every page at normal speed."}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
