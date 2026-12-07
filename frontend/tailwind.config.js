/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Noto Sans Sinhala"', '"Noto Sans Tamil"', 'system-ui', 'sans-serif'],
      },
      colors: {
        forest: {
          DEFAULT: '#14532d',
          ink: '#0F1F14',
          charcoal: '#0B140E',
          leaf: '#132118',
          border: '#23382A',
        },
        rice: '#F6F9F6',
        sage: '#DCE6DC',
        harvest: '#d97706',
        mint: '#34D399',
        risk: {
          green: '#16a34a',
          yellow: '#eab308',
          red: '#dc2626',
        },
      },
      minHeight: { 12: '3rem' },
      minWidth: { 12: '3rem' },
    },
  },
  plugins: [],
};
