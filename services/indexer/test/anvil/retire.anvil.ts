/**
 * P6 G4-C: the operator tool retire-namespace (a real child process, role indexer_writer) on the real devstack Anvil +
 * real PostgreSQL. After RESYNC_REQUIRED (reorg deeper than W) and after namespace_conflict (the node was reset, another
 * deployment on the same chain id): the old data stays (nothing deleted), the old namespace is retired, a new one is
 * ingested from the deployment block, and what the API role sees equals a straight ingest of the same chain.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { verifyChain } from '../../src/ingest/config.ts';
import { REASON, retireAndReopen, RetireError } from '../../src/ingest/retire.ts';
import { openNamespace, tryLock, unlock } from '../../src/ingest/store.ts';
import { setupEnv, type Env } from '../helpers/ingest-env.ts';
import { exitsWithin, runBin, writeManifest } from '../helpers/child.ts';
import { assertMatchesNode, ensureHeight, reorg, tailWithEvents } from '../helpers/reorg-chain.ts';
import { viewDigest } from '../helpers/views.ts';

const W = 64;
let e: Env, manifest: { path: string; cleanup: () => void };
before(async () => {
  e = await setupEnv(19890);
  await ensureHeight(e, W + 12);
  manifest = writeManifest({ ...e.manifest, pools: [e.manifest.pools[0]] });
});
after(async () => { manifest?.cleanup(); await e?.teardown(); });

type Db = Awaited<ReturnType<Env['fresh']>>['db'];
const retire = (db: Db, args: string[], role: 'indexer_writer' | 'api_reader' = 'indexer_writer') =>
  runBin('retire-namespace.ts', args, { LIQSENTRY_DATABASE_URL: db.urlFor(role), LIQSENTRY_MANIFEST: manifest.path });
const nsRows = (db: Db) => e.q(db, 'SELECT id::int AS id, status, retire_reason AS why FROM indexer.namespaces ORDER BY id');
/** every stored row of one namespace, as a digest: "nothing deleted, nothing changed" */
const dumpNs = (db: Db, ns: number) => e.q(db, `SELECT t, count(*)::int AS n, md5(coalesce(string_agg(r, '|' ORDER BY r), '')) AS d FROM (
  SELECT 'blocks' AS t, (to_jsonb(x))::text AS r FROM indexer.blocks x WHERE ns = ${ns} UNION ALL SELECT 'raw_logs', (to_jsonb(x))::text FROM indexer.raw_logs x WHERE ns = ${ns}
  UNION ALL SELECT 'swaps', (to_jsonb(x))::text FROM indexer.swaps x WHERE ns = ${ns} UNION ALL SELECT 'oracle_rounds', (to_jsonb(x))::text FROM indexer.oracle_rounds x WHERE ns = ${ns}
  UNION ALL SELECT 'tx_meta', (to_jsonb(x))::text FROM indexer.tx_meta x WHERE ns = ${ns}) q GROUP BY t ORDER BY t`);

test('without --confirm (or with bad arguments) it touches nothing and exits 2', async () => {
  const { db, w } = await e.fresh();
  await e.run(w);
  const before = await nsRows(db);
  for (const args of [[], ['--reason', 'x'], ['--no-ingest'], ['--confirm', '--bogus'], ['--confirm', '--reason', 'Bad Reason!'], ['--confirm', '--reason']]) {
    const c = retire(db, args);
    assert.equal((await exitsWithin(c, 15_000)).code, 2, JSON.stringify(args));
    assert.ok(!c.lines.some((l) => l['done'] === true), JSON.stringify(args));
  }
  assert.deepEqual(await nsRows(db), before);
});

