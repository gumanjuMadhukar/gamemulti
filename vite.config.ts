import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          // Isolate pure non-React engines so React/R3F/Rapier never form circular chunks
          if (id.includes('@dimforge/rapier3d')) return 'rapier-wasm';
          if (id.includes('/three/') || id.includes('\\three\\')) return 'three';
          return undefined;
        }
      }
    }
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:4173',
      '/ws': {
        target: 'ws://127.0.0.1:4173',
        ws: true
      }
    }
  }
});
