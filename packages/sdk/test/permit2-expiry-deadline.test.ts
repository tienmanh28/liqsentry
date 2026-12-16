import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decodeFunctionData, getAddress } from 'viem';
import * as sdk from '../src/index.ts';
import { permit2Abi, planPermit2Approvals, type Permit2State } from '../src/index.ts';
import { A, deployment, throwsCode } from './helpers.ts';

/**
 * P7-FIX G2 (audit AUD-03): an existing Permit2 allowance that has not expired yet, but may expire before the
 * transaction built next to it is mined, must not count as enough. Permit2 reverts AllowanceExpired once
 * block.timestamp > expiration (lib/v4-periphery/lib/permit2/src/AllowanceTransfer.sol:79); the transaction can be
 * mined up to its own deadline, which the planner is not given. The planner therefore renews an allowance whose
 * expiration is before now + min(ttl, txDeadlineSeconds ?? DEFAULT_TX_DEADLINE_SECONDS), with the default 300 s
 * being the web app's deadline (apps/web/src/lib/chainTime.ts).
 */
const now = 1_000_000n;
const owner = getAddress('0x4444444444444444444444444444444444444444');
const enough = (permit2Expiration: bigint): Permit2State => ({
  token: getAddress(A),
  owner,
  spender: deployment.universalRouter,
  balance: 10n ** 20n,
  erc20AllowanceToPermit2: 5n,
  permit2Amount: 5n,
  permit2Expiration,
  permit2Nonce: 0n,
});
type Extra = { expirationSeconds?: bigint; txDeadlineSeconds?: bigint };
const steps = (permit2Expiration: bigint, extra: Extra = {}) =>
  planPermit2Approvals({ deployment, state: enough(permit2Expiration), required: 5n, now, ...extra } as Parameters<typeof planPermit2Approvals>[0]).steps;
/** Expiration of the Permit2 approve the planner itself creates for an empty allowance with this ttl. */
const freshExpiration = (ttl: bigint) => {
  const plan = planPermit2Approvals({ deployment, state: enough(0n), required: 5n, now, expirationSeconds: ttl });
  const l2 = plan.steps.find((s) => s.kind === 'permit2Approve');
  assert.ok(l2 !== undefined);
  return BigInt(decodeFunctionData({ abi: permit2Abi, data: l2.data }).args[3] as number);
};

test('AUD-03: the five Owner scenarios (reuse / renew / reuse / renew / reuse)', () => {
  const cases: [string, bigint, bigint, 0 | 1][] = [
    ['ttl 600, just created', 600n, freshExpiration(600n), 0],
    ['ttl 600, 10 s left', 600n, now + 10n, 1],
    ['ttl 86400, 86000 s left', 86_400n, now + 86_000n, 0],
    ['ttl 86400, 100 s left', 86_400n, now + 100n, 1],
    ['ttl 60, just created', 60n, freshExpiration(60n), 0],
  ];
  for (const [name, ttl, expiration, want] of cases) {
    const got = steps(expiration, { expirationSeconds: ttl });
    assert.equal(got.length, want, `${name}: ${want === 0 ? 'reuse' : 'renew'}`);
    if (want === 1) {
      assert.equal(got[0]!.kind, 'permit2Approve');
      assert.deepEqual(decodeFunctionData({ abi: permit2Abi, data: got[0]!.data }).args, [getAddress(A), deployment.universalRouter, 5n, Number(now + ttl)]);
    }
  }
});

test('AUD-03: default boundary is now + 300 s, inclusive (Permit2 accepts block.timestamp == expiration)', () => {
  assert.equal(sdk.DEFAULT_TX_DEADLINE_SECONDS, 300n);
  for (const left of [1n, 10n, 299n]) assert.equal(steps(now + left).length, 1, `${left} s left: renew`);
  for (const left of [300n, 301n, 600n]) assert.equal(steps(now + left).length, 0, `${left} s left: reuse`);
});

test('AUD-03: the default matches the web app deadline in apps/web/src/lib/chainTime.ts', () => {
  const src = readFileSync(new URL('../../../apps/web/src/lib/chainTime.ts', import.meta.url), 'utf8');
  const m = /export const DEFAULT_TTL_SECONDS = (\d+)n;/.exec(src);
  assert.ok(m !== null, 'chainTime.ts no longer declares DEFAULT_TTL_SECONDS');
  assert.equal(BigInt(m[1]!), sdk.DEFAULT_TX_DEADLINE_SECONDS, 'web deadline changed: re-derive DEFAULT_TX_DEADLINE_SECONDS');
});

test('AUD-03: txDeadlineSeconds overrides the default, capped by the allowance ttl', () => {
  // A caller with a one-hour deadline and a one-day allowance.
  assert.equal(steps(now + 3_599n, { expirationSeconds: 86_400n, txDeadlineSeconds: 3_600n }).length, 1);
  assert.equal(steps(now + 3_600n, { expirationSeconds: 86_400n, txDeadlineSeconds: 3_600n }).length, 0);
  // A deadline longer than the ttl is capped by the ttl, so a fresh allowance is never renewed at once.
  assert.equal(steps(freshExpiration(600n), { expirationSeconds: 600n, txDeadlineSeconds: 3_600n }).length, 0);
  assert.equal(steps(now + 599n, { expirationSeconds: 600n, txDeadlineSeconds: 3_600n }).length, 1);
  // A shorter deadline lowers the boundary.
  assert.equal(steps(now + 60n, { txDeadlineSeconds: 60n }).length, 0);
  assert.equal(steps(now + 59n, { txDeadlineSeconds: 60n }).length, 1);
});

test('AUD-03: txDeadlineSeconds out of range is rejected', () => {
  for (const bad of [0n, -1n, sdk.MAX_PERMIT2_EXPIRATION_SECONDS + 1n]) {
    throwsCode(() => steps(now + 600n, { txDeadlineSeconds: bad }), 'INVALID_INPUT');
  }
});
