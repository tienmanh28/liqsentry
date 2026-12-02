/**
 * P7-2c: CREATE ROLE race between concurrent createDb calls on ONE PostgreSQL cluster.
 * Migrations 0007/0008 create the cluster-wide roles with "IF NOT EXISTS (SELECT .. pg_roles) THEN CREATE ROLE": a
 * check-then-create. Two fixtures migrating at once on a cluster where the roles do not exist yet both pass the check
 * and one fails with 23505 on pg_authid_rolname_index (seen in CI: node-behind.anvil.ts, the first test racing the
 * un-awaited env.reference run of setupEnv). The race only exists while the roles are missing, so every round drops
 * the databases and the three roles again before it starts K = 8 createDb at once.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Client } from 'pg';
import { createDb, type TestDb } from '../helpers/db-fixture.ts';
import { connect, startPg, type PgServer } from '../helpers/pg-harness.ts';

const K = 8;
const ROUNDS = 30;
let pg: PgServer;
let admin: Client;
before(async () => {
  pg = await startPg();
  admin = await connect(pg.config, 'p7-admin');
});
after(async () => {
  await admin?.end().catch(() => undefined);
  pg?.stop();
});

test(`${ROUNDS} rounds x ${K} concurrent createDb on a cluster without the app roles: none fails (no 23505 on CREATE ROLE)`, async () => {
  const failures: string[] = [];
  let failedRounds = 0;
  for (let round = 0; round < ROUNDS; round++) {
    const settled = await Promise.allSettled(Array.from({ length: K }, () => createDb(pg, admin)));
    const dbs = settled.filter((s): s is PromiseFulfilledResult<TestDb> => s.status === 'fulfilled').map((s) => s.value);
    const bad = settled.filter((s): s is PromiseRejectedResult => s.status === 'rejected');
    if (bad.length > 0) {
      failedRounds++;
      for (const b of bad) failures.push(`round ${round}: ${(b.reason as { code?: string }).code ?? 'NO_CODE'} ${(b.reason as Error).message}`);
    }
    for (const d of dbs) await d.drop();
    // databases created before the failure are dropped by name too (a failed createDb returns no handle)
    const left = await admin.query<{ datname: string }>("SELECT datname FROM pg_database WHERE datname LIKE 'lsq\\_%'");
    for (const r of left.rows) await admin.query(`DROP DATABASE IF EXISTS "${r.datname}" WITH (FORCE)`);
    await admin.query('DROP ROLE IF EXISTS indexer_writer, api_reader, indexer_definer');
  }
  console.log(`# P7-2c race: failed rounds ${failedRounds}/${ROUNDS}, failed createDb ${failures.length}/${ROUNDS * K}`);
  assert.deepEqual(failures.slice(0, 5), [], `${failedRounds} of ${ROUNDS} rounds had a failing createDb`);
});
