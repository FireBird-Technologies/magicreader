import { useEffect, useRef, useState, type ReactNode } from "react";
import { SHOWCASE_BOOK } from "../showcase";
import { CrescentIcon, IconTile, QuillIcon, SunflowerIcon, VoiceSwirlIcon } from "./VGIcons";

type Step = { title: string; body: string; detail?: ReactNode; icon: ReactNode; art: string };

const STEPS: Step[] = [
  {
    title: "Upload",
    body: "Drop a document. It opens as a book straight away, no waiting.",
    detail: "PDF, Word, Markdown or plain text, split into chapters and pages in a second.",
    icon: <QuillIcon />,
    art: SHOWCASE_BOOK.pages[0].image,
  },
  {
    title: "Watch it fill",
    body: "Illustrations brush in page by page while you start reading.",
    detail: "One art style is set for the whole book, so characters and places stay the same from cover to cover.",
    icon: <SunflowerIcon />,
    art: SHOWCASE_BOOK.pages[1].image,
  },
  {
    title: "Press listen",
    body: "Your narrator reads on and turns the pages for you.",
    detail: (
      <>
        Choose a house narrator: <b>Aldous</b> the ancient headmaster, <b>Dante</b> the Jersey wiseguy,{" "}
        <b>Everett</b> the mellow philosopher or <b>Harlan</b> the midnight noir. Or design a narrator from one
        sentence, or clone your own voice from a few minutes of audio.
      </>
    ),
    icon: <VoiceSwirlIcon />,
    art: SHOWCASE_BOOK.pages[2].image,
  },
  {
    title: "Bring a page to life",
    body: "Animate any illustration into a short moving painting.",
    detail: "The picture becomes the first frame of a few seconds of gentle, looping motion.",
    icon: <CrescentIcon />,
    art: SHOWCASE_BOOK.pages[3].image,
  },
];

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

/** Scroll progress through a tall section, in "pages turned" (0..STEPS.length). */
function useTurnProgress(ref: React.RefObject<HTMLElement>, turns: number) {
  const [p, setP] = useState(0);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const el = ref.current;
      if (el) {
        const r = el.getBoundingClientRect();
        const total = r.height - window.innerHeight;
        setP(clamp(-r.top / Math.max(total, 1)) * turns);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [ref, turns]);
  return p;
}

function StepPage({ step, n }: { step: Step; n: number }) {
  return (
    <div className="flex h-full flex-col px-10 py-10">
      <div className="flex items-center justify-between">
        <IconTile size={52}>{step.icon}</IconTile>
        <span className="font-mono text-5xl font-semibold tracking-tighter text-paper-ink/10">{String(n).padStart(2, "0")}</span>
      </div>
      <p className="eyebrow mt-8 !text-cobalt dark:!text-sun">Step {n}</p>
      <h3 className="mt-2 text-3xl font-semibold tracking-[-0.03em]">{step.title}</h3>
      <p className="mt-4 text-[17px] leading-relaxed text-paper-ink/85">{step.body}</p>
      {step.detail && <p className="mt-4 text-sm leading-relaxed text-paper-ink/65">{step.detail}</p>}
      <div className="mt-auto flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.16em] text-paper-ink/40">
        <span>How it works</span>
        <span>{n * 2 + 1}</span>
      </div>
    </div>
  );
}

function ArtPage({ src }: { src: string }) {
  return (
    <div className="relative h-full">
      <img src={src} alt="" className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
      <div className="absolute inset-0 shadow-[inset_0_0_0_1px_rgb(244_196_48/0.35),inset_0_0_80px_rgb(0_0_0/0.4)]" />
      <div className="absolute inset-y-0 right-0 w-14 bg-gradient-to-l from-black/45 to-transparent" />
    </div>
  );
}

const paper = "bg-paper text-paper-ink";

