import type { ReactNode } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { Shell } from "./components/Shell";
import { useAuth } from "./lib/auth";
import Library from "./pages/Library";
import Login from "./pages/Login";
import Reader from "./pages/Reader";
import VoiceStudio from "./pages/VoiceStudio";

function Protected({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="flex h-screen items-center justify-center bg-canvas font-mono text-[11px] uppercase tracking-[0.18em] text-muted">Opening the book...</div>;
  if (!user) return <Navigate to="/" replace />;
  return <Shell>{children}</Shell>;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Login />} />
      <Route path="/library" element={<Protected><Library /></Protected>} />
      <Route path="/book/:id" element={<Protected><Reader /></Protected>} />
      <Route path="/voice" element={<Protected><VoiceStudio /></Protected>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
