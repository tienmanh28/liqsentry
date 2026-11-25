/** A Lab evidence document (liqsentry.lab.evidence/1) as services/indexer/lab/evidence.ts writes it, built at runtime (no 64-hex literal). */
type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
export const IDS = ['L01', 'L02', 'L03', 'L04', 'L05', 'L06', 'L07', 'L08', 'L09', 'L10', 'L11'] as const;
const REFS: Record<string, string[]> = { L09: ['TH-024', 'ADR-0003 Option B'], L10: ['TH-049', 'R2-L1'], L11: ['ADV-P4-02b', 'TH-024'] };
const shortHash = (c: string): string => `0x${c.repeat(8)}…${c.repeat(8)}`;

export function evidenceFixture(over?: { commit?: string; failIn?: string }): Record<string, Json> {
  const scenarios = IDS.map((id, i) => {
    const bad = over?.failIn === id;
    return {
      id, title: `scenario ${id}`, refs: REFS[id] ?? ['FR-018'], description: `what ${id} does`,
      checks: [
        { name: 'status', expected: 'success', actual: 'success', ok: true },
        { name: 'fee pips', expected: 1000 + i, actual: bad ? 3000 : 1000 + i, ok: !bad },
      ],
      receipts: [{ label: 'oracle setRound', status: 'success', block: 69 + i, hash: shortHash('c') }],
      measurements: { feePips: 1000 + i, rawMUsdc: '-339709' },
      limits: ['One local fixture: mock oracle, one pool, small liquidity. A TEST verdict, not a safety claim.'],
      verdict: bad ? 'FAIL' : 'PASS',
    } as Record<string, Json>;
  });
  const fail = scenarios.filter((s) => s['verdict'] === 'FAIL').length;
  return {
    schema: 'liqsentry.lab.evidence/1',
    meta: {
      commit: over?.commit ?? '5af7c3e', command: 'node lab/cli.ts --from-port 8945 --out /home/someone/private/dir', chainId: 31337, rpc: 'http://127.0.0.1:8945',
      startedAt: '2026-11-25T19:48:16.299Z', finishedAt: '2026-11-25T19:48:18.057Z',
      config: { maxDeviationBps: 200, maxAgeSeconds: 3600, tickSpacing: 60, hookFeeTiersPips: [1000, 3000, 6000], oracle: 'mock, set by the Lab', accounts: 'Anvil node-unlocked dev accounts' },
      tools: { anvil: 'anvil Version: 1.7.1', forge: 'forge Version: 1.7.1', node: 'v24.19.0' },
    },
    summary: { total: 11, pass: 11 - fail, fail, verdict: fail === 0 ? 'PASS' : 'FAIL' },
    scenarios,
    disclaimer: 'TEST verdicts on ONE local Anvil fixture (chain 31337, mock oracle, one pool, small liquidity). It is not a safety proof, not an MEV-proof claim.',
  };
}
