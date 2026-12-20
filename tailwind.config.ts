import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
    './src/lib/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        bg: '#09090b',
        card: '#121216',
        border: '#27272a',
        emeraldAccent: '#10b981',
        questAccent: '#f97316',
        protein: '#3b82f6',
        proteinLight: '#38bdf8',
        calories: '#ef4444',
        carbs: '#22d3ee',
        sugars: '#f43f5e',
        fat: '#eab308',
        saturated: '#f97316',
        fiber: '#22c55e',
        salt: '#a855f7',
        estimate: '#9333ea',
      },
    },
  },
  plugins: [],
};

export default config;
