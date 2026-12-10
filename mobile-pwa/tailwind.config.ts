import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        phc: {
          50: "#eef7f6",
          100: "#d4ece9",
          200: "#a9d8d3",
          500: "#14827d",
          600: "#0d6e6e",
          700: "#0a5758",
          800: "#094648",
          900: "#07383a",
        },
        canvas: "#f5f6f4",
      },
      fontFamily: {
        sans: ["var(--font-jakarta)", "system-ui", "-apple-system", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
