import { useEffect, useState } from "react";

/** [start, end] seconds for each whitespace-separated word of the page text. */
export type WordTimings = number[][];

const DROP_CAP =
  "first-letter:float-left first-letter:mr-3 first-letter:mt-1 first-letter:text-6xl first-letter:font-semibold first-letter:leading-[0.8] first-letter:text-cobalt dark:first-letter:text-sun";

/**
 * Which word the narrator is saying right now, from the audio clock.
 * -1 before the first word; words.length once the page has been read.
 */
export function useLiveWord(audio: HTMLAudioElement | null, words: WordTimings | null | undefined, active: boolean) {
  const [live, setLive] = useState(-1);
  useEffect(() => {
    if (!audio || !words?.length || !active) {
      setLive(-1);
      return;
    }
    let raf = 0;
    const tick = () => {
      const t = audio.currentTime + 0.04;
      // last word whose start has passed
      let lo = 0;
      let hi = words.length - 1;
      let found = -1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (words[mid][0] <= t) {
          found = mid;
          lo = mid + 1;
        } else hi = mid - 1;
      }
      if (found === words.length - 1 && t > words[found][1] + 0.3) found = words.length;
      setLive((prev) => (prev === found ? prev : found));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [audio, words, active]);
  return live;
}

/**
 * Page text as words. While narrating, words not yet spoken wait faintly like ink
 * still to be written; the spoken word blooms into ink, then soaks into the page.
 */
export function InkText({
  text,
  live,
  active,
  dropCap,
  className = "",
}: {
  text: string;
  live: number;
  active: boolean;
  dropCap?: boolean;
  className?: string;
}) {
  let n = 0;
  return (
    <div className={`${active ? "ink-on" : ""} ${className}`}>
      {text.split(/\n{2,}/).map((para, i) => (
        <p key={i} className={i === 0 && dropCap ? DROP_CAP : ""}>
          {para.split(/(\s+)/).map((token, j) => {
            if (!token.trim()) return token;
            const k = n++;
            const state = !active ? "" : k < live ? " read" : k === live ? " live" : "";
            return (
              <span key={j} className={`ink${state}`}>
                {token}
              </span>
            );
          })}
        </p>
      ))}
    </div>
  );
}
