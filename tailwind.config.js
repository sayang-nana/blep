/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./App.{js,jsx,ts,tsx}", "./src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      colors: {
        spark: {
          cyan: '#00F0FF',
          blue: '#38BDF8',
          flame: '#FF2A85',
          gold: '#FBBF24',
        },
      },
    },
  },
  plugins: [],
};
