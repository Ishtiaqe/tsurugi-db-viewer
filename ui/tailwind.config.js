/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // CSS-variable driven — supports opacity modifiers (e.g. bg-primary/10)
        bg:       'rgb(var(--color-bg)       / <alpha-value>)',
        surface:  'rgb(var(--color-surface)  / <alpha-value>)',
        surface2: 'rgb(var(--color-surface2) / <alpha-value>)',
        border:   'rgb(var(--color-border)   / <alpha-value>)',
        primary:  'rgb(var(--color-primary)  / <alpha-value>)',
        success:  'rgb(var(--color-success)  / <alpha-value>)',
        error:    'rgb(var(--color-error)    / <alpha-value>)',
        warning:  'rgb(var(--color-warning)  / <alpha-value>)',
        text:     'rgb(var(--color-text)     / <alpha-value>)',
        muted:    'rgb(var(--color-muted)    / <alpha-value>)',
        faint:    'rgb(var(--color-faint)    / <alpha-value>)',
      },
      fontFamily: {
        mono: ['JetBrains Mono', 'Fira Code', 'Consolas', 'monospace'],
      },
    },
  },
  plugins: [],
}
