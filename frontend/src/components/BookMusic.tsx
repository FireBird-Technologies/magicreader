import { Music, VolumeX } from "lucide-react";
import { useEffect, useRef, useState } from "react";

const PREF = "magicreader_music";

/** The music always sits at 30% of the narrator's volume (the voice plays at full). */
export const MUSIC_LEVEL = 0.3;

/**
 * A book's music theme, looping under the narration at MUSIC_LEVEL. On by default;
 * the choice is remembered. Browsers only allow sound after a click, so it starts with
 * the first Listen (or a press of the music button).
 */
export function useBookMusic(url: string | null | undefined, narrating: boolean) {
  const [on, setOn] = useState(() => localStorage.getItem(PREF) !== "off");
  const [started, setStarted] = useState(false);
  const el = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!url) return;
    const a = new Audio(url);
    a.loop = true;
    a.volume = 0;
    el.current = a;
    return () => {
      a.pause();
      el.current = null;
    };
  }, [url]);

  // narration counts as the click that lets music start
  useEffect(() => {
    if (narrating) setStarted(true);
  }, [narrating]);

  useEffect(() => {
    const a = el.current;
    if (!a) return;
    if (!on || !started) return void a.pause();
    a.play().catch(() => {});
    // fade in to the fixed level
    const step = setInterval(() => {
      const d = MUSIC_LEVEL - a.volume;
      if (Math.abs(d) < 0.01) {
        a.volume = MUSIC_LEVEL;
        clearInterval(step);
      } else a.volume = Math.min(1, Math.max(0, a.volume + d * 0.2));
    }, 60);
    return () => clearInterval(step);
  }, [on, started, url]);

  const toggle = () => {
    setStarted(true);
    setOn((v) => {
      localStorage.setItem(PREF, v ? "off" : "on");
      return !v;
    });
  };
  return { available: !!url, on: on && started, enabled: on, toggle };
}

/** Toolbar control: turns the music theme on or off. */
export function MusicControl({ music }: { music: ReturnType<typeof useBookMusic> }) {
  if (!music.available) return null;
  return (
    <button
      className={`btn-ghost !px-2.5 ${music.on ? "text-sun" : ""}`}
      onClick={music.toggle}
      aria-label={music.enabled ? "Turn the music theme off" : "Turn the music theme on"}
      title={music.enabled ? "Music theme on (30% of the voice)" : "Music theme off"}
    >
      {music.enabled ? <Music size={15} className={music.on ? "animate-pulse" : ""} /> : <VolumeX size={15} />}
    </button>
  );
}
