import { BookOpen, LogOut, Mic2, Sparkles } from "lucide-react";
import { useState, type ReactNode } from "react";
import { NavLink } from "react-router-dom";
import { startCheckout } from "../lib/api";
import { useAuth } from "../lib/auth";
import { ThemeSwitch } from "./ThemeSwitch";

export function Logo() {
  return (
    <span className="flex items-center gap-2 font-semibold tracking-tight">
      <span className="flex h-6 w-6 items-center justify-center rounded-md bg-zinc-900 text-white dark:bg-white dark:text-zinc-900">
        <BookOpen size={14} />
      </span>
      Folio
    </span>
  );
}

const tab = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-2 rounded-md px-3 py-1.5 text-sm transition ${
    isActive
      ? "bg-zinc-100 font-medium text-zinc-900 dark:bg-zinc-800 dark:text-white"
      : "text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
  }`;

export function UpgradeButton({ className = "" }: { className?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <span className="inline-flex flex-col items-end">
      <button
        className={`btn-primary ${className}`}
        disabled={busy}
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
        <Sparkles size={14} /> {busy ? "Opening checkout..." : "Upgrade"}
      </button>
      {error && <span className="mt-1 text-xs text-red-500">{error}</span>}
    </span>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-white/80 backdrop-blur dark:border-zinc-800/80 dark:bg-zinc-950/80">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4">
          <NavLink to="/library">
            <Logo />
          </NavLink>
          <nav className="flex items-center gap-1">
            <NavLink to="/library" className={tab}>
              <BookOpen size={15} /> Books
            </NavLink>
            <NavLink to="/voice" className={tab}>
              <Mic2 size={15} /> Voice
            </NavLink>
          </nav>
          <div className="ml-auto flex items-center gap-3">
            {user?.is_pro ? (
              <span className="rounded-full border border-zinc-200 px-2.5 py-0.5 text-xs font-medium dark:border-zinc-700">
                Pro
              </span>
            ) : (
              <UpgradeButton className="!py-1.5" />
            )}
            <ThemeSwitch />
            {user && (
              <div className="group relative">
                {user.picture ? (
                  <img src={user.picture} alt="" className="h-7 w-7 rounded-full" referrerPolicy="no-referrer" />
                ) : (
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-zinc-200 text-xs dark:bg-zinc-800">
                    {user.email[0]?.toUpperCase()}
                  </span>
                )}
                <div className="invisible absolute right-0 top-full pt-2 opacity-0 transition group-hover:visible group-hover:opacity-100">
                  <div className="card w-56 p-1 shadow-lg">
                    <div className="truncate px-3 py-2 text-xs text-zinc-500">{user.email}</div>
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
      <main>{children}</main>
    </div>
  );
}
