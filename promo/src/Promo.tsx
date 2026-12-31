import type { CSSProperties, ReactNode } from "react";
import {
  AbsoluteFill,
  Audio,
  Easing,
  Img,
  Sequence,
  interpolate,
  random,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import vo from "./vo.json";

/**
 * The Magicreader promo: 30 seconds of the wonder of opening a magical book for the first time.
 * Darkness and a warm glow, a book that opens in a spill of golden light, paintings that bloom
 * out of the page, the narrators, a plain document turning into a painted book, the name.
 * Everything in it is Magicreader's own: its paintings, narrator and music.
 */

export const FPS = 30;
export const DURATION = 30 * FPS;

const S = (seconds: number) => Math.round(seconds * FPS);
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const SERIF = '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif';
const CREAM = "#f6efd6";
const GOLD = "#f4c430";

// when each line of the voiceover starts, in seconds
const VO_AT = [0.8, 5.6, 12.2, 16.2, 22.0, 27.4];

// --------------------------------------------------------------------- the night around everything

function Night({ children }: { children?: ReactNode }) {
  return (
    <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 42%, #142a66 0%, #0a1438 42%, #03061a 100%)" }}>
      {children}
    </AbsoluteFill>
  );
}

function Stars({ count = 110, opacity = 1 }: { count?: number; opacity?: number }) {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ opacity }}>
      {Array.from({ length: count }, (_, i) => {
        const x = random(`sx${i}`) * 1920, y = random(`sy${i}`) * 1080;
        const size = 1 + random(`ss${i}`) * 2.6;
        const twinkle = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(frame / FPS * (1 + random(`st${i}`) * 2) * Math.PI + random(`sp${i}`) * 6));
        return (
          <div
            key={i}
            style={{ position: "absolute", left: x, top: y, width: size, height: size, borderRadius: "50%", background: i % 7 ? CREAM : GOLD,
                     opacity: twinkle, boxShadow: `0 0 ${size * 4}px ${i % 7 ? "rgba(246,239,214,0.8)" : "rgba(244,196,48,0.9)"}` }}
          />
        );
      })}
    </AbsoluteFill>
  );
}

/** Swirling strokes in the sky, slowly turning: the brushwork of a starry night. */
function Swirls({ opacity = 0.35 }: { opacity?: number }) {
  const frame = useCurrentFrame();
  const spiral = (turns: number, gap: number) => {
    const pts: string[] = [];
    for (let t = 0; t <= turns * Math.PI * 2; t += 0.2) {
      const r = 6 + (gap * t) / (Math.PI * 2);
      pts.push(`${(r * Math.cos(t)).toFixed(1)},${(r * Math.sin(t)).toFixed(1)}`);
    }
    return `M${pts.join(" L")}`;
  };
  const swirls = [
    { x: 420, y: 300, turns: 3.4, gap: 34, speed: 9, color: "#6fa8dc" },
    { x: 1500, y: 260, turns: 2.8, gap: 30, speed: -12, color: "#3a6cbd" },
    { x: 1180, y: 820, turns: 2.4, gap: 26, speed: 14, color: "#2552a6" },
  ];
  return (
    <svg width={1920} height={1080} style={{ position: "absolute", inset: 0, opacity }}>
      {swirls.map((s, i) => (
        <g key={i} transform={`translate(${s.x} ${s.y}) rotate(${(frame / FPS) * s.speed})`}>
          <path d={spiral(s.turns, s.gap)} fill="none" stroke={s.color} strokeWidth={5} strokeLinecap="round" strokeOpacity={0.7} />
          <path d={spiral(s.turns, s.gap)} fill="none" stroke={CREAM} strokeWidth={1.6} strokeLinecap="round" strokeOpacity={0.35} transform="rotate(14)" />
        </g>
      ))}
    </svg>
  );
}

