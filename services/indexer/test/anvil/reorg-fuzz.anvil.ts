/**
 * P6 G4-D3: FUZZ of reorg sequences on the REAL devstack Anvil into REAL PostgreSQL. A fixed seed drives random
 * operations; the seed (and the operation log) is printed on failure, so a failure replays with FUZZ_SEED=<n>.
 *   ops: mine | oracle round | anvil_reorg of random depth (always ONE replacement tx) | worker restart (new connection)
 *        | worker pass with an RPC fault (500 from the k-th call on) | worker pass during which the chain reorgs
 *        | SLOW NODE (the node's head is below our checkpoint, blocks it does answer are the real ones): nothing may change
 *        | SHORTEN (a real reorg whose new head is LOWER than ours: revert, then ONE other block)
 * After a fault the state is only checked structurally (no half state). After every STABLE step (a clean catch-up):
 *   - canonical blocks in the DB == the node's chain (hash per height) and the read model's oracle rounds == the node's logs;
 *   - one canonical block per height; the checkpoint is the last of them;
 *   - re-running the same stretch is a no-op (snapshot identical, zero batches);
 *   - dataset revision == number of reorg_log rows (a reorg is exactly +1, plain growth never moves it), no row is
 *     'head_regressed' (the fuzz worker keeps no state, so a slow node can never look like an Anvil revert);
 *   - REAL reorgs: between two stable steps without a fault or a mid-run reorg the revision grows by exactly 1 if a reorg
 *     forked below the old checkpoint, else 0 (several reorgs in between are ONE repair); otherwise by at most the number of
 *     reorgs created; in the end rows <= reorgs created, and the passes' own `reorgs` counters add up to the rows
 *     (they count real reorgs only: a slow node is not one).
 * Env: FUZZ_SEED (default 20261125), FUZZ_SEQUENCES (default 8), FUZZ_STEPS (default 14).
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { setupEnv, type Env } from '../helpers/ingest-env.ts';
import { laggingNode, type Rule } from '../helpers/proxy-rpc.ts';
import { assertMatchesNode, head, mine, oracleRound, reorg, revert, snapshot } from '../helpers/reorg-chain.ts';
import type { TestDb } from '../helpers/db-fixture.ts';

const W = 64;
const BASE_SEED = Number(process.env['FUZZ_SEED'] ?? 20261125);
const SEQUENCES = Number(process.env['FUZZ_SEQUENCES'] ?? 8);
const STEPS = Number(process.env['FUZZ_STEPS'] ?? 14);

let e: Env;
/** Height at which every contract and the known activity exist: a reorg must fork at or above it (it would delete a deployment otherwise). */
let floor: bigint;
before(async () => { e = await setupEnv(19900); floor = await head(e); await mine(e, W + 8); });
after(async () => { await e?.teardown(); });

/** mulberry32: small deterministic PRNG */
function prng(seed: number) {
  let a = seed >>> 0;
  const next = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { next, int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)), pick: <T>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)] as T };
}

const reorgCount = (db: TestDb) => e.num(db, "SELECT count(*) AS n FROM indexer.reorg_log WHERE reason = 'reorg'");
const regressed = (db: TestDb) => e.num(db, "SELECT count(*) AS n FROM indexer.reorg_log WHERE reason <> 'reorg'");

/** What the model knows since the last stable step (the database was equal to the node there, checkpoint = cp). */
type Model = { cp: bigint; rev: bigint; minFork: bigint | undefined; created: number; exact: boolean; faulted: boolean };
const reorgsSeen = { n: 0 };
const run: typeof e.run = async (w, o) => { const r = await e.run(w, o); reorgsSeen.n += r.reorgs; return r; };

/** No half state, whatever the chain did: contiguous canonical blocks from the deployment block to the checkpoint. */
async function structural(db: TestDb): Promise<void> {
  const rows = await e.q(db, "SELECT indexed_height::text AS h, indexed_hash AS hash, dataset_revision::text AS rev FROM indexer.sync_state WHERE ns = (SELECT id FROM indexer.namespaces WHERE status = 'active')");
  const sync = rows[0];
  if (sync === undefined || sync['h'] === null) return;
  const cp = BigInt(sync['h'] as string);
  const canon = await e.q(db, "SELECT height::text AS h, hash FROM indexer.blocks WHERE canonical AND ns = (SELECT id FROM indexer.namespaces WHERE status = 'active') ORDER BY height");
  assert.equal(canon.length, Number(cp - e.dep) + 1, 'canonical blocks are contiguous from the deployment block to the checkpoint');
  assert.equal(canon[canon.length - 1]?.['hash'], sync['hash'], 'the checkpoint hash is the last canonical block');
  assert.equal(BigInt(sync['rev'] as string), BigInt(await reorgCount(db)), 'revision == reorg_log rows (no half repair)');
}

