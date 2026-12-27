import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { wasmRuntimePlugin } from './scripts/wasmRuntimePlugin.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const repoVersion = JSON.parse(readFileSync(path.resolve(__dirname, '../..', 'package.json'), 'utf8')).version;

// https://vite.dev/config/
export default defineConfig({
  define: {
    __ZPLC_REPO_VERSION__: JSON.stringify(repoVersion),
  },
  plugins: [
    react(),
    tailwindcss(),
    // the browser runtime (IDE-025): built from tools/wasm-core when the page loads it, embedded in the bundle
    wasmRuntimePlugin(path.resolve(__dirname, '../..')),
  ],
  // The development server only: every dependency the source imports, prepared at the start. Vite trusts the cache it finds in
  // node_modules/.vite until bun.lock or this configuration changes, so without the list a checkout with an older cache finds a new
  // import with the page open and reloads it. scripts/viteDeps.test.ts holds the list equal to the imports.
  optimizeDeps: {
    include: [
      '@monaco-editor/react',
      '@xyflow/react',
      'jolt-physics/wasm-compat',
      'js-yaml',
      'lucide-react',
      'monaco-editor/esm/nls.messages.es.js',
      'monaco-editor/esm/vs/basic-languages/st/st.contribution.js',
      'monaco-editor/esm/vs/editor/edcore.main',
      'react',
      'react-dom',
      'react-dom/client',
      'react-resizable-panels',
      'react/jsx-dev-runtime',
      'react/jsx-runtime',
      'three',
      'three/examples/jsm/environments/RoomEnvironment.js',
      'three/examples/jsm/geometries/RoundedBoxGeometry.js',
      'zod/v4',
      'zustand',
      'zustand/middleware',
      'zustand/react/shallow',
    ],
  },
  // Use relative paths for Electron production build
  base: './',
  server: {
    port: 3000,
    open: false, // Don't auto-open browser, Electron will handle it
    watch: {
      // Ignore project files to prevent HMR when saving zplc.json or user code
      // This is critical: editing files inside projects/ would trigger a page reload
      ignored: ['**/projects/**', '**/node_modules/**'],
    },
  },
  build: {
    // Generate source maps for debugging
    sourcemap: true,
    // Optimize chunk size
    rollupOptions: {
      output: {
        manualChunks: {
          // React is shared by every window. Monaco and the diagram library are not named here on purpose: a manual
          // chunk takes the dependencies it shares with the entry along, and the Welcome screen would then load it (IDE-015).
          'react-vendor': ['react', 'react-dom'],
        },
      },
    },
  },
});
