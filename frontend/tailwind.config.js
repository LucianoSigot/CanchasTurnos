/** @type {import('tailwindcss').Config} */
// Paleta "pádel": azul de cancha, amarillo flúor de la pelota, verde césped y líneas blancas.
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        cancha: { 50: '#eef4fd', 100: '#d9e6fa', 200: '#b3cdf5', 400: '#4f87dd', 500: '#2867c7', 600: '#1f55a8', 700: '#173f7f', 800: '#102e5e', 900: '#0b1f41', 950: '#06142c' },
        pelota: { 300: '#ecff8a', 400: '#e1fb4b', 500: '#cdee1f', 600: '#a8c70f' },
        cesped: { 400: '#3fd18a', 500: '#22b26e', 600: '#178f57' },
      },
      fontFamily: {
        display: ['"Barlow Condensed"', 'system-ui', 'sans-serif'],
        sans: ['Barlow', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
