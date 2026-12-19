import { defineConfig } from 'vitest/config'

// Planning takes seconds, and more on a busy machine.
export default defineConfig({ test: { testTimeout: 120_000 } })
