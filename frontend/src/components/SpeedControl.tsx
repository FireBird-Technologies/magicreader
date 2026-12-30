import { Gauge } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export const MIN_SPEED = 0.5;
export const MAX_SPEED = 2;

const label = (speed: number) => `${Number(speed.toFixed(2))}x`;

/** The narrator speed: a small button showing it, which opens a slider (MIN_SPEED to MAX_SPEED).
 *  The slider is drawn on the page itself (a portal), placed by the button, so the book or a
 *  player in its own layer can never cover it. */
export function SpeedControl({ speed, onChange, className = "", up = true }: { speed: number; onChange: (speed: number) => void; className?: string; up?: boolean }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  // where the slider goes: centred on the button, above it (or below)
  useEffect(() => {
    if (!open) return;
    const place = () => {
      const r = box.current?.getBoundingClientRect();
      if (r) setAt({ x: Math.min(Math.max(r.left + r.width / 2, 140), window.innerWidth - 140), y: up ? r.top : r.bottom });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, up]);
  useEffect(() => {
    if (!open) return;
    const inside = (n: Node) => box.current?.contains(n) || panel.current?.contains(n);
    const down = (e: MouseEvent) => !inside(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`font-mono text-xs ${speed !== 1 ? "text-sun" : ""} ${className}`}
        aria-label={`Narrator speed ${label(speed)}. Change the speed`}
        aria-expanded={open}
        title="Narrator speed"
      >
        {label(speed)}
      </button>
      {open && at && createPortal(
        <div
          ref={panel}
          className="card !bg-panel fixed z-[90] w-64 p-4 shadow-float"
          style={{ left: at.x, top: at.y, transform: `translate(-50%, ${up ? "calc(-100% - 8px)" : "8px"})` }}
        >
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs text-muted">
              <Gauge size={13} /> Narrator speed
            </span>
            <span className="font-mono text-sm font-semibold">{label(speed)}</span>
          </div>
          <input
            type="range"
            min={MIN_SPEED}
            max={MAX_SPEED}
            step={0.05}
            value={speed}
            onChange={(e) => onChange(Number(e.target.value))}
            className="mt-3 w-full"
            aria-label="Narrator speed"
            autoFocus
          />
          <div className="mt-1 flex justify-between font-mono text-[10px] text-muted">
            <span>{label(MIN_SPEED)}</span>
            <button type="button" className="hover:text-ink" onClick={() => onChange(1)}>
              Normal
            </button>
            <span>{label(MAX_SPEED)}</span>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
