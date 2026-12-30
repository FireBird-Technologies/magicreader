import { Wrench, X } from "lucide-react";
import { useState } from "react";

/** The notice shown across the top of every page. Set it to null to take the banner down. */
export const UPGRADE_NOTICE: string | null =
  "We are upgrading Magicreader right now. Some things may be slow or briefly unavailable. Thank you for your patience.";

const DISMISSED = "magicreader_upgrade_notice_dismissed";

export function UpgradeBanner() {
  const [hidden, setHidden] = useState(() => !UPGRADE_NOTICE || sessionStorage.getItem(DISMISSED) === UPGRADE_NOTICE);
  if (hidden || !UPGRADE_NOTICE) return null;
  return (
    <div role="status" className="relative z-[60] flex items-center justify-center gap-2 bg-sun px-10 py-2 text-center text-sm font-medium text-night">
      <Wrench size={14} className="shrink-0" aria-hidden />
      <span>{UPGRADE_NOTICE}</span>
      <button
        type="button"
        onClick={() => {
          sessionStorage.setItem(DISMISSED, UPGRADE_NOTICE);
          setHidden(true);
        }}
        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1.5 transition hover:bg-night/10"
        aria-label="Hide this notice"
      >
        <X size={14} />
      </button>
    </div>
  );
}