/** Specks of golden dust rising and drifting, glowing as they go. */
function GoldDust({ count = 70, from = 0, origin = { x: 960, y: 640 }, spread = 520, rise = 620, intensity = 1 }: {
  count?: number; from?: number; origin?: { x: number; y: number }; spread?: number; rise?: number; intensity?: number;
}) {
  const frame = useCurrentFrame() - from;
  if (frame < 0) return null;
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {Array.from({ length: count }, (_, i) => {
        const life = S(2.6 + random(`dl${i}`) * 2.4);
        const delay = random(`dd${i}`) * S(3);
        const t = ((frame - delay) % life + life) % life / life;
        if (frame < delay) return null;
        const x = origin.x + (random(`dx${i}`) - 0.5) * spread + Math.sin(t * 6 + i) * 24;
        const y = origin.y - t * rise * (0.6 + random(`dr${i}`) * 0.7);
        const size = 2 + random(`dz${i}`) * 5;
        const o = Math.sin(t * Math.PI) * intensity;
        return (
          <div key={i} style={{ position: "absolute", left: x, top: y, width: size, height: size, borderRadius: "50%", background: "#ffe9a3",
                                opacity: o, boxShadow: `0 0 ${size * 5}px rgba(244,196,48,0.95)` }} />
        );
      })}
    </AbsoluteFill>
  );
}

/** A warm glow, breathing like a candle flame. */
function Glow({ x = 960, y = 560, size = 900, strength = 1 }: { x?: number; y?: number; size?: number; strength?: number }) {
  const frame = useCurrentFrame();
  const flicker = 1 + 0.05 * Math.sin(frame / 3.1) + 0.03 * Math.sin(frame / 1.7);
  const s = size * flicker;
  return (
    <div style={{ position: "absolute", left: x - s / 2, top: y - s / 2, width: s, height: s, borderRadius: "50%", opacity: strength,
                  background: "radial-gradient(circle, rgba(255,214,120,0.55) 0%, rgba(244,170,48,0.22) 35%, rgba(244,150,40,0) 70%)" }} />
  );
}

// --------------------------------------------------------------------- captions (for those watching muted)

function Captions() {
  const frame = useCurrentFrame();
  return (
    <>
      {vo.lines.map((line, i) => {
        const start = S(VO_AT[i]), end = S(VO_AT[i] + vo.seconds[i]);
        if (i === vo.lines.length - 1) return null; // the last line is the title itself
        const o = interpolate(frame, [start - 6, start + 8, end + 4, end + 16], [0, 1, 1, 0], clamp);
        if (o <= 0) return null;
        return (
          <div key={i} style={{ position: "absolute", left: 0, right: 0, bottom: 92, textAlign: "center", opacity: o,
                                transform: `translateY(${interpolate(o, [0, 1], [10, 0])}px)` }}>
            <span style={{ fontFamily: SERIF, fontStyle: "italic", fontSize: 50, color: CREAM, letterSpacing: 0.3, padding: "10px 34px", borderRadius: 999,
                           background: "radial-gradient(ellipse at center, rgba(3,6,26,0.72) 40%, rgba(3,6,26,0) 80%)",
                           textShadow: "0 2px 18px rgba(3,6,26,0.95), 0 0 30px rgba(244,196,48,0.35)" }}>
              {line}
            </span>
          </div>
        );
      })}
    </>
  );
}

// --------------------------------------------------------------------- 1. darkness and a glow

function Opening() {
  const frame = useCurrentFrame();
  const glow = interpolate(frame, [0, S(2.5)], [0, 1], { ...clamp, easing: Easing.out(Easing.quad) });
  return (
    <Night>
      <Stars count={60} opacity={interpolate(frame, [S(1), S(4)], [0, 0.6], clamp)} />
      <Glow y={600} size={interpolate(frame, [0, S(5)], [380, 820], clamp)} strength={glow} />
      <GoldDust count={26} from={S(1.2)} origin={{ x: 960, y: 700 }} spread={300} rise={420} intensity={0.8} />
    </Night>
  );
}

// --------------------------------------------------------------------- 2 and 3. the book opens, a painting blooms

const PAGE_W = 500, PAGE_H = 690;

