/**
 * Painted motif icons in the manner of Van Gogh: a swirling star, a sunflower, a cypress,
 * a quill and a crescent. Strokes go through the shared #brush-icon filter so their
 * edges look laid down with a brush rather than drawn with a pen.
 */

type P = { size?: number; className?: string };

const SUN = "rgb(var(--sun))";
const SKY = "rgb(var(--sky))";
const COBALT = "rgb(var(--cobalt))";

export function SwirlStarIcon({ size = 28, className = "" }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={className} aria-hidden>
      <g fill="none" strokeLinecap="round" filter="url(#brush-icon)">
        <path d="M16 3.5a12.5 12.5 0 1 1-11.6 7.8" stroke={SKY} strokeWidth="2.2" />
        <path d="M16 8a8 8 0 1 0 7.6 5.6" stroke={SUN} strokeWidth="2" strokeOpacity=".7" />
      </g>
      <circle cx="16" cy="16" r="4.4" fill={SUN} filter="url(#brush-icon)" />
      <circle cx="16" cy="16" r="1.8" fill="#fffbe6" />
    </svg>
  );
}

export function SunflowerIcon({ size = 28, className = "" }: P) {
  const petals = Array.from({ length: 12 }, (_, i) => i * 30);
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={className} aria-hidden>
      <g filter="url(#brush-icon)">
        <path d="M16 22 C15 26 16.5 28 15.5 31" stroke="#3f6b3a" strokeWidth="2.2" fill="none" strokeLinecap="round" />
        {petals.map((a) => (
          <ellipse key={a} cx="16" cy="6.2" rx="2.3" ry="4.6" fill={SUN} transform={`rotate(${a} 16 14)`} />
        ))}
        <circle cx="16" cy="14" r="4.8" fill="#6b3f12" />
      </g>
      {[[14.5, 12.8], [17.4, 13.2], [15.4, 15.6], [17.2, 15.8]].map(([x, y]) => (
        <circle key={`${x}${y}`} cx={x} cy={y} r=".7" fill="#e8b23a" />
      ))}
    </svg>
  );
}

export function CypressIcon({ size = 28, className = "" }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={className} aria-hidden>
      <path d="M16 2 C12.5 9 11 15 12 21 C11 25 10.5 28 10 31 H22 C21.5 28 21 25 20 21 C21 15 19.5 9 16 2Z" fill="#1a3626" filter="url(#brush-icon)" />
      <g fill="none" stroke="#55763d" strokeWidth="1.6" strokeLinecap="round" filter="url(#brush-icon)">
        <path d="M14 9 C17 8 15 6 17.5 5" />
        <path d="M13 15 C17 14 14.5 11 18.5 10.5" />
        <path d="M12.5 21 C17 20 14 17 19.5 16" />
        <path d="M12 27 C17 26 14 23 20 22" />
      </g>
    </svg>
  );
}

export function QuillIcon({ size = 28, className = "" }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={className} aria-hidden>
      <g filter="url(#brush-icon)">
        <path d="M7 26 C10 16 17 7 28 4 C26 14 18 22 9 25Z" fill={SKY} fillOpacity=".85" />
        <path d="M7 26 C13 19 18 13 24 8" stroke={COBALT} strokeWidth="1.6" fill="none" strokeLinecap="round" />
        <path d="M4 29 L8 25" stroke={SUN} strokeWidth="2.2" strokeLinecap="round" />
      </g>
      <path d="M3 30 C8 29 12 30 17 29" stroke={SUN} strokeWidth="1.4" fill="none" strokeLinecap="round" strokeOpacity=".7" filter="url(#brush-icon)" />
    </svg>
  );
}

export function CrescentIcon({ size = 28, className = "" }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={className} aria-hidden>
      <circle cx="16" cy="16" r="13" fill={SUN} fillOpacity=".18" />
      <circle cx="16" cy="16" r="10" fill="none" stroke={SUN} strokeWidth="1.4" strokeDasharray="2.5 3" strokeOpacity=".6" filter="url(#brush-icon)" />
      <path d="M20 8.5 A8 8 0 1 0 22.5 21 A6.4 6.4 0 1 1 20 8.5Z" fill="#ffe680" filter="url(#brush-icon)" />
    </svg>
  );
}

/** Painted sound: the voice drawn as swirling strokes around a star. */
export function VoiceSwirlIcon({ size = 28, className = "" }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={className} aria-hidden>
      <g fill="none" strokeLinecap="round" filter="url(#brush-icon)">
        <path d="M9 9 C5 13 5 19 9 23" stroke={SKY} strokeWidth="2.2" />
        <path d="M5 6 C-0.5 12 -0.5 20 5 26" stroke={SKY} strokeWidth="1.8" strokeOpacity=".6" />
        <path d="M23 9 C27 13 27 19 23 23" stroke={SKY} strokeWidth="2.2" />
        <path d="M27 6 C32.5 12 32.5 20 27 26" stroke={SKY} strokeWidth="1.8" strokeOpacity=".6" />
      </g>
      <circle cx="16" cy="16" r="5" fill={SUN} filter="url(#brush-icon)" />
      <circle cx="16" cy="16" r="2" fill="#fffbe6" />
    </svg>
  );
}

/** A round painted tile to set a motif icon on. */
export function IconTile({ children, size = 44 }: { children: React.ReactNode; size?: number }) {
  return (
    <span
      className="relative inline-flex shrink-0 items-center justify-center rounded-full ring-1 ring-sky/40"
      style={{
        width: size,
        height: size,
        background: "radial-gradient(circle at 35% 30%, rgb(var(--cobalt) / .45), rgb(var(--canvas-2)) 70%)",
      }}
    >
      {children}
    </span>
  );
}
