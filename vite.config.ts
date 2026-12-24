import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// Relative paths, so the build also works from a sub-folder such as Pages.
export default defineConfig({ base: './', plugins: [react()], test: { include: ['src/**/*.test.ts'] } })