export function HowItWorksBook({ cta }: { cta: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const turns = STEPS.length;
  const p = useTurnProgress(ref, turns);

  return (
    <>
      {/* desktop: a pinned book whose leaves turn as you scroll */}
      <section ref={ref} id="how" className="relative z-10 hidden lg:block" style={{ height: `${(turns + 1) * 90}vh` }}>
        <div className="sticky top-0 flex h-screen flex-col items-center justify-center px-4">
          <div className="mb-8 text-center">
            <span className="eyebrow">How it works</span>
            <h2 className="mt-3 text-4xl font-semibold tracking-[-0.03em]">
              From plain text to a book that <span className="text-cobalt dark:text-sun">glows</span>.
            </h2>
          </div>

          <div className="relative h-[560px] w-full max-w-5xl">
            <div className="pointer-events-none absolute inset-x-[6%] -bottom-8 h-20 rounded-[50%] bg-black/50 blur-3xl" />
            <div
              className="relative grid h-full grid-cols-2 rounded-minimal"
              style={{ boxShadow: "var(--shadow-float), 0 0 0 6px rgb(var(--canvas-2)), 0 0 0 7px rgb(var(--line)/.15)" }}
            >
              {/* left base page: the opening */}
              <div className={`${paper} relative overflow-hidden rounded-l-minimal`}>
                <div className="flex h-full flex-col justify-center px-12">
                  <p className="eyebrow !text-cobalt dark:!text-sun">Magicreader</p>
                  <p className="mt-4 text-3xl font-semibold leading-tight tracking-[-0.03em]">
                    The book opens before a single picture is drawn.
                  </p>
                  <p className="mt-4 text-paper-ink/70">Then the paint arrives, page by page. Scroll to turn.</p>
                </div>
                <div className="absolute inset-y-0 right-0 w-14 bg-gradient-to-l from-black/20 to-transparent" />
              </div>
              {/* right base page: the last page, under every leaf */}
              <div className={`${paper} relative flex flex-col items-center justify-center gap-5 overflow-hidden rounded-r-minimal px-12 text-center`}>
                <div className="absolute inset-y-0 left-0 w-14 bg-gradient-to-r from-black/20 to-transparent" />
                <p className="eyebrow !text-cobalt dark:!text-sun">The end of the beginning</p>
                <p className="text-2xl font-semibold tracking-tight">Open your first book</p>
                {cta}
              </div>

              {/* the leaves: front = step, back = its illustration */}
              {STEPS.map((step, i) => {
                const t = clamp(p - i);
                const turned = t > 0.5;
                return (
                  <div
                    key={step.title}
                    className="absolute inset-y-0 right-0 w-1/2 [transform-origin:left_center] [transform-style:preserve-3d]"
                    style={{
                      transform: `perspective(2600px) rotateY(${-180 * t}deg)`,
                      zIndex: turned ? 10 + i : 10 + STEPS.length - i,
                    }}
                  >
                    <div className={`${paper} absolute inset-0 overflow-hidden rounded-r-minimal [backface-visibility:hidden]`}>
                      <div className="absolute inset-y-0 left-0 w-14 bg-gradient-to-r from-black/20 to-transparent" />
                      <StepPage step={step} n={i + 1} />
                      {/* the page darkens as it lifts away from the light */}
                      <div className="pointer-events-none absolute inset-0 bg-black" style={{ opacity: Math.sin(t * Math.PI) * 0.25 }} />
                    </div>
                    <div className="absolute inset-0 overflow-hidden rounded-l-minimal [backface-visibility:hidden] [transform:rotateY(180deg)]">
                      <ArtPage src={step.art} />
                      <div className="pointer-events-none absolute inset-0 bg-black" style={{ opacity: Math.sin(t * Math.PI) * 0.3 }} />
                    </div>
                  </div>
                );
              })}
              {/* the spine */}
              <div className="pointer-events-none absolute inset-y-0 left-1/2 z-50 w-px -translate-x-1/2 bg-black/25" />
            </div>
          </div>

          <div className="mt-10 flex gap-2">
            {STEPS.map((s, i) => (
              <span key={s.title} className={`h-1.5 rounded-full transition-all duration-500 ${p > i + 0.5 ? "w-6 bg-sun" : "w-1.5 bg-ink/25"}`} />
            ))}
          </div>
        </div>
      </section>

      {/* small screens: the same pages, stacked */}
      <section className="relative z-10 mx-auto mt-24 max-w-xl space-y-6 px-4 pb-24 lg:hidden">
        <div className="text-center">
          <span className="eyebrow">How it works</span>
          <h2 className="mt-3 text-3xl font-semibold tracking-[-0.03em]">From plain text to a book that glows.</h2>
        </div>
        {STEPS.map((step, i) => (
          <div key={step.title} className="rise overflow-hidden rounded-minimal shadow-lift">
            <div className="aspect-[16/9]">
              <ArtPage src={step.art} />
            </div>
            <div className={paper}>
              <StepPage step={step} n={i + 1} />
            </div>
          </div>
        ))}
        <div className="card flex flex-col items-center gap-4 p-8 text-center">
          <p className="text-lg font-semibold">Open your first book</p>
          {cta}
        </div>
      </section>
    </>
  );
}
