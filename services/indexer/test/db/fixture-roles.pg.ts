/**
 * P6 G6 Phần 0: the roles indexer_writer / api_reader are CLUSTER-wide, not per database. Every test database
 * must stay connectable as them no matter how many other test databases are created around it, in any order and
 * at the same time. This was the cause of the rare red first case in test/anvil/bisect.anvil.ts (the un-awaited
 * `env.reference` run and the first test both create a database at once; the last ALTER ROLE ... PASSWORD wins and
 * the other fixture can no longer log in).
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Client } from 'pg';
import { connect, startPg, type PgServer } from '../helpers/pg-harness.ts';
import { createDb, type TestDb } from '../helpers/db-fixture.ts';

let pg: PgServer;
let admin: Client;
const made: TestDb[] = [];
before(async () => {
  pg = await startPg();
  admin = await connect(pg.config, 'p6-admin');
});
after(async () => {
  for (const d of made) await d.drop().catch(() => undefined);
  await admin?.end().catch(() => undefined);
  pg?.stop();
});

const ROLES = ['indexer_writer', 'api_reader'] as const;
async function canLogIn(db: TestDb): Promise<string[]> {
  const bad: string[] = [];
  for (const role of ROLES) {
    try {
      const c = await db.asRole(role);
      const r = await c.query('SELECT current_user AS u');
      if ((r.rows[0] as { u: string }).u !== role) bad.push(`${role}: wrong user`);
    } catch (e) {
      bad.push(`${role}: ${(e as Error).message}`);
    }
  }
  return bad;
}

test('FIRST test of a fresh cluster: creating several databases AT THE SAME TIME (the roles do not exist yet): every one can log in as both roles', async () => {
  const dbs = await Promise.all([createDb(pg, admin), createDb(pg, admin), createDb(pg, admin)]);
  made.push(...dbs);
  for (const [i, d] of dbs.entries()) assert.deepEqual(await canLogIn(d), [], `concurrent database #${i}`);
});

test('a database stays connectable as both roles after ANOTHER database was created (deterministic)', async () => {
  const first = await createDb(pg, admin);
  made.push(first);
  const second = await createDb(pg, admin);
  made.push(second);
  assert.deepEqual(await canLogIn(first), [], 'first database, after the second was created');
  assert.deepEqual(await canLogIn(second), [], 'second database');
});

test('the same, repeated: 12 rounds of 3 concurrent create + log in (the exact shape of fresh() racing the reference run)', async () => {
  for (let round = 0; round < 12; round++) {
    const one = async () => {
      const d = await createDb(pg, admin);
      const bad = await canLogIn(d);
      await d.drop(); // each fixture holds 3 connections: do not run into max_connections
      return bad;
    };
    const res = await Promise.all([one(), one(), one()]);
    assert.deepEqual(res, [[], [], []], `round ${round}`);
  }
});
