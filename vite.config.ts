import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  define: { __BUILD_ID__: JSON.stringify(process.env.BUILD_ID || 'dev') },
  build: {
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          // Isolate pure non-React engines so React/R3F/Rapier never form circular chunks
          // On its own, so the admin panel can use React without downloading the 3D engine
          if (/[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id)) return 'react';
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
      // Accounts, store and admin panel: only when a local PHP server is running (see README)
      ...(process.env.PHP_API ? { '^/(api/.*\\.php|pay/)': process.env.PHP_API } : {}),
      '/api': 'http://127.0.0.1:4173',
      '/royale': {
        target: 'ws://127.0.0.1:4173',
        ws: true
      },
      '/ws': {
        target: 'ws://127.0.0.1:4173',
        ws: true
      }
    }
  }
});
