import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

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
export default defineConfig({
  plugins: [react(), removeDevScripts(), appBuildMarker()],
  define: {
    'import.meta.env.VITE_BUILD_SHA': JSON.stringify(process.env.VITE_BUILD_SHA || process.env.GITHUB_SHA || process.env.COMMIT_REF || ''),
  },
  // Relative assets support independent static deployments.
  base: './',
  build: {
    outDir: 'dist',
    sourcemap: false,
    minify: 'esbuild',
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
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
})
