import { defineConfig } from 'vite';

// One minified bundle, no source maps or comments shipped.
export default defineConfig({
  build: {
    sourcemap: false,
    minify: 'esbuild',
    chunkSizeWarningLimit: 1200,
  },
  esbuild: { legalComments: 'none' },
});
