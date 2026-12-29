import type { ReactNode } from "react";

/**
 * How a page's words and illustration share the spread:
 * - spread: art on the left page, words on the right
 * - bleed-left / bleed-right: art fills the spread, words float on a parchment panel
 * - veil: art fills the spread, words written straight onto its darkened side
 *
 * In portrait the book is one tall page: the art sits above the words (spread), or
 * fills the page with the words on a panel (bleed) or straight onto it (veil) below.
 */
export type Layout = "spread" | "bleed-left" | "bleed-right" | "veil";

/** Random per page, but stable: the same page always gets the same layout. */
export function pickLayout(seed: string, index: number): Layout {
  let h = 2166136261;
  for (const c of `${seed}:${index}`) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  const r = (h >>> 0) % 10;
  return r < 4 ? "spread" : r < 6 ? "bleed-left" : r < 8 ? "bleed-right" : "veil";
}

/** The side of the art left uncovered, for overlay buttons and captions. */
export const freeSide = (layout: Layout) => (layout === "bleed-right" ? "left" : "right");

const paperTexture = {
  backgroundImage:
    "radial-gradient(120% 100% at 0% 50%, rgb(0 0 0 / .10), transparent 30%), radial-gradient(80% 60% at 100% 0%, rgb(var(--sun) / .10), transparent 60%)",
};

export function PageLayout({
  layout,
  art,
  children,
  footer,
  className = "",
  portrait = false,
}: {
  layout: Layout;
  art: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
  portrait?: boolean;
}) {
  if (portrait) return <PortraitPage layout={layout} art={art} footer={footer} className={className}>{children}</PortraitPage>;
  if (layout === "spread") {
    return (
      <div className={`grid lg:grid-cols-2 ${className}`}>
        <div className="group relative aspect-[4/3] lg:aspect-auto">
          {art}
          {/* the gutter: the page curves down into the binding */}
          <div className="pointer-events-none absolute inset-y-0 right-0 z-20 hidden w-16 bg-gradient-to-l from-black/45 to-transparent lg:block" />
        </div>
        <article className="relative flex min-h-0 flex-col bg-paper text-paper-ink" style={paperTexture}>
          <div className="pointer-events-none absolute inset-y-0 left-0 hidden w-10 bg-gradient-to-r from-black/25 to-transparent lg:block" />
          {children}
          {footer}
        </article>
      </div>
    );
  }

  const veil = layout === "veil";
  const right = layout === "bleed-right";
  return (
    <div className={`relative flex flex-col lg:block ${className}`}>
      <div className="group relative aspect-[4/3] lg:absolute lg:inset-0 lg:aspect-auto">
        {art}
        {veil && (
          <div className="pointer-events-none absolute inset-0 z-20 hidden bg-[linear-gradient(90deg,rgb(5_11_31/calc(.92*var(--backdrop,1)))_0%,rgb(5_11_31/calc(.75*var(--backdrop,1)))_38%,rgb(5_11_31/calc(.15*var(--backdrop,1)))_62%,transparent_75%)] lg:block" />
        )}
        {/* the binding still runs down the middle of a full-bleed spread */}
        <div className="pointer-events-none absolute inset-y-0 left-1/2 z-20 hidden w-24 -translate-x-1/2 bg-[linear-gradient(90deg,transparent,rgb(0_0_0/.28)_50%,transparent)] lg:block" />
      </div>

      {veil ? (
        // words written onto the painting itself; paper-coloured ink on large screens
        <article className="relative z-30 flex min-h-0 flex-col bg-paper text-paper-ink lg:absolute lg:inset-y-0 lg:left-0 lg:w-[50%] lg:bg-transparent lg:[--cobalt:244_196_48] lg:[--ink-live:248_214_89] lg:[--paper-ink:251_243_220] lg:[text-shadow:0_1px_12px_rgb(0_0_0/.6)]">
          {children}
          {footer}
        </article>
      ) : (
        <article
          className={`relative z-30 flex min-h-0 flex-col bg-paper text-paper-ink lg:absolute lg:inset-y-8 lg:w-[min(44%,500px)] lg:rounded-minimal lg:bg-[rgb(var(--paper)/calc(.9*var(--backdrop,1)))] lg:shadow-float lg:ring-1 lg:ring-black/10 lg:backdrop-blur-[8px] ${
            right ? "lg:right-8" : "lg:left-8"
          }`}
          style={paperTexture}
        >
          {children}
          {footer}
        </article>
      )}
    </div>
  );
}

/** One tall page. Its height comes from className; the words scroll inside it. */
function PortraitPage({ layout, art, children, footer, className }: { layout: Layout; art: ReactNode; children: ReactNode; footer?: ReactNode; className: string }) {
  if (layout === "spread") {
    return (
      <div className={`flex flex-col ${className}`}>
        <div className="group relative h-[44%] shrink-0">
          {art}
          {/* the page's edge where the picture meets the paper */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-8 bg-gradient-to-t from-black/30 to-transparent" />
        </div>
        <article className="relative flex min-h-0 flex-1 flex-col bg-paper text-paper-ink" style={paperTexture}>
          {children}
          {footer}
        </article>
      </div>
    );
  }
  const veil = layout === "veil";
  return (
    <div className={`relative ${className}`}>
      <div className="group absolute inset-0">
        {art}
        {veil && (
          <div className="pointer-events-none absolute inset-0 z-20 bg-[linear-gradient(0deg,rgb(5_11_31/calc(.94*var(--backdrop,1)))_0%,rgb(5_11_31/calc(.8*var(--backdrop,1)))_42%,rgb(5_11_31/calc(.2*var(--backdrop,1)))_64%,transparent_78%)]" />
        )}
      </div>
      {veil ? (
        <article className="absolute inset-x-0 bottom-0 z-30 flex max-h-[60%] flex-col [--cobalt:244_196_48] [--ink-live:248_214_89] [--paper-ink:251_243_220] [text-shadow:0_1px_12px_rgb(0_0_0/.6)]">
          {children}
          {footer}
        </article>
      ) : (
        <article
          className={`absolute inset-x-3 bottom-3 z-30 flex max-h-[58%] flex-col rounded-minimal bg-[rgb(var(--paper)/calc(.92*var(--backdrop,1)))] text-paper-ink shadow-float ring-1 ring-black/10 backdrop-blur-[8px] sm:inset-x-5 sm:bottom-5`}
          style={paperTexture}
        >
          {children}
          {footer}
        </article>
      )}
    </div>
  );
}
