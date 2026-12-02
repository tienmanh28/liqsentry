import { defineConfig, type Plugin, type ResolvedConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildOrigins, renderHeaders } from './scripts/security-headers.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));

/** P7-1 gate 1: fills the API / RPC origins of dist/_headers (copied from public/) from the build config; a bad value fails the build. */
function securityHeaders(): Plugin {
  let cfg: ResolvedConfig;
  return {
    name: 'liqsentry-security-headers',
    apply: 'build',
    configResolved(c) {
      cfg = c;
    },
    closeBundle() {
      const file = join(cfg.build.outDir, '_headers');
      const env = cfg.env as { VITE_LIQSENTRY_API_URL?: string };
      const origins = buildOrigins({ VITE_LIQSENTRY_API_URL: env.VITE_LIQSENTRY_API_URL, LIQSENTRY_WEB_RPC_URL: process.env['LIQSENTRY_WEB_RPC_URL'] });
      writeFileSync(file, renderHeaders(readFileSync(file, 'utf8'), origins));
    },
  };
}

// The app imports the LiqSentry SDK from source (packages/sdk/src); one viem copy for both.
export default defineConfig({
  plugins: [react(), securityHeaders()],
  resolve: {
    dedupe: ['viem'],
    alias: { viem: fileURLToPath(new URL('./node_modules/viem', import.meta.url)) },
  },
  server: { host: '127.0.0.1', port: 5317, strictPort: true, fs: { allow: [root] } },
  preview: { host: '127.0.0.1', port: 5318, strictPort: true },
  build: { sourcemap: false, chunkSizeWarningLimit: 1200 },
});
