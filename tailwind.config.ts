import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          "-apple-system",
          "BlinkMacSystemFont",
          '"SF Pro Text"',
          '"Sukhumvit Set"',
          '"Noto Sans Thai"',
          '"Segoe UI"',
          "Roboto",
          "system-ui",
          "sans-serif",
        ],
      },
      colors: {
        canvas: "var(--bg-canvas)",
        surface: "var(--bg-surface)",
        "surface-muted": "var(--bg-surface-muted)",
        selected: "var(--bg-selected)",
        ink: "var(--text-ink)",
        "ink-muted": "var(--text-muted)",
        line: "var(--border-line)",
        brand: {
          DEFAULT: "var(--color-brand)",
          hover: "var(--color-brand-hover)",
          soft: "var(--color-brand-soft)",
        },
        on: {
          brand: "var(--color-on-brand)",
        },
        owe: {
          DEFAULT: "var(--color-owe)",
          soft: "var(--color-owe-soft)",
        },
      },
    },
  },
  plugins: [],
};

export default config;
