import { Wrench, X } from "lucide-react";
import { useEffect, useState } from "react";

/**
 * A notice across the top of every page, shown only while the server is not answering (a deploy, an
 * upgrade, an outage). The app checks /api/health in the background and the banner goes away by itself
 * once the server is back. Set ALWAYS_SHOW to show it regardless, for a planned upgrade.
 */
export const UPGRADE_NOTICE =
  "We are upgrading Magicreader right now. Some things may be slow or briefly unavailable. Thank you for your patience.";
const ALWAYS_SHOW = false;

const CHECK_EVERY_MS = 60_000; // while the server answers
const RECHECK_EVERY_MS = 15_000; // while it does not, so the banner leaves soon after it is back
const TIMEOUT_MS = 8_000;
const DISMISSED = "magicreader_upgrade_notice_dismissed";

async function serverAnswers(): Promise<boolean> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const r = await fetch("/api/health", { cache: "no-store", signal: ctrl.signal });
    return r.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(t);
  }
}

export function UpgradeBanner() {
  const [down, setDown] = useState(false);
  const [dismissed, setDismissed] = useState(() => sessionStorage.getItem(DISMISSED) === "1");

  useEffect(() => {
    if (ALWAYS_SHOW) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      const ok = await serverAnswers();
      if (!live) return;
      setDown(!ok);
      if (ok) {
        // back up: a later outage shows the banner again, even if this one was closed
        sessionStorage.removeItem(DISMISSED);
        setDismissed(false);
      }
      timer = setTimeout(check, ok ? CHECK_EVERY_MS : RECHECK_EVERY_MS);
    };
    check();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, []);

  if (!(ALWAYS_SHOW || down) || dismissed) return null;
  return (
    <div role="status" className="relative z-[60] flex items-center justify-center gap-2 bg-sun px-10 py-2 text-center text-sm font-medium text-night">
      <Wrench size={14} className="shrink-0" aria-hidden />
      <span>{UPGRADE_NOTICE}</span>
      <button
        type="button"
        onClick={() => {
          sessionStorage.setItem(DISMISSED, "1");
          setDismissed(true);
        }}
        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1.5 transition hover:bg-night/10"
        aria-label="Hide this notice"
      >
        <X size={14} />
      </button>
    </div>
  );
}
