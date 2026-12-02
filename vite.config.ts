import react from '@vitejs/plugin-react'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  build: {
    rolldownOptions: {
      output: {
        // The board needs all of it at start, so no lazy loading: libraries go to their own chunks
        // (each under the 500 kB warning) and stay cached when only the app code changes.
        codeSplitting: {
          groups: [
            { name: 'fabric', test: /node_modules[\\/]fabric[\\/]/ },
            {
              name: 'react',
              test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
            },
            { name: 'mui', test: /node_modules[\\/]@(mui|emotion)[\\/]/ },
          ],
        },
      },
    },
  },
  plugins: [react()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}', 'eslint/**/*.test.js'],
  },
})
