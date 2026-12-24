import { defineConfig, loadEnv } from 'vite'
import {effectiveSharedRoot} from './scripts/pages_release_inputs.mjs'
import react from '@vitejs/plugin-react'
import {localNseDashboardPlugin} from './scripts/market-nse-dashboard.mjs'

// Custom plugin to remove development scripts from index.html during build
const removeDevScripts = () => {
  return {
    name: 'remove-dev-scripts',
    transformIndexHtml(html) {
      return html.replace(/<script id="redirect-script">[\s\S]*?<\/script>/, '')
    }
  }
}

const appBuildMarker = () => ({
  name: 'app-build-marker',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler(_html, { chunk }) {
      if (!chunk) return [];
      return [{ tag: 'meta', attrs: { name: 'nw-app-build', content: chunk.fileName } }];
    }
  }
})

// https://vite.dev/config/
export default defineConfig(({mode,command}) => {
  const env={...loadEnv(mode,process.cwd(),'VITE_'),...process.env};
  // Both hosts sanitize operator roots before any browser bundle is compiled.
  const define=command==='build'?Object.fromEntries(['VITE_INSIGHT_PUBLICATION_BASE_URL','VITE_SHARED_PUBLICATION_BASE_URL'].map(key=>['import.meta.env.'+key,JSON.stringify(effectiveSharedRoot(env[key]))])):{};
  // Only `npm run market:b:build` puts Market_B into a build. The public site never has it.
  if(command==='build')define['import.meta.env.VITE_MARKET_B']=JSON.stringify(mode==='marketb'?'1':'0');
  return {
  define,
  plugins: [react(), removeDevScripts(), appBuildMarker(), localNseDashboardPlugin()],
  // Relative assets support independent static deployments.
  base: './',
  // Both application workers are constructed as ES modules. Preserve native
  // lazy legacy-history chunks instead of bundling migration code at startup.
  worker: { format: 'es' },
  build: {
    outDir: 'dist',
    sourcemap: false,
    minify: 'esbuild',
    rollupOptions: {
      output: {
        manualChunks: {
          // React's own files change far less often than ours, so a new release does not send them again.
          'vendor-react': ['react', 'react-dom', 'react-dom/client', 'react-router-dom'],
          'vendor-ui': ['react-icons'],
          'utils-sentiment': ['sentiment', 'string-similarity']
        }
      }
    }
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true
      }
    }
  }
  }
})
