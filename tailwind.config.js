/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      // Half-step spacing and `xs` scales used across the UI are Tailwind v4
      // names; v3.4 drops them silently, so they are defined here instead of
      // being rewritten at ~40 call sites.
      spacing: {
        0.2: "0.05rem",
        4.5: "1.125rem",
        6.5: "1.625rem",
        7.5: "1.875rem",
        8.5: "2.125rem",
        9.5: "2.375rem",
      },
      fontFamily: {
        // One self-hosted face: a vault that works with the Wi-Fi off cannot
        // fetch a webfont.
        sans: ["Archivo", "Segoe UI", "Helvetica Neue", "Arial", "sans-serif"],
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "monospace"],
      },
      boxShadow: {
        xs: "0 1px 2px 0 rgb(0 0 0 / 0.28)",
      },
      borderRadius: {
        lg: "6px",
        xl: "8px",
        "2xl": "10px",
      },
      colors: {
        vault: {
          // Plain greys. The sidebar is the lighter of the two grounds.
          bg: "#1B1C1D",
          sidebar: "#242526",
          panel: "#242526",
          card: "#242526",
          "card-hover": "#27292A",
          elevated: "#2E3031",
          overlay: "#393B3D",
          border: "rgba(255, 255, 255, 0.09)",
          "border-subtle": "rgba(255, 255, 255, 0.06)",
          "border-active": "rgba(255, 255, 255, 0.28)",
          primary: "#F2F2F0",
          secondary: "#C3C4C2",
          muted: "#A2A4A2",
          subtle: "#969896",
          // Manila, the colour of a paper folder. Only for the main action of
          // a screen, what is pinned, and where a dragged item would land.
          accent: "#F0BE4A",
          "accent-hover": "#F7CE6C",
          "accent-subtle": "rgba(240, 190, 74, 0.14)",
          ink: "#221A05",
          success: "#7CC9A0",
          pending: "#A9B0B8",
          error: "#F08A7B",
        },
      },
    },
  },
  plugins: [],
};