function Book() {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  // it rises out of the dark, then the cover swings open
  const appear = spring({ frame, fps, config: { damping: 200 }, durationInFrames: S(1.6) });
  const open = spring({ frame: frame - S(1.9), fps, config: { damping: 30, mass: 1.4, stiffness: 40 } });
  const cover = interpolate(open, [0, 1], [0, -172]);
  const opened = cover < -90;
  // the camera leans in once it is open, as if to read
  const push = interpolate(frame, [S(3.6), S(11)], [1, 1.32], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const light = interpolate(frame, [S(2.0), S(3.0), S(5.5)], [0, 1, 0.45], clamp);
  // the painting blooms out of the blank page
  const bloom = interpolate(frame, [S(3.2), S(6.2)], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const textGlow = interpolate(frame, [S(4.2), S(9.2)], [0, 1], clamp);

  return (
    <Night>
      <Swirls opacity={0.14} />
      <Stars count={90} opacity={0.7} />
      <Glow y={560} size={1100} strength={0.55 + light * 0.6} />
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", perspective: 2400 }}>
        <div style={{ position: "relative", width: PAGE_W * 2, height: PAGE_H, transform: `translateY(${interpolate(appear, [0, 1], [70, 0])}px) scale(${push}) rotateX(${interpolate(push, [1, 1.32], [16, 6])}deg)`,
                      opacity: appear, transformStyle: "preserve-3d" }}>
          {/* the light that spills out as it opens */}
          <div style={{ position: "absolute", left: PAGE_W - 360, top: -260, width: 720, height: PAGE_H + 520, opacity: light,
                        background: "radial-gradient(ellipse at 50% 55%, rgba(255,233,163,0.85) 0%, rgba(244,196,48,0.35) 30%, rgba(244,196,48,0) 65%)", filter: "blur(10px)" }} />
          {/* left page, under the cover until it opens */}
          <div style={{ position: "absolute", left: 0, top: 0, width: PAGE_W, height: PAGE_H, background: "#f3e9cf", borderRadius: "6px 0 0 6px",
                        boxShadow: "inset -30px 0 40px rgba(0,0,0,0.25)", opacity: opened ? 1 : 0 }} />
          {/* right page: the words, lighting up in ink */}
          <div style={{ position: "absolute", left: PAGE_W, top: 0, width: PAGE_W, height: PAGE_H, background: "#f3e9cf", borderRadius: "0 6px 6px 0",
                        boxShadow: "inset 30px 0 40px rgba(0,0,0,0.2), 0 40px 80px rgba(0,0,0,0.6)", padding: "84px 64px" }}>
            <p style={{ fontFamily: SERIF, fontSize: 19, letterSpacing: 3, textTransform: "uppercase", color: "#1f4e9c", margin: 0 }}>The Lantern Keeper</p>
            <p style={{ fontFamily: SERIF, fontSize: 40, fontWeight: 600, color: "#14214a", margin: "20px 0 26px" }}>Chapter One</p>
            <InkWords text="Every night Mara climbed the hill above the village with the lantern swinging at her side, and every night the valley below went quiet, one window at a time, until it was a single sleeping blue." progress={textGlow} />
          </div>
          {/* the spine */}
          <div style={{ position: "absolute", left: PAGE_W - 2, top: 0, width: 4, height: PAGE_H, background: "rgba(0,0,0,0.35)" }} />
          {/* the cover, hinged on the spine */}
          <div style={{ position: "absolute", left: PAGE_W, top: 0, width: PAGE_W, height: PAGE_H, transformOrigin: "left center",
                        transform: `rotateY(${cover}deg)`, transformStyle: "preserve-3d" }}>
            <div style={{ position: "absolute", inset: 0, borderRadius: "2px 8px 8px 2px", overflow: "hidden", backfaceVisibility: "hidden",
                          boxShadow: "0 40px 90px rgba(0,0,0,0.75)" }}>
              <Img src={staticFile("cover-cypress.jpg")} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(10,24,69,0.6), transparent 40%, rgba(10,24,69,0.75))" }} />
              <div style={{ position: "absolute", inset: 22, border: `2px solid rgba(244,196,48,0.65)`, borderRadius: 3 }} />
              <p style={{ position: "absolute", left: 40, right: 40, top: 74, margin: 0, textAlign: "center", fontFamily: SERIF, fontStyle: "italic", fontWeight: 600,
                          fontSize: 54, lineHeight: 1.1, color: CREAM, textShadow: "0 3px 14px rgba(5,12,38,0.95)" }}>The Lantern Keeper</p>
            </div>
            {/* the inside of the cover: once open it is the left page, and the painting blooms on it */}
            <div style={{ position: "absolute", inset: 0, borderRadius: "8px 2px 2px 8px", background: "#f3e9cf", transform: "rotateY(180deg)", backfaceVisibility: "hidden",
                          overflow: "hidden", boxShadow: "inset -30px 0 40px rgba(0,0,0,0.25)" }}>
              <Img src={staticFile("lantern-1.jpg")} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover",
                WebkitMaskImage: `radial-gradient(circle at 45% 60%, black ${bloom * 85}%, transparent ${bloom * 85 + 18}%)`,
                maskImage: `radial-gradient(circle at 45% 60%, black ${bloom * 85}%, transparent ${bloom * 85 + 18}%)`,
                filter: `blur(${(1 - bloom) * 10}px) saturate(${0.6 + bloom * 0.6})`, transform: `scale(${1.12 - bloom * 0.08})` }} />
            </div>
          </div>
        </div>
      </AbsoluteFill>
      <GoldDust count={80} from={S(2.0)} origin={{ x: 960, y: 640 }} spread={560} rise={760} intensity={interpolate(frame, [S(2), S(3)], [0, 1], clamp)} />
    </Night>
  );
}