test('reorg deeper than W -> RESYNC_REQUIRED -> retire-namespace --confirm: old data kept as it was, new namespace ingested from the start, API views == a straight ingest, the worker follows without restart', async () => {
  const { db, w } = await e.fresh();
  await tailWithEvents(e, W + 1, 800n);
  await e.run(w);
  await assertMatchesNode(e, db);
  const oldNs = ((await nsRows(db))[0] as { id: number }).id;
  await reorg(e, W + 1, 9100n);
  const res = await e.run(w);
  assert.deepEqual([res.status, res.errorClass], ['RESYNC_REQUIRED', 'reorg_too_deep'], res.message);
  const kept = await dumpNs(db, oldNs);
  assert.ok(kept.length >= 4 && kept.every((r) => (r['n'] as number) > 0), 'something to keep');

  const c = retire(db, ['--confirm', '--reason', 'deep_reorg']);
  assert.deepEqual(await exitsWithin(c, 60_000), { code: 0, signal: null }, c.output());
  const done = c.lines.find((l) => l['done'] === true) as { retiredNamespaces: number[]; newNamespace: number };
  assert.deepEqual(done.retiredNamespaces, [oldNs]);
  assert.notEqual(done.newNamespace, oldNs);
  const ing = c.lines.find((l) => 'ingest' in l);
  assert.deepEqual([ing?.['ingest'], ing?.['caughtUp']], ['SYNCING', true]);

  assert.deepEqual(await nsRows(db), [{ id: oldNs, status: 'retired', why: 'deep_reorg' }, { id: done.newNamespace, status: 'active', why: null }]);
  assert.deepEqual(await dumpNs(db, oldNs), kept, 'the old namespace holds exactly what it held (not one row deleted or changed)');
  await assertMatchesNode(e, db);

  const reader = await db.asRole('api_reader');
  assert.equal(Number(((await reader.query('SELECT count(*) AS n FROM indexer.v_namespaces')).rows[0] as { n: string }).n), 1, 'the API sees the active namespace only');
  const ref = await e.fresh();
  assert.equal((await e.run(ref.w)).status, 'SYNCING');
  assert.deepEqual(await viewDigest(reader), await viewDigest(await ref.db.asRole('api_reader')), 'views == one straight ingest of the same chain');

  const again = await e.run(w);
  assert.deepEqual([again.status, again.caughtUp, again.ns], ['SYNCING', true, done.newNamespace], 'a running worker simply continues on the new namespace');
});

test('namespace_conflict (an active namespace of ANOTHER deployment on this chain id, e.g. after an Anvil reset): BLOCKED_CONFIG until retire-namespace --confirm; then ingest works', async () => {
  const { db, w } = await e.fresh();
  const { codeDigests } = await verifyChain(e.client(), e.cfg);
  const stale = await openNamespace(w, { ...e.cfg, manifestDigest: `0x${'cd'.repeat(32)}` }, codeDigests);
  const blocked = await e.run(w);
  assert.deepEqual([blocked.status, blocked.errorClass], ['BLOCKED_CONFIG', 'namespace_conflict']);
  const c = retire(db, ['--confirm', '--reason', 'node_reset']);
  assert.deepEqual(await exitsWithin(c, 60_000), { code: 0, signal: null }, c.output());
  const rows = await nsRows(db);
  assert.deepEqual(rows.map((r) => [r['id'], r['status'], r['why']]), [[stale, 'retired', 'node_reset'], [rows[1]?.['id'], 'active', null]]);
  await assertMatchesNode(e, db);
});

test('--no-ingest: the new namespace is empty (checkpoint NULL) and the next worker pass reads from the deployment block', async () => {
  const { db, w } = await e.fresh();
  await e.run(w);
  const c = retire(db, ['--confirm', '--no-ingest']);
  assert.deepEqual(await exitsWithin(c, 60_000), { code: 0, signal: null }, c.output());
  assert.ok(!c.lines.some((l) => 'ingest' in l));
  assert.equal(((await nsRows(db))[0] as { why: string }).why, 'operator_resync', 'no --reason: the default reason is recorded');
  assert.equal(await e.num(db, "SELECT count(*) AS n FROM indexer.blocks b JOIN indexer.namespaces n ON n.id = b.ns WHERE n.status = 'active'"), 0);
  assert.equal(await e.num(db, "SELECT count(*) AS n FROM indexer.sync_state s JOIN indexer.namespaces n ON n.id = s.ns WHERE n.status = 'active' AND s.indexed_height IS NULL"), 1, 'checkpoint NULL: nothing read yet');
  const res = await e.run(w);
  assert.deepEqual([res.status, res.caughtUp], ['SYNCING', true]);
  await assertMatchesNode(e, db);
});

