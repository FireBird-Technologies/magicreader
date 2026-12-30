import type { ReactNode } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { Link } from "react-router-dom";
import { FeedbackButton } from "./components/Feedback";
import { Logo, Shell } from "./components/Shell";
import { StarryScene } from "./components/StarryScene";
import { ThemeSwitch } from "./components/ThemeSwitch";
import { UpgradeBanner } from "./components/UpgradeBanner";
import { useAuth } from "./lib/auth";
import BlogIndex, { BlogPostPage } from "./pages/Blog";
import Explore, { FeaturedReader } from "./pages/Explore";
import { PrivacyPolicy, TermsOfService } from "./pages/Legal";
import Library from "./pages/Library";
import Preparing from "./pages/Preparing";
import Setup from "./pages/Setup";
import Login from "./pages/Login";
import Reader from "./pages/Reader";
import VoiceStudio from "./pages/VoiceStudio";

function Protected({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="flex h-screen items-center justify-center bg-canvas font-mono text-[11px] uppercase tracking-[0.18em] text-muted">Opening the book...</div>;
  if (!user) return <Navigate to="/" replace />;
  return <Shell>{children}</Shell>;
}

/** A shared book: public, no sign-in. A slim header invites readers to make their own. */
function SharedShell({ children }: { children: ReactNode }) {
  return (
    <div className="relative min-h-screen">
      <StarryScene variant="ambient" />
      <header className="glass sticky top-0 z-40 border-b border-line/10">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
          <Link to="/"><Logo /></Link>
          <div className="flex items-center gap-2 sm:gap-3">
            <FeedbackButton />
            <ThemeSwitch />
            <Link to="/" className="btn-primary !py-2 text-sm">
              <span className="sm:hidden">Make one</span>
              <span className="hidden sm:inline">Make your own book</span>
            </Link>
          </div>
        </div>
      </header>
      <main className="relative z-10">{children}</main>
    </div>
  );
}

/** Public pages: the full app shell when signed in, the slim public header when not. */
function Public({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  return user ? <Shell>{children}</Shell> : <SharedShell>{children}</SharedShell>;
}

export default function App() {
  return (
    <>
    <UpgradeBanner />
    <Routes>
      <Route path="/" element={<Login />} />
      <Route path="/library" element={<Protected><Library /></Protected>} />
      <Route path="/book/:id" element={<Protected><Reader /></Protected>} />
      <Route path="/book/:id/setup" element={<Protected><Setup /></Protected>} />
      <Route path="/book/:id/preparing" element={<Protected><Preparing /></Protected>} />
      <Route path="/explore" element={<Public><Explore /></Public>} />
      <Route path="/explore/:slug" element={<Public><FeaturedReader /></Public>} />
      <Route path="/blog" element={<Public><BlogIndex /></Public>} />
      <Route path="/blog/:slug" element={<Public><BlogPostPage /></Public>} />
      <Route path="/privacy" element={<Public><PrivacyPolicy /></Public>} />
      <Route path="/terms" element={<Public><TermsOfService /></Public>} />
      <Route path="/s/:token" element={<SharedShell><Reader shared /></SharedShell>} />
      <Route path="/voice" element={<Protected><VoiceStudio /></Protected>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </>
  );
}
