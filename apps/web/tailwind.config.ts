import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          900: '#0b1220',
          800: '#131d31',
          700: '#1e293b',
        },
      },
    },
  },
  plugins: [],
};

export default config;
