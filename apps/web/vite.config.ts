import { defineConfig, type Plugin, type ResolvedConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveNetwork } from './src/config/network.ts';
import { assertHostedHeaders, hostedMeta, hostedOrigins, hostedRuntime, hostedSiteOrigin, hostedTitle, readSepoliaPublic, withHostedMeta, withHostedTitle } from './scripts/hosted-build.ts';
import { buildOrigins, renderHeaders } from './scripts/security-headers.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));

/**
 * P7-1 gate 1: fills the API / RPC origins of dist/_headers (copied from public/) from the build config; a bad value fails the build.
 * P7-5: with VITE_LIQSENTRY_NETWORK=sepolia the configuration is checked BEFORE the bundle is built (a refused configuration writes nothing), the origins
 * must be strict https ones, dist/deployment.sepolia.json is written (public addresses + RPC origin + LP-scan RPC origin (P7-6c-1) + block hash), the Anvil file is removed and the static <title> of dist/index.html is rewritten to the Sepolia one.
 * P7-6c-2: the same step adds the link-preview tags (description, Open Graph, Twitter card) to dist/index.html, with og:url / og:image absolute on the site
 * origin (LIQSENTRY_WEB_SITE_URL, default https://liqsentry.pages.dev), checked before the bundle is built.
 */
function securityHeaders(): Plugin {
  let cfg: ResolvedConfig;
  let hosted: { origins: ReturnType<typeof hostedOrigins>; runtime: Record<string, unknown>; site: string } | undefined;
  return {
    name: 'liqsentry-security-headers',
    apply: 'build',
    configResolved(c) {
      cfg = c;
      const env = cfg.env as { VITE_LIQSENTRY_NETWORK?: string; VITE_LIQSENTRY_API_URL?: string };
      if (resolveNetwork(env).name !== 'sepolia') return;
      const hostedEnv = { VITE_LIQSENTRY_API_URL: env.VITE_LIQSENTRY_API_URL, LIQSENTRY_WEB_RPC_URL: process.env['LIQSENTRY_WEB_RPC_URL'], LIQSENTRY_DEPLOYMENT_BLOCK_HASH: process.env['LIQSENTRY_DEPLOYMENT_BLOCK_HASH'], LIQSENTRY_WEB_LOGS_RPC_URL: process.env['LIQSENTRY_WEB_LOGS_RPC_URL'] };
      hosted = { origins: hostedOrigins(hostedEnv), runtime: hostedRuntime(readSepoliaPublic(), hostedEnv), site: hostedSiteOrigin({ LIQSENTRY_WEB_SITE_URL: process.env['LIQSENTRY_WEB_SITE_URL'] }) };
    },
    closeBundle() {
      const outDir = resolve(cfg.root, cfg.build.outDir);
      const file = join(outDir, '_headers');
      if (hosted !== undefined) {
        const text = renderHeaders(readFileSync(file, 'utf8'), hosted.origins);
        assertHostedHeaders(text, hosted.origins);
        writeFileSync(file, text);
        writeFileSync(join(outDir, 'deployment.sepolia.json'), `${JSON.stringify(hosted.runtime, null, 2)}\n`);
        rmSync(join(outDir, 'deployment.local.json'), { force: true });
        // B5-2: the source index.html keeps the local title; the hosted output gets the Sepolia one (link previews do not run JS). No vite plugin hook beyond this one.
        // P7-6c-2: and the link-preview tags (the local build has none).
        const index = join(outDir, 'index.html');
        writeFileSync(index, withHostedMeta(withHostedTitle(readFileSync(index, 'utf8'), hostedTitle()), hostedMeta(hosted.site)));
        return;
      }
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
