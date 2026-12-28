import { useRef, type CSSProperties, type ReactNode } from "react";

/**
 * Leans its content toward the pointer in 3D. Children can sit at different depths
 * with style={{ transform: "translateZ(40px)" }} for a layered, parallax feel.
 */
export function Tilt({
  children,
  max = 7,
  className = "",
  style,
}: {
  children: ReactNode;
  max?: number;
  className?: string;
  style?: CSSProperties;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = typeof window !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

  const move = (e: React.PointerEvent) => {
    const el = ref.current;
    if (!el || reduced) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    el.style.transform = `rotateX(${(-y * max).toFixed(2)}deg) rotateY(${(x * max).toFixed(2)}deg)`;
    el.style.setProperty("--gx", `${(x + 0.5) * 100}%`);
    el.style.setProperty("--gy", `${(y + 0.5) * 100}%`);
  };
  const leave = () => {
    if (ref.current) ref.current.style.transform = "";
  };

  return (
    <div style={{ perspective: 1000, ...style }} className={className}>
      <div
        ref={ref}
        onPointerMove={move}
        onPointerLeave={leave}
        className="relative h-full transition-transform duration-500 ease-out [transform-style:preserve-3d]"
      >
        {children}
        {/* a soft sheen that follows the pointer, like light on wet paint */}
        <div className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-0 transition-opacity duration-500 [background:radial-gradient(600px_circle_at_var(--gx,50%)_var(--gy,50%),rgb(255_240_190/0.14),transparent_40%)] group-hover:opacity-100" />
      </div>
    </div>
  );
}