/** Catch up with a healthy node, then every invariant of a stable step. */
async function stable(db: TestDb, w: import('pg').Client, log: string[], m: Model): Promise<void> {
  let res = await run(w, {});
  for (let i = 0; i < 4 && !res.caughtUp && res.status === 'SYNCING'; i++) res = await run(w, {});
  assert.deepEqual([res.status, res.caughtUp], ['SYNCING', true], `healthy catch-up: ${res.status} ${res.errorClass ?? ''} ${res.message ?? ''}\n${log.join('\n')}`);
  const now = await assertMatchesNode(e, db);
  const rows = BigInt(await reorgCount(db));
  assert.equal(now.revision, rows, 'dataset revision == number of reorgs handled');
  assert.equal(await regressed(db), 0, 'no head_regressed row: a slow node is never mistaken for an Anvil revert');
  const delta = now.revision - m.rev, forked = m.minFork !== undefined && m.minFork < m.cp ? 1n : 0n;
  if (m.exact) totals.exactChecks++;
  if (m.exact) assert.equal(delta, forked, `real reorgs since the last stable step: forked below the old checkpoint ${m.cp}? (fork ${m.minFork}) -> exactly ${forked} repair(s)\n${log.join('\n')}`);
  else assert.ok(delta <= BigInt(m.created), `at most one repair per reorg created (${delta} > ${m.created})`);
  Object.assign(m, { cp: now.height, rev: now.revision, minFork: undefined, created: 0, exact: true });
  const snap = await e.snapshot(db);
  const again = await run(w, {});
  assert.deepEqual([again.status, again.batches], ['SYNCING', 0], 're-running the same stretch is a no-op');
  assert.deepEqual(await e.snapshot(db), snap, 're-run changed nothing');
  const dup = await e.num(db, "SELECT count(*) AS n FROM (SELECT height FROM indexer.blocks WHERE canonical AND ns = (SELECT id FROM indexer.namespaces WHERE status = 'active') GROUP BY height HAVING count(*) > 1) x");
  assert.equal(dup, 0, 'no two canonical blocks at one height');
}

const totals = { sequences: 0, steps: 0, reorgs: 0, faults: 0, restarts: 0, midRunReorgs: 0, repairs: 0, slow: 0, slowPolls: 0, shortens: 0, exactChecks: 0 };
let answer = 10_000n;

