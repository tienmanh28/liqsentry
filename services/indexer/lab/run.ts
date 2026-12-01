/**
 * P6 G6 Security Lab: the runner. Each scenario starts from the same chain state (snapshot) and is reverted afterwards.
 * A scenario that throws is a FAIL with the error kept; a scenario with no checks is a FAIL. The evidence is shortened
 * (no 64-hex), validated against the schema, and only then returned.
 */
import { J, type Rec, type Scenario } from './kit.ts';
import { redactHashes, SCHEMA, summarize, validateEvidence, type Check, type Evidence, type Json, type LabReceipt, type ScenarioResult } from './evidence.ts';
import type { World } from './world.ts';

export const DISCLAIMER =
  'TEST verdicts on ONE local Anvil fixture (chain 31337, mock oracle, one pool, small liquidity). PASS means: on this fixture the observed result equals the expected result written in the scenario. It is not a safety proof, not an MEV-proof claim, and says nothing about a real oracle, real liquidity or a real network.';

export type RunMeta = { commit: string; command: string; tools: Record<string, string> };

const same = (a: Json, b: Json): boolean => JSON.stringify(a) === JSON.stringify(b);

export async function runScenario(w: World, s: Scenario): Promise<ScenarioResult> {
  const checks: Check[] = [];
  const measurements: Record<string, Json> = {};
  const r: Rec = {
    check(name, expected, actual) {
      const e = J(expected);
      const a = J(actual);
      checks.push({ name, expected: e, actual: a, ok: same(e, a) });
    },
    measure(key, value) {
      measurements[key] = J(value);
    },
  };
  const id = await w.snapshot();
  w.rec.length = 0;
  let error: string | undefined;
  try {
    await s.run(w, r);
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
    checks.push({ name: 'scenario ran to the end without an exception', expected: true, actual: false, ok: false });
  } finally {
    await w.revertTo(id);
  }
  const receipts: LabReceipt[] = w.rec.map((x) => ({ ...x }));
  w.rec.length = 0;
  const ok = checks.length > 0 && checks.every((c) => c.ok) && error === undefined;
  return {
    id: s.id, title: s.title, refs: s.refs, description: s.description, checks, receipts, measurements, limits: s.limits,
    verdict: ok ? 'PASS' : 'FAIL', ...(error === undefined ? {} : { error }),
  };
}

export async function runLab(w: World, list: Scenario[], meta: RunMeta): Promise<Evidence> {
  const startedAt = new Date().toISOString();
  const scenarios: ScenarioResult[] = [];
  for (const s of list) scenarios.push(await runScenario(w, s)); // sequential: one chain, one scenario at a time
  const ev: Evidence = redactHashes({
    schema: SCHEMA,
    meta: {
      commit: meta.commit, command: meta.command, chainId: await w.client.getChainId(), rpc: w.stack.node.rpc, startedAt, finishedAt: new Date().toISOString(),
      config: { maxDeviationBps: Number(w.maxDevBps), maxAgeSeconds: Number(w.maxAge), tickSpacing: w.key.tickSpacing, hookFeeTiersPips: [1000, 3000, 6000], oracle: 'mock, set by the Lab', accounts: 'Anvil node-unlocked dev accounts' },
      tools: meta.tools,
    },
    summary: summarize(scenarios),
    scenarios,
    disclaimer: DISCLAIMER,
  });
  const problems = validateEvidence(ev);
  if (problems.length > 0) throw new Error(`Lab evidence does not obey its schema: ${problems.join('; ')}`);
  return ev;
}
