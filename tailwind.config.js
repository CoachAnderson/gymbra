/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: { DEFAULT: '#FF6B1A', dark: '#E55A0D', soft: '#FFF1E8' },
        grafite: { DEFAULT: '#121417', 800: '#1F2329', 600: '#4B5058', 400: '#8A8F98', 200: '#E3E5E8', 100: '#F3F4F6' },
      },
      fontFamily: { sans: ['Sora', 'Inter', 'system-ui', 'sans-serif'] },
    },
  },
  plugins: [],
};
