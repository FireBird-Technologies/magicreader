import { useEffect, useState } from "react";

/**
 * Quill, Magicreader's mascot: a living quill pen who writes on a floating scroll and keeps the reader company
 * while a book is being made, muttering about the magic going into it.
 */

const LINES = [
  "Ahem. Every proper magical book must first be persuaded to open. Leave that to me.",
  "Stirring the ink cauldron. It has to simmer until it hums.",
  "Teaching your pages to turn themselves. Stubborn little things, pages.",
  "A pinch of moondust on chapter one. Not too much, or the whole thing floats away.",
  "The paintbrushes are reading ahead. I've asked them not to spoil the ending.",
  "I once read a book so magical it read me back. Yours is coming along nicely.",
  "Wands are overrated. A good quill and a little patience, that's the real magic.",
  "Whispering the plot to the narrator. They gasped. That's a very good sign.",
  "Binding the spine with starlight. Holds better than glue, smells nicer too.",
  "Magical books can't be hurried, only coaxed. I'm coaxing. Very politely.",
  "Checking the shelves for a spot worthy of it. Top shelf, I think. Near the dragons.",
  "If you hear the pages giggling, that's normal. Mostly.",
];

const FINISHED = "There. Your book is bound, charmed and ready. Open it gently, it's been waiting for you.";

function useTyped(text: string, speed = 45) {
  const [n, setN] = useState(0);
  useEffect(() => {
    setN(0);
    const t = setInterval(() => setN((k) => (k >= text.length ? (clearInterval(t), k) : k + 1)), speed);
    return () => clearInterval(t);
  }, [text, speed]);
  return text.slice(0, n);
}

