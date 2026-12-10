import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  root: fileURLToPath(new URL('./src/', import.meta.url)),
  publicDir: '../public',
  base: process.env.WORDLEVERSE_BASE_PATH || '/',
  appType: 'mpa',
  plugins: [react()],
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    rolldownOptions: {
      input: [
        fileURLToPath(new URL('./src/index.html', import.meta.url)),
        fileURLToPath(new URL('./src/wordoodle/index.html', import.meta.url)),
        fileURLToPath(new URL('./src/play/index.html', import.meta.url)),
        fileURLToPath(new URL('./src/solver/index.html', import.meta.url)),
      ],
    },
  },
})
