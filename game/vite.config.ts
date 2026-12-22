import { defineConfig } from 'vite';

// Scena, czcionki i three.js są wspólne z Agentholmem i leżą poziom wyżej.
export default defineConfig({
  root: import.meta.dirname,
  publicDir: '../public',
  build: { outDir: 'dist', chunkSizeWarningLimit: 1200 },
});