export function Quill({ done = false }: { done?: boolean }) {
  const [i, setI] = useState(() => Math.floor(Math.random() * LINES.length));
  useEffect(() => {
    if (done) return;
    const t = setInterval(() => setI((k) => (k + 1) % LINES.length), 10000);
    return () => clearInterval(t);
  }, [done]);
  const line = done ? FINISHED : LINES[i];
  const typed = useTyped(line);

  return (
    <div className="quill-stage relative flex flex-col items-center py-6">
      {/* speech bubble */}
      <div className="relative mb-4 min-h-[76px] w-full max-w-md rounded-minimal border border-sun/30 bg-panel/80 px-5 py-4 text-center shadow-lift backdrop-blur">
        <p className="font-serif text-[15px] italic leading-relaxed">
          {typed}
          <span className="quill-caret ml-0.5 inline-block h-4 w-[2px] translate-y-0.5 bg-sun" />
        </p>
        <span className="absolute -bottom-2 left-1/2 h-4 w-4 -translate-x-1/2 rotate-45 border-b border-r border-sun/30 bg-panel/80" />
      </div>

      <div className="relative h-60 w-80">
        <svg viewBox="0 0 320 240" className="h-full w-full overflow-visible" aria-hidden>
          <defs>
            <radialGradient id="q-glow" cx="50%" cy="50%" r="50%">
              <stop offset="0" stopColor="#f4c430" stopOpacity="0.35" />
              <stop offset="1" stopColor="#f4c430" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="q-paper" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#fbf3df" />
              <stop offset="1" stopColor="#efdfbc" />
            </linearGradient>
            <linearGradient id="q-roll" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#f6e7cf" />
              <stop offset="0.5" stopColor="#d9bf8c" />
              <stop offset="1" stopColor="#a8875a" />
            </linearGradient>
            <linearGradient id="q-feather" x1="0" y1="1" x2="1" y2="0">
              <stop offset="0" stopColor="#f4c430" />
              <stop offset="0.18" stopColor="#7ec4e0" />
              <stop offset="0.55" stopColor="#3949ab" />
              <stop offset="1" stopColor="#1b0f3d" />
            </linearGradient>
            <filter id="q-shine" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="2.2" result="b" />
              <feMerge>
                <feMergeNode in="b" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          <ellipse cx="160" cy="120" rx="150" ry="110" fill="url(#q-glow)" className="quill-glow" />

          {/* the floating scroll */}
          <g className="quill-scroll">
            <ellipse cx="160" cy="226" rx="80" ry="6" fill="rgb(10 19 48 / 0.25)" />
            <rect x="72" y="40" width="176" height="160" fill="url(#q-paper)" />
            <path d="M72 40 v160 M248 40 v160" stroke="#c9a76a" strokeWidth="1.5" opacity="0.6" />
            {/* the writing, drawn as the quill moves */}
            <g fill="none" stroke="#c98e1c" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" filter="url(#q-shine)">
              <path className="quill-line quill-line-1" pathLength={100} d="M92 82 q6 -9 12 0 t12 0 q4 -6 9 0 t10 0 q6 -9 12 0 t12 0 q5 -7 10 0 t10 0 q6 -9 12 0 t13 0 q5 -6 10 0 t10 0" />
              <path className="quill-line quill-line-2" pathLength={100} d="M92 112 q5 -7 10 0 t10 0 q6 -9 12 0 t12 0 q4 -6 9 0 t9 0 q6 -9 12 0 t12 0 q5 -7 10 0 t11 0 q6 -9 12 0 t12 0" />
              <path className="quill-line quill-line-3" pathLength={100} d="M92 142 q6 -9 12 0 t12 0 q5 -7 10 0 t10 0 q6 -9 12 0 t12 0 q4 -6 9 0 t9 0" />
            </g>
            <path className="quill-line quill-line-3" pathLength={100} d="M188 168 l4 -10 l4 10 l-10 -6 h12 z" fill="none" stroke="#c98e1c" strokeWidth="1.8" strokeLinejoin="round" />
            {/* rolled ends */}
            <rect x="62" y="28" width="196" height="18" rx="9" fill="url(#q-roll)" />
            <circle cx="62" cy="37" r="9" fill="#a8875a" />
            <circle cx="62" cy="37" r="4" fill="#6b4f33" />
            <circle cx="258" cy="37" r="9" fill="#a8875a" />
            <circle cx="258" cy="37" r="4" fill="#6b4f33" />
            <rect x="62" y="194" width="196" height="18" rx="9" fill="url(#q-roll)" />
            <circle cx="62" cy="203" r="9" fill="#a8875a" />
            <circle cx="62" cy="203" r="4" fill="#6b4f33" />
            <circle cx="258" cy="203" r="9" fill="#a8875a" />
            <circle cx="258" cy="203" r="4" fill="#6b4f33" />
          </g>

          {/* the inkwell */}
          <g className="quill-ink" transform="translate(18 176)">
            <ellipse cx="22" cy="48" rx="24" ry="5" fill="rgb(10 19 48 / 0.25)" />
            <path d="M4 22 C4 12 40 12 40 22 L42 42 C42 50 2 50 2 42 Z" fill="#0a1330" />
            <rect x="12" y="6" width="20" height="10" rx="3" fill="#1a3d8a" />
            <ellipse cx="22" cy="7" rx="10" ry="3" fill="#0a1a48" />
            <path d="M10 26 C10 22 14 20 16 20" stroke="#7ec4e0" strokeWidth="2.5" strokeLinecap="round" fill="none" opacity="0.7" />
          </g>

          {/* Quill: travels along the lines, writing */}
          <g className="quill-pen">
            <g className="quill-wobble">
             <g transform="scale(0.72)">
              {/* sparks of ink from the nib */}
              <circle className="quill-drop" cx="0" cy="0" r="2.2" fill="#f4c430" style={{ ["--d" as string]: "0s" }} />
              <circle className="quill-drop" cx="0" cy="0" r="1.6" fill="#f4c430" style={{ ["--d" as string]: "0.45s" }} />
              <circle className="quill-drop" cx="0" cy="0" r="1.8" fill="#7ec4e0" style={{ ["--d" as string]: "0.9s" }} />
              {/* nib */}
              <circle className="quill-nibglow" cx="1" cy="-1" r="6" fill="#f4c430" opacity="0.55" filter="url(#q-shine)" />
              <path d="M0 0 L5 -16 L13 -12 Z" fill="#f4c430" />
              <path d="M0 0 L8 -13" stroke="#6b4f33" strokeWidth="1" />
              {/* shaft */}
              <path d="M8 -12 C30 -50 52 -88 78 -126" stroke="#8a6a3a" strokeWidth="3.2" strokeLinecap="round" fill="none" />
              {/* feather */}
              <path d="M10 -18 C0 -60 26 -112 80 -130 C82 -100 66 -46 10 -18 Z" fill="url(#q-feather)" stroke="#f4c430" strokeWidth="1.2" strokeOpacity="0.7" />
              <path d="M16 -30 C14 -62 36 -100 72 -120 C56 -96 40 -62 16 -30 Z" fill="#fff" opacity="0.12" />
              <g stroke="#f4c430" strokeWidth="1" strokeLinecap="round" opacity="0.4" fill="none">
                <path d="M22 -40 L12 -46" /><path d="M30 -54 L16 -62" /><path d="M40 -70 L24 -80" />
                <path d="M52 -88 L36 -98" /><path d="M64 -104 L52 -114" />
                <path d="M26 -36 L40 -40" /><path d="M36 -52 L52 -56" /><path d="M48 -70 L64 -76" />
              </g>
             </g>
            </g>
          </g>
        </svg>

        {/* drifting sparkles */}
        {Array.from({ length: 12 }, (_, k) => (
          <span
            key={k}
            className="quill-spark absolute rounded-full bg-sun"
            style={{
              left: `${6 + ((k * 53) % 88)}%`,
              top: `${6 + ((k * 37) % 80)}%`,
              width: k % 3 ? 3 : 5,
              height: k % 3 ? 3 : 5,
              ["--d" as string]: `${(k * 0.41) % 3}s`,
            }}
          />
        ))}
      </div>
      <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.2em] text-muted">Quill, keeper of the magical shelves</p>
    </div>
  );
}
