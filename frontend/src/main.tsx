import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "lenis/dist/lenis.css";
import "./index.css";

import { GoogleOAuthProvider } from "@react-oauth/google";
import Lenis from "lenis";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { BrushDefs } from "./components/StarryScene";
import { AuthProvider } from "./lib/auth";

// Smooth, weighted scrolling. Inner scrollers opt out with data-lenis-prevent.
if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
  new Lenis({ autoRaf: true, lerp: 0.09 });
}

// Entrances play when an element scrolls into view, not all at once on load.
const reveal = new IntersectionObserver(
  (entries) =>
    entries.forEach((e) => {
      if (e.isIntersecting) {
        e.target.classList.add("in");
        reveal.unobserve(e.target);
      }
    }),
  { rootMargin: "0px 0px -6% 0px" },
);
const scanReveals = () =>
  document.querySelectorAll(".rise:not([data-rise])").forEach((el) => {
    el.setAttribute("data-rise", "");
    reveal.observe(el);
  });
new MutationObserver(scanReveals).observe(document.body, { childList: true, subtree: true });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrushDefs />
    <GoogleOAuthProvider clientId={import.meta.env.VITE_GOOGLE_CLIENT_ID ?? ""}>
      <AuthProvider>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </AuthProvider>
    </GoogleOAuthProvider>
  </StrictMode>,
);
