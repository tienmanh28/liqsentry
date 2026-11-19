import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));

// The app imports the LiqSentry SDK from source (packages/sdk/src); one viem copy for both.
export default defineConfig({
  plugins: [react()],
  resolve: {
    dedupe: ['viem'],
    alias: { viem: fileURLToPath(new URL('./node_modules/viem', import.meta.url)) },
  },
  server: { host: '127.0.0.1', port: 5317, strictPort: true, fs: { allow: [root] } },
  preview: { host: '127.0.0.1', port: 5318, strictPort: true },
  build: { sourcemap: false, chunkSizeWarningLimit: 1200 },
});