async function sequence(seed: number): Promise<void> {
  const r = prng(seed);
  const log: string[] = [`FUZZ seed=${seed}`];
  const { db, w: w0 } = await e.fresh();
  let w = w0;
  const m: Model = { cp: 0n, rev: 0n, minFork: undefined, created: 0, exact: true, faulted: false };
  let createdTotal = 0;
  const seenBefore = reorgsSeen.n;
  const created = (fork: bigint) => { m.created++; createdTotal++; totals.reorgs++; m.minFork = m.minFork === undefined || fork < m.minFork ? fork : m.minFork; };
  const doReorg = async (): Promise<void> => {
    const top = await head(e);
    // the fork must stay within W blocks of the checkpoint, which sits ABOVE the node's head after a shorter chain
    const room = Math.min(Number(top - floor), W - Number(m.cp > top ? m.cp - top : 0));
    const roll = r.next();
    // mostly shallow; sometimes anything up to W; sometimes EXACTLY the window (the boundary)
    const depth = roll < 0.6 ? r.int(1, Math.min(4, room)) : roll < 0.85 ? r.int(1, room) : room;
    log.push(`reorg depth=${depth}`);
    await reorg(e, depth, answer++);
    created(top - BigInt(depth));
  };
  const inexact = () => { m.exact = false; };
  try {
    log.push('initial sync');
    await stable(db, w, log, m);
    for (let step = 0; step < STEPS; step++) {
      totals.steps++;
      const op = r.pick(['mine', 'mine', 'round', 'reorg', 'reorg', 'reorg', 'restart', 'fault', 'midrun', 'stable', 'slow', 'slow', 'shorten'] as const);
      if (op === 'mine') { const n = r.int(1, 4); log.push(`mine ${n}`); await mine(e, n); }
      else if (op === 'round') { log.push('oracle round'); await oracleRound(e, answer++); }
      else if (op === 'reorg') await doReorg();
      else if (op === 'restart') { log.push('worker restart'); totals.restarts++; await w.end(); w = await db.asRole('indexer_writer'); }
      else if (op === 'fault') {
        const k = r.int(1, 12);
        log.push(`run with RPC fault from call ${k}`);
        totals.faults++; m.faulted = true; inexact();
        const proxy = await e.proxy();
        let n = 0;
        const rule: Rule = () => (++n >= k ? { fault: 'status500' } : undefined);
        proxy.setRule(rule);
        const res = await run(w, { rpc: e.client(proxy.url), maxRange: r.int(2, 9) });
        log.push(`  -> ${res.status} ${res.errorClass ?? ''}`);
        await structural(db);
      } else if (op === 'midrun') {
        const k = r.int(1, 6);
        log.push(`run during which the chain reorgs before call ${k}`);
        totals.midRunReorgs++; inexact();
        const proxy = await e.proxy();
        let n = 0, fired = false;
        proxy.setRule(() => (++n === k && !fired ? { before: async () => { fired = true; await doReorg(); } } : undefined));
        const res = await run(w, { rpc: e.client(proxy.url), maxRange: r.int(2, 9) });
        log.push(`  -> ${res.status} ${res.errorClass ?? ''}`);
        await structural(db);
      } else if (op === 'slow') {
        // database == node first; then the node answers from a head BELOW our checkpoint (every block it does return is the real one)
        await stable(db, w, log, m);
        const top = await head(e);
        const proxy = await e.proxy();
        totals.slow++;
        for (let poll = r.int(1, 3); poll > 0; poll--) {
          const lag = BigInt(Math.min(r.int(1, 6) + (r.next() < 0.3 ? W : 0), Number(top - e.dep)));
          log.push(`slow node: ${lag} block(s) behind`);
          totals.slowPolls++;
          proxy.setRule(laggingNode(() => top, () => lag));
          const before = { ...(await e.snapshot(db)), sync: undefined };
          const res = await run(w, { rpc: e.client(proxy.url) });
          assert.deepEqual([res.status, res.errorClass, res.reorgs], ['DEGRADED', 'node_behind', 0], `${res.message ?? ''}\n${log.join('\n')}`);
          assert.deepEqual({ ...(await e.snapshot(db)), sync: undefined }, before, 'a slow node changes nothing: no orphan, no revision, no reorg_log row');
          assert.equal(BigInt(await reorgCount(db)), m.rev, 'no repair');
        }
      } else if (op === 'shorten') {
        // a REAL reorg whose new head is LOWER than ours: the worker indexes n blocks, the chain goes back and grows ONE other block
        await stable(db, w, log, m);
        const base = await head(e), snap = await snapshot(e), n = r.int(2, 4);
        log.push(`shorten: +${n} blocks indexed, then revert and ONE other block (head ${base + 1n} < ours)`);
        await mine(e, n - 1);
        await oracleRound(e, answer++);
        await stable(db, w, log, m);
        await revert(e, snap);
        await oracleRound(e, answer++);
        assert.equal(await head(e), base + 1n);
        totals.shortens++;
        created(base);
      } else { log.push('stable check'); }
      // after every operation the node may have moved: every few steps (and always at the end) demand full agreement
      if (op === 'stable' || step === STEPS - 1 || r.next() < 0.35) await stable(db, w, log, m);
    }
    const rows = await reorgCount(db);
    assert.ok(rows <= createdTotal, `reorg_log rows (${rows}) are at most the real reorgs created (${createdTotal}): a slow node adds none\n${log.join('\n')}`);
    const counted = reorgsSeen.n - seenBefore;
    if (!m.faulted) assert.equal(counted, rows, 'the passes counted exactly the reorgs that were logged (real ones only)');
    else assert.ok(counted <= rows, 'a failed pass may lose its count, never invent one');
    totals.repairs += rows;
  } catch (err) {
    console.error(`FUZZ FAILED seed=${seed}\n${log.join('\n')}`);
    throw err;
  } finally {
    await w.end().catch(() => undefined);
  }
}

test(`fuzz: ${SEQUENCES} reorg sequences x ${STEPS} steps from seed ${BASE_SEED} (mine / reorg / restart / RPC fault / reorg during a run / slow node / shorter chain): database == node after every stable step`, { timeout: 1_500_000 }, async () => {
  for (let i = 0; i < SEQUENCES; i++) {
    await sequence(BASE_SEED + i);
    totals.sequences++;
  }
  console.log(`FUZZ OK base_seed=${BASE_SEED} ${JSON.stringify(totals)}`);
  assert.ok(totals.reorgs > 0 && totals.faults > 0 && totals.restarts > 0 && totals.midRunReorgs > 0 && totals.slow > 0 && totals.shortens > 0, 'every operation kind was exercised');
});
