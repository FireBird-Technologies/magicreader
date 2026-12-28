import { GoogleLogin } from "@react-oauth/google";
import { AudioLines, FileText, ImageIcon } from "lucide-react";
import { useState } from "react";
import { Navigate } from "react-router-dom";
import { Logo } from "../components/Shell";
import { ThemeSwitch } from "../components/ThemeSwitch";
import { useTheme } from "../lib/theme";
import { useAuth } from "../lib/auth";

const features = [
  { icon: FileText, title: "Upload any document", body: "PDF, Word, Markdown or plain text becomes a paged book in seconds." },
  { icon: ImageIcon, title: "Illustrated as you read", body: "Every page gets artwork drawn from its own chapter, in one consistent style." },
  { icon: AudioLines, title: "Narrated by any voice", body: "Pick a voice, design a new one, or clone your own with ElevenLabs." },
];

export default function Login() {
  const { user, loading, loginWithGoogle } = useAuth();
  const { theme } = useTheme();
  const [error, setError] = useState("");

  if (!loading && user) return <Navigate to="/library" replace />;

  return (
    <div className="relative min-h-screen overflow-hidden">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(60rem_30rem_at_50%_-10%,rgba(120,113,108,0.15),transparent)] dark:bg-[radial-gradient(60rem_30rem_at_50%_-10%,rgba(255,255,255,0.08),transparent)]" />
      <header className="relative mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
        <Logo />
        <ThemeSwitch />
      </header>

      <section className="relative mx-auto max-w-3xl px-4 pt-20 text-center">
        <span className="inline-block rounded-full border border-zinc-200 px-3 py-1 text-xs text-zinc-500 dark:border-zinc-800">
          Documents into illustrated audiobooks
        </span>
        <h1 className="mt-6 text-5xl font-semibold tracking-tighter sm:text-6xl">
          Every page, drawn.
          <br />
          <span className="text-zinc-400 dark:text-zinc-500">Every word, spoken.</span>
        </h1>
        <p className="mx-auto mt-6 max-w-xl text-lg text-zinc-500">
          Upload a document and read it as an illustrated book, with a narrator you choose or create.
        </p>
        <div className="mt-10 flex flex-col items-center gap-3">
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
          {error && <p className="text-sm text-red-500">{error}</p>}
        </div>
      </section>

      <section className="relative mx-auto mt-24 grid max-w-5xl gap-4 px-4 pb-24 sm:grid-cols-3">
        {features.map(({ icon: Icon, title, body }) => (
          <div key={title} className="card p-5">
            <Icon size={18} className="text-zinc-400" />
            <h3 className="mt-4 font-medium">{title}</h3>
            <p className="mt-1 text-sm text-zinc-500">{body}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