test('a worker pass holds the chain lock: exit 3, nothing changed; once free it works', async () => {
  const { db, w } = await e.fresh();
  await e.run(w);
  const holder = await db.asRole('indexer_writer');
  assert.equal(await tryLock(holder, e.cfg.chainId), true);
  const before = await nsRows(db);
  const c = retire(db, ['--confirm']);
  assert.equal((await exitsWithin(c, 30_000)).code, 3, c.output());
  assert.deepEqual(await nsRows(db), before);
  await unlock(holder, e.cfg.chainId);
  const ok = retire(db, ['--confirm']);
  assert.equal((await exitsWithin(ok, 60_000)).code, 0, ok.output());
});

test('the API role cannot retire (no EXECUTE): exit 1, permission denied, nothing changed', async () => {
  const { db, w } = await e.fresh();
  await e.run(w);
  const before = await nsRows(db);
  const c = retire(db, ['--confirm'], 'api_reader');
  assert.equal((await exitsWithin(c, 30_000)).code, 1, c.output());
  assert.match(c.output(), /permission denied/i);
  assert.deepEqual(await nsRows(db), before);
});

/** a namespace row written by the owner (as another deployment / another chain would leave it) */
const plantNs = (db: Db, chainId: number, status: 'active' | 'staging', tag: string) => e.q(db,
  `INSERT INTO indexer.namespaces (chain_id, deployment_block, deployment_block_hash, manifest_digest, status) VALUES (${chainId}, 1, '0x${tag.repeat(32)}', '0x${tag.repeat(32)}', '${status}') RETURNING id::int AS id`);

test('retireAndReopen (library): retires EVERY live namespace of THIS chain (active and staging), never another chain\'s, then opens one new active namespace', async () => {
  const { db, w } = await e.fresh();
  await e.run(w);
  const { codeDigests } = await verifyChain(e.client(), e.cfg);
  const live = ((await nsRows(db))[0] as { id: number }).id;
  const [staging] = await plantNs(db, e.cfg.chainId, 'staging', 'ab');
  const [other] = await plantNs(db, e.cfg.chainId + 1, 'active', 'ef');
  const r = await retireAndReopen(w, e.cfg, codeDigests, 'lib_test');
  assert.deepEqual(r.retired, [live, (staging as { id: number }).id].sort((a, b) => a - b));
  const rows = await nsRows(db);
  const by = (id: number) => rows.find((x) => x['id'] === id);
  assert.deepEqual([by(live)?.['status'], by((staging as { id: number }).id)?.['status'], by(r.opened)?.['status']], ['retired', 'retired', 'active']);
  assert.equal(by((other as { id: number }).id)?.['status'], 'active', 'another chain is none of our business');
  assert.equal(by((other as { id: number }).id)?.['why'], null);
});

test('retireAndReopen (library): a bad reason is refused BEFORE anything happens (RetireError bad_reason, nothing changed); the chain lock is released after a successful run', async () => {
  const { db, w } = await e.fresh();
  await e.run(w);
  const { codeDigests } = await verifyChain(e.client(), e.cfg);
  const before = await nsRows(db);
  for (const bad of ['Bad Reason', '', 'x'.repeat(65), 'a-b', 'ok\nnot']) {
    await assert.rejects(retireAndReopen(w, e.cfg, codeDigests, bad), (err: unknown) => err instanceof RetireError && err.code === 'bad_reason', JSON.stringify(bad));
    assert.ok(!REASON.test(bad));
  }
  assert.deepEqual(await nsRows(db), before);
  await retireAndReopen(w, e.cfg, codeDigests, 'fine_reason');
  const other = await db.asRole('indexer_writer');
  assert.equal(await tryLock(other, e.cfg.chainId), true, 'the lock is free again: a worker may run');
  await unlock(other, e.cfg.chainId);
});
