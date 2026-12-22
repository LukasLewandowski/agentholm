import { defineConfig } from 'vite';

const backend = `http://127.0.0.1:${process.env.AGENTHOLM_PORT ?? 4040}`;

export default defineConfig({
  server: {
    port: 4041,
    strictPort: true,
    proxy: {
      '/ws': { target: backend, ws: true },
      '/demo': backend,
    },
  },
  build: {
    chunkSizeWarningLimit: 900,
    // Podgląd i ekran startowy z wyborem trybu.
    rolldownOptions: { input: ['index.html', 'start.html'] },
  },
});
