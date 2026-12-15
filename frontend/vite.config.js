import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The app version shown in the UI comes from package.json ("version") — bump it there.
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))

export default defineConfig({
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(version) },
  // PGlite (PostgreSQL in WebAssembly) loads its .wasm/.data files itself — don't pre-bundle it.
  optimizeDeps: { exclude: ['@electric-sql/pglite'] },
  worker: { format: 'es' },
  build: {
    // the largest files are loaded only when needed: Prettier's TypeScript plugin (~900 kB as published, when
    // TypeScript code is formatted), Mermaid's diagram code (~650–700 kB, when a lesson shows a diagram) and the
    // Python autocomplete data (~530 kB, when a Python editor opens). Anything bigger is a mistake.
    chunkSizeWarningLimit: 920,
    rollupOptions: {
      output: {
        // big libraries in their own files: they change less often than the app, so browsers keep them cached
        manualChunks(id) {
          // Prism and the module that sets its global (src/lib/prism.js) in one file, so the global is set before the
          // language files run (in separate files, Vite 8 ran the languages first: "Prism is not defined")
          if (/[\\/]src[\\/]lib[\\/]prism(Languages)?\.js$/.test(id)) return 'prism'
          if (!id.includes('node_modules')) return undefined
          if (/[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/.test(id)) return 'react'
          if (id.includes('framer-motion')) return 'motion'
          // KaTeX in a file of its own (Tex.jsx and Mermaid share it): it loads only on pages that show maths or diagrams
          if (/[\\/]katex[\\/]/.test(id)) return 'katex'
          if (/[\\/](react-markdown|remark-|rehype-|micromark|mdast-|hast-|unified|vfile|unist-)/.test(id)) return 'markdown'
          if (id.includes('prismjs')) return 'prism'
          if (id.includes('lucide-react')) return 'icons'
          return undefined
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: { '/api': { target: process.env.VITE_API_PROXY || 'http://localhost:8000', changeOrigin: true } },
  },
})
