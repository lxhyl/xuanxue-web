/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './app/**/*.{js,jsx,ts,tsx}',
    './components/**/*.{js,jsx,ts,tsx}'
  ],
  theme: {
    extend: {
      colors: {
        ink: '#e5d7bd',
        bg: '#0b0a0f',
        card: '#15121d',
        line: '#2d2738',
        accent: '#ca8a04',
        accent2: '#7c3aed'
      },
      boxShadow: {
        haze: '0 12px 36px rgba(0, 0, 0, 0.35)'
      }
    }
  },
  plugins: []
};
