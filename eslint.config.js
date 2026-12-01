import { defineConfig } from 'eslint/config'
import eslintConfigK8 from 'eslint-config-k8'

import localPlugin from './eslint/module-boundaries.js'

export default defineConfig([
  { extends: [eslintConfigK8] },
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { local: localPlugin },
    rules: {
      'local/module-boundaries': 'error',
    },
  },
])
