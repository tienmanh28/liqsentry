// P7-3b part B (H1b): independent cross-check of the on-chain re-pin plan.
//
// Reads the `REPIN_PLAN k=v ...` lines printed by script/sepolia/RepinSepolia.s.sol (`plan()` or
// `run()`), recomputes the plan with the pure BigInt module scripts/repin-math.ts (written and
// vector-tested independently of the Solidity), and compares target, tick, direction, action and
// deviation. Exit 0 only if every field agrees. No network, no key, no RPC: a log file in, a verdict out.
//
// usage: node scripts/repin-crosscheck.ts <forge-log-file>
import { readFileSync } from 'node:fs';
import { planRepin, type Orientation } from './repin-math.ts';

export function parsePlanLines(text: string): Map<string, string> {
  const kv = new Map<string, string>();
  for (const line of text.split('\n')) {
    const at = line.indexOf('REPIN_PLAN ');
    if (at < 0) continue;
    for (const tok of line.slice(at + 'REPIN_PLAN '.length).trim().split(/\s+/)) {
      const eq = tok.indexOf('=');
      if (eq > 0) kv.set(tok.slice(0, eq), tok.slice(eq + 1));
    }
  }
  return kv;
}

function need(kv: Map<string, string>, key: string): string {
  const v = kv.get(key);
  if (v === undefined) throw new Error(`REPIN_PLAN field missing: ${key}`);
  return v;
}

export interface Verdict {
  ok: boolean;
  rows: { field: string; onchain: string; ts: string; ok: boolean }[];
}

export function crosscheck(text: string): Verdict {
  const kv = parsePlanLines(text);
  const o: Orientation = {
    wethIsCurrency0: need(kv, 'wethIs0') === 'true',
    wethDecimals: Number(need(kv, 'wethDecimals')),
    quoteDecimals: Number(need(kv, 'quoteDecimals')),
  };
  const plan = planRepin(
    BigInt(need(kv, 'oracle18')),
    BigInt(need(kv, 'poolSqrt')),
    o,
    BigInt(need(kv, 'thresholdBps')),
  );
  const dev = need(kv, 'deviationBps');
  const rows = [
    ['target', need(kv, 'target'), plan.targetSqrtPriceX96.toString()],
    ['targetTick', need(kv, 'targetTick'), String(plan.targetTick)],
    ['zeroForOne', need(kv, 'zeroForOne'), String(plan.zeroForOne)],
    ['action', need(kv, 'action'), plan.action],
    ['deviationBps', dev, plan.deviationBps === null ? 'saturated' : plan.deviationBps.toString()],
  ].map(([field, onchain, ts]) => ({ field, onchain, ts, ok: onchain === ts }));
  return { ok: rows.every((r) => r.ok), rows };
}

if (process.argv[1] !== undefined && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const file = process.argv[2];
  if (file === undefined) {
    console.error('usage: node scripts/repin-crosscheck.ts <forge-log-file>');
    process.exit(2);
  }
  try {
    const v = crosscheck(readFileSync(file, 'utf8'));
    for (const r of v.rows) {
      console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.field.padEnd(13)} onchain=${r.onchain} ts=${r.ts}`);
    }
    console.log(v.ok ? 'CROSSCHECK PASS (Solidity plan == independent TypeScript plan)' : 'CROSSCHECK FAIL');
    process.exit(v.ok ? 0 : 1);
  } catch (e) {
    console.error(`CROSSCHECK ERROR: ${(e as Error).message}`);
    process.exit(2);
  }
}
