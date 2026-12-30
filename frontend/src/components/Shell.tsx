import { BookOpen, Infinity as InfinityIcon, LogOut, Mic2, Library } from "lucide-react";
import { useState, type ReactNode } from "react";
import { NavLink } from "react-router-dom";
import { startCheckout } from "../lib/api";
import { useAuth } from "../lib/auth";
import { StarryScene } from "./StarryScene";
import { FeedbackButton, RatingPrompt } from "./Feedback";
import { OfferDialog } from "./OfferDialog";
import { ThemeSwitch } from "./ThemeSwitch";

/** The mark: "Mr" set over an open book. */
export function BookMark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size * 0.8} viewBox="0 0 40 32" aria-hidden>
      {/* pages */}
      <path d="M20 9 C15 6.5 9 5.5 3 6.5 V27 C9 26 15 27 20 29.5Z" fill="#2f63c4" />
      <path d="M20 9 C25 6.5 31 5.5 37 6.5 V27 C31 26 25 27 20 29.5Z" fill="#1d4596" />
      <path d="M20 9 V29.5" stroke="#ffffff" strokeOpacity=".7" strokeWidth="1.2" />
      {/* monogram */}
      <text
        x="20"
        y="23.5"
        textAnchor="middle"
        fontFamily="Geist Variable, sans-serif"
        fontWeight="800"
        fontSize="14"
        letterSpacing="-0.6"
        fill="#ffffff"
      >
        Mr
      </text>
    </svg>
  );
}

export function Logo() {
  return (
    <span className="flex items-center gap-2.5 text-[15px] font-semibold tracking-tight text-ink">
      <BookMark />
      <span className="hidden min-[380px]:inline">Magicreader</span>
    </span>
  );
}

const tab = ({ isActive }: { isActive: boolean }) =>
  `relative flex items-center gap-2 rounded-minimal px-3 py-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.16em] transition duration-300 ${
    isActive ? "bg-ink/[0.08] text-ink" : "text-muted hover:text-ink"
  }`;

/** Get Unlimited: first shows what it offers (OfferDialog), then checkout. With direct, where the
 *  offer is already on screen (the plan cards), it goes straight to checkout. */
export function UpgradeButton({ className = "", direct = false }: { className?: string; direct?: boolean }) {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [offer, setOffer] = useState(false);
  if (user?.testing) return null; // no pricing in testing mode
  return (
    <span className="inline-flex flex-col items-end">
      {offer && <OfferDialog onClose={() => setOffer(false)} />}
      <button
        className={`btn-primary ${className}`}
        disabled={busy}
        onClick={async () => {
          if (!direct) return setOffer(true);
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
        <InfinityIcon size={15} /> {busy ? "Opening checkout..." : `Get Unlimited${user?.limits ? ` · $${user.limits.plan_price}` : ""}`}
      </button>
      {error && <span className="mt-1 text-xs text-ember">{error}</span>}
    </span>
  );
}

function PlanBadge({ label, tone }: { label: string; tone: "sun" | "sky" }) {
  return (
    <span
      className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.18em] ${
        tone === "sun" ? "border-sun/60 bg-sun/15 text-ink" : "border-sky/50 bg-sky/10 text-ink"
      }`}
    >
      {label}
    </span>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  return (
    <div className="relative min-h-screen">
      <StarryScene variant="ambient" />
      <header className="sticky top-0 z-40 border-b border-line/10 bg-canvas/55 backdrop-blur-[12.5px]">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:gap-6">
          <NavLink to="/library">
            <Logo />
          </NavLink>
          <nav className="flex items-center gap-1">
            <NavLink to="/library" className={tab}>
              <BookOpen size={14} /> <span className="hidden sm:inline">My books</span>
            </NavLink>
            <NavLink to="/explore" className={tab}>
              <Library size={14} /> <span className="hidden sm:inline">Library</span>
            </NavLink>
            <NavLink to="/voice" className={tab}>
              <Mic2 size={14} /> <span className="hidden sm:inline">Voice</span>
            </NavLink>
          </nav>
          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            {/* the plan badge needs room; on a phone the nav and account come first */}
            <span className="hidden sm:contents">
              {user?.testing ? (
                <PlanBadge label="Testing" tone="sky" />
              ) : user?.is_pro ? (
                <PlanBadge label="Pro" tone="sun" />
              ) : (
                <UpgradeButton className="!py-1.5" />
              )}
            </span>
            <FeedbackButton />
            <ThemeSwitch />
            {user && (
              <div className="group relative">
                {user.picture ? (
                  <img src={user.picture} alt="" className="h-8 w-8 rounded-full ring-2 ring-sun/40" referrerPolicy="no-referrer" />
                ) : (
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-cobalt text-xs text-white ring-2 ring-sun/40">
                    {user.email[0]?.toUpperCase()}
                  </span>
                )}
                <div className="invisible absolute right-0 top-full pt-2 opacity-0 transition duration-300 group-hover:visible group-hover:opacity-100">
                  <div className="card w-56 p-1 shadow-lift">
                    <div className="truncate px-3 py-2 text-xs text-muted">{user.email}</div>
                    <button onClick={logout} className="btn-ghost w-full !justify-start">
                      <LogOut size={14} /> Sign out
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>
      <main className="relative">{children}</main>
      <RatingPrompt />
    </div>
  );
}