/** Words that turn from faint pencil to glowing ink, one after another. */
function InkWords({ text, progress }: { text: string; progress: number }) {
  const words = text.split(" ");
  return (
    <p style={{ fontFamily: SERIF, fontSize: 27, lineHeight: 1.62, margin: 0 }}>
      {words.map((w, i) => {
        const at = i / words.length;
        const lit = interpolate(progress, [at, at + 0.06], [0, 1], clamp);
        const current = lit > 0 && lit < 1;
        return (
          <span key={i} style={{ color: lit > 0.5 ? "#14214a" : "rgba(20,33,74,0.28)", textShadow: current ? "0 0 12px rgba(244,196,48,0.9)" : "none",
                                 background: current ? "rgba(244,196,48,0.28)" : "transparent", borderRadius: 4 }}>
            {w}{" "}
          </span>
        );
      })}
    </p>
  );
}

// --------------------------------------------------------------------- 4. every page painted, every word spoken

const PAINTINGS = ["lantern-2.jpg", "sunflowers-2.jpg", "cypress-2.jpg", "wheat-2.jpg"];

function Paintings() {
  const frame = useCurrentFrame();
  const each = S(0.95);
  return (
    <AbsoluteFill style={{ background: "#03061a" }}>
      {PAINTINGS.map((src, i) => {
        const start = i * each;
        const local = frame - start;
        if (local < -2) return null;
        // each painting is brushed in from the left, then slowly pushes in
        const wipe = interpolate(local, [0, S(0.55)], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
        const zoom = interpolate(local, [0, S(2.4)], [1.14, 1.02], clamp);
        const edge = wipe * 130 - 15;
        const mask = `linear-gradient(100deg, black ${edge}%, transparent ${edge + 14}%)`;
        return (
          <AbsoluteFill key={src} style={{ WebkitMaskImage: mask, maskImage: mask }}>
            <Img src={staticFile(src)} style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${zoom})` }} />
            <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 50%, transparent 45%, rgba(3,6,26,0.65))" }} />
          </AbsoluteFill>
        );
      })}
      <GoldDust count={40} origin={{ x: 960, y: 1000 }} spread={1700} rise={900} intensity={0.7} />
    </AbsoluteFill>
  );
}

const CAST = ["headmaster", "grandmother", "adventurer", "noir", "philosopher", "wiseguy"];

function Narrators() {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <Night>
      <Swirls opacity={0.16} />
      <Stars count={90} opacity={0.8} />
      <Glow y={500} size={1300} strength={0.5} />
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
        <div style={{ display: "flex", gap: 34, marginTop: -60 }}>
          {CAST.map((n, i) => {
            const pop = spring({ frame: frame - i * 4, fps, config: { damping: 14, stiffness: 120 } });
            const lift = Math.sin((frame / FPS) * 2 + i) * 6;
            const speaking = Math.floor(frame / 9) % CAST.length === i;
            return (
              <div key={n} style={{ position: "relative", transform: `translateY(${interpolate(pop, [0, 1], [80, 0]) + lift}px) scale(${pop})`, opacity: pop }}>
                <div style={{ width: 210, height: 210, borderRadius: "50%", overflow: "hidden", border: `4px solid ${speaking ? GOLD : "rgba(244,196,48,0.45)"}`,
                              boxShadow: speaking ? "0 0 50px rgba(244,196,48,0.75)" : "0 20px 40px rgba(0,0,0,0.5)" }}>
                  <Img src={staticFile(`narrator-${n}.jpg`)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                </div>
                {/* a few sound strokes beside the one speaking */}
                {speaking && (
                  <div style={{ position: "absolute", right: -26, top: 70, display: "flex", gap: 5, alignItems: "center" }}>
                    {[0, 1, 2].map((k) => (
                      <span key={k} style={{ width: 5, height: 18 + Math.abs(Math.sin(frame / 3 + k)) * 34, borderRadius: 3, background: GOLD, opacity: 0.85 }} />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </AbsoluteFill>
    </Night>
  );
}

// --------------------------------------------------------------------- 5. any document becomes a painted book

function Transformation() {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const arrive = spring({ frame, fps, config: { damping: 200 }, durationInFrames: S(1) });
  const ink = interpolate(frame, [S(1.0), S(3.4)], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const book = interpolate(frame, [S(3.2), S(4.4)], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const mask = `radial-gradient(circle at 50% 55%, black ${ink * 95}%, transparent ${ink * 95 + 16}%)`;
  return (
    <Night>
      <Swirls opacity={0.16} />
      <Stars count={80} opacity={0.75} />
      <Glow y={560} size={1000} strength={0.4 + ink * 0.5} />
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
        <div style={{ position: "relative", width: 560, height: 740, borderRadius: interpolate(book, [0, 1], [6, 10]),
                      transform: `translateY(${interpolate(arrive, [0, 1], [120, 0])}px) rotate(${interpolate(arrive, [0, 1], [-8, -2]) + book * 2}deg)`,
                      opacity: arrive, background: "#ffffff", overflow: "hidden",
                      boxShadow: `0 40px 90px rgba(0,0,0,0.6), 0 0 0 ${book * 5}px rgba(244,196,48,${book * 0.8}), 0 0 ${book * 80}px rgba(244,196,48,${book * 0.6})` }}>
          {/* the plain document */}
          <div style={{ position: "absolute", inset: 0, padding: "56px 54px", opacity: 1 - ink * 0.9 }}>
            <div style={{ fontFamily: "Segoe UI, Arial, sans-serif", fontSize: 18, color: "#7a8199", marginBottom: 26 }}>my-story.pdf</div>
            <div style={{ height: 22, width: "62%", background: "#c9ced9", borderRadius: 4, marginBottom: 30 }} />
            {Array.from({ length: 15 }, (_, i) => (
              <div key={i} style={{ height: 11, width: `${78 + random(`dl${i}`) * 22}%`, background: "#dde1ea", borderRadius: 3, marginBottom: 17 }} />
            ))}
          </div>
          {/* the painting, spreading through it like ink */}
          <AbsoluteFill style={{ WebkitMaskImage: mask, maskImage: mask }}>
            <Img src={staticFile("lantern-4.jpg")} style={{ width: "100%", height: "100%", objectFit: "cover", filter: `saturate(${0.7 + ink * 0.5})` }} />
            <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(10,24,69,0.0) 55%, rgba(10,24,69,0.85))" }} />
            <p style={{ position: "absolute", left: 40, right: 40, bottom: 46, margin: 0, textAlign: "center", fontFamily: SERIF, fontStyle: "italic", fontWeight: 600,
                        fontSize: 46, color: CREAM, opacity: book, textShadow: "0 3px 14px rgba(5,12,38,0.95)" }}>My Story</p>
          </AbsoluteFill>
        </div>
      </AbsoluteFill>
      <GoldDust count={90} from={S(1.0)} origin={{ x: 960, y: 620 }} spread={640} rise={700} intensity={ink} />
    </Night>
  );
}

// --------------------------------------------------------------------- 6. the name

function Title() {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const rise = spring({ frame, fps, config: { damping: 200 }, durationInFrames: S(1.2) });
  const tag = interpolate(frame, [S(0.9), S(1.7)], [0, 1], clamp);
  const url = interpolate(frame, [S(1.4), S(2.2)], [0, 1], clamp);
  return (
    <Night>
      <Swirls opacity={0.16} />
      <Stars count={130} />
      <Glow y={470} size={1300} strength={0.7} />
      <GoldDust count={60} origin={{ x: 960, y: 760 }} spread={900} rise={700} intensity={0.9} />
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 34, opacity: rise, transform: `translateY(${interpolate(rise, [0, 1], [40, 0])}px) scale(${interpolate(rise, [0, 1], [0.94, 1])})` }}>
          <Img src={staticFile("mark.svg")} style={{ width: 150, height: 150, filter: "drop-shadow(0 0 40px rgba(244,196,48,0.55))" }} />
          <span style={{ fontFamily: "Segoe UI, Inter, Arial, sans-serif", fontWeight: 700, fontSize: 132, letterSpacing: -4, color: CREAM,
                         textShadow: "0 0 60px rgba(244,196,48,0.35)" }}>Magicreader</span>
        </div>
        <p style={{ fontFamily: SERIF, fontStyle: "italic", fontSize: 44, color: CREAM, opacity: tag, margin: "26px 0 0" }}>
          Every page, painted. Every word, spoken.
        </p>
        <p style={{ fontFamily: "Consolas, monospace", fontSize: 30, letterSpacing: 8, color: GOLD, opacity: url, margin: "34px 0 0" }}>MAGICREADER.IO</p>
      </AbsoluteFill>
    </Night>
  );
}

// --------------------------------------------------------------------- the whole film

/** A scene that fades in and out around its own time. */
function Scene({ from, to, fadeIn = 12, fadeOut = 12, children }: { from: number; to: number; fadeIn?: number; fadeOut?: number; children: ReactNode }) {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [from, from + fadeIn, to - fadeOut, to], [0, 1, 1, 0], clamp);
  const style: CSSProperties = { opacity: o };
  return (
    <Sequence from={from} durationInFrames={to - from}>
      <AbsoluteFill style={style}>{children}</AbsoluteFill>
    </Sequence>
  );
}

export function Promo() {
  const frame = useCurrentFrame();
  // the music: in from silence, under the voice, up for the name, then out
  const musicVolume = (f: number) =>
    interpolate(f, [0, S(3), S(26.6), S(27.6), S(29.2), S(30)], [0, 0.32, 0.32, 0.62, 0.62, 0], clamp);
  return (
    <AbsoluteFill style={{ background: "#03061a" }}>
      <Scene from={0} to={S(5.6)} fadeIn={1} fadeOut={14}><Opening /></Scene>
      <Scene from={S(5.0)} to={S(16.6)} fadeIn={16} fadeOut={10}><Book /></Scene>
      <Scene from={S(16.2)} to={S(20.2)} fadeIn={8} fadeOut={10}><Paintings /></Scene>
      <Scene from={S(19.8)} to={S(22.4)} fadeIn={10} fadeOut={10}><Narrators /></Scene>
      <Scene from={S(22.0)} to={S(27.4)} fadeIn={10} fadeOut={12}><Transformation /></Scene>
      <Scene from={S(27.0)} to={DURATION} fadeIn={12} fadeOut={1}><Title /></Scene>
      <Captions />
      <Audio src={staticFile("music.mp3")} volume={musicVolume} />
      {VO_AT.map((at, i) => (
        <Sequence key={i} from={S(at)}>
          <Audio src={staticFile(`vo-${i + 1}.mp3`)} volume={1} />
        </Sequence>
      ))}
      {/* a soft vignette over everything, like candlelight at the edges */}
      <AbsoluteFill style={{ pointerEvents: "none", background: "radial-gradient(ellipse at 50% 50%, transparent 55%, rgba(0,0,8,0.55))", opacity: frame >= 0 ? 1 : 0 }} />
    </AbsoluteFill>
  );
}
