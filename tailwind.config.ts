import type { Config } from "tailwindcss";

// Warm neutrals from the redesign. "slate" is remapped so every existing grey picks up the new tone.
export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: { 50: "#ECF6F2", 100: "#E4EFEB", 200: "#C9E2D9", 500: "#129474", 600: "#0E7C66", 700: "#0A5C4C", 900: "#073D33" },
        slate: {
          50: "#F6F5F3",
          100: "#F1F0EE",
          200: "#E8E6E3",
          300: "#D6D3D1",
          400: "#A8A29E",
          500: "#6B6560",
          600: "#57534E",
          700: "#44403C",
          800: "#292524",
          900: "#1C1917",
        },
        ink: "#1C1917",
        line: "#EFEDEA",
      },
      fontFamily: { sans: ["Inter Variable", "Inter", "ui-sans-serif", "system-ui", "sans-serif"] },
      borderRadius: { card: "22px" },
      boxShadow: {
        soft: "0 1px 2px rgba(28,25,23,0.06)",
        lift: "0 1px 2px rgba(28,25,23,0.04), 0 12px 32px rgba(28,25,23,0.08)",
      },
    },
  },
  plugins: [],
} satisfies Config;
