import { heroui } from "@heroui/theme"

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
    "./node_modules/@heroui/theme/dist/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        background: '#0d0f13',
      },
      fontFamily: {
        jetbrains: ['"JetBrains Mono"', 'sans-serif'],
        poppins: ["var(--sans)"],
        sans: ["var(--sans)"],
      },
    },
  },
  darkMode: "class",
  plugins: [
    heroui({
      defaultTheme: "dark",
      themes: { dark: { colors: {
        primary: { DEFAULT: "#3884ff", foreground: "#070b12" },
        background: "#0d0f13", content1: "#191c22",
      } } },
      defaultExtendTheme: "dark",
    })
  ],
}
