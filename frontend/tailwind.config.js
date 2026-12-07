/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Noto Sans Sinhala"', '"Noto Sans Tamil"', 'system-ui', 'sans-serif'],
      },
      colors: {
        risk: {
          green: '#16a34a',
          yellow: '#eab308',
          red: '#dc2626',
        },
      },
      // Tailwind 3.4 already maps min-h-12 / min-w-12 to 3rem; kept explicit so the 48px tap-target rule never depends on the minor version.
      minHeight: { 12: '3rem' },
      minWidth: { 12: '3rem' },
    },
  },
  plugins: [],
};
