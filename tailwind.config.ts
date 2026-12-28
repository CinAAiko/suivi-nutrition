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
        bg: 'var(--bg-app)',
        app: 'var(--bg-app)',
        card: 'var(--bg-card)',
        surface: 'var(--bg-surface)',
        border: 'var(--border-subtle)',
        subtle: 'var(--border-subtle)',
        strong: 'var(--border-strong)',
        primary: 'var(--text-primary)',
        secondary: 'var(--text-secondary)',
        muted: 'var(--text-muted)',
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
