/**
 * Boots the API-test world: a real PostgreSQL database, the seedWorld rows plus the TradeGuard pool P2 (init, two swaps, a fresh
 * oracle round), the checkpoint at block 6 (revision 3, READY), and an ApiDb that reads as api_reader.
 * `call('/v1/pools?x=y')` runs the router exactly as the HTTP layer would (no socket).
 */
import type { Client } from 'pg';
import { ApiDb, type ApiDbOptions } from '../../src/api/db.ts';
import { handleApi, type ApiResult, type RouterConfig } from '../../src/api/router.ts';
import { connect, startPg, type PgServer } from './pg-harness.ts';
import { createDb, type TestDb } from './db-fixture.ts';
import { ORACLE, P2, ROUTER, U1, blockTime, seedInit, seedRound, seedSwap, seedTx, seedWorld, setSync, type World } from './api-seed.ts';

// the body of a response is JSON the tests read field by field
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Json = any;
export type Called = ApiResult & { body: Json };
export const SCOPE = 'chainId=31337&deploymentId=d-a1b2c3d4';

export type ApiWorld = {
  w: World;
  db: TestDb;
  owner: Client;
  open: (o?: Partial<ApiDbOptions>) => ApiDb;
  call: (target: string, cfg?: Partial<RouterConfig>, via?: Pick<ApiDb, 'withSnapshot'>) => Promise<Called>;
  close: () => Promise<void>;
};

export async function bootWorld(): Promise<ApiWorld> {
  const pg: PgServer = await startPg();
  const admin = await connect(pg.config, 'p6-admin');
  const db = await createDb(pg, admin);
  const w = await seedWorld(db.owner);
  await seedInit(db.owner, w.ns, { height: 6, logIndex: 4, tx: 10 }, { pool: P2 });
  await seedSwap(db.owner, w.ns, { height: 5, logIndex: 5, tx: 11 }, { pool: P2, a0: '5', a1: '-5', fee: 500, tick: 1 });
  await seedSwap(db.owner, w.ns, { height: 6, logIndex: 5, tx: 12 }, { pool: P2, a0: '-7', a1: '8', fee: 3000, tick: 2 });
  await seedRound(db.owner, w.ns, { height: 5, logIndex: 4, tx: 13 }, { answer: '200000000000', decimals: 8, updatedAt: blockTime(5) - 100 });
  await seedTx(db.owner, w.ns, 11, U1, ROUTER);
  await setSync(db.owner, w.ns, { height: 6, rev: 3, observed: 6 });
  const opened: ApiDb[] = [];
  const open = (o: Partial<ApiDbOptions> = {}): ApiDb => {
    const d = ApiDb.open({ url: db.urlFor('api_reader'), chainId: 31337n, confirmations: 0n, staleAfterS: 60, statementTimeoutMs: 3_000, connectTimeoutMs: 3_000, poolSize: 5, ...o });
    opened.push(d);
    return d;
  };
  const shared = open();
  const call: ApiWorld['call'] = async (target, cfg = {}, via) => {
    const [path = '', query = ''] = target.split(/\?(.*)/s);
    const r = await handleApi(via ?? shared, { windowW: 64, confirmations: 0n, onInternal: (e) => { if (process.env['API_TEST_DEBUG'] !== undefined) console.error(e); }, ...cfg }, path, query, 'req-test');
    return r as Called;
  };
  return {
    w, db, owner: db.owner, open, call,
    close: async () => {
      for (const d of opened) await d.close().catch(() => undefined);
      await db.drop().catch(() => undefined);
      await admin.end().catch(() => undefined);
      pg.stop();
    },
  };
}

export { ORACLE };
