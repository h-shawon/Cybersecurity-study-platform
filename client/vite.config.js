import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// VITE_API_BASE is injected at build time (see Dockerfile build arg).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    host: true,
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
