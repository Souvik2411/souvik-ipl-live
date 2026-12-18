import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Dev: the browser only ever talks to Vite (5173), which proxies API + WebSockets to the server.
// Same origin as in production, so the SameSite=Strict cookie behaves identically.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:4000',
      '/ws': { target: 'ws://localhost:4000', ws: true },
    },
  },
  build: { outDir: 'dist', sourcemap: true },
});
