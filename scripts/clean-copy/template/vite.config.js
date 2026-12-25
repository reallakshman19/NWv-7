import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The open page compares this mark with the server's to notice a new version.
const appBuildMarker = {
  name: 'app-build-marker',
  transformIndexHtml: { order: 'post', handler: (_html, { chunk }) => (chunk ? [{ tag: 'meta', attrs: { name: 'nw-app-build', content: chunk.fileName } }] : []) },
};

export default defineConfig({
  plugins: [react(), appBuildMarker],
  base: './',
  define: {
    'import.meta.env.VITE_INSIGHT_PUBLICATION_BASE_URL': '""',
    'import.meta.env.VITE_SHARED_PUBLICATION_BASE_URL': '""',
    'import.meta.env.VITE_MARKET_B': '"0"',
  },
  worker: { format: 'es' },
  build: {
    sourcemap: false,
    rollupOptions: { output: { manualChunks: {
      'vendor-react': ['react', 'react-dom', 'react-dom/client', 'react-router-dom'],
      'vendor-ui': ['react-icons'],
      'utils-sentiment': ['sentiment', 'string-similarity'],
    } } },
  },
});
