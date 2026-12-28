/** @type {import('tailwindcss').Config} */
const v = (name) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Geist Variable"', "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ['"Geist Mono Variable"', "ui-monospace", "monospace"],
        // a book face for reading, from fonts every system already has
        serif: ['"Iowan Old Style"', '"Palatino Linotype"', "Palatino", "Georgia", "serif"],
      },
      // Van Gogh palette, switched per theme in index.css
      colors: {
        canvas: v("canvas"),
        "canvas-2": v("canvas-2"),
        ink: v("ink"),
        muted: v("muted"),
        panel: v("panel"),
        line: v("line"),
        sun: v("sun"),
        ochre: v("ochre"),
        cobalt: v("cobalt"),
        sky: v("sky"),
        cypress: v("cypress"),
        ember: v("ember"),
        paper: v("paper"),
        "paper-ink": v("paper-ink"),
        night: "#0a1330",
      },
      borderRadius: { tight: "2px", minimal: "4px", rounded: "8px" },
      boxShadow: {
        depth: "var(--shadow-depth)",
        lift: "var(--shadow-lift)",
        float: "var(--shadow-float)",
      },
      transitionTimingFunction: { out: "cubic-bezier(.16,1,.3,1)" },
      keyframes: {
        "page-in": {
          "0%": { opacity: "0", transform: "translateX(14px) rotateY(-4deg)" },
          "100%": { opacity: "1", transform: "translateX(0) rotateY(0)" },
        },
        "fade-in": { "0%": { opacity: "0" }, "100%": { opacity: "1" } },
        rise: { "0%": { opacity: "0", transform: "translateY(0.9rem)" }, "100%": { opacity: "1", transform: "none" } },
        shimmer: { "0%": { transform: "translateX(-100%)" }, "100%": { transform: "translateX(200%)" } },
        twinkle: { "0%,100%": { opacity: "0.85", transform: "scale(1)" }, "50%": { opacity: "1", transform: "scale(1.12)" } },
        swirl: { to: { transform: "rotate(360deg)" } },
      },
      animation: {
        "page-in": "page-in 650ms cubic-bezier(.16,1,.3,1)",
        "fade-in": "fade-in 700ms ease-out",
        rise: "rise 1.2s cubic-bezier(.16,1,.3,1) both",
        shimmer: "shimmer 1.8s infinite",
        twinkle: "twinkle 4s ease-in-out infinite",
        swirl: "swirl 40s linear infinite",
      },
    },
  },
  plugins: [],
};
