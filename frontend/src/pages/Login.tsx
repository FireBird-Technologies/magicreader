import { GoogleLogin } from "@react-oauth/google";
import { ArrowDown } from "lucide-react";
import { useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { EmailAuthButton } from "../components/EmailAuth";
import { Logo } from "../components/Shell";
import { StarryScene } from "../components/StarryScene";
import { ThemeSwitch } from "../components/ThemeSwitch";
import { HowItWorksBook } from "../components/HowItWorksBook";
import { ShowcaseBook } from "../components/ShowcaseBook";
import { Tilt } from "../components/Tilt";
import { IconTile, QuillIcon, SunflowerIcon, VoiceSwirlIcon } from "../components/VGIcons";
import { Volume, type VolumeBook } from "../components/Volume";
import { NarratorCard, useCast } from "../components/NarratorCard";
import { FEATURED } from "../featured";
import { useAuth } from "../lib/auth";
import { useTheme } from "../lib/theme";

const features = [
  {
    icon: QuillIcon,
    n: "01",
    title: "Bring any manuscript",
    body: "PDF, Word, Markdown or plain text is bound into chapters and pages the moment it lands.",
  },
  {
    icon: SunflowerIcon,
    n: "02",
    title: "Painted as you read",
    body: "Every page gets its own illustration, drawn from that chapter in one consistent hand.",
  },
  {
    icon: VoiceSwirlIcon,
    n: "03",
    title: "Read aloud, in any voice",
    body: "Choose a narrator, design one from a description, or clone your own voice.",
  },
];

// The shelf is the public Library: real books made with the app's own pipeline.
const shelf: (VolumeBook & { slug: string })[] = FEATURED.map((b) => ({
  slug: b.slug,
  title: b.title,
  cover_url: b.cover,
  chapters: [...new Set(b.pages.map((p) => p.chapter))],
  page_count: b.pages.length,
  palette: [],
  illustrated: b.pages.length,
  status: "ready" as const,
}));

export default function Login() {
  const cast = useCast();
  const { user, loading, loginWithGoogle } = useAuth();
  const { theme } = useTheme();
  const [error, setError] = useState("");

  if (!loading && user) return <Navigate to="/library" replace />;

  const signIn = (
    <div className="flex flex-col items-center gap-3">
      <div className="glass rounded-full p-1.5 shadow-lift">
        <GoogleLogin
          theme={theme === "dark" ? "filled_black" : "outline"}
          shape="pill"
          size="large"
          text="continue_with"
          onSuccess={async (res) => {
            setError("");
            try {
              if (res.credential) await loginWithGoogle(res.credential);
            } catch (e) {
              setError((e as Error).message);
            }
          }}
          onError={() => setError("Google sign-in failed")}
        />
      </div>
      <EmailAuthButton />
      {error && <p className="text-sm text-ember">{error}</p>}
    </div>
  );

  return (
    <div className="relative">
      {/* ------------------------------------------------ hero: the painting */}
      <section className="relative isolate flex h-[max(42rem,100svh)] flex-col overflow-hidden">
        <StarryScene variant="hero" />
        <header className="relative z-10 mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-4">
          <Logo />
          <ThemeSwitch />
        </header>

        <div className="relative z-10 mx-auto flex max-w-3xl flex-1 flex-col items-center justify-center px-4 pb-24 text-center">
          {/* soft halo behind the words so they read over the swirls */}
          <div className="absolute inset-x-0 top-1/2 -z-10 h-[70%] -translate-y-1/2 bg-[radial-gradient(closest-side,rgb(var(--canvas)/0.75),transparent)] blur-2xl" />
          <span className="eyebrow rise rounded-full border border-line/20 bg-canvas/40 px-3 py-1 backdrop-blur-[2px]" style={{ ["--d" as string]: "100ms" }}>
            An illustrated reading room
          </span>
          <h1 className="rise mt-7 text-5xl font-semibold leading-[0.95] tracking-[-0.04em] sm:text-7xl" style={{ ["--d" as string]: "220ms" }}>
            Every page, painted.
            <br />
            <span className="bg-gradient-to-r from-[#0f2a66] via-cobalt to-[#3f7cc8] bg-clip-text text-transparent dark:from-sun dark:via-[#f8e27a] dark:to-sky">Every word, spoken.</span>
          </h1>
          <p className="rise mx-auto mt-6 max-w-xl text-lg text-ink/80" style={{ ["--d" as string]: "340ms" }}>
            Upload a document and watch it come to life as magic.
          </p>
          <div className="rise mt-10" style={{ ["--d" as string]: "460ms" }}>
            {signIn}
          </div>
        </div>

        <a href="#sample" className="eyebrow absolute bottom-28 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 text-ink/70 hover:text-ink">
          <ArrowDown size={12} className="animate-bounce" /> Scroll
        </a>
      </section>

      {/* ------------------------------------------------ features: floating boards */}
      <section className="relative z-10 -mt-20 px-4">
        <div className="mx-auto grid max-w-5xl gap-5 sm:grid-cols-3">
          {features.map(({ icon: Icon, n, title, body }, i) => (
            <Tilt key={title} className="rise group" style={{ ["--d" as string]: `${i * 120}ms` }}>
              <div className="card h-full p-6 shadow-lift">
                <div className="flex items-center justify-between" style={{ transform: "translateZ(30px)" }}>
                  <IconTile size={48}>
                    <Icon size={28} />
                  </IconTile>
                  <span className="font-mono text-xs text-muted">{n}</span>
                </div>
                <h3 className="mt-6 text-lg font-semibold tracking-tight" style={{ transform: "translateZ(20px)" }}>
                  {title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{body}</p>
              </div>
            </Tilt>
          ))}
        </div>
      </section>


      {/* ------------------------------------------------ showcase: an illustrated book, open */}
      <section id="sample" className="relative z-10 mx-auto mt-32 max-w-6xl px-4">
        <div className="rise text-center">
          <span className="eyebrow">From the shelf</span>
          <h2 className="mt-4 text-4xl font-semibold tracking-[-0.03em] sm:text-5xl">Books that paint themselves</h2>
          <p className="mx-auto mt-4 max-w-lg text-muted">A real sample, made by Magicreader: every page illustrated in one hand, read aloud by the narrator. Press listen.</p>
        </div>

        <div className="rise mt-14" style={{ ["--d" as string]: "120ms" }}>
          <ShowcaseBook />
        </div>

        {/* the shelf */}
        <div className="mt-28 grid grid-cols-2 gap-x-8 gap-y-12 sm:grid-cols-4">
          {shelf.map((b, i) => (
            <Link key={b.slug} to={`/explore/${b.slug}`} className="rise block" style={{ ["--d" as string]: `${i * 90}ms` }}>
              <Tilt max={10} className="group">
                <Volume book={b} />
              </Tilt>
            </Link>
          ))}
        </div>
        <div className="mt-10 text-center">
          <Link to="/explore" className="btn-outline">Browse the Library</Link>
        </div>
      </section>

      {/* ------------------------------------------------ the cast */}
      <section className="relative z-10 mx-auto mt-32 max-w-6xl px-4">
        <div className="rise text-center">
          <span className="eyebrow">The cast</span>
          <h2 className="mt-4 text-4xl font-semibold tracking-[-0.03em] sm:text-5xl">Meet the narrators</h2>
          <p className="mx-auto mt-4 max-w-lg text-muted">Four house voices, each with a story of their own. Press play to hear them, or design your own.</p>
        </div>
        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {cast.map((v, i) => (
            <div key={v.voice_id} className="rise" style={{ ["--d" as string]: `${i * 90}ms` }}>
              <NarratorCard voice={v} />
            </div>
          ))}
        </div>
      </section>

      {/* ------------------------------------------------ how it works: a book whose pages turn as you scroll */}
      <div className="mt-24">
        <HowItWorksBook cta={signIn} />
      </div>

      <footer className="relative z-10 border-t border-line/10 py-8">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4">
          <Logo />
          <nav className="flex items-center gap-5">
            <Link to="/explore" className="eyebrow hover:text-ink">Library</Link>
            <Link to="/blog" className="eyebrow hover:text-ink">Blog</Link>
            <span className="eyebrow hidden sm:inline">Painted with care</span>
          </nav>
        </div>
      </footer>
    </div>
  );
}
