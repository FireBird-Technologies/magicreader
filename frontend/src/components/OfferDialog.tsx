import { Check, Infinity as InfinityIcon, X } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { startCheckout } from "../lib/api";
import { useAuth } from "../lib/auth";
import { unlimitedFeatures } from "../lib/plans";

/** What Unlimited offers, shown before checkout: the price and everything it adds, then on to pay. */
export function OfferDialog({ onClose }: { onClose: () => void }) {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [busy, onClose]);
  if (!user) return null;
  const l = user.limits;

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-night/60 p-4 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div role="dialog" aria-modal aria-labelledby="offer-title" className="card !bg-panel step-pop relative w-full max-w-md overflow-hidden p-7 shadow-float ring-2 ring-sun/60">
        <button type="button" className="btn-ghost absolute right-3 top-3 !p-1.5" onClick={onClose} disabled={busy} aria-label="Close">
          <X size={16} />
        </button>
        <p className="eyebrow">Magicreader Unlimited</p>
        <p id="offer-title" className="mt-3 flex items-baseline gap-2">
          <span className="text-4xl font-semibold tracking-tight">${l.plan_price}</span>
          <span className="text-sm text-muted">{l.plan_once ? "once, yours to keep" : "a month"}</span>
        </p>
        <p className="mt-1 text-sm text-muted">Everything in the free plan, for every document you own</p>
        <ul className="mt-5 space-y-2.5">
          {unlimitedFeatures(l).map((t) => (
            <li key={t} className="flex items-start gap-2.5 text-sm">
              <Check size={15} className="mt-0.5 shrink-0 text-sun" />
              {t}
            </li>
          ))}
        </ul>
        <div className="mt-7 flex flex-wrap items-center gap-3">
          <button
            className="btn-primary"
            disabled={busy}
            autoFocus
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                await startCheckout();
              } catch (e) {
                setError((e as Error).message);
                setBusy(false);
              }
            }}
          >
            <InfinityIcon size={15} /> {busy ? "Opening checkout..." : `Continue to checkout · $${l.plan_price}`}
          </button>
          <button className="btn-ghost" onClick={onClose} disabled={busy}>
            Not now
          </button>
        </div>
        {error && <p className="mt-3 text-xs text-ember">{error}</p>}
      </div>
    </div>,
    document.body,
  );
}
