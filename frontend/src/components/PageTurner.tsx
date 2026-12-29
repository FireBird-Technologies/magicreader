import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

/**
 * Turns pages like a real book. When the page changes, the old page is lifted off the
 * spine as a leaf and swung over to the other side: its front is the half of the old
 * spread being turned, its back is the matching half of the new spread. Underneath,
 * the new spread is already there. A single page (portrait) turns whole on its left
 * edge, like the page of a paperback. On narrow screens showing the old stacked
 * layout, the new page slides in instead.
 *
 * render(i, ghost) draws spread i; ghost copies are drawn for the turning leaf and
 * should not be interactive.
 */

type Turn = { from: number; to: number; dir: 1 | -1; key: number };

const DURATION = 900;

function useWide() {
  const query = "(min-width: 1024px)";
  const [wide, setWide] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setWide(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return wide;
}

/** One half of a spread, cut out of a full-size copy. */
function Half({ side, children }: { side: "left" | "right"; children: ReactNode }) {
  return (
    <div className="absolute inset-0 overflow-hidden">
      <div className={`absolute inset-y-0 w-[200%] ${side === "left" ? "left-0" : "-left-full"}`}>{children}</div>
    </div>
  );
}

export function PageTurner({
  index,
  render,
  className = "",
  single = false,
}: {
  index: number;
  render: (i: number, ghost: boolean) => ReactNode;
  className?: string;
  /** one page, not a spread: the whole page turns */
  single?: boolean;
}) {
  const wide = useWide() || single;
  const [turn, setTurn] = useState<Turn | null>(null);
  const prev = useRef(index);

  useLayoutEffect(() => {
    if (prev.current === index) return;
    const from = prev.current;
    prev.current = index;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!wide || still) return setTurn(null);
    setTurn({ from, to: index, dir: index > from ? 1 : -1, key: performance.now() });
  }, [index, wide]);

  useEffect(() => {
    if (!turn) return;
    const t = setTimeout(() => setTurn(null), DURATION + 50);
    return () => clearTimeout(t);
  }, [turn]);

  const forward = turn?.dir === 1;
  const ease = "cubic-bezier(.645,.045,.355,1)";
  if (single) {
    return (
      <div className={`relative h-full ${className}`}>
        <div className="h-full">{render(index, false)}</div>
        {turn && (
          <div key={turn.key} className="pointer-events-none absolute inset-0 z-50 [perspective:2400px]">
            {/* turning back, the old page stays put while the earlier one swings back over it */}
            {!forward && (
              <div className="absolute inset-0">
                {render(turn.from, true)}
                <div className="absolute inset-0 bg-black" style={{ animation: `turn-shadow ${DURATION}ms ${ease} both` }} />
              </div>
            )}
            {forward && <div className="absolute inset-0 bg-black" style={{ animation: `turn-shadow ${DURATION}ms ${ease} both` }} />}
            <div
              className="absolute inset-0 origin-left [backface-visibility:hidden] [transform-style:preserve-3d]"
              style={{ animation: `turn-forward ${DURATION}ms ${ease} ${forward ? "normal" : "reverse"} both` }}
            >
              {render(forward ? turn.from : turn.to, true)}
              <div className="absolute inset-0" style={{ animation: `turn-shade ${DURATION}ms ease-in ${forward ? "normal" : "reverse"} both`, background: "linear-gradient(90deg, rgb(0 0 0/.35), transparent 60%)" }} />
            </div>
          </div>
        )}
      </div>
    );
  }
  return (
    <div className={`relative ${className}`}>
      {/* the live page; on narrow screens it slides in */}
      <div key={wide ? "live" : index} className={`h-full ${wide ? "" : "origin-left animate-page-in"}`}>
        {render(index, false)}
      </div>

      {turn && (
        <div key={turn.key} className="pointer-events-none absolute inset-0 z-50 [perspective:2800px]">
          {/* the half of the old spread that the leaf has not reached yet */}
          <div className={`absolute inset-y-0 w-1/2 ${forward ? "left-0" : "right-0"}`}>
            <Half side={forward ? "left" : "right"}>{render(turn.from, true)}</Half>
            {/* the leaf's shadow falling across it as it lands */}
            <div
              className="absolute inset-0 bg-black"
              style={{ animation: `turn-shadow ${DURATION}ms cubic-bezier(.645,.045,.355,1) both` }}
            />
          </div>

          {/* the leaf */}
          <div
            className={`absolute inset-y-0 w-1/2 [transform-style:preserve-3d] ${
              forward ? "right-0 origin-left" : "left-0 origin-right"
            }`}
            style={{ animation: `${forward ? "turn-forward" : "turn-back"} ${DURATION}ms cubic-bezier(.645,.045,.355,1) both` }}
          >
            <div className="absolute inset-0 [backface-visibility:hidden]">
              <Half side={forward ? "right" : "left"}>{render(turn.from, true)}</Half>
              <div className="absolute inset-0" style={{ animation: `turn-shade ${DURATION}ms ease-in both`, background: `linear-gradient(${forward ? 90 : 270}deg, rgb(0 0 0/.35), transparent 60%)` }} />
            </div>
            <div className="absolute inset-0 [backface-visibility:hidden] [transform:rotateY(180deg)]">
              <Half side={forward ? "left" : "right"}>{render(turn.to, true)}</Half>
              <div className="absolute inset-0" style={{ animation: `turn-shade-back ${DURATION}ms ease-out both`, background: `linear-gradient(${forward ? 270 : 90}deg, rgb(0 0 0/.35), transparent 60%)` }} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
