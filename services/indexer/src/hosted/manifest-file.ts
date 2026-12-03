/** The assembled manifest as a file for the bins that read LIQSENTRY_MANIFEST. It holds public addresses, the start block hash and a placeholder RPC url: no secret. */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export function writeTempManifest(manifest: Record<string, unknown>): { path: string; cleanup: () => void } {
  const dir = mkdtempSync(join(tmpdir(), 'liqsentry-hosted-'));
  const path = join(dir, 'manifest.json');
  writeFileSync(path, JSON.stringify(manifest), { mode: 0o600 });
  return { path, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}
