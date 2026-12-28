import { ArrowLeft, Check, Eye, EyeOff, Mail, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { api, type User } from "../lib/api";
import { useAuth } from "../lib/auth";

type Step = "signin" | "signup" | "verify" | "forgot" | "reset-code" | "reset-password";
type Session = { token: string; user: User };
type CodeSent = { status: string; resend_in: number };

// the same rules the server checks when a password is set (services/password.py)
const RULES: { label: string; ok: (p: string) => boolean }[] = [
  { label: "8 or more characters", ok: (p) => p.length >= 8 },
  { label: "A capital letter", ok: (p) => /[A-Z]/.test(p) },
  { label: "A symbol or space", ok: (p) => /[^A-Za-z0-9]/.test(p) },
];

const TITLES: Record<Step, [string, string]> = {
  signin: ["Sign in with email", "Welcome back to your shelf."],
  signup: ["Make an account", "We'll email you a code to confirm it's you."],
  verify: ["Check your email", ""],
  forgot: ["Reset your password", "We'll email you a code to choose a new one."],
  "reset-code": ["Check your email", ""],
  "reset-password": ["Choose a new password", "Other devices will be signed out."],
};

/** "Continue with email": a small text button that opens the email sign-in dialog. */
export function EmailAuthButton({ className = "" }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`group inline-flex items-center gap-1.5 text-sm text-ink/75 underline-offset-4 hover:text-ink hover:underline ${className}`}>
        <Mail size={14} className="opacity-70 group-hover:opacity-100" /> Continue with email
      </button>
      {open && <EmailAuthDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function EmailAuthDialog({ onClose }: { onClose: () => void }) {
  const { setSession } = useAuth();
  const [step, setStep] = useState<Step>("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [resendIn, setResendIn] = useState(0);
  const first = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setError("");
    setTimeout(() => first.current?.focus(), 30);
  }, [step]);
  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  const go = (next: Step) => {
    setCode("");
    if (next === "signin" || next === "signup") setPassword("");
    setStep(next);
  };

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const done = (s: Session) => setSession(s.token, s.user); // the page then moves to the library
  const sent = (r: CodeSent, next: Step) => {
    setResendIn(r.resend_in);
    go(next);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (step === "signin") run(async () => done(await api.post<Session>("/auth/email/login", { email, password })));
    if (step === "signup") {
      const broken = RULES.find((r) => !r.ok(password));
      if (broken) return setError(`Your password needs: ${broken.label.toLowerCase()}`);
      run(async () => sent(await api.post<CodeSent>("/auth/email/register/start", { email, password, name }), "verify"));
    }
    if (step === "verify") run(async () => done(await api.post<Session>("/auth/email/register/verify", { email, code })));
    if (step === "forgot") run(async () => sent(await api.post<CodeSent>("/auth/password/forgot/start", { email }), "reset-code"));
    if (step === "reset-code") run(async () => {
      await api.post("/auth/password/forgot/check", { email, code });
      setPassword("");
      setStep("reset-password");
    });
    if (step === "reset-password") {
      const broken = RULES.find((r) => !r.ok(password));
      if (broken) return setError(`Your password needs: ${broken.label.toLowerCase()}`);
      run(async () => done(await api.post<Session>("/auth/password/forgot/complete", { email, code, new_password: password })));
    }
  };

  const resend = () =>
    run(async () => {
      const r = step === "verify"
        ? await api.post<CodeSent>("/auth/email/register/resend", { email })
        : await api.post<CodeSent>("/auth/password/forgot/start", { email });
      setResendIn(r.resend_in);
      setCode("");
    });

  const [title, sub] = TITLES[step];
  const codeStep = step === "verify" || step === "reset-code";
  const back: Step | null = step === "verify" ? "signup" : step === "forgot" ? "signin" : step === "reset-code" ? "forgot" : step === "reset-password" ? "reset-code" : null;
  const action = { signin: "Sign in", signup: "Create account", verify: "Confirm", forgot: "Send code", "reset-code": "Continue", "reset-password": "Save and sign in" }[step];
  const ready = codeStep ? code.length === 6 : step === "forgot" ? !!email : !!email && !!password;

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-night/60 p-4 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div role="dialog" aria-modal aria-label={title} className="card !bg-panel step-pop w-full max-w-sm p-6 text-left shadow-float">
        <div className="flex items-start gap-2">
          {back && (
            <button type="button" className="btn-ghost -ml-2 !p-1.5" onClick={() => go(back)} disabled={busy} aria-label="Back">
              <ArrowLeft size={16} />
            </button>
          )}
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
            <p className="mt-0.5 text-sm text-muted">
              {codeStep ? (
                <>We sent a 6-digit code to <span className="font-medium text-ink">{email}</span>. It works for 10 minutes.</>
              ) : (
                sub
              )}
            </p>
          </div>
          <button type="button" className="btn-ghost -mr-2 !p-1.5" onClick={onClose} disabled={busy} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <form onSubmit={submit} className="mt-5 space-y-3" noValidate>
          {step === "signup" && (
            <Field label="Your name">
              <input ref={first} className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={200} placeholder="Optional" />
            </Field>
          )}
          {(step === "signin" || step === "signup" || step === "forgot") && (
            <Field label="Email">
              <input ref={step === "signup" ? undefined : first} className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" inputMode="email" required />
            </Field>
          )}
          {codeStep && (
            <Field label="Code">
              <input
                ref={first}
                className="input text-center font-mono !text-2xl tracking-[0.4em]"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="000000"
                aria-label="6-digit code"
              />
            </Field>
          )}
          {(step === "signin" || step === "signup" || step === "reset-password") && (
            <Field
              label={step === "reset-password" ? "New password" : "Password"}
              aside={step === "signin" && (
                <button type="button" className="text-xs text-muted hover:text-ink" onClick={() => go("forgot")}>
                  Forgot password?
                </button>
              )}
            >
              <div className="relative">
                <input
                  ref={step === "reset-password" ? first : undefined}
                  className="input !pr-10"
                  type={show ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={step === "signin" ? "current-password" : "new-password"}
                  maxLength={256}
                />
                <button type="button" className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted hover:text-ink" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"}>
                  {show ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              {step !== "signin" && (
                <ul className="mt-2 grid gap-1 text-xs">
                  {RULES.map((r) => {
                    const ok = r.ok(password);
                    return (
                      <li key={r.label} className={`flex items-center gap-1.5 transition-colors ${ok ? "text-ink" : "text-muted"}`}>
                        <span className={`flex h-3.5 w-3.5 items-center justify-center rounded-full border ${ok ? "border-sun bg-sun text-night" : "border-line/40"}`}>{ok && <Check size={9} strokeWidth={3} />}</span>
                        {r.label}
                      </li>
                    );
                  })}
                </ul>
              )}
            </Field>
          )}

          {error && <p role="alert" className="text-sm text-ember">{error}</p>}

          <button type="submit" className="btn-primary w-full !py-2.5" disabled={busy || !ready}>
            {busy ? "One moment" : action}
          </button>
        </form>

        <div className="mt-4 text-center text-sm text-muted">
          {step === "signin" && (
            <>New here? <button type="button" className="font-medium text-ink underline-offset-4 hover:underline" onClick={() => go("signup")}>Make an account</button></>
          )}
          {step === "signup" && (
            <>Have an account? <button type="button" className="font-medium text-ink underline-offset-4 hover:underline" onClick={() => go("signin")}>Sign in</button></>
          )}
          {codeStep && (
            resendIn > 0 ? (
              <>No email? You can ask again in {resendIn}s. Check your spam folder too.</>
            ) : (
              <>No email? <button type="button" className="font-medium text-ink underline-offset-4 hover:underline" onClick={resend} disabled={busy}>Send a new code</button></>
            )
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Field({ label, aside, children }: { label: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 flex items-center justify-between">
        <span className="eyebrow">{label}</span>
        {aside}
      </span>
      {children}
    </label>
  );
}
